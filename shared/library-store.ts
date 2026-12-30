import fs from 'node:fs'
import { nextRevision } from './revision'
import path from 'node:path'
import { storedToolSchema, storedCollectionSchema, FutureLibraryVersionError } from './library-validation'
import { isHttpUrl } from './tool-validation'
import { createHash, randomUUID } from 'node:crypto'
import { atomicWriteFileSync, withFileLockSync } from './atomic-file'
import { normalizeAgentAccess, normalizeCapabilities } from './capability-intelligence'
import { resolveAppDataRoot, resolveShelfDataRoot } from './paths'
import { containsLikelySecret } from './capability-intelligence'
import { foldDisplayName, stripInvisibleChars } from './types'
import { normalizeStack } from './stack-contract'
import type { Collection, LibraryFile, Tool, ToolSource } from './types'

/**
 * saveCollection input. `origin` is a WRITE INTENT, not the stored value:
 * 'agent' marks an agent draft, 'user' adopts it (clears the flag), and
 * omitting it preserves what is stored. The GUI always passes 'user'.
 */
export interface SaveCollectionInput
  extends Omit<Collection, 'createdAt' | 'updatedAt' | 'origin'> {
  createdAt?: string
  updatedAt?: string
  /**
   * Required so a future write path cannot silently leave an agent draft
   * agent-writable. 'preserve' is the explicit "not an ownership event".
   */
  origin: 'agent' | 'user' | 'preserve'
}

/**
 * The GUI's write intent. Any human edit adopts an agent draft, so main's
 * collections:save funnels through this instead of hand-spreading the flag
 * (which a reordered spread could silently break).
 */
export function adoptCollection(collection: Collection): SaveCollectionInput {
  return { ...collection, origin: 'user' }
}

export interface AgentCollectionInput {
  id?: string
  name: string
  description?: string
  /** Replaces the whole member set when present. */
  toolIds?: string[]
  /** Appended after `toolIds` (or to the existing set when it is absent). */
  addToolIds?: string[]
  removeToolIds?: string[]
}

/** Bounds on agent-written text, so a runaway loop cannot bloat library.json. */
const MAX_COLLECTION_NAME = 80
const MAX_COLLECTION_DESCRIPTION = 500

/**
 * Persists the tool library under a stable Application Support root.
 * Icons are stored as absolute paths (or under icons/) — never inline base64.
 * Schema v3 adds capability intelligence; older files migrate on read with a backup.
 */
export class LibraryStore {
  private readonly root: string
  private readonly filePath: string
  private readonly iconsDir: string

  constructor(root = resolveShelfDataRoot()) {
    this.root = root
    this.filePath = path.join(this.root, 'library.json')
    this.iconsDir = path.join(this.root, 'icons')
    fs.mkdirSync(this.root, { recursive: true })
    fs.mkdirSync(this.iconsDir, { recursive: true })

    // Recover tools from earlier nested/dev paths so relaunches do not look empty.
    if (
      !process.env.SHELF_DATA_ROOT?.trim() &&
      path.resolve(root) === path.resolve(resolveShelfDataRoot())
    ) {
      migrateLegacyLibraries(this.filePath, this.iconsDir)
    }

    withFileLockSync(this.filePath, () => {
      if (!fs.existsSync(this.filePath)) {
        this.write({ version: 3, tools: [], collections: [] }, true)
        return
      }

      // Migrate v1 → v2 once. Preserve invalid data before starting clean.
      let existing: Partial<LibraryFile> | null
      try {
        existing = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<LibraryFile> | null
      } catch (err) {
        if (!(err instanceof SyntaxError)) throw err
        this.backupCorruptLibrary()
        this.write({ version: 3, tools: [], collections: [] }, true)
        return
      }
      if (typeof existing?.version === 'number' && existing.version > 3) throw new FutureLibraryVersionError()
      if (!existing || !Array.isArray(existing.tools)) {
        this.backupCorruptLibrary()
        this.write({ version: 3, tools: [], collections: [] }, true)
        return
      }
      // A validation or filesystem failure is not evidence that valid data
      // should be replaced. Keep the original file and fail closed.
      const clean = this.read()
      if (existing.version !== 3 || JSON.stringify(existing) !== JSON.stringify(clean)) this.write(clean)
    })
  }

