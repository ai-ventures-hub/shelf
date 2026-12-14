import type { Illustration } from '@/components/landing/ShelfArt'
import type { McpClientId } from './landing-demos'

export const sections = [
  { name: 'Using Shelf', slugs: ['getting-started', 'local-projects', 'launch-stacks', 'phone-companion'] },
  { name: 'AI integrations', slugs: ['claude-code', 'claude-desktop', 'cursor', 'codex'] },
  { name: 'Working together', slugs: ['project-memory', 'sharing-tools', 'agencies', 'ai-builders'] },
  { name: 'Compare workflows', slugs: ['shelf-vs-terminal', 'shelf-vs-raycast', 'shelf-vs-vscode-tasks'], comparison: true },
] as const

export type Slug = (typeof sections)[number]['slugs'][number]
export const slugs: Slug[] = sections.flatMap<Slug>(section => section.slugs)
export const guidePath = (slug: Slug) => `/docs/${slug}`

type Step = [heading: string, detail: string]

type Guide = {
  label: string
  title: string
  description: string
  intro: string
  art: Illustration
  steps: Step[]
  comparison?: {
    other: string
    source: string
    rows: [topic: string, alternative: string, shelf: string][]
  }
  prompt?: string
  example: Step
  help: Step
  related: [Slug, Slug]
}

function connection(client: string): Step {
  return [
    `Connect ${client} in Shelf`,
    `The Model Context Protocol (MCP) lets ${client} ask Shelf about your local tools. Open AI Connections in Shelf and choose Connect beside ${client}. If the app is missing, switch to Developer in Settings and open MCP Connections to see every supported client.`,
  ]
}

const test: Step = [
  'Check the connection',
  'Choose Copy test prompt in Shelf and paste it into your AI app. It asks for your tools, their status and their capabilities. Return to Shelf and choose Refresh status. A recent connection confirms the app reached Shelf. An empty list can simply mean you haven’t added a project yet.',
]

