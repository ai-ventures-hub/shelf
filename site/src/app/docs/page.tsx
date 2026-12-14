import Link from 'next/link'
import { ArrowRight, ChevronRight } from 'lucide-react'
import { ShelfArt } from '@/components/landing/ShelfArt'
import { guidePath, guides, sections } from '@/lib/guides'
import { pageMetadata } from '@/lib/site'
import { GuideIcon } from './GuideIcon'

export const metadata = pageMetadata(
  '/docs',
  'Shelf Guides | Local Projects, MCP Setup & Phone Companion',
  'Get started with Shelf on Mac. Follow setup guides for Claude Code, Claude Desktop, Cursor and Codex, share tools and preview local projects on your phone.',
)

export default function GuideIndex() {
  return (
    <>
      <div className="docs-intro">
        <div>
          <p className="eyebrow">Shelf documentation</p>
          <h1>Get more out of Shelf.</h1>
          <p>Launch your first project, connect your AI apps and pick up where you left off.</p>
          <Link className="btn-primary" href={guidePath('getting-started')}>
            Get started <ArrowRight size={17} aria-hidden />
          </Link>
        </div>
        <div className="docs-orbit" aria-hidden>
          <ShelfArt name="folder" />
          <ShelfArt name="launch" />
          <ShelfArt name="command" />
        </div>
      </div>
      <nav className="docs-index" aria-label="Browse guides">
        {sections.map(section => (
          <section key={section.name} className={'comparison' in section ? 'docs-compare' : undefined}>
            <h2>{section.name}</h2>
            {section.slugs.map(slug => (
              <Link key={slug} prefetch={false} href={guidePath(slug)}>
                <GuideIcon slug={slug} />
                <span>{guides[slug].label}</span>
                <ChevronRight size={16} aria-hidden />
              </Link>
            ))}
          </section>
        ))}
      </nav>
      <p className="docs-help">Still stuck? <a href="mailto:support@shelfmcp.com">Contact Shelf support</a></p>
    </>
  )
}
