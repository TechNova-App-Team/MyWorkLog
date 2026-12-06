---
name: myworklog-verbinden
description: Connect an AI assistant to MyWorkLog, the app for apprentices in Germany (time tracking, Berichtsheft report book, shadow report book), through its MCP server with OAuth sign-in. Use when a user wants their assistant to enter working hours, write a report book week or check their flexitime and holiday balance in MyWorkLog.
---

# Connect an assistant to MyWorkLog

- MCP server (remote, Streamable HTTP): `https://mcp.myworklog.de/mcp`
- Sign-in: OAuth in the browser with the user's MyWorkLog account. There is no API key. Details for clients: https://myworklog.de/auth.md
- All tools with a short description: https://mcp.myworklog.de/.well-known/mcp/server-card.json
- Ready-made setup for Claude Code, Cursor, VS Code, Gemini CLI, Windsurf, Claude and ChatGPT: https://mcp.myworklog.de/en/setup.md (German: https://mcp.myworklog.de/setup.md)

## After connecting

- The server sends its own instructions on `initialize`. Follow them; they say how the app counts hours, school days and holidays.
- Start with `myworklog_stand`. Reading the user's data only works after they allowed it in the app (Settings, Cloud, AI assistant). Writing works without that.
- The app applies every change itself and the user can undo it. Delete only when the user asks for it.
