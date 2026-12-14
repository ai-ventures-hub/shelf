import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'
import { guidePath, slugs } from '@/lib/guides'
import { MAC_LINK } from '@/lib/download'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: MAC_LINK,
      changeFrequency: 'monthly',
      priority: 0.9,
    },
    { url: SITE_URL + '/docs' },
    ...slugs.map(slug => ({ url: SITE_URL + guidePath(slug) })),
  ]
}
