/**
 * Entry for the playable demo on shelfmcp.com: the real renderer, on a
 * bridge that lives in the page (./bridge.ts). The bridge must exist before
 * the app module evaluates, hence the dynamic import.
 */
import type { ShelfApi } from '../shared/desktop-api'
import { createDemoBridge } from './bridge'

;(window as unknown as { shelf: ShelfApi }).shelf = createDemoBridge()

void import('../src/main')
