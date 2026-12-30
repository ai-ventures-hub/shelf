# Shelf — Product Brief

**Positioning:** A personal command center for the tools you build. Organize, launch, monitor, and maintain every local app from one place.

## Problem

AI-assisted builders accumulate many local utilities. Each is used infrequently, lives in a different folder, and requires a forgotten launch ritual (`npm run dev`, venv, Docker Compose, custom shell). Platypus packages individual scripts as `.app` files but does not provide a central library with lifecycle, logs, or documentation.

## Opportunity

Sit between productivity launchers (Raycast/Alfred), script wrappers (Platypus), and developer project dashboards (DevHub, Localhost Hub): a calm, App Store–like home screen for *your* tools with truthful process status.

## Personas

1. AI-assisted builder
2. Indie developer / consultant
3. Automation specialist
4. Designer-developer hybrid

## Shelf Community (current focus)

Free, local-first, no account required:

- Tool library with launch, stop, restart, status, and logs
- First-run empty Library (Add tool + Connect agents)
- Open URL, folder, editor, and Terminal
- MCP tools for agent registration and lifecycle control
- Search, filters, tags, collections, list/grid view
- Quick Open (`⌘K`) for tools, collections, and actions
- Smart project import (scripts, port, tags, DESIGN.md suggestions)
- Add/Edit form: essentials + Advanced (icons, env, tags, notes)
- Lucide tool icons with customizable background / glyph colors
- Run receipts / launch history (local, capped)
- Menu bar tray, global show/hide shortcut, OS `shelf://` URL scheme
- One-click Connect Claude Desktop, Claude Code, Cursor, and Codex (compact MCP Connections UI; Advanced for paths/tools)
- MCP path prefers `/Applications/Shelf.app` over Desktop when both exist
- Run receipt filters + JSON/CSV export; Quick Open recent-run actions
- Menu bar Running submenu (open / URL / stop) and `shelf://` deep-link docs
- System, light, and dark appearance
- Detect a project-local `DESIGN.md` and expose it to the current agent (`shelf_get_design_md`, `shelf://tools/{id}/design-md`)
- Capability Intelligence (0.4.0): task capabilities, declared agent access, readiness, `shelf_find_capability`, Capability Gaps inbox
- Design Engine (1.0.0): design profiles (DTCG tokens + direction + assets) with live-preview editor, collection binding, brand briefs over MCP, and agent-extracted draft profiles (`shelf_upsert_design_profile`, user-owned wins)

## Soft-launch readiness (Community)

**Done enough for soft launch:** library + lifecycle, MCP (Claude/Cursor/Codex), tray/`shelf://`, receipts, smoke gate, MIT license, CI typecheck+smoke.

**Before public soft launch:**

1. ~~Initialize git + GitHub remote; tag releases (`v0.4.0`)~~ — done (`v0.4.0` / `c6dad98`)
2. ~~Landing page + brand domain~~ — waitlist site in the separate `shelf-site` repo (formerly `site/` here) on Vercel **shelf-site**; live at **https://shelfmcp.com**. Phase 2+ should incorporate Capability Intelligence (see [`LANDING.md`](LANDING.md)).
3. ~~Prefer MCP path `/Applications/Shelf.app/...` over Desktop~~ (**0.3.15**)
4. ~~Code size follow-ups~~ (**0.3.19**)
5. Invite wave — see [`INVITE.md`](INVITE.md) (Gatekeeper, Connect, example prompts). Optional private GitHub Release notes for `v0.4.0`. Prefer small private invites over a public blast until Connect + discovery are proven with strangers.
6. ~~Signed/notarized macOS build + auto-update~~ — done (`release.yml` signs, notarizes, and publishes; electron-updater installs)

## Shelf Profiles (future add-on)

Separately licensed commercial add-on — **not** required for Community use. Planned value:

- Central reusable Design Profiles, inheritance, versioning
- Assign profiles by tool/tag/collection
- Compile tokens, drift checks, agent receipts

Do not weaken or paywall Community capabilities to sell Profiles.

