import { useEffect, useId, useRef, useState } from 'react'

type Props = {
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => Promise<void>
  onCancel: () => void
}

export function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const messageId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    cancelRef.current?.focus()
    return () => dialog?.close()
  }, [])

  async function confirm() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await onConfirm()
      onCancel()
    } catch (cause) {
      console.error('Unable to complete removal.', cause)
      setError('Unable to complete removal. Please try again.')
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onCancel()
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <p id={messageId}>{message}</p>
      {error && <p className="confirm-error" role="alert">{error}</p>}
      <div className="confirm-actions">
        <button ref={cancelRef} className="toolbar-button" type="button" disabled={busy} onClick={onCancel}>Cancel</button>
        <button className="toolbar-button confirm-remove" type="button" disabled={busy} onClick={() => void confirm()}>
          {busy ? 'Removing…' : confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
