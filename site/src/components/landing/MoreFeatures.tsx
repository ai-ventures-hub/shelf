import { ChevronDown } from 'lucide-react'
import { DesignEngine } from './DesignEngine'
import { DevMode } from './DevMode'
import { ToolSharing } from './ToolSharing'

const FEATURES = [
  {
    id: 'brand',
    title: 'Design profiles',
    description: 'Bring your colors, fonts, and voice to every new project.',
    content: <DesignEngine />,
  },
  {
    id: 'team',
    title: 'Sharing & stacks',
    description: 'Share tools with teammates and launch related tools together.',
    content: <ToolSharing />,
  },
  {
    id: 'views',
    title: 'Simple & Developer',
    description: 'Keep the basics in view or dig into commands, ports, and logs.',
    content: <DevMode />,
  },
] as const

export function MoreFeatures() {
  return (
    <section className="section more-features" aria-labelledby="more-heading">
      <div className="section-inner">
        <h2 className="sec-h2" id="more-heading">More ways to use Shelf</h2>
        <div className="feature-grid">
          {FEATURES.map(({ id, title, description, content }) => (
            <details name="shelf-features" key={id} className={`feature-${id}`}>
              <summary>
                <span className="feature-art" aria-hidden="true" />
                <span className="feature-copy">
                  <strong>{title}</strong>
                  <span>{description}</span>
                </span>
                <ChevronDown size={18} aria-hidden />
              </summary>
              <div className="feature-preview">{content}</div>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
