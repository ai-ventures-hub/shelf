import { useEffect, useRef, type DialogHTMLAttributes } from 'react'

/** Native modal semantics: focus containment, inert background, Escape, and restoration. */
export function Modal({
  open,
  busy = false,
  onDismiss,
  className = 'name-prompt-backdrop',
  children,
  ...props
}: Omit<DialogHTMLAttributes<HTMLDialogElement>, 'open'> & {
  open: boolean
  busy?: boolean
  onDismiss: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const pressedBackdrop = useRef(false)
  useEffect(() => {
    if (!open || !ref.current) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = ref.current
    dialog.showModal()
    return () => {
      dialog.close()
      if (previous?.isConnected) previous.focus()
    }
  }, [open])
  return (
    <dialog
      {...props}
      ref={ref}
      className={`shelf-modal ${className}`}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onDismiss()
      }}
      onKeyDown={(event) => {
        // Chromium lets a page refuse Escape only once per click or key press,
        // then closes the dialog itself. Taking the key keeps the owner in charge.
        if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return
        const { target } = event
        // Escape first clears a search field that has text.
        if (target instanceof HTMLInputElement && target.type === 'search' && target.value) return
        event.preventDefault()
        if (!busy) onDismiss()
      }}
      onClose={(event) => {
        // The same forced close, when nothing in the dialog had focus.
        const dialog = ref.current
        if (event.target !== dialog || !open || dialog.open) return
        dialog.showModal()
        if (!busy) onDismiss()
      }}
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        // A text selection released over the backdrop also clicks it, so the
        // press has to start there too.
        if (event.target === event.currentTarget && pressedBackdrop.current && !busy) onDismiss()
      }}
    >
      {children}
    </dialog>
  )
}