const integrations: Record<McpClientId, Guide> = {
  'claude-code': {
    label: 'Claude Code',
    title: 'Connect Claude Code to Shelf with MCP',
    description: 'Set up Shelf in Claude Code on your Mac, test the connection in a new session and find tools across projects without starting a second server.',
    intro: 'Suppose you’re editing a website and need the image optimizer you wrote for another project. Claude Code can look it up in your Shelf library while you stay in the website folder.',
    art: 'mcp',
    steps: [
      connection('Claude Code'),
      ['Start a new Claude Code session', 'Shelf adds its MCP server to your user configuration in ~/.claude.json. The connection applies across projects. Start a fresh session in the folder where you want to work, even if the tool you need lives elsewhere.'],
      test,
      ['Identify the right project', 'Ask Claude to match the capability to a project name and folder before launching anything. If two tools look similar, compare their saved descriptions and pick one.'],
    ],
    prompt: 'Find a tool in my Shelf library that can optimize images. Show its project folder, capabilities and current status. If it’s running, give me the existing URL. Don’t start anything yet.',
    example: ['When a match exists', 'A project called Photo Prepper might already be running in another folder. Reuse its URL. If it’s stopped, ask Claude Code to launch it by name and check readiness before using it.'],
    help: ['Claude Code sees the old setup', 'Check that you connected Claude Code, which has its own entry separate from Claude Desktop. Start a new session after making changes. If you moved Shelf, reconnect it from its current location.'],
    related: ['local-projects', 'ai-builders'],
  },
  'claude-desktop': {
    label: 'Claude Desktop',
    title: 'Use Shelf with Claude Desktop on Mac',
    description: 'Connect Claude Desktop to your local Shelf library using MCP. Find a tool by what it does, check what’s running and open a preview from chat.',
    intro: 'You can ask Claude Desktop what’s on your Mac even when you’ve forgotten the name of a tool. Shelf supplies a list of the projects you added and can report which ones are running.',
    art: 'mcp',
    steps: [
      connection('Claude Desktop'),
      ['Quit Claude completely', 'Shelf updates the desktop app’s claude_desktop_config.json file. Choose Quit from the Claude menu or press ⌘Q. The red window button leaves the app running.'],
      ['Reopen the Mac app', 'Start Claude Desktop again and open a new conversation. Use the desktop app on the Mac where you installed Shelf. A browser chat does not load that Mac’s local configuration.'],
      test,
    ],
    prompt: 'Which of my Shelf tools can convert a document? Describe what each one accepts and tell me which ones are running. Ask me before launching a tool.',
    example: ['From a name to a working URL', 'After choosing a match, ask Claude to launch that tool in Shelf and give you the address when ready. A tool can have a browser interface without exposing an API for Claude to operate. In that case, use the link to finish the work yourself.'],
    help: ['Claude returns a list of suggestions', 'Ask Claude specifically to list your registered Shelf tools. If the response still contains generic app recommendations, check Refresh status in Shelf and confirm you restarted Claude Desktop after connecting it.'],
    related: ['getting-started', 'claude-code'],
  },
  cursor: {
    label: 'Cursor',
    title: 'Connect Cursor to your local dev servers with Shelf',
    description: 'Set up the Shelf MCP server for Cursor on Mac. Reuse an existing local server, check its port and inspect launch logs while working in the editor.',
    intro: 'When you ask Cursor to preview a change, it helps to know whether the app is already running. Shelf can give Cursor the current status and address before it starts another process.',
    art: 'mcp',
    steps: [
      ['Add your workspace to Shelf', 'Drop the folder containing your app’s launch script into Shelf. Review the command and port. Give it a distinctive name, especially if you keep several checkouts of the same repository.'],
      connection('Cursor'),
      ['Reload MCP in Cursor', 'Shelf writes its entry to ~/.cursor/mcp.json. Reload MCP in Cursor settings or restart the editor. Open the workspace for the project you just added.'],
      test,
    ],
    prompt: 'Find the Shelf project matching this workspace. Check its status and port. Reuse its URL if it’s running. If the last launch failed, summarize the relevant log lines before suggesting a fix.',
    example: ['A preview opens the wrong app', 'Compare the folder path that Cursor reports with the folder open in the editor. If the port belongs to another project, leave that project running and use Launch on a free port in Shelf when offered. Open the new address.'],
    help: ['The page opens but your edit is missing', 'Confirm that the server points to the same checkout you edited. A responding port tells you a service is listening. Check the rendered change in the browser before treating it as finished.'],
    related: ['launch-stacks', 'phone-companion'],
  },
  codex: {
    label: 'OpenAI Codex',
    title: 'Connect OpenAI Codex to Shelf with MCP',
    description: 'Connect Codex on Mac to Shelf, confirm the MCP server is available and bring saved project decisions into a new app or CLI session.',
    intro: 'Start a Codex session with the project’s launch settings, recent decisions and known issues. A short saved handoff is particularly useful when yesterday’s work happened in a different agent.',
    art: 'mcp',
    steps: [
      connection('Codex'),
      ['Restart the client you use', 'Shelf adds the mcp_servers.shelf entry to ~/.codex/config.toml. Restart the Codex app or begin a new CLI session. Both use the same user configuration on this Mac.'],
      test,
      ['Give the next session context', 'In Shelf, open your project and select Memory & handoff. Write down one decision and the next task, then choose Save memory. Ask Codex to read that saved context before it edits the project.'],
    ],
    prompt: 'Match this folder to a project on Shelf. Read its saved project memory and summarize the last decision, the next task and any missing context. Wait for my approval before editing.',
    example: ['What to put in memory', 'For a checkout redesign, record that the team chose a single-page form and still needs to test keyboard navigation. Codex can pick up that task without reopening the layout decision. Update the saved note when the work is complete.'],
    help: ['Connected, but the handoff is empty', 'Confirm that you selected the right project and saved the latest draft. Agents can read saved memory. Unsaved edits stay in the Shelf window. If the server itself is missing, start a fresh session and check the Codex row in Shelf.'],
    related: ['project-memory', 'ai-builders'],
  },
}

