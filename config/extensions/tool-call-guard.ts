/**
 * Tool-Call Guard Extension (global — ~/.pi/agent/extensions)
 *
 * Masalah yang diselesaikan (bukti dari sesi pi 2026-12-10, model
 * nut-deepseek-v4.1-flash-1017, 15 kegagalan pada satu sesi + 32 kegagalan
 * lintas sesi untuk model yang sama):
 *
 *  1. Model kadang menulis tool call sebagai XML di saluran text/thinking
 *     (`<bash><parameter name="command">...`) dan mengakhiri turn TANPA tool call
 *     native -> tidak ada yang dieksekusi. Pi tidak memberi koreksi otomatis,
 *     jadi user harus mengetik "lanjut"/"coba lagi" secara manual.
 *
 *  2. Model kadang terjebak loop repetisi di saluran reasoning (ratusan hingga
 *     ribuan pengulangan blok yang sama dalam satu turn, output 26k-72k token).
 *     Karena budget thinking diabaikan upstream, satu turn bisa berjalan
 *     belasan menit sampai max_tokens.
 *
 * Dua proteksi, semuanya native API ekstensi pi (bukan middleware):
 *
 *  - Anti-loop  : deteksi repetisi periodik selama streaming -> ctx.abort()
 *                 (setara menekan ESC), lalu kirim pesan koreksi otomatis supaya
 *                 kerja lanjut tanpa menunggu user.
 *  - Recovery   : turn berakhir tanpa toolCall padahal ada indikasi tool call
 *                 (XML di text/thinking) atau karena abort milik guard ->
 *                 kirim pesan koreksi lewat pi.sendUserMessage(). Maksimum 2
 *                 koreksi berturut-turut supaya tidak menjadi loop baru; hitungan
 *                 reset setiap kali ada tool call native yang berhasil.
 *
 * Tidak mengubah request LLM, tidak menambah system prompt persisten, tidak
 * menyentuh konfigurasi model.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// ===== Detektor (di-export agar bisa dites unit secara terpisah) =====

/**
 * Pola tool-call DSML: `<｜DSML｜ invoke name="bash">`, `</｜DSML｜ invoke>`.
 *
 * Model menulis format ini sejak 2026-12-14 (sebelumnya `<parameter name=...>`),
 * sehingga regex pola lama tidak cocok dan pemulihan tidak pernah terpicu.
 * `｜` = U+FF5C FULLWIDTH VERTICAL LINE; versi ASCII `|` juga diterima.
 * `<｜place｜>` (tokenizer position marker) sengaja TIDAK tercakup.
 */
const DSML_TOOL_RE = /<[/]?\s*[|\uFF5C]\s*DSML\s*[|\uFF5C]/;

/** Ada indikasi model menulis tool call sebagai XML. */
export function containsToolXml(text: string): boolean {
	if (!text) return false;
	return /<parameter\s+name=/.test(text) || /<\/(bash|read|write|edit|describe_image)>/.test(text) || DSML_TOOL_RE.test(text);
}

/** Ada marker tool-XML di dalam potongan teks. */
function hasXmlMarker(s: string): boolean {
	return /<\/?[a-z_]+>|<parameter\s+name=/.test(s) || DSML_TOOL_RE.test(s);
}

/**
 * Deteksi loop repetisi: 120 karakter terakhir muncul berkali-kali di ekor
 * buffer. Perioda P berulang berarti unit terakhir muncul ~len(ekor)/P kali,
 * sehingga tidak bergantung pada keselarasan periode.
 *
 * Pemicu:
 *  - >=6 kemunculan DAN unit mengandung marker XML tool (loop tool-call), ATAU
 *  - >=12 kemunculan DAN unit bukan hanya spasi (loop generik).
 */
export function isDegenerateRepeat(buf: string, minLength = 6000): boolean {
	if (buf.length < minLength) return false;
	const tail = buf.slice(-Math.min(buf.length, 12000));
	const unit = tail.slice(-120);
	if (unit.replace(/\s+/g, "").length < 40) return false;
	if (new Set(unit.replace(/\s+/g, "")).size < 6) return false;

	let count = 0;
	let idx = tail.indexOf(unit);
	while (idx !== -1 && count < 64) {
		count++;
		idx = tail.indexOf(unit, idx + 1);
	}
	if (count >= 6 && hasXmlMarker(unit)) return true;
	if (count >= 12) return true;
	return false;
}

