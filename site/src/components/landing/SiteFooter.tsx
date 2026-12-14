import { AnalyticsSettings } from '../AnalyticsSettings'

/** Single-row footer, plus the brand-mark attribution the 0.7.0 logos require. */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <span>Shelf · macOS · MIT · © {new Date().getFullYear()}</span>
        <div>
          <a href="https://github.com/ai-ventures-hub/shelf" rel="noopener noreferrer">
            GitHub
          </a>{' '}
          · <AnalyticsSettings />
          <a href="mailto:support@shelfmcp.com">support@shelfmcp.com</a>
        </div>
      </div>
      <p className="footer-attribution">
        Claude and Claude Code are trademarks of Anthropic; Cursor of Anysphere;
        Codex of OpenAI. Marks appear only to indicate compatibility.
      </p>
    </footer>
  )
}
