export type {
  AccessCheck,
  AgentAccess,
  AgentAccessKind,
  AppearanceMode,
  CapabilityGap,
  CapabilityGapExample,
  CapabilityGapStatus,
  CapabilityReadinessState,
  Collection,
  StackContract,
  StackStep,
  DesignAsset,
  DesignAssetKind,
  DesignMdResult,
  DesignProfile,
  DesignToken,
  DesignTokenGroup,
  LaunchAlternative,
  LaunchErrorCode,
  LaunchOrigin,
  LaunchOriginKind,
  LogLine,
  McpTransport,
  OnboardingSubmission,
  OnboardingSubmissionInput,
  ProjectImportSuggestion,
  ReceiptOutcome,
  RemedyKind,
  RunReceipt,
  SortMode,
  Tool,
  ToolDraft,
  ToolHealth,
  ToolReadiness,
  ToolRuntimeState,
  ToolSource,
  ToolStatus,
  UiMode,
  UiPrefs,
  ViewMode,
} from './contracts'
import type {
  AgentAccessKind,
  CapabilityGap,
  Collection,
  DesignProfile,
  LaunchOrigin,
  McpTransport,
  RunReceipt,
  Tool,
  ToolReadiness,
  UiPrefs,
} from './contracts'
/** Shared tool and process types for Electron, MCP, and smokes. */

import { DEFAULT_GLOBAL_SHORTCUT } from './global-shortcut'

/** Sanitized copy of a declared access method, safe for agent-facing output. */
export interface AgentAccessSummary {
  kind: AgentAccessKind
  transport?: McpTransport
  entrypoint: string
  setupRequired: boolean
}

export interface CapabilityMatch {
  toolId: string
  name: string
  capabilities: string[]
  accessKinds: AgentAccessKind[]
  readiness: ToolReadiness
  /** Declared access methods, sanitized — how an agent connects to the tool itself. */
  access: AgentAccessSummary[]
  score: number
  reasons: string[]
  /** 'manual_use' is deprecated and no longer emitted; kept for old readers. */
  suggestedAction: 'launch' | 'configure' | 'manual_use'
  /** How the tool is used once running: driven by agents or through its own UI. */
  interaction: 'agent_direct' | 'human_ui'
}

export { isDesignToken } from './design-tokens'

export interface DesignProfilesFile {
  version: 1
  profiles: DesignProfile[]
}

export interface ReceiptsFile {
  version: 1
  receipts: RunReceipt[]
}

export interface CapabilityGapsFile {
  version: 1
  gaps: CapabilityGap[]
}

/** Current on-disk library schema (v1/v2 migrate to v3 on read). */
export interface LibraryFile {
  version: 3
  tools: Tool[]
  collections: Collection[]
}

export const DEFAULT_UI_PREFS: UiPrefs = {
  appearance: 'system',
  viewMode: 'grid',
  sort: 'name',
  uiMode: 'developer',
  sidebarWidth: 250,
  sidebarCollapsed: false,
  defaultIconLucide: 'Box',
  defaultIconColor: '#ffffff',
  defaultIconBackground: '#3b82f6',
  menuBarEnabled: true,
  closeToMenuBar: true,
  launchAtLogin: false,
  globalShortcutEnabled: true,
  globalShortcut: DEFAULT_GLOBAL_SHORTCUT,
  companionEnabled: false,
  companionBindAddress: 'tailscale',
  companionPort: 48620,
  companionKeepAwake: false,
  companionNotifications: false,
  gatewayEnabled: true,
  gatewayBlockedToolIds: [],
  idleStopEnabled: true,
  idleStopMinutes: 15,
}

/**
 * Human label for a launch origin. Client names are self-reported by MCP
 * clients, so map known ids (most specific first) and fall back to the raw
 * name. `externalUnknown` covers adopted runs whose receipt predates startedBy.
 */
const MCP_CLIENT_LABELS: Array<[string, string]> = [
  ['claude-code', 'Claude Code'],
  ['claude-desktop', 'Claude Desktop'],
  ['claude-ai', 'Claude'],
  ['claude', 'Claude'],
  ['cursor', 'Cursor'],
  ['codex', 'Codex'],
  ['windsurf', 'Windsurf'],
  ['vscode', 'VS Code'],
  ['zed', 'Zed'],
]

export function launchOriginLabel(
  origin?: LaunchOrigin,
  opts: { externalUnknown?: boolean } = {},
): string | null {
  if (!origin) return opts.externalUnknown ? 'Another agent' : null
  if (origin.kind === 'gui' || origin.kind === 'tray') return 'You'
  if (origin.kind === 'companion') return origin.client?.trim() ? `${origin.client.trim()} (Companion)` : 'Your phone'
  const raw = (origin.client || '').trim()
  if (!raw) return 'Agent'
  const key = raw.toLowerCase()
  for (const [id, label] of MCP_CLIENT_LABELS) {
    if (key === id || key.includes(id)) return label
  }
  return raw
}

