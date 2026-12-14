import { Check, Folder, SquareTerminal } from 'lucide-react'
import { useState } from 'react'
import { useLibrary } from '../hooks/useLibrary'
import { refreshToolDrafts } from '../hooks/useToolDrafts'
import { errorText } from '../lib/errorText'
import { formatRelativeTime } from '../lib/relativeTime'
import type { RegisterOutcome, ToolDraft } from '../types'
import { useConfirm } from './feedback/ConfirmDialog'
import { notify } from './feedback/Toasts'

const OUTCOME_COPY: Record<RegisterOutcome, string> = {
  saved: 'Added to your library.',
  needs_setup: 'Added to your library. Complete setup before launching.',
  saved_needs_review: 'Added to your library. Review the command before launching.',
  saved_launch_failed: 'Saved, but the first launch failed.',
  launched: 'Saved and running.',
  invalid_folder: 'The folder is missing. The draft is still here.',
  dry_run: 'The draft was checked and has not been saved.',
}

/** Both approval routes show the same fields and submit the exact revision reviewed. */
export function DraftReviewList({ drafts, disabled }: { drafts: ToolDraft[]; disabled: boolean }) {
  const confirm = useConfirm()
  const { refresh } = useLibrary()
  const [busy, setBusy] = useState<{ id: string; accept: boolean } | null>(null)

  async function decide(draft: ToolDraft, accept: boolean) {
    if (!accept && !await confirm({
      title: `Reject ${draft.name}?`,
      message: 'This removes the draft from Shelf. The project folder and its files stay on your Mac.',
      confirmLabel: 'Reject draft',
      cancelLabel: 'Keep draft',
      danger: true,
    })) return
    setBusy({ id: draft.id, accept })
    try {
      if (accept) {
        const result = await window.shelf.acceptToolDraft(draft.id, draft.updatedAt)
        notify(`${draft.name} · ${OUTCOME_COPY[result.outcome]}`, {
          tone: result.outcome === 'saved' || result.outcome === 'launched' ? 'success' : 'warning',
        })
        if (result.tool) await refresh()
      } else {
        await window.shelf.rejectToolDraft(draft.id, draft.updatedAt)
        notify(`Rejected the draft for ${draft.name}.`)
      }
    } catch (err) {
      notify(errorText(err), { tone: 'error' })
    } finally {
      await refreshToolDrafts()
      setBusy(null)
    }
  }

  return (
    <div className="draft-list">
      {drafts.map((draft) => (
        <article key={draft.id} className="draft-card panel" aria-label={draft.name}>
          <header className="draft-card-head">
            <span className="event-icon"><Folder size={19} aria-hidden /></span>
            <div>
              <h3>{draft.name}</h3>
              <p>{draft.client || 'Agent'} · <time dateTime={draft.updatedAt} title={new Date(draft.updatedAt).toLocaleString()}>
                {formatRelativeTime(draft.updatedAt)}
              </time></p>
            </div>
          </header>
          {draft.description && <p>{draft.description}</p>}
          <dl className="draft-facts">
            <div><dt>Folder</dt><dd><code>{draft.projectPath}</code></dd></div>
            <div><dt>Command</dt><dd><code>{draft.launchCommand || 'No command detected'}</code></dd></div>
            <div><dt>Port</dt><dd>{draft.port ?? 'None'}</dd></div>
            <div><dt>Environment keys</dt><dd>{draft.envKeys.join(', ') || 'None declared'}</dd></div>
            {!!draft.capabilities?.length && <div><dt>Capabilities</dt><dd>{draft.capabilities.join(' · ')}</dd></div>}
          </dl>
          {draft.remotePreview && <p className="warning-card">Adding this tool allows preview from phones paired with Shelf.</p>}
          {!draft.launchCommand.trim() && <p className="warning-card">A command is required. Reject this draft and use Add tool to set one.</p>}
          <footer className="review-actions">
            <span><SquareTerminal size={15} aria-hidden /> Adding this tool won’t launch it.</span>
            <button className="btn btn-quiet btn-sm" disabled={disabled || !!busy} onClick={() => void decide(draft, false)}>
              {busy?.id === draft.id && !busy.accept ? 'Rejecting…' : 'Reject'}
            </button>
            <button className="btn btn-primary btn-sm" disabled={disabled || !!busy || !draft.launchCommand.trim()}
              onClick={() => void decide(draft, true)}>
              <Check size={15} aria-hidden />{busy?.id === draft.id && busy.accept ? 'Adding…' : 'Add to library'}
            </button>
          </footer>
        </article>
      ))}
    </div>
  )
}