export const guides: Record<Slug, Guide> = {
  ...integrations,
  'getting-started': {
    label: 'Getting started',
    title: 'Launch your first project with Shelf',
    description: 'Install Shelf on an Apple Silicon Mac, add an existing project folder and check its first launch. Get started without an AI subscription.',
    intro: 'Start with a project you’ve run before. By the end of this guide you’ll be able to stop it, close your terminal and bring it back from the library with one click.',
    art: 'launch',
    steps: [
      ['Install Shelf on your Mac', 'Download the DMG, open it and drag Shelf into Applications. Launch it from Spotlight. You’ll need an Apple Silicon Mac (M1 or later). You can leave AI connections and phone pairing for later.'],
      ['Choose the project folder', 'Drop the folder into the library, or press ⌘N and choose a project folder. For a typical JavaScript app, pick the directory with the package.json that defines the command you normally run.'],
      ['Review what will run', 'Read the proposed command, working folder and port. Compare them with your last successful run. Correct anything that differs, then save the tool. Adding a folder alone doesn’t install packages or start the project.'],
      ['Launch, check and repeat', 'Choose Launch. Review any setup request before you approve it. For a web app, wait for Running and open the displayed URL. Stop it in Shelf, press ⌘K, find it by name and launch it again.'],
    ],
    example: ['Choose a name you’ll remember', 'A folder called dashboard-v2 could become Northwind sales dashboard in your library. Add a description such as “Compare weekly orders by region” so you and a connected agent can find it later.'],
    help: ['No launch command found?', 'Choose the folder where you normally open Terminal. If the project is part of a larger repository, the app may be one or two folders deeper. Check the project README for its exact start command and required runtime.'],
    related: ['local-projects', 'claude-desktop'],
  },
  'local-projects': {
    label: 'Local projects',
    title: 'Manage local dev servers on your Mac',
    description: 'Save project commands and ports in Shelf. Resolve local port conflicts, read launch logs and reopen the right dev server from your Mac.',
    intro: 'Two repositories can use the same start command and still need different working folders, ports and setup steps. Give each server a separate entry so you can tell which one owns the page in your browser.',
    art: 'folder',
    steps: [
      ['Identify the process', 'Add the folder that contains the server you want to run. If one repository contains a frontend and an API with separate commands, add their separate project folders. Name each entry for its role.'],
      ['Compare the command and port', 'Check the script against the project README. If a script sets a fixed port, the number in Shelf needs to match the port the server actually uses. A one-time export script may need no port at all.'],
      ['Check readiness', 'Launch the tool and look at the logs. For a server with a configured port, Shelf checks that it accepts a connection before reporting Running. Open the URL and verify that the page or endpoint you expected responds.'],
      ['Recover from a conflict', 'Open Needs you. When Shelf identifies a port conflict, choose Launch on a free port if the project supports it. Check the resulting URL and update any local client that still points to the old address.'],
    ],
    example: ['Two projects want port 5173', 'Keep the client preview on its current address. Launch the second project on a free port and bookmark its new address only if you intend to reuse it. If the server ignores the port change, inspect its startup settings.'],
    help: ['The process exits immediately', 'Read the first error in the latest run. A missing runtime, missing package or required environment variable can stop the process before it listens. Fix that dependency in the project, then retry in Shelf.'],
    related: ['launch-stacks', 'cursor'],
  },
  'launch-stacks': {
    label: 'Launch stacks',
    title: 'Start a local project stack in order',
    description: 'Group a frontend, API and worker in a Shelf collection. Set the launch order, check dependencies and bring the stack back up on your Mac.',
    intro: 'A frontend may need an API before it can render its first page. A worker may depend on that same API. Use a collection to keep these tools together and choose how they start.',
    art: 'command',
    steps: [
      ['Prove each tool works alone', 'Launch each project separately and inspect its logs. Give long-running services distinct ports. Confirm the frontend uses the address where the API is listening.'],
      ['Create a collection', 'Choose New collection in the sidebar. Name it for the workflow, such as Store preview. In Details and tools, select only the projects you need together.'],
      ['Set the order', 'Open Launch order and enable Start in order. Put the API before its consumers. For unrelated tools that can start independently, leave ordering off. Save the collection.'],
      ['Run the stack', 'Open the collection and choose Start in order or Start stack. Check the member statuses. If a service fails, read its log and get it working by itself before starting its dependents again.'],
    ],
    example: ['A practical dependency check', 'If the API accepts connections before its database is ready, the first page might still show an error. Check one real request, such as loading the product list, before sharing the preview with anyone.'],
    help: ['A member is missing', 'Edit the collection and check Details and tools. The launch order only includes selected members. A project that appears in the main library may still need to be added to this collection.'],
    related: ['local-projects', 'agencies'],
  },
  'phone-companion': {
    label: 'Phone Companion',
    title: 'Preview a local Mac project on your phone',
    description: 'Pair Shelf Companion over Wi-Fi or Tailscale, enable remote preview for one local tool and check a running site from your phone.',
    intro: 'See how a layout feels on a real phone while the project runs on your Mac. Pair the phone once, then decide which individual tools it can preview.',
    art: 'pair',
    steps: [
      ['Pick a reachable network', 'On your Mac, open Settings → Companion. Under Listen on, choose the Wi-Fi address shared with your phone, or Tailscale if both devices use your private network. Turn Companion on and keep the Mac awake.'],
      ['Pair the phone', 'Select Pair a device and scan the one-time code from Shelf on your Mac. Follow Shelf’s certificate instructions and compare the identity shown on both devices. Stop if the details do not match. If the pairing code expires, generate a fresh one.'],
      ['Enable a single preview', 'Open a running web tool in Shelf. Choose Phone preview and enable Allow remote preview from paired phones. Only enable a tool whose content you want on those devices.'],
      ['Open the page on your phone', 'In Companion, find the tool and tap Open preview. Test an actual task, such as opening a menu or filling a form. Preview access lasts eight hours per device. Disable remote preview when you finish.'],
    ],
    example: ['Using an iPhone Home Screen shortcut', 'In Safari, choose Share → Add to Home Screen. The Home Screen copy keeps its own pairing. Open it, generate another code on the Mac and type the new code into the shortcut.'],
    help: ['The Mac is unreachable', 'Verify the Mac is awake and the selected network is still available. Guest Wi-Fi can isolate devices. For access away from home, connect both devices to Tailscale and select that interface on the Mac.'],
    related: ['local-projects', 'cursor'],
  },
  'project-memory': {
    label: 'Project memory',
    title: 'Hand off a project between AI coding agents',
    description: 'Save project decisions in Shelf and prepare an editable handoff for Claude, Cursor or Codex with selected checks and run evidence.',
    intro: 'Give a new session enough information to continue the work without pasting an entire conversation. Shelf keeps the project notes on your Mac and lets you review the exact brief you share.',
    art: 'memory',
    steps: [
      ['Capture the decision', 'Open the tool and select Memory & handoff. Write the purpose, one important decision and the next concrete task. Include the reason behind the decision so a future agent can spot when it no longer applies.'],
      ['Save the current version', 'Choose Save memory. Connected agents can read saved notes through Shelf. Leave credentials and private client records out of these fields. Review any conflicting draft before replacing your work.'],
      ['Choose evidence for this task', 'Under Prepare agent handoff, select only the environment details, design information or recent run evidence the next agent needs. A layout task may need the design brief. A launch failure usually needs the first error.'],
      ['Review the handoff', 'Choose Prepare handoff. Read the preview, remove sensitive paths or output, and use Copy handoff. Editing the preview leaves your saved project memory intact. Paste the brief into the next session.'],
    ],
    prompt: 'Read the saved Shelf memory for this project. Which decision should we preserve, what remains open, and what is the smallest check we can run to confirm the next change?',
    example: ['A useful next step', '“Keep the two-column layout above 900 pixels because the status panel needs room. On smaller screens the menu overlaps the first field. Reproduce it at 390 pixels, then test keyboard focus after closing the menu.”'],
    help: ['The brief contains old decisions', 'A handoff uses the saved version of your notes. Save the latest edits and prepare a new handoff. If a previous session copied a brief, that copy won’t change when you edit the original.'],
    related: ['codex', 'sharing-tools'],
  },
  'sharing-tools': {
    label: 'Tool sharing',
    title: 'Share a local tool with your team using Git',
    description: 'Create a shelf.json manifest, share a Shelf link and help a teammate review commands and supply their own environment values on a second Mac.',
    intro: 'Share how a project starts along with its source code. Shelf writes a small manifest beside the project so a teammate can review the same working setup on their Mac.',
    art: 'approve',
    steps: [
      ['Check your local setup', 'Launch the tool once. Confirm the command, project folder, required environment variable names and port. Check that the Git remote points to the repository your teammate can access.'],
      ['Write the manifest', 'Open the tool’s actions menu and choose Share tool. Shelf writes shelf.json and can copy a shelf://add link for a supported Git remote. Review the manifest and any scripts it calls before sharing.'],
      ['Publish the setup with the code', 'Commit the reviewed shelf.json and push it to the branch your teammate will use. Shelf omits environment values, but check for private values written directly into commands or project files. Share the link through your usual team channel.'],
      ['Review on the receiving Mac', 'Open the link with Shelf installed. Check the repository, setup steps and launch command. Supply the required environment values locally. Approve only the steps you understand, launch the tool and compare the result with the original.'],
    ],
    example: ['What travels with an image processor', 'A teammate can receive the project’s install command, preferred port and the name IMAGE_API_KEY. They still need access to the repository and their own value for the key. Keep the value out of Git and chat.'],
    help: ['A teammate sees an older command', 'Check that the manifest is committed on the branch they opened. Writing a file locally does not update the remote repository. If Shelf produced only a file, check the project’s Git remote before creating another link.'],
    related: ['agencies', 'project-memory'],
  },
  agencies: {
    label: 'For agencies',
    title: 'Organize client projects and brand profiles on Mac',
    description: 'Use Shelf collections, design profiles and project handoffs to manage client websites and repeatable agency workflows across AI tools.',
    intro: 'Imagine switching from a restaurant menu to a retail storefront halfway through the day. Put each client’s preview, supporting tools and design direction together so you can check the right work before you send it out.',
    art: 'library',
    steps: [
      ['Give each client a collection', 'Add the relevant project folders to Shelf. Create a collection for each client and name the tools by role, such as Orchard storefront and Orchard product feed. Keep internal utilities in a separate collection if you use them across clients.'],
      ['Set the design direction', 'Open Design profiles and create a profile. Start from a palette or use Import from project for an existing site. Review the colors and type, add voice guidance and select the client profile in the collection editor.'],
      ['Check the brief before editing', 'Ask your agent to identify the project folder and summarize the selected design profile. Compare it with the approved site. A collection organizes work, but anyone with access to the files may still read other clients’ projects.'],
      ['Leave a handoff for review', 'Start the collection and check the changed page on desktop and phone. In Memory & handoff, note the page, what changed, what you verified and which decisions still need the client’s approval.'],
    ],
    prompt: 'For the Orchard storefront in Shelf, identify its collection and design profile. Summarize the primary color, type and tone of voice. Flag any missing information before making changes.',
    example: ['Friday review routine', 'Open the client collection, start the preview and its feed, then verify one real product on both screens. If the new copy is still awaiting approval, put that in the handoff before anyone opens the publishing tools.'],
    help: ['An agent uses the wrong colors', 'Check which collection contains the project and whether that collection has its own design profile. Without a collection-specific choice, the default profile may apply. Ask the agent to name its source before it continues.'],
    related: ['phone-companion', 'sharing-tools'],
  },
  'ai-builders': {
    label: 'For AI builders',
    title: 'Organize the tools you build with AI',
    description: 'Turn a folder of AI projects into a reusable Mac library. Find an existing tool, start a new one from an idea and save what worked for later.',
    intro: 'Before asking an agent to build another CSV cleaner, see whether the one you made last month already does most of the job. Shelf lets you search by purpose, keep a working launch command and carry decisions into the next session.',
    art: 'needs',
    steps: [
      ['Start with three useful projects', 'Pick tools you’ve actually needed twice. Add their folders to Shelf, give them descriptive names and record what each accepts and produces. Launch each once so you know which versions work.'],
      ['Find the missing capability', 'Ask a connected AI app to search your Shelf library for the job. Compare the existing tool’s inputs and outputs with today’s task. If only one transformation is missing, consider extending that project.'],
      ['Start from an idea when needed', 'Choose Start a new tool. Describe the input, the expected result and one example. Review the folder and port, then select Create tool. Shelf creates a local starter project and a build brief for your coding agent to develop.'],
      ['Check the result and save it', 'Run a small sample through the finished tool. Check the output against your example, then save a short note in Memory & handoff with what worked, remaining limitations and a test to repeat next time.'],
    ],
    prompt: 'Search my Shelf library for a tool that removes duplicate CSV rows by email address. Tell me which capabilities are confirmed, what is missing and whether an existing tool could be extended. Don’t create anything yet.',
    example: ['A test you can run next month', 'Make a sample file with three rows. Give two rows the same email address and different dates. Decide which row should survive, then check that the output has two rows and preserves the expected date. Use fictional contacts for the test.'],
    help: ['Search misses a tool you already built', 'Confirm the correct project folder is registered and give the entry a specific description. “Removes duplicate contacts from a CSV” gives your agent more to match than “Helper 2”.'],
    related: ['claude-code', 'project-memory'],
  },
  'shelf-vs-raycast': {
    label: 'Shelf vs Raycast',
    title: 'Shelf vs Raycast Script Commands on Mac',
    description: 'Choose between a Raycast Script Command and a Shelf project for Mac automation. Compare inputs, output, launch status and a real image workflow.',
    intro: 'A script that resizes one image and exits is a good fit for Raycast. A local image editor that stays open on a port is easier to revisit in Shelf. You can keep both shortcuts.',
    art: 'command',
    comparison: {
      other: 'Raycast Script Commands',
      source: 'https://github.com/raycast/script-commands#readme',
      rows: [
        ['Setup', 'Add metadata to an executable script in a registered directory.', 'Pick a project folder and review its command and port.'],
        ['Input', 'Pass up to three arguments from the launcher.', 'Save a repeatable command. Use the launched app for interactive input.'],
        ['Feedback', 'Choose an output mode such as inline or full output.', 'Open the run log and check whether the configured port is listening.'],
      ],
    },
    steps: [
      ['Try a single file', 'Pick a test image. If you already have a resize script, use a Raycast argument for the file path and have it print where the output went. This keeps a quick action a keystroke away.'],
      ['Try a review session', 'For a browser tool that compares several crops, add its project to Shelf. Confirm the port, launch it and open the preview. Return to the same running tool for the next image.'],
      ['Choose the shortcut by the job', 'Keep the script for repeatable exports. Use the preview when you need to inspect a crop or change the quality. Stop the server from Shelf when the review ends.'],
    ],
    example: ['A shortcut for both', 'If you already use Raycast, a Script Command can run open "shelf://quick-open" on macOS. Choose the project in Shelf and use its saved launch settings. This lets you keep a single shortcut even as your library grows.'],
    help: ['Does this cover Raycast extensions?', 'This comparison covers Script Commands. An extension with its own interface and storage can support a different workflow.'],
    related: ['getting-started', 'local-projects'],
  },
  'shelf-vs-vscode-tasks': {
    label: 'Shelf vs VS Code Tasks',
    title: 'Shelf vs VS Code Tasks for local development',
    description: 'Compare VS Code Tasks and Shelf for starting an API and frontend, sharing build steps and checking whether a local server is ready.',
    intro: 'Keep build steps in VS Code when your team wants the same tasks in every checkout. Use Shelf when the frontend, API and helpers live in different folders and you want to start them together from your Mac.',
    art: 'library',
    comparison: {
      other: 'VS Code Tasks',
      source: 'https://code.visualstudio.com/docs/debugtest/tasks',
      rows: [
        ['Configuration', 'Define shared tasks in .vscode/tasks.json or use detected tasks.', 'Save tools locally and group projects into collections.'],
        ['Order', 'Use dependsOn and dependsOrder to sequence tasks.', 'Arrange tools in Launch order and enable Start in order.'],
        ['Readiness', 'Use a background problem matcher to signal when a watch task is ready.', 'Check for a listening port on a configured server, then inspect the app.'],
      ],
    },
    steps: [
      ['Keep the shared command in the project', 'Suppose your team uses npm run dev for the storefront. Reference that script in the VS Code task and save the same command in Shelf. When the development flags change, edit the script once.'],
      ['Decide how the API signals readiness', 'A server can keep running indefinitely. For a sequential VS Code task, configure a background matcher that recognizes the API’s ready message. In Shelf, save the API’s actual listening port and put the API first in a collection.'],
      ['Start from one place', 'For a debugging session, run the configured task in VS Code. For a design review with the editor closed, launch the collection from Shelf. Stop the first run before trying the second.'],
    ],
    example: ['A useful split for a team', 'Commit the build task with the repository. Keep personal preview tools, such as an image inspector from another project, in a Shelf collection alongside the storefront. Teammates can still use the shared build without installing Shelf.'],
    help: ['The port is open but the app is blank', 'A listening socket can precede a database connection or a completed asset build. Check the logs and load a real page before sharing a preview.'],
    related: ['launch-stacks', 'sharing-tools'],
  },
  'shelf-vs-terminal': {
    label: 'Shelf vs Terminal',
    title: 'Shelf vs Terminal for running npm scripts on Mac',
    description: 'Find the right npm script in Terminal, save it in Shelf and decide which local development commands are worth turning into one-click launches.',
    intro: 'Use Terminal to explore unfamiliar scripts, change flags and answer prompts. Once you keep typing the same command in the same folder, you can save that combination in Shelf and launch it by name.',
    art: 'folder',
    comparison: {
      other: 'Terminal with npm',
      source: 'https://docs.npmjs.com/cli/v11/commands/npm-run/',
      rows: [
        ['Discovery', 'Run npm run to list the package scripts.', 'Inspect suggested launch settings for the folder you select.'],
        ['Input', 'Type flags or respond to interactive prompts.', 'Repeat a reviewed command that can run unattended.'],
        ['Next session', 'Return to the directory and rerun the command.', 'Search by project name with ⌘K and check its status before starting.'],
      ],
    },
    steps: [
      ['Find a repeatable command', 'In a trusted project folder, inspect package.json and run npm run. If the project defines a dev script, try npm run dev. Note the folder and the actual URL printed at startup.'],
      ['Save the working setup', 'Stop the foreground server with Control-C. Add that folder to Shelf. Compare the proposed command and port with your terminal output. Give the tool a name you will recognize a month from now.'],
      ['Reopen the project', 'Launch it from Shelf, open the URL and check the page. If a setup step asks for input, stop the run, complete that step in Terminal and try the saved command again.'],
    ],
    example: ['One repository, two dev scripts', 'In a repository with separate web and API packages, both scripts might be called dev. Save the web and API folders as separate tools. You can use the same npm command for both while keeping their logs and ports distinct.'],
    help: ['A reason to stay in Terminal', 'If every run needs a different input path, an interactive login or a one-time flag, keep that step in your shell. Shelf is most useful for the part you repeat.'],
    related: ['getting-started', 'launch-stacks'],
  },
}
