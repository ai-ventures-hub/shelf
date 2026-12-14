import { REPOSITORY, SITE_URL } from './site'

/**
 * Public download URLs. Artifact names are version-free (electron-builder
 * artifactName "${productName}-${arch}.${ext}"), so releases/latest/download
 * is a permanently stable link to the newest published release.
 */
export const RELEASES_URL = `${REPOSITORY}/releases`
export const DOWNLOAD_DMG_URL = `${RELEASES_URL}/latest/download/Shelf-arm64.dmg`
export const DOWNLOAD_ZIP_URL = `${RELEASES_URL}/latest/download/Shelf-arm64.zip`
export const MAC_LINK = `${SITE_URL}/download`