/**
 * Message suffix for a run another Shelf host started (origin 'external').
 * "(external)" read as "not Shelf's" to agents, who then told users some
 * outside process held the port when the Shelf app itself had launched it.
 */
export function adoptedRunNote(startedBy?: LaunchOrigin): string {
  if (!startedBy) return '(started by another Shelf process)'
  if (startedBy.kind === 'gui' || startedBy.kind === 'tray') return '(started in Shelf)'
  if (startedBy.kind === 'companion') return '(started from your phone)'
  return `(started by ${launchOriginLabel(startedBy)})`
}

/**
 * Bare credentials carrying a recognizable vendor prefix — a pasted token
 * needs no KEY= assignment to be a leak. Case-sensitive on purpose: the
 * prefixes are exact vendor formats, and an `i` flag would let ordinary
 * words swallow the entropy tails. containsLikelySecret (refusal) must stay
 * at least as broad as this masking.
 */
export const BARE_SECRET_SOURCE = [
  // Hyphenated tails must demand digits, or kebab-case identifiers
  // (sk-color-brand-primary, xoxb-like-token-name) read as credentials —
  // real vendor keys always carry digits; design-token names rarely do.
  'sk-(?=[A-Za-z0-9_-]*\\d[A-Za-z0-9_-]*\\d)[A-Za-z0-9_-]{20,}', // OpenAI / Anthropic style
  'sk_(?:live|test)_[A-Za-z0-9]{16,}', // Stripe
  'gh[pousr]_[A-Za-z0-9]{36,}', // GitHub tokens
  'github_pat_[A-Za-z0-9_]{22,}',
  'xox[baprs]-(?=[A-Za-z0-9-]*\\d)[A-Za-z0-9-]{10,}', // Slack
  'npm_[A-Za-z0-9]{36,}',
  '(?:AKIA|ASIA)[0-9A-Z]{16}', // AWS access key ids
  'eyJ[A-Za-z0-9_-]{10,}\\.eyJ[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{10,}', // JWT
  '-----BEGIN [A-Z ]*PRIVATE KEY-----',
].join('|')

/**
 * Boundary for BARE_SECRET_SOURCE. NOT `\b`: `\b` needs a word char before
 * `-----BEGIN`, so a PEM block after a newline/space would never match, and
 * `^` alone only covers index 0. The lookbehind also rejects `--sk-…` CSS
 * custom-property references outright.
 */
export const BARE_SECRET_BOUNDARY = '(?<![\\w-])'

/**
 * Control, zero-width, and bidi characters that can hide inside a display
 * name. Stripped before a name is stored so nothing renders invisibly in the
 * sidebar, and before it is folded for comparison.
 */
const INVISIBLE_CHARS =
  /[\p{Cc}\p{Cf}\p{Co}\p{Cs}\u00AD\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180E\u2800\u3164\uFE00-\uFE0F\uFFA0\uFFF9-\uFFFB\u{E0100}-\u{E01EF}]/gu

export function stripInvisibleChars(value: string): string {
  return value.replace(INVISIBLE_CHARS, '')
}

/**
 * Fold a display name for OWNERSHIP comparisons (agent write paths).
 * Case and whitespace alone are not enough: an agent could otherwise create
 * "Client Prod\u200B" beside the user's "Client Prod" — indistinguishable in
 * the sidebar, and one click away from launching the wrong stack. NFKC
 * reconciles composed/decomposed forms, and dropping Latin combining marks
 * closes the accent look-alikes (Café/Cafe, İstanbul/Istanbul). It does NOT
 * close homoglyphs — Cyrillic "Асmе" still folds distinctly from "Acme";
 * catching those needs script-mixing detection, which is its own feature.
 * Deliberately aggressive:
 * this only ever makes an agent's create/rename fail closed with guidance,
 * and never restricts what the user can name something in the GUI.
 */
