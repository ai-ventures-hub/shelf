import type { Illustration } from '@/components/landing/ShelfArt'

/**
 * Static narrative-section data for the landing beats.
 * Server-only: imported by server components exclusively, so none of this
 * rides into the client bundle (interactive mocks have their own module,
 * landing-demos.ts).
 */

/** #share — the Tool Sharing proof points (1.2). */
export const SHARE_POINTS = [
  {
    title: 'Secrets never travel',
    body: 'Key names only. Values stay on your Mac.',
  },
  {
    title: 'One consent sheet',
    body: 'The command is on the sheet. Nothing runs before you approve.',
  },
  {
    title: 'Git carries it',
    body: 'A link to the repo you already use. No Shelf account.',
  },
  {
    title: 'Updates you approve',
    body: 'You see the diff. Shelf never pulls it for you.',
  },
] as const satisfies readonly { title: string; body: string }[]

/** #share — rows of the static consent-sheet mock (label + value + kind). */
export const SHARE_SHEET_ROWS = [
  { label: 'Source', value: 'github.com/your-team/image-prepper', kind: 'path' },
  { label: 'Folder', value: '~/Shelf Tools/Image Prepper', kind: 'path' },
  { label: 'Will run first', value: 'npm install', kind: 'cmd' },
  { label: 'Launch', value: 'npm run dev', kind: 'cmd' },
  { label: 'OPENAI_API_KEY', value: 'you fill this in, stays on your Mac', kind: 'env' },
] as const satisfies readonly {
  label: string
  value: string
  kind: 'path' | 'cmd' | 'env'
}[]

/** #collections — member rows of the static collection-page mock. */
export const COLLECTION_ROWS = [
  { letter: 'S', name: 'Script Room', line: ':5174 · npm run dev' },
  { letter: 'V', name: 'Voice Bench', line: ':8000 · uvicorn app:app' },
  { letter: 'R', name: 'Render Queue', line: 'one-shot · node render.js' },
] as const satisfies readonly { letter: string; name: string; line: string }[]

/**
 * #share — the Team Tools band (1.4). Stage 2 of sharing: rows of a team
 * catalog as the pane renders them. `state` drives the right-hand chip, and
 * the claim under the rows (a pointer, never a command or a key) is the whole
 * reason a catalog is safe to subscribe to.
 */
export const TEAM_ROWS = [
  {
    name: 'Image Prepper',
    detail: 'batch-optimize images',
    state: 'Install',
    tone: 'action',
  },
  {
    name: 'Doc Converter',
    detail: 'convert documents',
    state: 'On your shelf',
    tone: 'quiet',
  },
  {
    name: 'Render Queue',
    detail: 'render video jobs',
    state: 'Install',
    tone: 'action',
  },
] as const satisfies readonly {
  name: string
  detail: string
  state: string
  tone: 'action' | 'quiet'
}[]

/** #companion — what a paired phone can do. */
export const COMPANION_POINTS = [
  {
    art: 'pair',
    title: 'Pair your phone',
    body: 'Scan the code in Settings over Wi-Fi or Tailscale.',
  },
  {
    art: 'monitor',
    title: 'Watch live logs',
    body: 'Start or stop a stack and filter its logs for errors.',
  },
  {
    art: 'approve',
    title: 'Review requests',
    body: 'Accept or reject a tool an agent wants to add.',
  },
  {
    art: 'preview',
    title: 'Preview changes',
    body: 'Open a running tool and see updates as you edit.',
  },
] as const satisfies readonly { art: Illustration; title: string; body: string }[]

/** #dev — the native-craft cards under the mode toggle. */
export const CRAFT_CARDS = [
  {
    kicker: '⌘K',
    title: 'Quick Open and the menu bar',
    body: 'Jump to any tool, launch it, or stop everything. ⌘⇧Space brings Shelf up from anywhere.',
  },
  {
    kicker: 'JSON',
    title: 'Plain files on your disk',
    body: 'Your library lives in ~/Library/Application Support/Shelf. Readable, versionable, yours.',
  },
  {
    kicker: 'Signed',
    title: 'A real Mac app',
    body: 'Signed and notarized. Updates itself from GitHub Releases. The source is MIT.',
  },
] as const satisfies readonly { kicker: string; title: string; body: string }[]
