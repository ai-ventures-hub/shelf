/**
 * The demo's icon set. The app loads Lucide icons on demand from a map of
 * every icon (1,700 separate files once built); the demo build swaps that
 * map for this short one (see vite.demo.config.ts) so the committed bundle
 * stays small. A tool whose icon is not listed falls back to its initial.
 */
const icons = {
  'audio-lines': () => import('lucide-react/dist/esm/icons/audio-lines.mjs'),
  'palette': () => import('lucide-react/dist/esm/icons/palette.mjs'),
  'file-text': () => import('lucide-react/dist/esm/icons/file-text.mjs'),
  'image': () => import('lucide-react/dist/esm/icons/image.mjs'),
  'receipt': () => import('lucide-react/dist/esm/icons/receipt.mjs'),
  'panels-top-left': () => import('lucide-react/dist/esm/icons/panels-top-left.mjs'),
  'clapperboard': () => import('lucide-react/dist/esm/icons/clapperboard.mjs'),
  'list-checks': () => import('lucide-react/dist/esm/icons/list-checks.mjs'),
  'scan-line': () => import('lucide-react/dist/esm/icons/scan-line.mjs'),
  'box': () => import('lucide-react/dist/esm/icons/box.mjs'),
  'terminal': () => import('lucide-react/dist/esm/icons/terminal.mjs'),
  'globe': () => import('lucide-react/dist/esm/icons/globe.mjs'),
  'code': () => import('lucide-react/dist/esm/icons/code.mjs'),
  'database': () => import('lucide-react/dist/esm/icons/database.mjs'),
  'rocket': () => import('lucide-react/dist/esm/icons/rocket.mjs'),
  'sparkles': () => import('lucide-react/dist/esm/icons/sparkles.mjs'),
  'wrench': () => import('lucide-react/dist/esm/icons/wrench.mjs'),
  'folder': () => import('lucide-react/dist/esm/icons/folder.mjs'),
  'music': () => import('lucide-react/dist/esm/icons/music.mjs'),
  'video': () => import('lucide-react/dist/esm/icons/video.mjs'),
}

export default icons
