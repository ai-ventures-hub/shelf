import { ArrowUpRight, Plus } from 'lucide-react'
import { MacDownload } from './MacDownload'

const QUESTIONS = [
  ['Which Macs can run Shelf?', 'Shelf runs on Apple Silicon Macs (M1 or later). The app is signed and notarized.'],
  ['Do I need an AI subscription?', 'No. You can add, launch, and manage local tools without an AI agent or a Shelf account. Connected agents use their own accounts and plans.'],
  ['What happens when I add a folder?', 'Shelf suggests a launch command and port for you to review. Adding a folder doesn’t install dependencies or run the project.'],
  ['Can I use Shelf from my phone?', 'Yes. Pair your phone in Settings over Wi-Fi or Tailscale. Your Mac needs to stay awake and reachable to run tools and serve previews.'],
] as const

export function FinalCta() {
  return (
    <>
      <section className="section" id="faq" aria-labelledby="faq-heading">
        <div className="section-inner faq-inner">
          <div className="faq-heading">
            <h2 className="sec-h2" id="faq-heading">Common questions</h2>
            <a href="mailto:support@shelfmcp.com">
              Contact support <ArrowUpRight size={16} aria-hidden />
            </a>
          </div>
          <div>
            {QUESTIONS.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <Plus size={18} aria-hidden />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <section className="final-section" aria-labelledby="final-heading">
        <div className="section-inner final-inner">
          <h2 id="final-heading" className="sec-h2">Give your builds a place to live.</h2>
          <div className="final-cta-row">
            <MacDownload />
            <a className="btn-ghost" href="https://github.com/ai-ventures-hub/shelf">
              View the source
            </a>
          </div>
          <p className="final-fine">Apple Silicon · MIT license · Signed and notarized</p>
        </div>
      </section>
    </>
  )
}
