import { useEffect, useRef } from 'react'
import { useBlocker } from 'react-router-dom'
import { useConfirm } from '../components/feedback/ConfirmDialog'
import { Modal } from '../components/Modal'

/** Reloading, closing the window or quitting asks first while `blocks()` is true. */
function useQuitGuard(blocks: () => boolean) {
  const latest = useRef(blocks)
  useEffect(() => { latest.current = blocks })
  useEffect(() => {
    const beforeUnload = (event: Event) => {
      if (!latest.current()) return
      event.preventDefault()
      if (event.type === 'beforeunload') (event as BeforeUnloadEvent).returnValue = ''
    }
    window.addEventListener('beforeunload', beforeUnload)
    window.addEventListener('shelf:before-quit', beforeUnload)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      window.removeEventListener('shelf:before-quit', beforeUnload)
    }
  }, [])
}

/**
 * For a dialog that holds unsaved input. Cancel, Escape and the backdrop go
 * through the returned function, which resolves true when it is fine to close.
 */
export function useDiscardPrompt(dirty: boolean, message: string) {
  const confirm = useConfirm()
  useQuitGuard(() => dirty)
  return async () => !dirty || confirm({
    title: 'Discard unsaved changes?',
    message,
    confirmLabel: 'Discard changes',
    cancelLabel: 'Keep editing',
    danger: true,
  })
}

/**
 * `autosaving`: a save is on its way and needs no answer from the user. A
 * navigation waits for it without a dialog, then goes ahead.
 */
export function useUnsavedChanges(dirty: boolean, busy = false, autosaving = false) {
  const saved = useRef(false)
  const waitingForSave = useRef(false)
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => {
      const blocked =
        !saved.current &&
        (dirty || busy || autosaving) &&
        (currentLocation.pathname !== nextLocation.pathname ||
          currentLocation.search !== nextLocation.search ||
          currentLocation.state !== nextLocation.state)
      if (blocked) waitingForSave.current = !dirty && !busy
      return blocked
    },
  )
  useEffect(() => {
    if (dirty || busy || autosaving || blocker.state !== 'blocked') return
    if (waitingForSave.current) blocker.proceed()
    else blocker.reset()
  }, [dirty, busy, autosaving, blocker])
  useQuitGuard(() => !saved.current && (dirty || busy || autosaving))
  return {
    allowNavigation: () => {
      saved.current = true
    },
    prompt: (
      <Modal
        open={blocker.state === 'blocked' && (dirty || busy)}
        busy={busy}
        onDismiss={() => blocker.reset?.()}
        aria-labelledby="unsaved-title"
      >
        <div className="name-prompt">
          <h2 id="unsaved-title">{busy ? 'Operation in progress' : 'Discard unsaved changes?'}</h2>
          <p>
            {busy
              ? 'Wait for this operation to finish before leaving.'
              : 'Your changes have not been saved.'}
          </p>
          <div className="name-prompt-actions">
            <button className="btn" onClick={() => blocker.reset?.()}>
              Stay here
            </button>
            {!busy && (
              <button className="btn btn-danger" onClick={() => blocker.proceed?.()}>
                Discard changes
              </button>
            )}
          </div>
        </div>
      </Modal>
    ),
  }
}
