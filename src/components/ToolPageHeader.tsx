import { ChevronLeft, Star } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { toolSections } from '../../shared/ui-navigation'
import { useLibrary } from '../hooks/useLibrary'
import type { Tool } from '../types'
import { StatusPill } from './StatusPill'
import { ToolIcon } from './ToolIcon'

export function ToolPageHeader({ tool, description, runId, children }: {
  tool: Tool
  description?: string
  runId?: string
  children?: ReactNode
}) {
  const { pathname } = useLocation()
  const { states } = useLibrary()
  const state = states[tool.id]
  return <>
    <Link to="/" className="tool-breadcrumb"><ChevronLeft size={14} aria-hidden /> Library</Link>
    <header className="page-header tool-page-header">
      <div className="tool-identity">
        <ToolIcon name={tool.name} iconPath={tool.iconPath} iconLucide={tool.iconLucide}
          iconColor={tool.iconColor} iconBackground={tool.iconBackground} />
        <div className="page-header-copy">
          <div className="tool-heading">
            <h1 className="page-title">{tool.name}</h1>
            {tool.favorite && <Star className="row-favorite" size={16} fill="currentColor" aria-label="Favorite" />}
            <span role="status"><StatusPill status={state?.status ?? 'stopped'} message={state?.message} /></span>
          </div>
          {description && <p className="page-lede">{description}</p>}
        </div>
      </div>
      {children && <div className="action-row tool-header-actions">{children}</div>}
    </header>
    <nav className="section-nav tool-sections" aria-label="Tool sections">
      {toolSections(tool.id, runId).map((item) => (
        <Link key={item.path} to={item.to} aria-current={pathname === item.path ? 'page' : undefined}>
          {item.label}
        </Link>
      ))}
    </nav>
  </>
}
