import {
  COLLECTION_ROWS,
  SHARE_POINTS,
  SHARE_SHEET_ROWS,
  TEAM_ROWS,
} from '@/lib/landing-content'

/**
 * #share — sharing, team catalogs and stacks in one section (2.5 merged the
 * old #collections band in here). Copy left, a static consent-sheet mock
 * right, four safeguards below, then a two-up band: Team Tools and Stacks. Fully server-rendered: both mocks are
 * pictures, not live controls. The claim that must never soften — secrets
 * never travel, nothing runs before the sheet, a catalog entry is a pointer
 * and never a command — is the whole section.
 */
export function ToolSharing() {
  return (
    <section id="share" className="section" data-well aria-labelledby="share-heading">
      <div className="section-inner share-inner">
        <div className="share-grid">
          <div className="share-copy">
            <p className="eyebrow" data-reveal>
              Share a tool
            </p>
            <h2 id="share-heading" className="sec-h2" data-reveal>
              Works on your Shelf. Two clicks to a coworker’s.
            </h2>
            <p className="sec-lead" data-reveal>
              A <code>shelf.json</code> and a link. Your coworker approves one
              sheet. Values never leave your Mac.
            </p>
            <p className="mcp-verbs be-verb" data-reveal>
              “share this with my team” → shelf_export_tool
            </p>
          </div>

          <div className="share-window" data-reveal>
            <div className="share-link-row" aria-hidden>
              <span className="share-link-label">Pasted in Slack</span>
              <code className="share-link-chip">shelf://add?repo=…</code>
            </div>
            <div className="mock-window share-sheet" aria-hidden>
              <div className="share-sheet-head">
                <span className="traffic traffic--sm">
                  <span />
                  <span />
                  <span />
                </span>
                <span className="share-sheet-title">Add “Image Prepper” to your Shelf?</span>
              </div>
              <div className="share-sheet-body">
                {SHARE_SHEET_ROWS.map((row) => (
                  <div className="share-sheet-row" key={row.label} data-kind={row.kind}>
                    <span className="share-sheet-key">{row.label}</span>
                    {row.kind === 'env' ? (
                      <span className="share-sheet-input">{row.value}</span>
                    ) : (
                      <span className="share-sheet-val">{row.value}</span>
                    )}
                  </div>
                ))}
                <div className="share-sheet-foot">
                  <span className="share-sheet-note">Nothing runs until you approve.</span>
                  <span className="mock-btn">Cancel</span>
                  <span className="mock-btn mock-btn--primary">Add to my Shelf</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <ol className="share-points" aria-label="Tool sharing safeguards">
          {SHARE_POINTS.map((point, i) => (
            <li
              key={point.title}
              className="share-point"
              data-reveal
              style={{ '--reveal-order': i } as React.CSSProperties}
            >
              <span className="share-point-n" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <h3>{point.title}</h3>
              <p>{point.body}</p>
            </li>
          ))}
        </ol>

        <div className="duo-band">
          <article className="duo-card" data-reveal>
            <p className="eyebrow">Or the whole team</p>
            <h3 className="team-band-h">One list the team reads.</h3>
            <p className="team-band-lead">
              Point Shelf at a <code>catalog.json</code> repo. Install uses the
              same sheet. Access is whoever can already clone it.
            </p>
            <div className="mock-window team-pane" aria-hidden>
              <div className="team-pane-head">
                <span className="traffic traffic--sm">
                  <span />
                  <span />
                  <span />
                </span>
                <span className="team-pane-title">Team Tools</span>
                <span className="team-pane-meta">Studio Team · 6 tools</span>
              </div>
              <div className="team-pane-body">
                {TEAM_ROWS.map((row) => (
                  <div className="team-pane-row" key={row.name}>
                    <span className="team-pane-id">
                      <span className="team-pane-name">{row.name}</span>
                      <span className="team-pane-detail">{row.detail}</span>
                    </span>
                    <span className="team-pane-state" data-tone={row.tone}>
                      {row.state}
                    </span>
                  </div>
                ))}
                <p className="team-pane-foot">
                  An entry carries a name and a repo. Never a command, never a key.
                </p>
              </div>
            </div>
          </article>

          <article
            id="collections"
            className="duo-card"
            data-reveal
            style={{ '--reveal-order': 1 } as React.CSSProperties}
          >
            <p className="eyebrow">Stacks</p>
            <h3 className="team-band-h">Tools that start together.</h3>
            <p className="team-band-lead">
              Group tools yourself, or ask an agent to. Its draft lands marked{' '}
              <strong>From agent</strong>. Start them together, or in order so
              each port is up first.
            </p>
            <div className="mock-window coll-page" aria-hidden>
              <div className="coll-page-head">
                <span className="traffic traffic--sm">
                  <span />
                  <span />
                  <span />
                </span>
                <span className="coll-page-title">Movie Studio</span>
                <span className="pill" data-tone="accent">
                  From agent
                </span>
                <span className="mock-btn mock-btn--primary">Start in order</span>
              </div>
              <div className="coll-page-body">
                <p className="coll-page-kicker">3 tools</p>
                {COLLECTION_ROWS.map((row) => (
                  <div className="coll-row" key={row.name}>
                    <span className="lt">{row.letter}</span>
                    <span className="coll-row-text">
                      <span className="coll-row-name">{row.name}</span>
                      <span className="coll-row-line">{row.line}</span>
                    </span>
                  </div>
                ))}
                <p className="coll-page-foot">
                  Script Room answers, then Voice Bench starts.
                </p>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  )
}
