import Link from 'next/link'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { ArrowRight, ChevronRight, Lightbulb } from 'lucide-react'
import { LandingVideo } from '@/components/landing/LandingVideo'
import { MacDownload } from '@/components/landing/MacDownload'
import { guidePath, guides, sections, slugs, type Slug } from '@/lib/guides'
import { pageMetadata, SITE_URL } from '@/lib/site'
import { GuideIcon } from '../GuideIcon'
import { ExamplePrompt } from '../ExamplePrompt'

export const dynamicParams = false

export function generateStaticParams() {
  return slugs.map(slug => ({ slug }))
}

type Props = PageProps<'/docs/[slug]'>

async function guideSlug({ params }: Props) {
  const { slug } = await params
  return slugs.find(item => item === slug) ?? notFound()
}

export async function generateMetadata(props: Props) {
  const slug = await guideSlug(props)
  const guide = guides[slug]
  return pageMetadata(guidePath(slug), guide.title + ' | Shelf Guides', guide.description)
}

function GuideNavigation({ current }: { current: Slug }) {
  return (
    <nav className="guide-nav" aria-label="Guide topics">
      {sections.map(section => (
        <div key={section.name}>
          <h2>{section.name}</h2>
          {section.slugs.map(slug => (
            <Link key={slug} prefetch={false} href={guidePath(slug)} aria-current={slug === current ? 'page' : undefined}>
              <GuideIcon slug={slug} />
              {guides[slug].label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  )
}

export default async function GuidePage(props: Props) {
  const slug = await guideSlug(props)
  const guide = guides[slug]
  const { comparison } = guide
  const trail = [
    { name: 'Shelf', item: SITE_URL },
    { name: 'Guides', item: SITE_URL + '/docs' },
    { name: guide.label, item: SITE_URL + guidePath(slug) },
  ]
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, index) => ({
      '@type': 'ListItem', position: index + 1, ...item,
    })),
  }

  return (
    <div className="guide-layout">
      <script type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} />
      <GuideNavigation current={slug} />
      <article className="guide-article">
        <nav className="guide-crumbs" aria-label="Breadcrumb">
          <Link href="/">Shelf</Link><ChevronRight size={14} aria-hidden />
          <Link href="/docs">Guides</Link><ChevronRight size={14} aria-hidden />
          <span aria-current="page">{guide.label}</span>
        </nav>
        <header>
          <h1>{guide.title}</h1>
          <GuideIcon slug={slug} />
        </header>
        <p className="guide-lead">{guide.intro}</p>
        {slug === 'getting-started' && (
          <>
            <MacDownload />
            <div id="demo">
              <LandingVideo
                variant="overview" behavior="click"
                label="Shelf in 30 seconds" playLabel="Play 30-second demo"
                src="/media/shelf-in-30.mp4" poster="/media/shelf-in-30.webp"
                caption="A project folder drops into the library. Shelf inspects it and the project starts. A connected AI agent then launches Image Polisher and its status changes to Running. This silent demo condenses the review steps below."
              />
            </div>
          </>
        )}
        {comparison && (
          <div className="guide-comparison">
            <table>
              <caption>Compare the workflows</caption>
              <thead>
                <tr><th scope="col">{comparison.other}</th><th scope="col">Shelf</th></tr>
              </thead>
              {comparison.rows.map(([topic, alternative, shelf]) => (
                <tbody key={topic}>
                  <tr><th scope="rowgroup" colSpan={2}>{topic}</th></tr>
                  <tr><td>{alternative}</td><td>{shelf}</td></tr>
                </tbody>
              ))}
            </table>
            <a href={comparison.source}>Read the {comparison.other} documentation <ArrowRight size={16} aria-hidden /></a>
          </div>
        )}
        <ol className="guide-steps">
          {guide.steps.map(([heading, detail]) => (
            <li key={heading}>
              <h2>{heading}</h2>
              <p>{detail}</p>
            </li>
          ))}
        </ol>
        {slug === 'getting-started' && (
          <Image className="guide-shot" src="/app-library.png" width={1824} height={914}
            sizes="(max-width: 800px) 95vw, 750px"
            alt="Shelf library showing launch controls and running status on each tool card" />
        )}
        {guide.prompt && <ExamplePrompt text={guide.prompt} />}
        <section className="guide-example">
          <h2>{guide.example[0]}</h2>
          <p>{guide.example[1]}</p>
        </section>
        <aside className="guide-tip">
          <Lightbulb size={21} aria-hidden />
          <div>
            <h2>{guide.help[0]}</h2>
            <p>{guide.help[1]}</p>
          </div>
        </aside>
        <nav className="guide-related" aria-label="Related guides">
          <h2>Related guides</h2>
          {guide.related.map(item => (
            <Link key={item} href={guidePath(item)}>
              <GuideIcon slug={item} />
              <span>{guides[item].title}</span>
              <ArrowRight size={16} aria-hidden />
            </Link>
          ))}
          <Link href="/docs">Browse all guides <ArrowRight size={16} aria-hidden /></Link>
        </nav>
      </article>
    </div>
  )
}
