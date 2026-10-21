# MCP Adapter Plan

MCP servers are intentionally not enabled by default. Before enabling one, verify its package/source, version, transport, permissions, network behavior, and compatibility with the local runtime.

## Priority

1. **Chrome DevTools MCP** — browser DOM, console, network, storage, screenshots, performance.
2. **JADX AI MCP** — APK/DEX/JAR static analysis.
3. **Ghidra MCP** — native binary static analysis.

## Pi adapter contract

An adapter must expose capability metadata and refuse operations when:

- the target manifest is missing or `authorized: false`;
- the operation is outside the manifest scope;
- the target is production and mutation was not explicitly approved;
- the requested MCP server has not passed compatibility checks;
- the output path is outside the case sandbox.

The adapter should return structured evidence references rather than unbounded raw output.

## Server registration template

Do not copy this into active configuration without reviewing the exact official package and command:

```json
{
  "mcpServers": {
    "chrome-devtools": {
      "enabled": false,
      "transport": "stdio",
      "command": "npx",
      "args": ["-y", "<verified-chrome-devtools-mcp-package>"],
      "env": {
        "CHROME_USER_DATA_DIR": "<case-sandbox>/chrome-profile"
      }
    },
    "jadx-ai": {
      "enabled": false,
      "transport": "stdio",
      "command": "<verified-jadx-ai-mcp-command>",
      "args": []
    },
    "ghidra": {
      "enabled": false,
      "transport": "stdio",
      "command": "<verified-ghidra-mcp-command>",
      "args": []
    }
  }
}
```

## Verification checklist

- package source and maintainer verified;
- version pinned;
- Node/Java/Ghidra/Chrome compatibility checked;
- no secrets embedded in arguments or logs;
- server starts in a case sandbox;
- read-only behavior tested;
- mutation operation is denied without approval;
- shutdown removes temporary processes/profile data as intended.