  recoveryNotice(): string | null {
    const file = path.join(this.root, 'library-recovery.json')
    if (!fs.existsSync(file)) return null
    try {
      const value = JSON.parse(fs.readFileSync(file, 'utf8'))
      return `${value.invalidRecords} invalid library record(s) were set aside. Valid tools are available. The original data is preserved at ${value.backupPath}. Repair that backup before restoring records.`
    } catch { return 'Shelf found a library recovery record. Check the application data folder before editing.' }
  }

  list(): Tool[] {
    return this.read().tools.slice().sort((a, b) => {
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1
      return a.name.localeCompare(b.name)
    })
  }

  get(id: string): Tool | undefined {
    return this.read().tools.find((t) => t.id === id)
  }

  /** Every tool whose name folds to the same key (see findByName). */
  findAllByName(name: string): Tool[] {
    const needle = foldToolName(name)
    return this.read().tools.filter((t) => foldToolName(t.name) === needle)
  }

  /**
   * Case-insensitive name match, with invisible characters folded out so a
   * zero-width twin resolves to the REAL tool instead of creating a
   * look-alike beside it. Deliberately NOT the aggressive foldDisplayName
   * used by the ownership guards: tools have no owner to protect, and
   * collapsing accents here would make shelf_upsert_tool silently overwrite
   * a different tool ("Café" vs "Cafe"), which is worse than a duplicate.
   *
   * AMBIGUITY FAILS CLOSED. A library that already collected a twin before
   * 1.3.0 has two tools that now read identically; picking "whichever was
   * stored first" would let `shelf://launch?name=` run the planted command
   * and let an upsert overwrite the wrong tool. Callers get undefined and
   * must disambiguate by id.
   */
  findByName(name: string): Tool | undefined {
    const matches = this.findAllByName(name)
    return matches.length === 1 ? matches[0] : undefined
  }

  /** Match on resolved project folder — registering a folder twice must update, not duplicate. */
  findByProjectPath(projectPath: string): Tool | undefined {
    const needle = path.resolve(projectPath.trim())
    return this.read().tools.find(
      (t) => t.projectPath && path.resolve(t.projectPath) === needle,
    )
  }

  save(input: Tool, mode?: 'create' | 'update'): Tool {
    return withFileLockSync(this.filePath, () => this.saveLocked(input, mode))
  }

  patch(id: string, changes: Partial<Tool>, expectedRevision?: string): Tool {
    return withFileLockSync(this.filePath, () => {
      const current = this.get(id)
      if (!current) throw new Error('Tool no longer exists.')
      if (expectedRevision && current.updatedAt !== expectedRevision) throw new Error('Tool configuration changed during launch. Review the latest command and try again.')
      return this.saveLocked({ ...current, ...changes, id, updatedAt: current.updatedAt })
    })
  }

