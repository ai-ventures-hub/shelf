import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

/**
 * Builds the playable demo (demo/) into the marketing site's public folder,
 * where shelfmcp.com serves it at /demo/ and embeds it in an iframe.
 * The site is its own repo, checked out next to this one as ../shelf-site
 * (set SHELF_SITE_DIR to point somewhere else). Rebuild with
 * `npm run site:demo` whenever the renderer changes, then commit the output
 * in the site repo, which deploys on its own.
 */
const siteDir = process.env.SHELF_SITE_DIR
  ? path.resolve(process.env.SHELF_SITE_DIR)
  : path.resolve(__dirname, '../shelf-site')

export default defineConfig({
  root: path.resolve(__dirname, 'demo'),
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(__dirname, 'src') },
      // A short icon map instead of all 1,700 on-demand icon chunks.
      {
        find: 'lucide-react/dynamicIconImports',
        replacement: path.resolve(__dirname, 'demo/icons.ts'),
      },
    ],
  },
  base: './',
  build: {
    outDir: path.join(siteDir, 'public/demo'),
    emptyOutDir: true,
  },
})
