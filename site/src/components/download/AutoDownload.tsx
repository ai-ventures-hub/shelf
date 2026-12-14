'use client'

import { useEffect } from 'react'
import { DOWNLOAD_DMG_URL } from '@/lib/download'

/** Kicks off the DMG download shortly after the page renders. */
export function AutoDownload() {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      // Navigating to a binary triggers the download without leaving the page.
      window.location.assign(DOWNLOAD_DMG_URL)
    }, 800)
    return () => window.clearTimeout(timer)
  }, [])

  return null
}
