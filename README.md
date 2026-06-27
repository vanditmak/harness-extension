# Harness Studio (VS Code extension)

Describe a software requirement and Harness Studio designs an **agent harness** —
a pipeline of slash-commands, each running configurable agents — using the AI
models **already available in your VS Code** (via the Language Model API, e.g.
GitHub Copilot's models). You can edit every command, agent, skill, hook and
tool, then **run** the pipeline or **export** it to a portable `.harness/` folder.

Inspired by the "PlatformAlpha" harness generator, rebuilt as an open-source
(MIT) VS Code extension.

## Features

- **Auto-detect AI** — lists every model from `vscode.lm.selectChatModels()`;
  no API keys, uses your Copilot/Language Model entitlement.
- **Requirement → harness** — generates commands + agents + skills from your
  prompt (with a sensible lifecycle fallback template).
- **Full editor** — command flow, `command.md` editor, and an agent modal
  (name, role, model, SKILL.md skills, pre/post hooks, allowed tools, MCP servers).
- **Run** — executes the pipeline agent-by-agent with streaming output and
  workspace-sandboxed `read` / `write` / `list` tools.
- **Export** — writes `.harness/` (`harness.json`, `commands/`, `agents/`,
  `skills/<agent>/<skill>/SKILL.md`).

## Develop

```bash
npm install
npm run dev        # esbuild (host) + vite (webview) in watch mode
```

Then press **F5** in VS Code to launch the Extension Development Host.
Run **Harness: Open Studio** from the Command Palette.

> Model detection needs a Language Model provider — sign in to GitHub Copilot.
> If none is available the studio still works for editing/exporting; running and
> generating fall back gracefully.

## Build

```bash
npm run build      # bundles dist/extension.js + dist/webview/*
```

## Layout

```
src/                 extension host (Node)
  ai/                model detection + chat streaming (vscode.lm)
  generator.ts       requirement -> Harness JSON
  runner.ts          pipeline execution with tool-calling
  exporter.ts        write .harness/
  panel/             webview host + message router
  shared/            types + UI<->host protocol (shared with webview)
webview/             React + TypeScript UI (Vite)
```

## Status / roadmap

- MCP servers are stored as metadata; live MCP connection is planned.
- Hooks are stored as configuration; execution is planned.
- `.zip` export and follow-up questions are planned.

## License

MIT
