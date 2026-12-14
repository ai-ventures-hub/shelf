import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { ShelfMark } from '@/components/ShelfMark'
import { COMPANION_POINTS } from '@/lib/landing-content'
import { PhoneMock } from './PhoneMock'
import { ShelfArt } from './ShelfArt'

/**
 * #companion — the phone Companion (2.4–2.5). Copy and four points left, the
 * phone and the desktop pairing sheet right. Fully server-rendered; both
 * mocks are pictures. The claims here are bounded by docs/COMPANION.md:
 * HTTPS to the Mac's own LAN or Tailscale address with a pinned certificate,
 * no relay, no account. Never imply it works off the user's own network
 * without Tailscale, and never say cloud or sync.
 */
export function Companion() {
  return (
    <section id="companion" className="section" aria-labelledby="companion-heading">
      <div className="section-inner companion-grid">
        <div className="companion-copy">
          <p className="eyebrow" data-reveal>
            Shelf on your phone
          </p>
          <h2 id="companion-heading" className="sec-h2" data-reveal>
            Your local tools, in your pocket.
          </h2>
          <p className="sec-lead" data-reveal>
            Control your tools from your phone over a direct connection to your Mac. Preview access lasts eight hours per device.
          </p>
          <ol className="companion-points">
            {COMPANION_POINTS.map((point, i) => (
              <li
                key={point.title}
                data-reveal
                style={{ '--reveal-order': i } as React.CSSProperties}
              >
                <ShelfArt name={point.art} />
                <div>
                  <h3>{point.title}</h3>
                  <p>{point.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link className="setup-link" href="/docs/phone-companion">
            Phone setup guide <ArrowRight size={15} aria-hidden />
          </Link>
        </div>

        <div className="companion-stage" data-reveal>
          <div className="mock-window companion-pair" aria-hidden>
            <div className="share-sheet-head">
              <span className="traffic traffic--sm">
                <span />
                <span />
                <span />
              </span>
              <span className="share-sheet-title">Pair a device</span>
            </div>
            <div className="companion-pair-body">
              <span className="companion-qr">
                <ShelfMark className="companion-qr-mark" />
              </span>
              <strong>Sample pairing code</strong>
              <p>Open Settings in Shelf on your Mac to get your own code.</p>
            </div>
          </div>
          <PhoneMock />
        </div>
      </div>
    </section>
  )
}
