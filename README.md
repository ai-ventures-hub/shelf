<div align="center">

<img src="docs/brand/shelf-readme-banner.png" alt="Shelf" width="100%">

# Shelf — a local project launcher and MCP server for macOS

Keep the scripts and dev servers you build in one searchable Mac library.
Save the folder, command and port once. Launch by name, check what’s running
and read the logs from Shelf or a connected AI app.

**Free · MIT · Apple silicon (M1 or later) · No Shelf account required**

[**Download for Mac**](https://shelfmcp.com/download?utm_source=github&utm_medium=referral&utm_campaign=shelf_launch) ·
[Watch the 30-second demo](https://shelfmcp.com/docs/getting-started?utm_source=github&utm_medium=referral&utm_campaign=shelf_launch#demo) ·
[Read the guides](https://shelfmcp.com/docs)

</div>

## Try it with an existing project

1. Add a trusted project folder and review the suggested command and port.
2. Choose **Launch**. For a web app, wait for **Running** and open the local URL.
3. Stop it. The next time you need it, press `⌘K` in Shelf and search by name.

[![Shelf library showing running and stopped local tools. Watch the demo.](docs/app-library.png)](https://shelfmcp.com/docs/getting-started#demo)

### Connect your AI app (optional)

Open **AI Connections** and follow the setup guide for
[Claude Code](https://shelfmcp.com/docs/claude-code),
[Claude Desktop](https://shelfmcp.com/docs/claude-desktop),
[Cursor](https://shelfmcp.com/docs/cursor) or
[OpenAI Codex](https://shelfmcp.com/docs/codex). Then try asking your agent this question.

> Which of my Shelf tools can optimize images? Show their folders and status without starting anything.

The bundled Model Context Protocol (MCP) server shares the library with connected clients.
Review what you connect. Agents can launch saved commands with your user permissions.

### Where Shelf fits

- [Manage local dev servers](https://shelfmcp.com/docs/local-projects) and [start a stack in order](https://shelfmcp.com/docs/launch-stacks).
- [Preview on your phone](https://shelfmcp.com/docs/phone-companion) or [hand off a project](https://shelfmcp.com/docs/project-memory).
- Compare Shelf with [Terminal](https://shelfmcp.com/docs/shelf-vs-terminal), [Raycast Script Commands](https://shelfmcp.com/docs/shelf-vs-raycast) and [VS Code Tasks](https://shelfmcp.com/docs/shelf-vs-vscode-tasks).

## What it does

- **Start a tool from an idea.** Describe what you need. Shelf writes a small project that already
  runs, with your design profile and a build brief, adds it to your library, and opens Claude Code
  or Codex in the folder to build the rest. Your agent builds; Shelf already knows how to run it.
- **One click, no ritual.** Point Shelf at a project folder. It scans for scripts, ports, package
  manager, and `DESIGN.md`, and suggests a launch config. Accept it and the tool lives in your library.
- **Port readiness.** Port-backed tools never report Running until TCP readiness actually
  succeeds. Live logs, Stop, Restart.
- **Agents can see your shelf.** A local stdio MCP server exposes your library — list tools, check
  readiness, launch, stop, read logs.
- **Capability gaps, recorded.** When nothing in your library matches what an agent was asked to do,
  Shelf writes it down instead of improvising. Plans, not silent failures.
- **Your brand, in every agent.** Design profiles hold your colors, type, voice, and logo assets —
  edited with a live preview, served over MCP. Say "build it with my branding" in any connected
  agent and it pulls your tokens and a paste-ready brand brief. Seed a profile straight from a
  project's own CSS variables and Tailwind config — deterministically, nothing guessed — or show
  an agent a site you love and it saves the extracted brand back as a draft you review.
- **Share a tool, or a whole team's worth.** Share writes a `shelf.json` beside your project and
  copies a `shelf://add` link; your coworker approves one consent sheet and it's running, with env
  values never leaving your Mac. A team is a git repo holding a `catalog.json`: point Shelf at it
  once and **Team Tools** lists everything your teammates published, one Install away. No Shelf
  server, no account — access is whatever your git host already says it is.
- **Project memory, checks, and handoffs.** Save a project's purpose and decisions, run its
  typecheck/lint/test/build steps after reviewing them, and hand a failure to your agent with the
  evidence attached. Agents read all of it; running commands stays in the app.
- **Stacks and activity.** Start a collection in member order, see what launched and what is waiting
  on you in Activity, and accept or reject tools an agent asked to register.
- **Quick Open** (`⌘K`), menu bar mode, and a `shelf://` URL scheme.

## Install

Download the signed, notarized DMG:

**[shelfmcp.com/download](https://shelfmcp.com/download)**

Open it, drag Shelf into Applications, launch from Spotlight. Shelf auto-updates itself from GitHub
releases.

Requires **macOS on Apple Silicon** (M1 or later). No Intel build. No account, no subscription.

## Use

1. Click **Add tool** (or press `⌘N`). Starting from scratch? Choose **Start a new tool instead**.
2. Choose a project folder — Shelf suggests launch command, port, tags, and `DESIGN.md` when it can.
3. Open the tool and click **Launch** — or use **Quick Open** (`⌘K`) to jump to a tool and `⌘↵` to
   launch/stop.
4. Watch status and live logs; use **Stop** / **Restart** as needed.
5. Open URL, folder, editor (Cursor/VS Code), or Terminal from the detail view.

### Menu bar & `shelf://`

Shelf can sit in the menu bar (Settings → Menu bar). Global show/hide defaults to `⌘⇧Space`.

```bash
open 'shelf://open'
open 'shelf://quick-open'
open 'shelf://tools/<id>/launch'
open 'shelf://launch?name=Photo%20Prepper'
```

Action links (`launch`, `stop`, `restart`) require confirmation in Shelf, so a web page or another
application cannot control local tools silently.

### Project memory and handoffs

Open a tool and choose **Memory & handoff** to save its purpose, conventions,
decisions, known issues, and next steps. Prepare an editable brief with optional
environment checks, design direction, and selected run evidence, then review and
copy it into your agent. Connected agents can read saved memory through Shelf's
MCP interface. See [project context](docs/phase4-project-context.md) for storage,
revision conflicts, and the read-only agent contract.

## MCP — giving agents your shelf

**Easiest path:** open Shelf → **AI Connections** → Connect Claude, Claude Code, Cursor, or Codex. Shelf writes
the client MCP config for you (Claude: quit and reopen; Cursor: reload MCP; Codex: restart the client or start a new session), then ask *"List my Shelf tools."*

Shelf exposes a local stdio MCP server that reads and writes the **same** library as the GUI, and can
launch and stop tools. The packaged app ships a standalone bundle at
`Shelf.app/Contents/Resources/mcp/`.

Manual config (prefer the path shown in **MCP Connect** inside Shelf):

```json
{
  "mcpServers": {
    "shelf": {
      "command": "node",
      "args": [
        "/Applications/Shelf.app/Contents/Resources/mcp/mcp/server.js"
      ]
    }
  }
}
```

**One connection for every tool.** Agents discover what your tools can do, and can use a tool's own
MCP server or local HTTP API through Shelf (`shelf_tool_interface`, `shelf_use_tool`,
`shelf_request_tool`). Shelf starts the tool when a call needs it and stops tools it started for an
agent once no agent has used them for a while. It only reaches interfaces on this Mac, never runs a
tool's CLI, and you can turn agent use off for one tool or for all of them. A search that finds
nothing is noted in Capability Gaps.

Example prompts:

> "What Shelf tool can batch optimize images?"
>
> "If nothing can fill PDF forms, record that capability gap and explain why."

<details>
<summary><strong>Selected MCP tools</strong></summary>

`shelf_list_tools`, `shelf_get_tool`, `shelf_find_capability`, `shelf_check_tool_readiness`,
`shelf_record_capability_gap`, `shelf_list_capability_gaps`, `shelf_get_gap_brief`,
`shelf_update_capability_gap`, `shelf_find_free_port`, `shelf_inspect_project`,
`shelf_register_project`, `shelf_upsert_tool`, `shelf_remove_tool`, `shelf_launch_tool`,
`shelf_stop_tool`, `shelf_get_status`, `shelf_get_logs`, `shelf_list_receipts`,
`shelf_get_project_memory`, `shelf_prepare_handoff`,
`shelf_clear_receipts`, `shelf_list_collections`, `shelf_get_collection`,
`shelf_upsert_collection`, `shelf_export_tool`, `shelf_get_design_md`,
`shelf_list_design_profiles`, `shelf_get_design_profile`, `shelf_upsert_design_profile`.

Resources: `shelf://tools/{id}/design-md`, `shelf://design/profiles/{id}`.

</details>

Project skill for agents: [`.cursor/skills/shelf-register/SKILL.md`](.cursor/skills/shelf-register/SKILL.md).

## Where your data lives

Everything Shelf knows is plain JSON in one folder you can read, back up, or delete:

```
~/Library/Application Support/Shelf/
├── library.json           your tools and collections
├── receipts.json          what launched, when, and who started it
├── logs/                  the last five runs' output per tool
├── capability-gaps.json   what agents needed and couldn't find
├── design-profiles.json   your brands (assets in brand-assets/)
├── project-memory.json    notes you saved for each project
├── verification/          saved checks and their results
├── tool-drafts.json       registrations waiting for you to accept
├── team-catalogs.json     team catalogs you follow
└── prefs.json             your settings
```

New tools you start in Shelf go in `~/Shelf Tools/` unless you choose another folder.

**No account. No cloud sync. No telemetry.**

The optional first-launch survey goes to shelfmcp.com. Choose **Skip survey** to send nothing.
The payload is your survey answers (what you shelved first, your role, how you heard about Shelf,
which agents you use), an optional name and email you can skip, plus app version, platform and submission time. No tool
names, no file paths, nothing recurring. The endpoint's code is in
[`docs/onboarding-endpoint.md`](docs/onboarding-endpoint.md) if you'd rather read it than take
our word for it.

MCP responses mask every env value, plus inline `KEY=value` assignments in launch/stop
commands and notes — agents see which keys exist, never the values.

## Security notes

- Commands run via `/bin/zsh -lc`, so your login PATH (nvm/fnm) is available.
- Shelf launches your commands **as you**. It does not sandbox them. If you shelve something
  dangerous, Shelf will faithfully run the dangerous thing.
- Interactive prompts and `sudo` are not supported.

---

## Develop

Requires macOS and Node.js 22.12 or newer.

The temporary minimatch overrides in both package manifests patch the packaging and lint
dependency trees. Remove them when those upstream dependencies adopt a fixed minimatch
range, then rerun both dependency audits and the packaging and lint checks.
The desktop build also overrides the packager’s tar 7 dependency with tar 8.
Remove that override once electron-builder and node-gyp both use patched versions.

Store writes use owner-marked lock directories. Crash recovery preserves live
owners even when a lock is old. Legacy file locks are preserved and time out;
an orphaned lock from an older build needs manual recovery after all older
Shelf and MCP processes have stopped.

```bash
npm install
npm run electron:dev
```

Starts the Vite renderer on `http://127.0.0.1:5173` and opens the Electron shell.

### Local desktop build

```bash
npm run install:desktop
```

Builds Shelf, packages `Shelf.app`, and copies it to `/Applications` (when permissions allow) and
Desktop. Prefer opening **Shelf** from `/Applications` — MCP Connect writes that durable path when
both copies exist. Do not launch the raw Electron binary inside `node_modules`.

First launch of an unsigned *local* build: right-click → **Open** if Gatekeeper blocks it. Released
DMGs are signed and notarized and do not need this.

### MCP server build

```bash
npm run mcp:build
```

Produces a standalone bundle at `dist-mcp/mcp/server.js` with MCP SDK deps included.

### Marketing site

The Next.js site (shelfmcp.com) lives in its own private repo, `shelf-site`, checked out next to this one at
`../shelf-site`. See its README for setup. `npm run site:demo` builds the playable demo from this repo
into `../shelf-site/public/demo`.

<details>
<summary><strong>Scripts</strong></summary>

| Command | Purpose |
|---|---|
| `npm run electron:dev` | Dev app with hot reload |
| `npm run build` | Clean, typecheck shared, compile Electron + MCP + Vite |
| `npm run mcp` | Build and run the MCP server on stdio |
| `npm run typecheck` | TypeScript checks |
| `npm run smoke` | Shell/port readiness smoke test |
| `npm run smoke:quick-open` | Quick Open ranking helpers |
| `npm run smoke:capabilities` | Capability migration, ranking, readiness, and gap persistence |
| `npm run smoke:import` | Smart project-import inspector |
| `npm run smoke:receipts` | Run receipt store |
| `npm run smoke:receipt-export` | Receipt filter + JSON/CSV export |
| `npm run smoke:shelf-url` | `shelf://` URL parser |
| `npm run smoke:adopt` | Adopt/stop a tool launched by another ProcessManager |
| `npm run smoke:library-safety` | Corrupt-library backup and fail-closed recovery |
| `npm run smoke:claude-connect` | One-click Claude Desktop config merge |
| `npm run smoke:cursor-connect` | One-click Cursor MCP config merge |
| `npm run smoke:codex-connect` | One-click Codex `config.toml` upsert |
| `npm run smoke:mcp-path` | Prefer `/Applications` MCP path over Desktop |
| `npm run smoke:electron` | Library + ProcessManager integration smoke |
| `npm run smoke:mcp` | MCP client end-to-end smoke |
| `npm run smoke:all` | Full pre-product smoke gate |

</details>

CI runs a dependency audit, `npm run typecheck`, `npm run build`, `npm run smoke:all`, and the
real-renderer checks (`smoke-compact-ui.cjs`, `smoke-starter-ui.cjs`, `smoke-renderer-ux.cjs`) on macOS for pushes and PRs to
`main`. Release tags run the same gate before signing.

## Status

See the [latest release](https://github.com/ai-ventures-hub/shelf/releases/latest)
and [changelog](changelog.md) for the shipped version. Issues and feedback are welcome.

## License

MIT — see [LICENSE](LICENSE).
