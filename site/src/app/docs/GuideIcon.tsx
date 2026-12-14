import Image from 'next/image'
import { ShelfArt } from '@/components/landing/ShelfArt'
import { MCP_CLIENTS } from '@/lib/landing-demos'
import { guides, type Slug } from '@/lib/guides'

export function GuideIcon({ slug }: { slug: Slug }) {
  const client = MCP_CLIENTS.find(item => item.id === slug)
  return client
    ? <Image className="guide-logo" src={client.logo} alt="" width={40} height={40} />
    : <ShelfArt name={guides[slug].art} />
}
