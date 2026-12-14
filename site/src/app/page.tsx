import { pageMetadata, REPOSITORY, SITE_URL } from '@/lib/site'
import { MAC_LINK } from '@/lib/download'
import { AgentChat } from '@/components/landing/AgentChat'
import { AppShowcase } from '@/components/landing/AppShowcase'
import { Companion } from '@/components/landing/Companion'
import { FinalCta } from '@/components/landing/FinalCta'
import { Hero } from '@/components/landing/Hero'
import { HowItWorks } from '@/components/landing/HowItWorks'
import { MoreFeatures } from '@/components/landing/MoreFeatures'
import { ScrollReveals } from '@/components/landing/ScrollReveals'
import { SiteFooter } from '@/components/landing/SiteFooter'
import { SiteHeader } from '@/components/landing/SiteHeader'

const description =
  'Organize and launch local projects and dev servers on your Mac. Connect Claude, Cursor and Codex over MCP. Free and open source for Apple Silicon.'

export const metadata = pageMetadata(
  '/',
  'Shelf — Local Project Launcher for Mac | Claude, Cursor & Codex',
  description,
)

const software = {
  '@id': `${SITE_URL}/#app-software`,
  '@type': 'SoftwareApplication',
  name: 'Shelf',
  operatingSystem: 'macOS',
  applicationCategory: 'DeveloperApplication',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  license: 'https://opensource.org/licenses/MIT',
  url: SITE_URL,
  sameAs: REPOSITORY,
  image: `${SITE_URL}/icon.png`,
  screenshot: `${SITE_URL}/app-library.png`,
  processorRequirements: 'Apple Silicon (M1 or later)',
  isAccessibleForFree: true,
  downloadUrl: MAC_LINK,
  description,
  featureList: [
    'Start a new tool from an idea, or add any project folder',
    'One-click launch with honest process and agent-readiness status',
    'Failure diagnosis with one-click fixes and opt-in auto-restart',
    'One-click MCP setup for Claude Desktop, Claude Code, Cursor and Codex',
    'Design profiles served to agents as tokens and a brief',
    'Phone Companion over your own Wi-Fi or Tailscale, with live previews',
    'Tool sharing and team catalogs over git, with secrets kept on your Mac',
  ],
}

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', name: 'Shelf', url: SITE_URL, about: { '@id': software['@id'] } },
    software,
  ],
}

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <SiteHeader />
      <main id="top">
        <Hero />
        <HowItWorks />
        <AgentChat />
        <AppShowcase />
        <Companion />
        <MoreFeatures />
        <FinalCta />
      </main>
      <SiteFooter />
      <ScrollReveals />
    </>
  )
}
