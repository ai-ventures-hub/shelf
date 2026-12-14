import type { Metadata } from 'next'

export const SITE_URL = 'https://shelfmcp.com'
export const REPOSITORY = 'https://github.com/ai-ventures-hub/shelf'

export function pageMetadata(path: string, title: string, description: string): Metadata {
  // Next supplies the root image on the homepage. A nested route replacing
  // the Open Graph object must point back to the same image explicitly.
  const image = path === '/' ? {} : { images: ['/opengraph-image'] }
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: 'Shelf', type: 'website', ...image },
    twitter: { card: 'summary_large_image', title, description, ...image },
  }
}
