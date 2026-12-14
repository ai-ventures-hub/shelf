import type { Metadata, Viewport } from 'next'
import { Archivo, Inter, JetBrains_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'

/* Variable fonts — no `weight` option so the AV token scale (620/720/850)
   renders true instead of snapping to static weights. */
const archivo = Archivo({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-archivo',
})

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-jetbrains-mono',
})

export const metadata: Metadata = {
  title: 'Shelf · A local tool library for macOS, ready for your agents over MCP',
  description:
    'Launch local projects on your Mac in one click or ask Claude, Cursor, or Codex. Shelf remembers the commands and ports. Free and open source for Apple Silicon.',
  metadataBase: new URL('https://shelfmcp.com'),
  openGraph: {
    title: 'Shelf · Launch the tools you build with AI',
    description:
      'Launch local projects on your Mac in one click or ask Claude, Cursor, or Codex. Shelf remembers the commands and ports. Free and open source for Apple Silicon.',
    url: 'https://shelfmcp.com',
    siteName: 'Shelf',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
  },
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
  },
}

export const viewport: Viewport = {
  themeColor: '#090d16',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${archivo.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  )
}