**Community/commercial split decided 2026-08-09** — the Design Engine core
(profiles, tokens, brand briefs, agent read path, collection binding) is
free Community in v1.0; Profiles keeps the agency tier (inheritance,
versioning, drift checks, compiled outputs). See
[`DESIGN-ENGINE.md`](DESIGN-ENGINE.md).

## Community Phase — Capability Intelligence (v0.4.x)

Free, local-first evolution from launcher to capability catalog:

- Task-oriented capabilities and declared CLI, MCP, or HTTP API access on each tool
- Deterministic, explainable agent discovery through `shelf_find_capability`
- Honest readiness: ready, needs setup, manual only, or unavailable
- Dedicated Capability Gaps inbox for unmet agent needs, recurrence, planning, and related tools
- Local schema-v3 migration with a v2 backup; gaps remain separate in `capability-gaps.json`
- No embeddings, hosted inference, accounts, child-MCP proxy, automatic installation, or tool invocation

**Approval gate:** existing libraries migrate without loss; connected agents can find a suitable
tool or record one deduplicated gap; all results explain the match and distinguish declared agent
access from GUI-only use.

Only after real usage demonstrates demand should Shelf consider curated one-click activation for
selected MCP tools. ~~A universal child-MCP gateway remains out of scope.~~

**Reversed 2026-11-26 (2.6).** Real usage did show the demand: most launches in the library were
started by agents, and nine of 24 tools could be launched by agents but not operated. Shelf now has
a gateway: an agent uses a tool's own MCP server or local HTTP API through Shelf, which starts the
tool on demand, checks that declared interfaces answer, and stops tools it started for an agent
when idle. Limits that stay: only interfaces on this Mac, never a tool's CLI, and the user owns the
switches (one global, one per tool; agents cannot set either).

## Roadmap

- **v0.9 — Gap → Build loop** (shipped 2026-08-10): agent briefs from
  capability gaps, resolve suggestions (never auto-resolve), agent
  `planned` status. See [`PLAN-0.9.md`](PLAN-0.9.md).
- **v1.0 — Design Engine** (shipped 2026-08-12): Shelf as the local source
  of truth for brand/design context; "build this using my branding" over
  MCP, GUI editor with live preview, and agent-extracted draft profiles.
  See [`DESIGN-ENGINE.md`](DESIGN-ENGINE.md).
- **v1.1 — Project roots** (shipped 2026-08-13): deterministic token
  extraction from a project's CSS variables / Tailwind config, the
  new-profile wizard (blank vs project-seeded), imported fonts in the
  live preview, `shelf_get_collection` stack context, launch-health
  chips on library cards, and agent write-path hardening.
- **v1.3 — `shelf_upsert_collection`** (released 2026-08-23, `v1.3.0`,
  with name look-alike hardening across all three stores):
  "create a collection named X and build these N tools into it" works
  end-to-end over MCP. Ownership mirrors design profiles (agents draft,
  you decide): agent-created collections carry `origin: 'agent'` and stay
  agent-editable until any GUI edit adopts them, after which agents are
  refused by id AND by name. Agents never bind or unbind a design
  profile. **Deviation from the original spec:** members may be any
  existing tool, not only agent-registered ones. `Tool` carries no
  creation provenance, so the original rule would have made every tool
  already in a user's library un-addable on day one; a collection is a
  named list that grants an agent nothing it lacks via
  `shelf_list_tools` / `shelf_launch_tool`, and the draft is visible and
  deletable. Approved by Carlos 2026-08-23.
- **v1.2 — Tool Sharing, stage 1: portable tools** (released 2026-08-23,
  `v1.2.0`; `v1.2.1` adds private-repo clones via `gh` and guided auth
  failures): `shelf.json` manifest (env names only, values
  stripped structurally), **Share** + `shelf://add` link + Export bundle,
  Add-from-URL/bundle with one consent sheet into the existing
  register/bootstrap pipeline, provenance + explicit "Check for
  updates", `shelf_export_tool` over MCP. Agent-driven receive
  deliberately not built. See [`SHARING.md`](SHARING.md).
