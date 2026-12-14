'use client'

import { track } from '@/lib/analytics'
import Link from 'next/link'
import { Check, Copy, Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MAC_LINK } from '@/lib/download'

export function MacDownload() {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle')

  useEffect(() => {
    if (status !== 'copied') return
    const timer = window.setTimeout(() => setStatus('idle'), 3000)
    return () => window.clearTimeout(timer)
  }, [status])

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(MAC_LINK)
      track('mac_link_copied')
      setStatus('copied')
    } catch {
      setStatus('manual')
    }
  }

  const Icon = status === 'copied' ? Check : Copy
  return (
    <>
      <Link className="btn-primary mac-download" href="/download">
        <Download size={18} aria-hidden /> Download for Mac
      </Link>
      <div className="mac-copy">
        <button type="button" className="btn-primary" onClick={copyLink} aria-live="polite">
          <Icon size={18} aria-hidden />
          {status === 'copied' ? 'Link copied' : 'Copy Mac download link'}
        </button>
        {status === 'manual' && (
          <input aria-label="Mac download link" readOnly value={MAC_LINK} onFocus={e => e.target.select()} />
        )}
      </div>
    </>
  )
}