  private saveLocked(input: Tool, mode?: 'create' | 'update'): Tool {
    storedToolSchema.parse(input)
    const data = this.read()
    const existing = data.tools.findIndex((t) => t.id === input.id)

    const nextCapabilities = normalizeCapabilities(input.capabilities)
    const previous = existing >= 0 ? data.tools[existing] : undefined
    const now = nextRevision(previous?.updatedAt)
    if (mode === 'update' && !previous) throw new Error('This tool was removed. Your edits have not been saved.')
    if (mode === 'create' && previous) throw new Error('A tool with this ID already exists.')
    if (previous && input.updatedAt !== previous.updatedAt) {
      throw new Error('This tool changed in another window or agent. Your edits are still here. Review the latest version, then save again.')
    }
    // Stamp only real capability changes — renames, icon edits, port
    // reassigns and launches must not re-qualify a tool for suggestions.
    const capabilitiesChanged =
      !previous || !sameCapabilitySet(previous.capabilities, nextCapabilities)

    const cleanName = stripInvisibleChars(input.name).trim()
    // Refuse rather than silently minting another "Untitled": a name made
    // only of invisible characters would never match itself on the next
    // lookup, so each call would add one more identical-looking tool.
    if (!cleanName) throw new Error('Tool name is required.')

    const cleanUrl = input.url?.trim() || undefined
    if (cleanUrl && !isHttpUrl(cleanUrl)) {
      throw new Error('Tool URL must start with http:// or https://.')
    }

    const tool: Tool = {
      ...input,
      id: input.id || randomUUID(),
      name: cleanName,
      tags: (input.tags || []).map((t) => t.trim()).filter(Boolean),
      capabilities: normalizeCapabilities(input.capabilities),
      agentAccess: normalizeAgentAccess(
        (input.agentAccess || []).map((access) => ({
          ...access,
          id: access.id || randomUUID(),
        })),
      ),
      favorite: Boolean(input.favorite),
      launchCommand: input.launchCommand.trim(),
      stopCommand: input.stopCommand?.trim() || undefined,
      description: input.description?.trim() || undefined,
      projectPath: input.projectPath?.trim() || undefined,
      url: cleanUrl,
      notes: input.notes?.trim() || undefined,
      iconPath: input.iconPath?.trim() || undefined,
      iconLucide: input.iconLucide?.trim() || undefined,
      iconColor: input.iconColor?.trim() || undefined,
      iconBackground: input.iconBackground?.trim() || undefined,
      source: normalizeSource(input.source),
      updatedAt: now,
      createdAt: previous ? previous.createdAt : input.createdAt || now,
      capabilitiesUpdatedAt: capabilitiesChanged
        ? now
        : previous?.capabilitiesUpdatedAt || previous?.createdAt,
    }

    if (existing >= 0) data.tools[existing] = tool
    else data.tools.push(tool)

    this.write(data)
    return tool
  }

  delete(id: string): void {
    withFileLockSync(this.filePath, () => {
      const data = this.read()
      data.tools = data.tools.filter((t) => t.id !== id)
      // Only collections that held the tool changed. Stamping every
      // collection made unrelated ones look edited at the same instant.
      data.collections = data.collections.map((c) => c.toolIds.includes(id)
        ? { ...c, toolIds: c.toolIds.filter((tid) => tid !== id), updatedAt: nextRevision(c.updatedAt) }
        : c)
      this.write(data)
    })
  }

  /**
   * Unlink a deleted design profile from any collections referencing it so
   * stale designProfileId pointers do not linger in library.json.
   */
  clearDesignProfile(profileId: string): void {
    withFileLockSync(this.filePath, () => {
      const data = this.read()
      let dirty = false
      data.collections = data.collections.map((c) => {
        if (c.designProfileId !== profileId) return c
        dirty = true
        const { designProfileId: _removed, ...rest } = c
        return { ...rest, updatedAt: nextRevision(c.updatedAt) }
      })
      if (dirty) this.write(data)
    })
  }

  touchLastLaunched(id: string): void {
    withFileLockSync(this.filePath, () => {
      const data = this.read()
      const tool = data.tools.find((t) => t.id === id)
      if (!tool) return
      tool.lastLaunchedAt = new Date().toISOString()
      this.write(data)
    })
  }

  listCollections(): Collection[] {
    return this.read().collections.slice().sort((a, b) => a.name.localeCompare(b.name))
  }

  getCollection(id: string): Collection | undefined {
    return this.read().collections.find((c) => c.id === id)
  }

  saveCollection(input: SaveCollectionInput, expectedUpdatedAt?: string): Collection {
    return withFileLockSync(this.filePath, () => {
      const data = this.read()
      if (expectedUpdatedAt !== undefined && data.collections.find(c => c.id === input.id)?.updatedAt !== expectedUpdatedAt) {
        throw new Error('This collection changed or was removed. Reopen it to review the latest version.')
      }
      const collection = this.applyCollectionSave(data, input)
      this.write(data)
      return collection
    })
  }

