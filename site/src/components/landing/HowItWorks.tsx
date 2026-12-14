import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { LandingVideo } from './LandingVideo'
import { ShelfArt } from './ShelfArt'

const STEPS = [
  {
    art: 'folder',
    title: 'Add a project',
    body: 'Drop in a folder or describe an idea to start a new project.',
  },
  {
    art: 'command',
    title: 'Review the command',
    body: 'Check the command and port Shelf suggests. Edit either before you approve.',
  },
  {
    art: 'launch',
    title: 'Launch in one click',
    body: 'Shelf remembers your setup and suggests a free port if yours is busy.',
  },
] as const

export function HowItWorks() {
  return (
    <section id="how" className="section" data-well aria-labelledby="how-heading">
      <div className="section-inner how-inner">
        <div className="how-head">
          <p className="eyebrow">How it works</p>
          <h2 id="how-heading" className="sec-h2">From folder to running tool.</h2>
          <ol className="launch-steps">
            {STEPS.map(({ art, title, body }) => (
              <li key={art}>
                <ShelfArt name={art} />
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link className="setup-link" href="/docs/getting-started">
            Read the getting started guide <ArrowRight size={15} aria-hidden />
          </Link>
        </div>
        <LandingVideo
          behavior="auto-once"
          caption="Add a folder once. Shelf saves the command and port for your next launch."
          label="Dragging a project folder into Shelf and launching it"
          playLabel="Play the drop-to-run demo"
          poster="/media/shelf-drop-and-run-poster.webp"
          src="/media/shelf-drop-and-run.mp4"
          variant="how"
        />
      </div>
    </section>
  )
}
