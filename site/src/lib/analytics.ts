import { SITE_URL } from './site'

// Public measurement ID for the Shelf website web stream.
export const MEASUREMENT_ID = 'G-8M9848RFFZ'
const disableKey = `ga-disable-${MEASUREMENT_ID}`

type Action =
  | 'mac_download_click' | 'manual_download' | 'mac_link_copied'
  | 'demo_open' | 'demo_launch' | 'github_click' | 'integration_interest'
  | 'video_start' | 'video_complete'

declare global {
  interface Window {
    dataLayer?: unknown[]
    [disableKey]?: boolean
  }
}

let enabled = false
let configured = false
let lastPage: string | undefined

// gtag consumes the arguments object for each command, even before its script loads.
const gtag: (...args: unknown[]) => void = function () {
  window.dataLayer ??= []
  // eslint-disable-next-line prefer-rest-params -- gtag expects an Arguments object.
  window.dataLayer.push(arguments)
}

export function allowAnalytics(allow: boolean) {
  if (window.location.origin !== SITE_URL) return
  if (enabled && allow) return
  enabled = allow
  window[disableKey] = !allow
  if (!allow) {
    lastPage = undefined
    if (configured) gtag('consent', 'update', { analytics_storage: 'denied' })
    for (const name of ['_ga', '_ga_' + MEASUREMENT_ID.slice(2)]) {
      // Delete both host-only and domain-scoped variants, including older visits.
      const expired = `${name}=; Max-Age=0; Path=/; Secure; SameSite=Lax`
      document.cookie = expired
      document.cookie = `${expired}; Domain=${location.hostname}`
    }
    return
  }
  if (configured) {
    gtag('consent', 'update', { analytics_storage: 'granted' })
    return
  }
  gtag('consent', 'default', {
    ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    analytics_storage: 'granted',
  })
  gtag('js', new Date())
}

export function trackPage(path: string) {
  if (!enabled || path === lastPage) return
  lastPage = path
  // Only campaign fields are relevant to attribution. Drop other query strings and hashes.
  const url = new URL(path, SITE_URL)
  const query = new URLSearchParams(window.location.search)
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
    const value = query.get(key)
    if (value) url.searchParams.set(key, value)
  }
  gtag('set', { page_location: url.href, page_title: document.title })
  // The initial config sends the first view. Only client-side navigations
  // need an explicit event (history-based enhanced measurement is off).
  if (configured) {
    gtag('event', 'page_view')
    return
  }
  configured = true
  gtag('config', MEASUREMENT_ID, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_domain: location.hostname,
  })
}

export function track(action: Action, params?: Record<string, string>) {
  if (enabled) gtag('event', action, params ?? {})
}
