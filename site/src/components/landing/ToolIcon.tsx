import { Clapperboard, FileText, ImageIcon, PanelsTopLeft, Server } from 'lucide-react'

const TOOLS = {
  portfolio: PanelsTopLeft,
  photos: ImageIcon,
  docs: FileText,
  render: Clapperboard,
  server: Server,
}

export type ToolIconName = keyof typeof TOOLS

/** Match the app's tool tiles across the library and phone previews. */
export function ToolIcon({ name }: { name: ToolIconName }) {
  const Icon = TOOLS[name]
  return (
    <span className="lt tool-icon" data-icon={name} aria-hidden="true">
      <Icon size={18} />
    </span>
  )
}
