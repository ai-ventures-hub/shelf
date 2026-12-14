import type { NextConfig } from 'next'
import path from 'node:path'

const nextConfig: NextConfig = {
  async redirects() {
    return [{
      source: '/:path*',
      has: [{ type: 'host', value: 'www[.]shelfmcp[.]com' }],
      destination: 'https://shelfmcp.com/:path*',
      permanent: true,
    }]
  },
  // Monorepo: keep Turbopack rooted on site/ despite the parent lockfile.
  turbopack: {
    root: path.join(__dirname),
  },
}

export default nextConfig
