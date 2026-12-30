/** Per-icon modules ship without types; the demo's short icon map imports them directly. */
declare module 'lucide-react/dist/esm/icons/*.mjs' {
  import type { LucideIcon } from 'lucide-react'
  const icon: LucideIcon
  export default icon
}