  /**
   * Agent write path for collections (shelf_upsert_collection). Ownership
   * mirrors design profiles: an agent may only create collections and keep
   * editing its OWN drafts. The moment the user edits one in Shelf it is
   * adopted and becomes off-limits. Enforced INSIDE the file lock — checking
   * ownership outside it would race a concurrent GUI save.
   *
   * Membership is any tool that exists: a collection is a named list, and it
   * grants an agent nothing it cannot already do with shelf_list_tools /
   * shelf_launch_tool. `designProfileId` is deliberately never accepted —
   * binding a brand is the user's call, the same way an agent draft can
   * never claim the default design profile.
   */
  upsertCollectionFromAgent(input: AgentCollectionInput): {
    action: 'created' | 'updated'
    collection: Collection
    /** Ids that matched no tool; reported rather than silently dropped. */
    unknownToolIds: string[]
  } {
    return withFileLockSync(this.filePath, () => {
      const data = this.read()
      // Strip FIRST, then validate. Checking the raw string let a zero-width
      // character inside a token break containsLikelySecret while the strip
      // afterwards persisted the live credential — and let an all-invisible
      // name pass the "required" check.
      const name = stripInvisibleChars(input.name).trim()
      if (!name) throw new Error('Collection name is required.')
      if (name.length > MAX_COLLECTION_NAME) {
        throw new Error(`Collection name is too long (max ${MAX_COLLECTION_NAME} characters).`)
      }
      const description = input.description === undefined
        ? undefined
        : stripInvisibleChars(input.description).trim() || ''
      if (description && description.length > MAX_COLLECTION_DESCRIPTION) {
        throw new Error(
          `Collection description is too long (max ${MAX_COLLECTION_DESCRIPTION} characters).`,
        )
      }
      // Name and description are shown in the GUI and returned to other
      // agents; refuse credential-looking text outright (design-profile
      // precedent) instead of relying on masking downstream.
      for (const text of [name, description]) {
        if (text && containsLikelySecret(text)) {
          throw new Error('Collection fields cannot contain credential-like values.')
        }
      }

      let target = input.id ? data.collections.find((c) => c.id === input.id) : undefined
      if (input.id && !target) throw new Error(`Collection not found: ${input.id}`)

      if (!target) {
        const sameName = findCollectionByName(data.collections, name)
        if (sameName?.origin === 'agent') {
          target = sameName // idempotent re-run updates the earlier draft
        } else if (sameName) {
          throw new Error(
            `A collection named "${sameName.name}" already exists and the user owns it. Agents cannot modify it — pick a different name, or ask the user to add tools to it in Shelf.`,
          )
        }
      } else if (target.origin !== 'agent') {
        throw new Error(
          `Collection "${target.name}" is user-owned. Agents cannot modify it — the user curates it in Shelf. Create a new collection instead.`,
        )
      } else {
        // Rename-by-id needs the same collision guard as create, or an agent
        // draft can masquerade under a user collection's name.
        const collision = findCollectionByName(data.collections, name)
        if (collision && collision.id !== target.id) {
          throw new Error(`A collection named "${collision.name}" already exists. Pick a different name.`)
        }
      }

      const knownToolIds = new Set(data.tools.map((t) => t.id))
      // Only ids the agent tried to ADD can be "unknown". Removing an id
      // whose tool is already gone is the legitimate cleanup case, not a
      // mistake to warn about.
      const requested = [...(input.toolIds || []), ...(input.addToolIds || [])]
      const unknownToolIds = Array.from(
        new Set(requested.filter((id) => !knownToolIds.has(id))),
      )

      const base = input.toolIds !== undefined ? input.toolIds : target?.toolIds || []
      const removing = new Set(input.removeToolIds || [])
      const nextToolIds = Array.from(new Set([...base, ...(input.addToolIds || [])]))
        .filter((id) => knownToolIds.has(id) && !removing.has(id))

      const action = target ? ('updated' as const) : ('created' as const)
      const collection = this.applyCollectionSave(data, {
        id: target?.id || '',
        name,
        // Absent leaves it alone; an explicit '' clears it.
        description: description === undefined ? target?.description : description || undefined,
        toolIds: nextToolIds,
        // Never carried from agent input; preserved from the stored record.
        designProfileId: target?.designProfileId,
        origin: 'agent',
      })
      this.write(data)
      return { action, collection, unknownToolIds }
    })
  }

