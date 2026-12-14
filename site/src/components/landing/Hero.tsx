import { ArrowUpRight, CirclePlay } from 'lucide-react'
import { RELEASES_URL } from '@/lib/download'
import { MacDownload } from './MacDownload'
import { PlayableDemo } from './PlayableDemo'

export function Hero() {
  return (
    <section className="hero2" aria-labelledby="hero-heading">
      <div className="hero2-inner">
        <div className="hero-text hero2-text">
          <a className="release-link" href={`${RELEASES_URL}/tag/v2.7.0`}>
            What’s new in Shelf 2.7 <ArrowUpRight size={15} aria-hidden />
          </a>
          <h1 id="hero-heading">
            Launch the tools <span className="hw-shelf">you build with AI.</span>
          </h1>
          <p className="hero-sub">
            Shelf remembers how to run your local projects. Drop in a folder,
            approve the command, then launch in one click or ask Claude, Cursor, or Codex.
          </p>
          <div className="hero-cta">
            <MacDownload />
            <a className="btn-ghost" href="#demo">
              <CirclePlay size={19} aria-hidden /> Try the demo
            </a>
          </div>
          <p className="hero2-proof">Apple Silicon · Free &amp; open source · No account</p>
        </div>
        <div className="hero2-stage" id="demo">
          <PlayableDemo />
        </div>
      </div>
    </section>
  )
}
