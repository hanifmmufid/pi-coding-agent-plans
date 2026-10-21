# Reverse Engineering Tool Matrix

| Domain | Preferred | CLI fallback | Default mutation | Evidence |
|---|---|---|---|---|
| Website | Chrome DevTools MCP | curl, Python | blocked | DOM, network, console, screenshot |
| Android | JADX AI MCP | JADX, apktool, aapt2, apkanalyzer | blocked | manifest, classes, strings, APIs |
| Binary | Ghidra MCP | Ghidra headless, binutils, radare2/rizin | blocked | functions, imports, strings, decompile |
| Protocol | Chrome DevTools MCP | mitmproxy, curl, Python | blocked | requests, responses, timing, headers |

MCP servers are not enabled until package/source, version, permissions, transport, and dependency compatibility are verified.
