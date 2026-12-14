import { PHONE_TOOLS } from '@/lib/landing-demos'
import { ToolIcon } from './ToolIcon'

/**
 * A picture of the phone Companion, built from the labels the real page uses
 * (companion/App.tsx): "Connected to your Mac", "Waiting for you",
 * "Stacks & Collections", "N of M up", "Open preview". Decorative: spans,
 * never buttons. `compact` is the small hero variant.
 */
export function PhoneMock({ compact = false }: { compact?: boolean }) {
  return (
    <div className="phone" data-compact={compact ? 'true' : undefined} aria-hidden>
      <div className="phone-screen">
        <div className="phone-head">
          <strong>Shelf</strong>
          <span className="phone-conn">
            <span className="phone-conn-dot" />
            Connected to your Mac
          </span>
        </div>

        <div className="phone-label">Waiting for you</div>
        <div className="phone-card" data-tone="accent">
          <div className="phone-row">
            <span className="phone-row-id">
              <span className="phone-row-name">Invoice Builder</span>
              <span className="phone-row-sub">From Claude Code · :4105</span>
            </span>
          </div>
          <div className="phone-actions">
            <span className="phone-btn phone-btn--primary">Accept</span>
            <span className="phone-btn">Reject</span>
          </div>
        </div>

        {!compact && (
          <>
            <div className="phone-label">Stacks &amp; Collections</div>
            <div className="phone-card">
              <div className="phone-row">
                <span className="phone-row-id">
                  <span className="phone-row-name">Media Studio</span>
                  <span className="phone-row-sub">Ordered stack</span>
                </span>
                <span className="phone-pill" data-tone="success">
                  2 of 3 up
                </span>
              </div>
            </div>
          </>
        )}

        <div className="phone-label">Tools</div>
        {PHONE_TOOLS.slice(0, compact ? 2 : 3).map((tool) => (
          <div className="phone-card" key={tool.name}>
            <div className="phone-row">
              <ToolIcon name={tool.icon} />
              <span className="phone-row-id">
                <span className="phone-row-name">{tool.name}</span>
                <span className="phone-row-sub" data-tone={tool.tone}>
                  {tool.state}
                </span>
              </span>
              <span className="phone-link">{tool.action}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