  /** Core collection upsert, mutating `data` in place. Caller holds the lock. */
  private applyCollectionSave(
    data: LibraryFile,
    input: SaveCollectionInput,
  ): Collection {
    const existing = data.collections.findIndex((c) => c.id === input.id)
    const previous = existing >= 0 ? data.collections[existing] : undefined
    const now = nextRevision(previous?.updatedAt)
    const knownToolIds = new Set(data.tools.map((t) => t.id))

    // Write intent → stored value: 'user' adopts (clears), 'agent' marks,
    // omitted preserves. Same three-way rule as DesignProfileStore.
    const origin =
      input.origin === 'agent'
        ? ('agent' as const)
        : input.origin === 'user'
          ? undefined
          : previous?.origin // 'preserve'

    const toolIds = Array.from(
      new Set((input.toolIds || []).filter((id) => knownToolIds.has(id))),
    )
    // Agents never write the contract. A save that omits `stack` keeps the
    // stored one, so membership edits and older callers do not wipe it.
    // An explicit stack (including undefined) is a GUI write and may clear it.
    const stack = normalizeStack(
      input.origin === 'agent' || !('stack' in input) ? previous?.stack : input.stack,
      toolIds,
    )
    const collection: Collection = {
      id: input.id || randomUUID(),
      // Strip here, not only in normalizeCollection, so the returned record
      // matches what lands on disk (an agent gets back what it really saved).
      name: stripInvisibleChars(input.name).trim(),
      description: stripInvisibleChars(input.description || '').trim() || undefined,
      toolIds,
      designProfileId: input.designProfileId?.trim() || undefined,
      origin,
      ...(stack ? { stack } : {}),
      createdAt: previous ? previous.createdAt : input.createdAt || now,
      updatedAt: now,
    }

    if (existing >= 0) data.collections[existing] = collection
    else data.collections.push(collection)
    return collection
  }

  deleteCollection(id: string): void {
    withFileLockSync(this.filePath, () => {
      const data = this.read()
      data.collections = data.collections.filter((c) => c.id !== id)
      this.write(data)
    })
  }

  getIconsDir(): string {
    return this.iconsDir
  }

  getRoot(): string {
    return this.root
  }

  getLibraryPath(): string {
    return this.filePath
  }

  private read(): LibraryFile {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as Partial<LibraryFile> & { version?: number }
      if (!parsed.tools || !Array.isArray(parsed.tools)) throw new Error('missing tools array')
      if (typeof parsed.version === 'number' && parsed.version > 3) throw new FutureLibraryVersionError()
      const collections = Array.isArray(parsed.collections) ? parsed.collections : []
      const validTools = parsed.tools.filter((item) => storedToolSchema.safeParse(item).success)
      const validCollections = collections.filter((item) => storedCollectionSchema.safeParse(item).success)
      if (validTools.length !== parsed.tools.length || validCollections.length !== collections.length) {
        const hash = createHash('sha256').update(raw).digest('hex').slice(0, 16)
        const backupPath = path.join(this.root, `library.quarantine-${hash}.json`)
        if (!fs.existsSync(backupPath)) {
          atomicWriteFileSync(backupPath, raw)
          atomicWriteFileSync(path.join(this.root, 'library-recovery.json'), JSON.stringify({
            backupPath, invalidRecords: parsed.tools.length - validTools.length + collections.length - validCollections.length,
          }))
        }
      }
      return {
        version: 3,
        tools: validTools.map(normalizeTool),
        collections: validCollections.map(normalizeCollection),
      }
    } catch (err) {
      if (err instanceof FutureLibraryVersionError) throw err
      const detail = err instanceof Error ? err.message : String(err)
      throw new Error(`Shelf could not read library.json: ${detail}`)
    }
  }

  private write(data: LibraryFile, recoveredCorrupt = false): void {
    const normalized: LibraryFile = {
      version: 3,
      tools: data.tools.map(normalizeTool),
      collections: (data.collections || []).map(normalizeCollection),
    }

    // Backup once when upgrading an existing v1 (or unknown) file.
    if (recoveredCorrupt) {
      atomicWriteFileSync(this.filePath, JSON.stringify(normalized, null, 2))
      return
    }
    if (fs.existsSync(this.filePath)) {
      try {
        const existing = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as {
          version?: number
        }
        if (typeof existing.version === 'number' && existing.version > 3) throw new FutureLibraryVersionError()
        if (existing.version !== 3) {
          const stamp = new Date().toISOString().replace(/[:.]/g, '-')
          const fromVersion = Number.isInteger(existing.version) ? existing.version : 'legacy'
          const backup = path.join(this.root, `library.v${fromVersion}-backup-${stamp}.json`)
          atomicWriteFileSync(backup, fs.readFileSync(this.filePath, 'utf8'))
        }
      } catch (err) {
        if (err instanceof FutureLibraryVersionError) throw err
        throw new Error('Shelf could not preserve the previous library before writing. No changes were saved.')
      }
    }

    atomicWriteFileSync(this.filePath, JSON.stringify(normalized, null, 2))
  }

  private backupCorruptLibrary(): void {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const backup = path.join(this.root, `library.corrupt-backup-${stamp}.json`)
    atomicWriteFileSync(backup, fs.readFileSync(this.filePath, 'utf8'))
  }
}

