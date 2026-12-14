'use client'

import Script from 'next/script'
import { usePathname } from 'next/navigation'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { allowAnalytics, MEASUREMENT_ID, track, trackPage } from '@/lib/analytics'
import { DOWNLOAD_DMG_URL, DOWNLOAD_ZIP_URL } from '@/lib/download'
import { MCP_CLIENTS } from '@/lib/landing-demos'
import { REPOSITORY, SITE_URL } from '@/lib/site'

const preference = 'shelf-website-analytics'

function onLinkClick(event: MouseEvent) {
  const link = event.target instanceof Element ? event.target.closest('a') : null
  if (!link) return
  if (link.href === DOWNLOAD_DMG_URL || link.href === DOWNLOAD_ZIP_URL) {
    track('manual_download', { file_type: link.href === DOWNLOAD_DMG_URL ? 'dmg' : 'zip' })
  } else if (link.href === REPOSITORY || link.href.startsWith(REPOSITORY + '/')) {
    track('github_click')
  } else if (link.origin === SITE_URL) {
    if (link.pathname === '/download' && location.pathname !== '/download') track('mac_download_click')
    if (link.hash === '#demo') track('demo_open')
    const client = MCP_CLIENTS.find(item => link.pathname === '/docs/' + item.id)
    if (client) track('integration_interest', { source: 'guide', client_name: client.name })
    if (link.hash === '#agents') track('integration_interest', { source: 'navigation' })
  }
}

type Choice = 'allow' | 'decline'
let temporaryChoice: Choice | undefined

function getChoice() {
  if (location.origin !== SITE_URL) return null
  if (temporaryChoice) return temporaryChoice
  try {
    const value = localStorage.getItem(preference)
    if (value === 'allow' || value === 'decline') return value
  } catch { /* Use the current tab when browser storage is blocked. */ }
  return 'ask'
}

function subscribe(notify: () => void) {
  window.addEventListener('storage', notify)
  window.addEventListener(preference, notify)
  return () => {
    window.removeEventListener('storage', notify)
    window.removeEventListener(preference, notify)
  }
}

export function AnalyticsSettings() {
  const path = usePathname()
  const choice = useSyncExternalStore(subscribe, getChoice, () => null)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    if (!choice) return
    allowAnalytics(choice === 'allow')
    if (choice !== 'allow') return
    trackPage(path)
    document.addEventListener('click', onLinkClick)
    return () => document.removeEventListener('click', onLinkClick)
  }, [choice, path])

  function choose(value: Choice) {
    try {
      localStorage.setItem(preference, value)
    } catch {
      temporaryChoice = value
    }
    window.dispatchEvent(new Event(preference))
    setEditing(false)
  }

  if (!choice) return null
  return (
    <>
      {choice === 'allow' && (
        <Script src={`https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`} />
      )}
      <button type="button" className="analytics-settings" aria-expanded={editing || choice === 'ask'}
        onClick={() => setEditing(!editing)}>
        Cookie settings
      </button>{' · '}
      {(choice === 'ask' || editing) && (
        <aside className="analytics-choice" aria-label="Website analytics">
          <div>
            <strong>Optional analytics cookies</strong>
            <p>May we use <a href="https://policies.google.com/technologies/partner-sites" target="_blank"
              rel="noopener noreferrer">Google Analytics</a> to measure visits, demo use and download clicks?
              You can change this choice in the footer.</p>
          </div>
          <div className="analytics-actions">
            <button className="btn-ghost" type="button" onClick={() => choose('decline')}>Decline</button>
            <button className="btn-ghost" type="button" onClick={() => choose('allow')}>Allow</button>
          </div>
        </aside>
      )}
    </>
  )
}
