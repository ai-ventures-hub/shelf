'use client'

import Link from 'next/link'
import { Menu } from 'lucide-react'
import { ShelfMark } from '@/components/ShelfMark'

const SECTIONS = [
  ['how', 'How it works'],
  ['agents', 'AI integrations'],
  ['app', 'The app'],
  ['companion', 'Phone'],
  ['faq', 'FAQ'],
] as const

function PageLinks() {
  return (
    <>
      {SECTIONS.map(([id, label]) => <Link key={id} href={`/#${id}`}>{label}</Link>)}
      <Link href="/docs">Guides</Link>
      <a href="https://github.com/ai-ventures-hub/shelf">GitHub</a>
    </>
  )
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link className="header-brand" href="/">
          <ShelfMark className="brand-mark" />
          <span className="brand-name">Shelf</span>
        </Link>
        <nav className="header-nav" aria-label="Page">
          <PageLinks />
          <Link className="btn-primary btn--nav" href="/download">
            Download for Mac
          </Link>
          <button className="menu-toggle" type="button" popoverTarget="page-menu" aria-label="Page menu">
            <Menu size={21} aria-hidden />
          </button>
          <div id="page-menu" popover="auto" onClick={e => e.currentTarget.hidePopover()}>
            <PageLinks />
          </div>
        </nav>
      </div>
    </header>
  )
}
