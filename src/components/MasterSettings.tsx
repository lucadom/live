import { useState, type FormEvent } from 'react'

type Props = {
  setName: string
  fadeUpDuration: number
  fadeDownDuration: number
  onApply: (fadeUpDuration: number, fadeDownDuration: number) => void
  onCancel: () => void
}

export function MasterSettings({ setName, fadeUpDuration, fadeDownDuration, onApply, onCancel }: Props) {
  const [fadeIn, setFadeIn] = useState(String(fadeUpDuration))
  const [fadeOut, setFadeOut] = useState(String(fadeDownDuration))
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const up = Number(fadeIn)
    const down = Number(fadeOut)
    if (!Number.isFinite(up) || !Number.isFinite(down) || up < 0.1 || down < 0.1) {
      setError('Enter valid durations of at least 0.1 seconds.')
      return
    }
    onApply(up, down)
  }

  return (
    <main className="settings-screen">
      <header className="settings-header">
        <div>
          <span className="toolbar-label">LIVE MIXER - {setName}</span>
          <h1>General settings</h1>
        </div>
        {error && <p className="settings-error" role="alert">{error}</p>}
        <button className="toolbar-button" type="button" onClick={onCancel}>‹ Back to mixer</button>
      </header>
      <form className="settings-panel" onSubmit={submit}>
        <h2>Master fades</h2>
        <p>Set the duration in seconds for the full 0% to 100% range. Partial changes take proportionally less time.</p>
        <div className="settings-fields">
          <label>
            Fade in ↗
            <input type="number" inputMode="decimal" min="0.1" step="any" required value={fadeIn} onChange={(event) => setFadeIn(event.target.value)} />
          </label>
          <label>
            Fade out ↘
            <input type="number" inputMode="decimal" min="0.1" step="any" required value={fadeOut} onChange={(event) => setFadeOut(event.target.value)} />
          </label>
        </div>
        <p className="settings-hint">After applying changes, use "Save set" in the mixer to keep them.</p>
        <button className="primary-button settings-submit" type="submit">Apply</button>
      </form>
    </main>
  )
}