/**
 * Buang blok kode (``` … ```) dan span inline (` … `) dari satu potongan teks.
 *
 * Alasan: saat asisten MENJELASKAN pola tool-call (mengutip kode, atau
 * sekadar memikirkannya di thinking), regex containsToolXml ikut cocok
 * padahal tidak ada tool call yang dimaksudkan -> guard mengirim koreksi
 * palsu. Kejadian nyata: 2 false positive di sesi setup-vps 2026-12-14
 * 11:50:00 dan 11:51:37.
 *
 * Bukti keamanan (diukur pada jalur guard sesungguhnya, 62 pemicu):
 *   - pemicu ber-DSML : 24, semuanya tetap terdeteksi
 *   - kehilangan      : 1, dan itu FALSE POSITIVE di atas (bukan kegagalan)
 *   - 3 kegagalan DSML asli di ea-lab2 (10:18, 11:10, 11:38) : 3/3 terdeteksi
 */
export function stripCodeFences(s: string): string {
	if (!s) return s;
	return s.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
}

/**
 * Gabungkan text + thinking dari sebuah pesan assistant.
 * Keduanya disaring kutipan kode; sisa teks tetap apa adanya.
 */
export function flattenText(content: readonly any[] | undefined): string {
	if (!Array.isArray(content)) return "";
	return content
		.filter((b) => b && (b.type === "text" || b.type === "thinking"))
		.map((b) => stripCodeFences(b.type === "text" ? (b.text ?? "") : (b.thinking ?? "")))
		.join("\n");
}

function hasToolCall(content: readonly any[] | undefined): boolean {
	return Array.isArray(content) && content.some((b) => b && b.type === "toolCall");
}

// ===== State per sesi =====
const RECOVERY_PROMPT =
	"Your previous reply wrote tool calls as XML in plain text/thinking instead of using the tools " +
	"interface, so nothing was executed. Emit the intended tool call natively right now and continue " +
	"the task. Do not write tool calls as XML or as plain text.";

const MAX_CONSECUTIVE_RECOVERIES = 2;
const CHECK_INTERVAL_MS = 1000;

let buf = "";
let lastCheck = 0;
let abortedByGuard = false;
let consecutiveRecoveries = 0;

export default function toolCallGuardExtension(pi: ExtensionAPI) {
	// Reset buffer setiap pesan assistant baru mulai streaming.
	pi.on("message_start", (event) => {
		const msg: any = event.message;
		if (msg?.role !== "assistant") return;
		buf = "";
		lastCheck = 0;
		abortedByGuard = false;
	});

	// --- Proteksi 1: anti-loop selama streaming ---
	pi.on("message_update", (event, ctx) => {
		const ev: any = (event as any).assistantMessageEvent;
		if (ev && (ev.type === "text_delta" || ev.type === "thinking_delta") && typeof ev.delta === "string") {
			buf += ev.delta;
		}
		const now = Date.now();
		if (buf.length < 6000 || now - lastCheck < CHECK_INTERVAL_MS) return;
		lastCheck = now;
		if (!isDegenerateRepeat(buf)) return;

		abortedByGuard = true;
		ctx.ui.notify("tool-call-guard: loop repetitif terdeteksi — menghentikan turn", "warning");
		ctx.abort();
	});

	// --- Proteksi 2: pemulihan otomatis setelah turn yang tidak memanggil tool ---
	pi.on("message_end", (event, ctx) => {
		const msg: any = event.message;
		if (msg?.role !== "assistant") return;

		if (hasToolCall(msg.content)) {
			// Tool call native berhasil -> reset hitungan pemulihan.
			consecutiveRecoveries = 0;
			return;
		}

		const stop = msg.stopReason;
		const guardAbort = abortedByGuard && stop === "aborted";
		const plainStop = stop === "stop";
		const streamError = stop === "error";
		if (!guardAbort && !plainStop && !streamError) return;

		// Untuk stop biasa harus ada indikasi tool call yang gagal terkirim.
		const text = flattenText(msg.content);
		if (!guardAbort && !containsToolXml(text)) return;

		if (consecutiveRecoveries >= MAX_CONSECUTIVE_RECOVERIES) {
			ctx.ui.notify(
				"tool-call-guard: 2x pemulihan otomatis sudah dipakai — lanjutkan manual",
				"error",
			);
			return;
		}

		consecutiveRecoveries++;
		abortedByGuard = false;
		ctx.ui.notify(
			`tool-call-guard: turn tanpa tool call native (stop=${stop}) — koreksi otomatis ` +
				`${consecutiveRecoveries}/${MAX_CONSECUTIVE_RECOVERIES}`,
			"warning",
		);
		void pi.sendUserMessage(RECOVERY_PROMPT, { deliverAs: "followUp" });
	});
}