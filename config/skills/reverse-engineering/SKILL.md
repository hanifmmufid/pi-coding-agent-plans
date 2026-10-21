---
name: reverse-engineering
description: Authorized, evidence-driven reverse engineering of websites, Android apps, binaries, and protocols using Chrome DevTools MCP first, then JADX/Ghidra MCP or verified CLI tools. Read-only and sandboxed by default.
---

# Reverse Engineering Workflow

Use this skill only for targets the user owns or is explicitly authorized to analyze. Do not bypass authorization, access controls, DRM, authentication, licensing, or security controls.

## Operating rules

- Start with a target manifest: target path/URL, owner/authorization, scope, allowed actions, and time window.
- Default to a fresh sandbox under `~/re-lab/<case-id>/`.
- Treat input targets as immutable. Copy or bind-mount read-only into the analysis workspace.
- Never execute an unknown binary, install an APK, attach to a production process, mutate a remote service, or patch/rebuild/sign an artifact without explicit approval.
- Redact API keys, cookies, tokens, passwords, personal data, and session identifiers from evidence and reports.
- Record SHA-256, tool versions, commands/MCP operations, timestamps, raw evidence paths, and limitations.
- Label every conclusion as `OBSERVED`, `INFERRED`, `HYPOTHESIS`, or `UNVERIFIED`.

## Target routing

1. Website or browser behavior: prefer Chrome DevTools MCP. Use `curl`/Python only for harmless read-only requests or when MCP is unavailable.
2. Android APK/DEX/JAR: prefer JADX AI MCP if verified and available; otherwise use JADX CLI, `apkanalyzer`, `aapt2`, and `apktool` as available. Do not install or run the APK by default.
3. Native binary: prefer Ghidra MCP if verified and available; otherwise use Ghidra headless or read-only `file`, `strings`, `readelf`, `objdump`, `nm`, radare2/rizin.
4. Protocol: use Chrome network capture for browser protocols; use mitmproxy only in an isolated lab target with explicit authorization and controlled certificates.
5. If a preferred tool is unavailable, report the gap and use the narrowest verified fallback.

## Required phases

### 1. Intake and authorization

Create a manifest using `templates/target-manifest.yaml`. Refuse or pause if ownership/authorization is missing for a non-local target.

### 2. Triage

Run `scripts/re_triage.py <target> --case <case-dir>`. It records file type, size, SHA-256, and safe metadata. It does not execute the target.

For URLs, do not send requests until the manifest has `authorized: true` and `scope` explicitly permits network reads.

### 3. Static analysis

Collect only evidence relevant to the question. Prefer narrow package/class/function or symbol analysis over dumping an entire target.

### 4. Dynamic analysis

Use an isolated browser/profile/container/device. Capture exact steps and evidence. Mutation, login with real credentials, installation, process attachment, and traffic interception require explicit approval.

### 5. Validation

Cross-check important findings with at least two independent signals when practical: decompiler plus strings/imports, DOM plus network trace, or static result plus controlled runtime observation.

### 6. Report

Use `templates/report.md`. Include scope, environment, evidence index, findings, confidence, limitations, and unverified hypotheses.

## Installed runtime (2026-10-21)

Use `scripts/re_mcp.py` as an on-demand stdio MCP bridge from the bash tool. This is not native Pi tool registration; no persistent server or public port is enabled. Each invocation opens a new session, so browser state is not preserved between calls. `--approved` is a caller attestation, not an authorization-manifest enforcement mechanism; review scope before using it.

- `scripts/re_mcp.py chrome` lists browser tools.
- `scripts/re_mcp.py chrome --tool list_pages --approved` starts an isolated headless browser.
- `scripts/re_mcp.py jadx --target /path/to/authorized.jar --approved` lists JADX MCP tools for that input. This is skylot's `jadx-mcp`, not zinja-coder's GUI-based JADX-AI plugin.
- `scripts/re_mcp.py ghidra --target /path/to/authorized.bin --approved` starts headless analysis with discard-on-exit.
- Add `--tool NAME --args '{...}'` to invoke a reviewed operation. Mutation tools may exist in the upstream catalogs; do not invoke them without separate scope approval.
- CLI: `~/.local/bin/jadx`, `~/.local/bin/ghidraAnalyzeHeadless`, `~/.local/bin/mitmdump`.
- The Ubuntu `/usr/bin/mitmproxy` has an OpenSSL dependency conflict. Use the isolated `~/.local/bin/mitmproxy` instead.

## MCP priority and compatibility

- Chrome DevTools MCP is the first-choice browser adapter. Verify the package, transport, browser version, and permission model before installation.
- JADX AI MCP is first-choice for Android only after its package/source and Java/JADX compatibility are verified.
- Ghidra MCP is first-choice for binary analysis only after its package/source and Ghidra/Java compatibility are verified.
- MCP configuration is intentionally not auto-enabled by this skill. Add a server only after reviewing its source/package, version, permissions, and network behavior.
- CLI tools are preferred when they provide deterministic output, simpler isolation, or better evidence capture.

## Evidence checklist

Every case should contain:

- `manifest.yaml`
- `target.sha256`
- `environment.txt`
- `commands.log`
- `evidence/`
- `report.md`

Before completion, verify the original target hash is unchanged, secrets are redacted, and no production state was modified.