- **v1.4 — Tool Sharing, stage 2: Team Tools catalog** (released
  2026-08-26, `v1.4.0`): a team is a catalog repo (`catalog.json`), never
  a Shelf-operated service, so "No cloud. No account." holds — access is
  git access. Team Tools pane, subscribe by URL, Install through the
  existing consent sheet, and "Share with team" appending your entry and
  pushing it. Entries are POINTERS ONLY (name, description, capabilities,
  repo); launch command, setup, and env keys still come from the tool's
  own `shelf.json` at install time, so a catalog can never change what a
  tool runs. Publish edits the team's file in place rather than rewriting
  it from Shelf's normalized view, and refuses free text that looks like a
  credential. Agent-driven install stays unbuilt for the same reason
  `shelf_add_shared_tool` was in 1.2; a read-only `shelf_list_team_tools`
  is deferred. (Was earmarked v1.3; collections took that number first.)
- **v1.5–2.1 — Stabilize, simplify, improve, project context** (released
  2026-09-11 to 2026-09-23): shared per-tool leases and run logs across the
  desktop and MCP hosts, library quarantine and import/update recovery,
  project memory and reviewable agent handoffs, ordered verification
  workflows, the 2.0 desktop polish (tool sections, grouped Settings,
  sidebar updates, Compact view), the Activity page, ordered collection
  stacks, and agent registration drafts. See `docs/phase*.md`,
  `docs/project-verification.md`, and `docs/desktop-polish-2.0.md`.
- **v2.2 — Start a new tool** (released 2026-09-28, `v2.2.0`): Shelf creates
  tools, not only keeps them. Describe the idea; Shelf writes a small
  project that already runs (zero-dependency Node server on a loopback
  port no other tool claims), the chosen design profile as DESIGN.md and
  CSS variables, and an AGENTS.md build brief with the Shelf tool
  contract, registers it, and opens Claude Code or Codex in the folder.
  Creation is a user action in the desktop app, so the tool is saved
  directly; agents asking to register new folders still go through
  drafts. Capability gaps offer Start a new tool as their primary action,
  which closes the gap → build loop.

## v2.4 — Companion (released 2026-10-28, `v2.4.0`)

Remote control and preview from a phone over the user's own network
(Tailscale recommended, or one LAN interface), with no Shelf-operated
relay or account: a paired HTTPS server in the main process, QR pairing
with hashed device tokens, a Home Screen web app (tools with real icons,
list or grid, start/stop/restart, favorites, search), and opt-in per-tool
preview through a proxy on its own port with a per-device grant. The
desktop's IPC handlers moved into domain modules behind one typed channel
map first. See [`COMPANION.md`](COMPANION.md).

## Later Community enhancements

1. Merge the inbox surfaces (Activity, Waiting, Capability gaps) into one
   "Needs you" view, and trim the Simple-mode sidebar (renderer audit,
   2026-09-28).
2. ~~Split `electron/main.ts` IPC handlers by domain with one typed channel
   map shared by preload and main (architecture audit, 2026-09-28).~~ Done
   2026-10-28 (2.3.1): `electron/ipc/*` modules, `shared/ipc-channels.ts`,
   typed `handle()` / `invoke()` on both sides. Prerequisite for the
   Companion server in [`COMPANION.md`](COMPANION.md).

## Distribution & privacy

- Signed + notarized DMG (Apple Silicon) from public GitHub Releases; shelfmcp.com/download links `releases/latest`.
- First launch shows a one-time, fully skippable survey (optional name/email + four questions). **Skip survey** opens the library without submitting any responses. **Skip contact** clears the name and email before continuing. Completing the survey sends the chosen answers, optional contact info, app version, platform and submission time to shelfmcp.com/api/onboarding. If delivery fails offline, Shelf retries on the next launch. No account is required. Server-side, the endpoint keeps a hash of the submitting IP for up to 7 days purely for rate limiting; it is stored separately and never joined to the survey answers.

## Security posture

User-authored commands only; no root; secrets masked in logs; folder pickers over blanket Full Disk Access; not App Store sandboxed (arbitrary child processes).
