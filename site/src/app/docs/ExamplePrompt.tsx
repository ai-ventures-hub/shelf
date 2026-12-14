'use client'

import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'

export function ExamplePrompt({ text }: { text: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle')

  useEffect(() => {
    if (status === 'idle') return
    const timer = window.setTimeout(() => setStatus('idle'), 3500)
    return () => window.clearTimeout(timer)
  }, [status])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('copied')
    } catch {
      setStatus('manual')
    }
  }

  return (
    <figure className="guide-prompt">
      <figcaption>
        Example prompt
        <button type="button" onClick={copy} aria-live="polite">
          {status === 'copied' ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
          {status === 'copied' ? 'Copied' : 'Copy prompt'}
        </button>
      </figcaption>
      <blockquote>{text}</blockquote>
      {status === 'manual' && <p role="status">Select the prompt above and copy it manually.</p>}
    </figure>
  )
}
