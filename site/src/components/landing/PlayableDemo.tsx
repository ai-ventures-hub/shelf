'use client'

import { track } from '@/lib/analytics'
import Image from 'next/image'
import { AudioLines, Play, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

/** Hints keyed by what the demo just reported (demo/bridge.ts → tellHost). */
const HINTS: Record<string, string> = {
  idle: 'Try launching Audio Transcriber. This demo uses sample projects.',
  launched: 'Running. On your Mac, Shelf checks that the port responds.',
  'launch-failed': 'Port conflict. Open Needs you in the sidebar, then choose Launch on a free port.',
  stopped: 'Tool stopped. Launch it again whenever you like.',
  accepted: 'Accepted. An agent drafted that tool. It joined the library only when you said so.',
  rejected: 'Rejected. The draft is gone and nothing was installed.',
  'open-url': 'On your Mac, that opens the running tool in your browser.',
  'open-path': 'On your Mac, that opens the project folder.',
}

function CompactDemo() {
  const [running, setRunning] = useState(false)
  const Action = running ? Square : Play

  return (
    <div className="compact-demo">
      <div className="compact-head">
        <AudioLines size={22} aria-hidden /> Audio Transcriber
        <span aria-live="polite" className="pill" data-tone={running ? 'success' : 'neutral'}>
          {running ? 'Running' : 'Stopped'}
        </span>
      </div>
      <p>{running ? 'Demo running on port 4101' : 'Transcribe audio locally on your Mac.'}</p>
      <button type="button" className="btn-ghost" onClick={() => {
        if (!running) track('demo_launch', { demo_mode: 'compact' })
        setRunning(!running)
      }}>
        <Action size={15} aria-hidden />
        {running ? 'Stop tool' : 'Launch tool'}
      </button>
    </div>
  )
}

const MIN_WIDTH = 900

/**
 * The hero's playable Shelf: the real renderer, built from the app's own
 * source into /demo (npm run site:demo) and framed here. Static-first — the
 * library screenshot renders on the server and stays put until the frame
 * reports its sample library is ready. Narrow screens use CompactDemo. The
 * frame loads only once the window is on screen.
 */
export function PlayableDemo() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [wanted, setWanted] = useState(false)
  const [ready, setReady] = useState(false)
  const [hint, setHint] = useState('idle')
  const [run, setRun] = useState(0)

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const wide = window.matchMedia(`(min-width: ${MIN_WIDTH}px)`)
    let seen = false
    const apply = () => {
      setWanted(seen && wide.matches)
      if (!wide.matches) {
        setReady(false)
        setHint('idle')
      }
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          seen = true
          io.disconnect()
          apply()
        }
      },
      { rootMargin: '200px' },
    )
    io.observe(wrap)
    wide.addEventListener('change', apply)
    return () => {
      io.disconnect()
      wide.removeEventListener('change', apply)
    }
  }, [])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return
      if (event.source !== frameRef.current?.contentWindow) return
      const data = event.data as { source?: string; event?: string } | null
      if (data?.source !== 'shelf-demo' || !data.event) return
      if (data.event === 'launched') track('demo_launch', { demo_mode: 'desktop' })
      if (data.event === 'ready') setReady(true)
      if (Object.hasOwn(HINTS, data.event)) setHint(data.event)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const live = wanted && ready

  return (
    <div className="demo" ref={wrapRef} data-live={live ? 'true' : 'false'}>
      <div className="mock-window mock-window--app demo-window">
        <div className="showcase-titlebar">
          <span className="traffic" aria-hidden>
            <span />
            <span />
            <span />
          </span>
          <span className="showcase-titlebar-label">Shelf</span>
          <span className="demo-badge">{live ? 'Interactive demo' : 'Sample project'}</span>
        </div>
        <CompactDemo />
        <div className="demo-stage">
          <Image
            className="demo-poster"
            src="/app-library.png"
            alt="The Shelf library: eight local tools as cards, three of them running, with collections in the sidebar."
            width={1824}
            height={914}
            sizes="(max-width: 1228px) 100vw, 1180px"
            loading="lazy"
          />
          {wanted && (
            <iframe
              key={run}
              ref={frameRef}
              className="demo-frame"
              src="/demo/index.html"
              title="Shelf, running on demo data. Launch, stop and fix tools."
              hidden={!live}
            />
          )}
        </div>
      </div>
      {live && (
        <p className="demo-hint" aria-live="polite">
          <span>{HINTS[hint]}</span>
          <button
            type="button"
            className="demo-reset"
            onClick={() => {
              setReady(false)
              setHint('idle')
              setRun((n) => n + 1)
            }}
          >
            Start over
          </button>
        </p>
      )}
    </div>
  )
}
