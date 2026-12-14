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

/** Structured data — free macOS developer app; richer search listings. */
const SOFTWARE_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Shelf',
  operatingSystem: 'macOS',
  applicationCategory: 'DeveloperApplication',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  license: 'https://opensource.org/licenses/MIT',
  url: 'https://shelfmcp.com',
  downloadUrl: MAC_LINK,
  description:
    'A local tool library for macOS. Launch the tools you build, hand them to your agents over MCP, and approve a command before it runs. No cloud, no account.',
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

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(SOFTWARE_JSON_LD) }}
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