export function foldDisplayName(name: string): string {
  return stripInvisibleChars(name.normalize('NFKC'))
    .toLowerCase()
    .normalize('NFD')
    // Latin combining marks ONLY. Stripping every \p{M} also collapsed
    // ガ/カ, हिन्दी/हनद, שָׁלוֹם/שלום and كِتاب/كتاب, which made an agent's own
    // draft silently retarget a different one for non-Latin names.
    .replace(/[\u0300-\u036F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Env keys whose values are operational, not secret. */
const SAFE_ENV_KEYS = /^(PORT|HOST|HOSTNAME|NODE_ENV|DEBUG|CI|TZ|LANG|LC_ALL|FORCE_COLOR)$/i
const ASSIGNMENT_VALUE = `(?:"(?:\\\\.|[^"\\\\])*"|'[^']*'|[^\\s]+)`
// Precompiled regexes avoid recompiling patterns on every receipt/log line.
const UPPER_ENV_ASSIGNMENT_RE = new RegExp(`\\b([A-Z][A-Z0-9_]{2,})\\s*=\\s*${ASSIGNMENT_VALUE}`, 'g')
const SECRET_ENV_ASSIGNMENT_RE = new RegExp(`\\b([A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API_KEY|ACCESS_KEY)[A-Z0-9_]*)\\s*=\\s*${ASSIGNMENT_VALUE}`, 'gi')
const URL_CREDENTIALS_RE = /([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi
const QUERY_SECRET_RE = /([?&](?:token|key|api_key|access_token|password|secret|signature|sig)=)[^&#\s]*/gi
const BEARER_TOKEN_RE = /\b(Bearer)\s+[A-Za-z0-9\-._~+/]+=*/gi
const BARE_SECRET_RE = new RegExp(`${BARE_SECRET_BOUNDARY}(?:${BARE_SECRET_SOURCE})`, 'g')
const COMMAND_ENV_PREFIX_RE = new RegExp(`^(?:\\s*(?:env\\s+)?[A-Za-z_][A-Za-z0-9_]*=${ASSIGNMENT_VALUE})+`)
const COMMAND_ENV_ENTRY_RE = new RegExp(`([A-Za-z_][A-Za-z0-9_]*)=${ASSIGNMENT_VALUE}`, 'g')
const INLINE_UPPER_ENV_RE = new RegExp(`\\b([A-Z][A-Z0-9_]{2,})=${ASSIGNMENT_VALUE}`, 'g')

/**
 * Values too short or too ordinary to be a credential. Substring-replacing
 * them turned `PYTHONUNBUFFERED=1` into `***27.0.0.***` in every stored log
 * line, URL, and status message. A credential-named key keeps a lower floor
 * so a short password (DB_PASS=abc, ALARM_PIN=4821) is still replaced everywhere. KEY=value
 * assignments are masked by pattern regardless, and agent-facing tool
 * records mask every env value structurally (sanitizeToolForOutput), so the
 * floor only stops free-text replacement of configuration values.
 */
const MIN_MASKED_VALUE_LENGTH = 6
const MIN_MASKED_SECRET_KEY_VALUE_LENGTH = 3
const SECRET_KEY_NAME = /TOKEN|SECRET|PASS|PWD|KEY|AUTH|CREDENTIAL|PRIVATE|SESSION|COOKIE|SIGNATURE|SALT|(?:^|_)(?:PW|PIN|OTP)(?:_|$)/i
const ORDINARY_ENV_VALUES = new Set([
  'true', 'false', 'yes', 'no', 'on', 'off', 'none', 'null', 'undefined',
  'enabled', 'disabled', 'production', 'development', 'staging', 'test', 'testing',
  'localhost', '127.0.0.1', '0.0.0.0', '::1',
  'trace', 'debug', 'info', 'warn', 'warning', 'error', 'fatal', 'verbose', 'silent',
])

/** Whether a configured value is worth replacing wherever it appears in output. */
export function isMaskableSecretValue(value: string, key?: string): boolean {
  const trimmed = value.trim()
  if (ORDINARY_ENV_VALUES.has(trimmed.toLowerCase())) return false
  const min = key === undefined || SECRET_KEY_NAME.test(key) ? MIN_MASKED_SECRET_KEY_VALUE_LENGTH : MIN_MASKED_VALUE_LENGTH
  return trimmed.length >= min
}

function maskKnownValues(text: string, knownValues: readonly string[]): string {
  // Callers pass toolSecretValues(), already filtered per key; this floor
  // only guards explicit lists. A value holding a quote, backslash or line
  // break looks different inside JSON, so its escaped form is matched too.
  const forms = knownValues
    .filter((value) => isMaskableSecretValue(value))
    .flatMap((value) => [value, JSON.stringify(value).slice(1, -1)])
  let safe = text
  for (const form of [...new Set(forms)].sort((a, b) => b.length - a.length)) {
    safe = safe.split(form).join('***')
  }
  return safe
}

/** One output boundary for logs, commands, history, URLs, and diagnostics. */
export function maskSecrets(text: string, knownValues: readonly string[] = []): string {
  return maskKnownValues(text, knownValues)
    .replace(UPPER_ENV_ASSIGNMENT_RE,
      (whole, key: string) => SAFE_ENV_KEYS.test(key) ? whole : `${key}=***`)
    .replace(SECRET_ENV_ASSIGNMENT_RE, '$1=***')
    .replace(URL_CREDENTIALS_RE, '$1***@')
    .replace(QUERY_SECRET_RE, '$1***')
    .replace(BEARER_TOKEN_RE, '$1 ***')
    .replace(BARE_SECRET_RE, '***')
}

/**
 * maskSecrets for text that may be JSON. Patterns run inside each string: over
 * the whole document, `KEY=value` reads to the next space and swallows the
 * quotes, braces and fields that follow it. Numbers and spacing are untouched.
 */
export function maskJsonText(text: string, knownValues: readonly string[] = []): string {
  try { JSON.parse(text) } catch { return maskSecrets(text, knownValues) }
  const masked = text.replace(/"(?:[^"\\]|\\.)*"/g, (literal) => {
    const value = JSON.parse(literal) as string
    const safe = maskSecrets(value, knownValues)
    return safe === value ? literal : JSON.stringify(safe)
  })
  return maskKnownValues(masked, knownValues)
}

/** Includes unknown env names and quoted values in the command prefix. */
export function maskCommandEnvPrefix(command: string): string {
  return command.replace(COMMAND_ENV_PREFIX_RE,
    (prefix) => prefix.replace(COMMAND_ENV_ENTRY_RE,
      (whole, key: string) => SAFE_ENV_KEYS.test(key) ? whole : `${key}=***`))
}

export function toolSecretValues(tool?: Pick<Tool, 'env' | 'launchCommand' | 'stopCommand'>): string[] {
  if (!tool) return []
  const values = Object.entries(tool.env || {})
    .filter(([key, value]) => !SAFE_ENV_KEYS.test(key) && isMaskableSecretValue(value, key))
    .map(([, value]) => value)
  for (const command of [tool.launchCommand, tool.stopCommand || '']) {
    for (const match of command.matchAll(INLINE_UPPER_ENV_RE)) {
      if (SAFE_ENV_KEYS.test(match[1])) continue
      const raw = match[0].slice(match[0].indexOf('=') + 1)
      const value = /^["']/.test(raw) ? raw.slice(1, -1) : raw
      if (isMaskableSecretValue(value, match[1])) values.push(value)
    }
  }
  return values.filter(Boolean)
}

// Identifiers, enums, and timestamps are API contracts, not free-form output.
// An env value such as "error" must not corrupt a runtime status or tool id.
const OUTPUT_METADATA_KEYS = new Set(['id', 'toolId', 'runId', 'receiptId', 'status', 'outcome', 'kind', 'stream', 'origin', 'transport', 'at', 'createdAt', 'updatedAt', 'startedAt', 'endedAt', 'lastLaunchedAt', 'processStartedAt'])

// What the user named things. A short env value (DB_NAME=invoices) must not
// blank out a tool called "Invoices dashboard" or its folder. Pattern masking
// (tokens, KEY=value, URL credentials) still applies to these fields.
const OUTPUT_IDENTITY_KEYS = new Set(['name', 'toolName', 'description', 'tags', 'capabilities', 'projectPath', 'iconPath'])

/** Sanitize nested output copies; never mutate the private source record. */
export function sanitizeOutput<T>(value: T, knownValues: readonly string[] = []): T {
  if (typeof value === 'string') return maskSecrets(value, knownValues) as T
  if (Array.isArray(value)) return value.map((item) => sanitizeOutput(item, knownValues)) as T
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitizeOutput(item, OUTPUT_METADATA_KEYS.has(key) || OUTPUT_IDENTITY_KEYS.has(key) ? [] : knownValues)])) as T
  }
  return value
}

/**
 * Strip secrets from a tool record for agent-facing serialization.
 * ALL env values are masked (a key-name allowlist misses
 * DATABASE_URL=postgres://user:pass@host, and agents never need the
 * values — keys say what is configured; tool.port/url carry the
 * operational facts). launchCommand/stopCommand mask their env-prefix
 * and notes mask env-style assignments — inline `KEY=value` in the
 * adjacent fields is the same secret in a different pocket. The GUI
 * editor reads the raw record over its own IPC (same-machine owner).
 */
export function sanitizeToolForOutput(tool: Tool): Tool {
  const env: Record<string, string> | undefined = tool.env ? {} : undefined
  if (tool.env && env) {
    for (const key of Object.keys(tool.env)) env[key] = '***'
  }
  return sanitizeOutput({
    ...tool,
    ...(env ? { env } : {}),
    launchCommand: maskSecrets(maskCommandEnvPrefix(tool.launchCommand)),
    ...(tool.stopCommand
      ? { stopCommand: maskSecrets(maskCommandEnvPrefix(tool.stopCommand)) }
      : {}),
    ...(tool.notes ? { notes: maskSecrets(tool.notes) } : {}),
  }, toolSecretValues(tool))
}