function normalizeCollection(input: Partial<Collection>): Collection {
  const now = new Date().toISOString()
  const toolIds = Array.isArray(input.toolIds) ? input.toolIds.filter(Boolean) : []
  const stack = normalizeStack(input.stack, toolIds)
  return {
    id: input.id || randomUUID(),
    name: stripInvisibleChars(input.name || 'Untitled').trim() || 'Untitled',
    description: stripInvisibleChars(input.description || '').trim() || undefined,
    toolIds,
    designProfileId: input.designProfileId?.trim() || undefined,
    // Both normalizeCollection AND the save literal must carry `origin`, or
    // agent ownership silently vanishes on the next read (Tool.source lesson).
    origin: input.origin === 'agent' ? 'agent' : undefined,
    ...(stack ? { stack } : {}),
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
  }
}

/**
 * Look-alike-proof collection lookup for the agent ownership guard.
 * Folds invisibles, unicode form, case, accents, and whitespace runs so an
 * agent cannot plant a visual twin of a user-owned collection.
 */
function findCollectionByName(
  collections: Collection[],
  name: string,
): Collection | undefined {
  const needle = foldDisplayName(name)
  return collections.find((c) => foldDisplayName(c.name) === needle)
}

function normalizeTool(input: Partial<Tool>): Tool {
  const now = new Date().toISOString()
  const known: Tool = {
    id: input.id || randomUUID(),
    // Invisibles stripped so an agent cannot plant a tool whose name renders
    // identically to one of yours in the library or Quick Open, where the
    // wrong click launches its command.
    name: stripInvisibleChars(input.name || 'Untitled').trim() || 'Untitled',
    description: input.description?.trim() || undefined,
    iconPath: input.iconPath?.trim() || undefined,
    iconLucide: input.iconLucide?.trim() || undefined,
    iconColor: input.iconColor?.trim() || undefined,
    iconBackground: input.iconBackground?.trim() || undefined,
    tags: (input.tags || []).map((tag) => tag.trim()).filter(Boolean),
    capabilities: normalizeCapabilities(input.capabilities),
    agentAccess: normalizeAgentAccess(
      (input.agentAccess || []).map((access) => ({
        ...access,
        id: access.id || randomUUID(),
      })),
    ),
    favorite: Boolean(input.favorite),
    projectPath: input.projectPath?.trim() || undefined,
    launchCommand: input.launchCommand?.trim() || '',
    stopCommand: input.stopCommand?.trim() || undefined,
    url: input.url?.trim() || undefined,
    port: input.port,
    env: input.env,
    notes: input.notes?.trim() || undefined,
    lastLaunchedAt: input.lastLaunchedAt,
    // Companion (2.4): only a literal true survives; anything else reads as off.
    remotePreview: input.remotePreview === true ? true : undefined,
    // Auto-heal (2.5): opt-in crash recovery; only literal true survives.
    autoRestart: input.autoRestart === true ? true : undefined,
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    // Fail closed for pre-0.9 records: createdAt, never "now" — a normalize
    // pass must not make every old tool look freshly capable.
    capabilitiesUpdatedAt: input.capabilitiesUpdatedAt || input.createdAt || undefined,
    source: normalizeSource(input.source),
  }
  // Every write rewrites every tool. An MCP server left running from an
  // older build must hand back fields a newer Shelf added, not erase them
  // library-wide (this is how a stale server would have dropped autoRestart).
  const carried = Object.fromEntries(
    Object.entries(input).filter(([key, value]) => !(key in known) && value !== undefined),
  )
  return { ...carried, ...known }
}

