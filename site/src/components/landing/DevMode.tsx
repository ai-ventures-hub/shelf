import { CRAFT_CARDS } from '@/lib/landing-content'
import { ModeToggle } from './ModeToggle'

/**
 * #dev — Simple/Developer story. The copy stays server-rendered and rides
 * into the client ModeToggle as children (it owns the toggle + mock window).
 */
export function DevMode() {
  return (
    // Canvas since 1.0: #design took the well slot before it (alternation).
    <section id="dev" className="section" aria-labelledby="dev-heading">
      <div className="section-inner mode-grid">
        <ModeToggle>
          <p className="eyebrow">Two ways to look at it</p>
          <h2 id="dev-heading" className="sec-h2">
            Choose Simple or Developer.
          </h2>
          <p className="sec-lead">
            Keep the essentials in view, or see commands, ports, and logs alongside your tools.
          </p>
        </ModeToggle>
      </div>
      <div className="section-inner craft-inner">
        <ul className="craft-grid" aria-label="Built like a real Mac app">
          {CRAFT_CARDS.map((card, i) => (
            <li
              key={card.title}
              className="craft-card"
              data-reveal
              style={{ '--reveal-order': i } as React.CSSProperties}
            >
              <span className="craft-kicker" aria-hidden="true">
                {card.kicker}
              </span>
              <h3>{card.title}</h3>
              <p>{card.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