/** Provenance is data about a tool, never executed — keep only known fields. */
function normalizeSource(input: Partial<ToolSource> | undefined): ToolSource | undefined {
  if (!input || (input.kind !== 'git' && input.kind !== 'bundle')) return undefined
  const repo = typeof input.repo === 'string' ? input.repo.trim() : ''
  const ref = typeof input.ref === 'string' ? input.ref.trim() : ''
  return {
    kind: input.kind,
    repo: repo || undefined,
    ref: ref || undefined,
    addedAt: typeof input.addedAt === 'string' && input.addedAt ? input.addedAt : new Date().toISOString(),
    updatedAt: typeof input.updatedAt === 'string' && input.updatedAt ? input.updatedAt : undefined,
  }
}

/** Light fold for tool-name identity: invisibles, whitespace runs, case. */
function foldToolName(name: string): string {
  return stripInvisibleChars(name).replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Case-insensitive set equality over normalized capability phrases. */
function sameCapabilitySet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(a.map((value) => value.toLowerCase()))
  return b.every((value) => set.has(value.toLowerCase()))
}

function readLibraryFile(filePath: string): LibraryFile | null {
  try {
    if (!fs.existsSync(filePath)) return null
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<LibraryFile>
    if (!parsed?.tools || !Array.isArray(parsed.tools)) return null
    return {
      version: 3,
      tools: parsed.tools.map(normalizeTool),
      collections: Array.isArray(parsed.collections)
        ? parsed.collections.map(normalizeCollection)
        : [],
    }
  } catch {
    return null
  }
}

function libraryToolCount(filePath: string): number {
  return readLibraryFile(filePath)?.tools.length ?? 0
}

function migrateLegacyLibraries(canonicalPath: string, iconsDir: string): void {
  const appData = resolveAppDataRoot()
  const candidates = [
    path.join(appData, 'shelf', 'Shelf', 'library.json'),
    path.join(appData, 'Shelf', 'Shelf', 'library.json'),
    path.join(appData, 'Electron', 'Shelf', 'library.json'),
    path.join(appData, 'Electron', 'library.json'),
  ]

  const currentCount = libraryToolCount(canonicalPath)
  if (currentCount > 0) return

  let best: LibraryFile | null = null
  let bestSource: string | null = null
  for (const candidate of candidates) {
    if (path.resolve(candidate) === path.resolve(canonicalPath)) continue
    const data = readLibraryFile(candidate)
    if (!data || data.tools.length === 0) continue
    if (!best || data.tools.length > best.tools.length) {
      best = data
      bestSource = candidate
    }
  }

  if (!best || !bestSource) return

  fs.mkdirSync(path.dirname(canonicalPath), { recursive: true })
  atomicWriteFileSync(canonicalPath, JSON.stringify(best, null, 2))

  const legacyIcons = path.join(path.dirname(bestSource), 'icons')
  if (fs.existsSync(legacyIcons)) {
    for (const name of fs.readdirSync(legacyIcons)) {
      const from = path.join(legacyIcons, name)
      const to = path.join(iconsDir, name)
      if (!fs.existsSync(to) && fs.statSync(from).isFile()) {
        fs.copyFileSync(from, to)
      }
    }
  }

  const legacyIconsPrefix = path.join(path.dirname(bestSource), 'icons')
  let changed = false
  for (const tool of best.tools) {
    if (tool.iconPath?.startsWith(legacyIconsPrefix)) {
      tool.iconPath = path.join(iconsDir, path.basename(tool.iconPath))
      changed = true
    }
  }
  if (changed) {
    atomicWriteFileSync(canonicalPath, JSON.stringify(best, null, 2))
  }
}
