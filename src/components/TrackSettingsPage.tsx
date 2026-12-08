import { useState, type FormEvent, type ReactNode } from 'react'
import { sortMarkers, validateAutomation } from '../trackAutomation'
import type { TrackAutomation, TrackMarker, TrackSettings } from '../types'
import type { PendingTimelineMarker } from './TrackTimeline'
import { labelMarkers, markerNames } from '../markerLabels'
import { MarkerCaptureButton } from './MarkerCaptureButton'

type SettingsPatch = Pick<TrackSettings, 'automation' | 'fadeUpDuration' | 'fadeDownDuration'>

type Props = {
  track: TrackSettings
  currentTime: number
  duration: number
  controls: (automation: TrackAutomation, pending: PendingTimelineMarker | null, markerActions: ReactNode) => ReactNode
  error?: string
  onBack: () => void
  onApply: (patch: SettingsPatch) => void
  onReadPosition: () => number
}

export function TrackSettingsPage({ track, currentTime, duration, controls, error: playbackError, onBack, onApply, onReadPosition }: Props) {
  const [automation, setAutomation] = useState<TrackAutomation>(() => structuredClone(track.automation))
  const [fadeUpDuration, setFadeUpDuration] = useState(String(track.fadeUpDuration))
  const [fadeDownDuration, setFadeDownDuration] = useState(String(track.fadeDownDuration))
  const [pending, setPending] = useState<PendingTimelineMarker | null>(null)
  const [target, setTarget] = useState('100')
  const [passes, setPasses] = useState('2')
  const [infinite, setInfinite] = useState(false)
  const [error, setError] = useState('')
  const [applied, setApplied] = useState(false)

  function change(next: TrackAutomation) {
    setAutomation(next)
    setApplied(false)
    setError('')
  }

  function startMarker(kind: TrackMarker['kind']) {
    setPending({ kind, start: onReadPosition() })
    setTarget(kind === 'fade-out' ? '0' : '100')
    setError('')
    setApplied(false)
  }

  function finishMarker() {
    if (!pending) return
    if ((pending.kind !== 'loop' && target.trim() === '') || (pending.kind === 'loop' && !infinite && passes.trim() === '')) {
      setError('Enter a target volume or loop count before capturing the end marker.')
      return
    }
    const base = { id: crypto.randomUUID(), start: pending.start, end: onReadPosition() }
    const marker: TrackMarker = pending.kind === 'loop'
      ? { ...base, kind: 'loop', passes: infinite ? null : Number(passes) }
      : { ...base, kind: pending.kind, targetVolume: Number(target) }
    const next = { ...automation, markers: sortMarkers([...automation.markers, marker]) }
    const issue = validateAutomation(next, duration)
    if (issue) {
      setError(issue)
      return
    }
    change(next)
    setPending(null)
  }

  function updateMarker(marker: TrackMarker) {
    change({ ...automation, markers: automation.markers.map((item) => item.id === marker.id ? marker : item) })
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) {
      setError('Finish or cancel the pending marker pair before applying.')
      return
    }
    const up = Number(fadeUpDuration)
    const down = Number(fadeDownDuration)
    const issue = validateAutomation(automation, duration)
    if (issue || !Number.isFinite(up) || !Number.isFinite(down) || up < 0.1 || down < 0.1) {
      setError(issue ?? 'Manual fade durations must be at least 0.1 seconds.')
      return
    }
    try {
      onApply({ automation: { ...automation, markers: sortMarkers(automation.markers) }, fadeUpDuration: up, fadeDownDuration: down })
      setApplied(true)
      setError('')
    } catch (cause) {
      console.error('Unable to apply track settings.', cause)
      setError(cause instanceof Error ? cause.message : 'Unable to apply track settings.')
    }
  }

  const markerActions = (
    <div className="marker-capture-actions" role="group" aria-label="Create markers">
      {pending ? (
        <>
          <MarkerCaptureButton kind={pending.kind} endpoint="end" onClick={finishMarker} />
          <button className="icon-button danger" type="button" aria-label="Cancel marker pair" title="Cancel marker pair" onClick={() => { setPending(null); setError('') }}>
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </>
      ) : (
        (['fade-in', 'fade-out', 'loop'] as const).map((kind) => (
          <MarkerCaptureButton kind={kind} endpoint="start" key={kind} onClick={() => startMarker(kind)} />
        ))
      )}
    </div>
  )

  return (
    <main className="settings-screen track-settings-screen">
      <header className="settings-header">
        <div>
          <span className="toolbar-label">LIVE MIXER - {track.name}</span>
          <h1>Track settings</h1>
        </div>
        <button className="toolbar-button" type="button" onClick={onBack}>‹ Back to mixer</button>
      </header>
      <section className="track-settings-preview" aria-label="Live track controls">
        {controls(automation, pending, markerActions)}
        <p className="playhead-display">Playhead: {currentTime.toFixed(3)} s</p>
        {playbackError && <p className="settings-error" role="alert">{playbackError}</p>}
      </section>
      <form className="settings-panel" onSubmit={apply}>
        <h2>Track automation</h2>
        <p>Listen to the track and capture start and end markers at the playhead. The timeline shows your edits immediately; apply settings to hear them, then use Save set in the mixer to keep them.</p>
        <label className="settings-check">
          <input type="checkbox" checked={automation.enabled} onChange={(event) => change({ ...automation, enabled: event.target.checked })} />
          Enable markers and initial volume
        </label>
        <div className="settings-fields">
          <label>
            Initial volume (%)
            <input type="number" min="0" max="100" step="any" required value={Number.isNaN(automation.initialVolume) ? '' : automation.initialVolume} onChange={(event) => change({ ...automation, initialVolume: event.target.valueAsNumber })} />
          </label>
        </div>
        <p>Marker fades last from their start marker to their end marker. Loop counts are total passes through the section. Volume markers run again on every pass.</p>
        {pending && (
          <section className="marker-editor pending-marker" aria-label="Pending marker pair">
            <h3>{markerNames[pending.kind]} starts at {pending.start.toFixed(3)} s</h3>
            <p>Keep listening or seek forward, then capture the end.</p>
            {pending.kind === 'loop' ? (
              <div className="settings-fields">
                <label>
                  Total passes
                  <input type="number" min="1" step="1" disabled={infinite} value={passes} onChange={(event) => setPasses(event.target.value)} />
                </label>
                <label className="settings-check">
                  <input type="checkbox" checked={infinite} onChange={(event) => setInfinite(event.target.checked)} />
                  Infinite loop
                </label>
              </div>
            ) : (
              <div className="settings-fields">
                <label>
                  Target volume (%)
                  <input type="number" min="0" max="100" step="any" value={target} onChange={(event) => setTarget(event.target.value)} />
                </label>
              </div>
            )}
          </section>
        )}
        {automation.markers.length === 0 && <p>No marker pairs yet.</p>}
        <div className="marker-list">
          {labelMarkers(automation.markers).map(({ marker, label }) => (
            <fieldset className={`marker-editor ${marker.kind}`} key={marker.id}>
              <legend><span className="marker-label">{label}</span></legend>
              <div className="settings-fields">
                <label>
                  Start (seconds)
                  <input aria-label={`Start of ${label.toLowerCase()}`} type="number" min="0" step="any" required value={Number.isNaN(marker.start) ? '' : marker.start} onChange={(event) => updateMarker({ ...marker, start: event.target.valueAsNumber })} />
                  <button className="toolbar-button" type="button" onClick={() => updateMarker({ ...marker, start: onReadPosition() })}>Use playhead for start</button>
                </label>
                <label>
                  End (seconds)
                  <input aria-label={`End of ${label.toLowerCase()}`} type="number" min="0" step="any" required value={Number.isNaN(marker.end) ? '' : marker.end} onChange={(event) => updateMarker({ ...marker, end: event.target.valueAsNumber })} />
                  <button className="toolbar-button" type="button" onClick={() => updateMarker({ ...marker, end: onReadPosition() })}>Use playhead for end</button>
                </label>
                {marker.kind === 'loop' ? (
                  <>
                    <label>
                      Total passes
                      <input type="number" min="1" step="1" required disabled={marker.passes === null} value={marker.passes === null ? '' : Number.isNaN(marker.passes) ? '' : marker.passes} onChange={(event) => updateMarker({ ...marker, passes: event.target.valueAsNumber })} />
                    </label>
                    <label className="settings-check">
                      <input type="checkbox" checked={marker.passes === null} onChange={(event) => updateMarker({ ...marker, passes: event.target.checked ? null : 2 })} />
                      Infinite loop
                    </label>
                  </>
                ) : (
                  <label>
                    Target volume (%)
                    <input type="number" min="0" max="100" step="any" required value={Number.isNaN(marker.targetVolume) ? '' : marker.targetVolume} onChange={(event) => updateMarker({ ...marker, targetVolume: event.target.valueAsNumber })} />
                  </label>
                )}
              </div>
              <button className="toolbar-button marker-remove" type="button" onClick={() => change({ ...automation, markers: automation.markers.filter((item) => item.id !== marker.id) })}>
                Remove marker pair
              </button>
            </fieldset>
          ))}
        </div>
        <h2>Manual fade buttons</h2>
        <p>These durations still refer to the full 0% to 100% range.</p>
        <div className="settings-fields">
          <label>
            Fade in (seconds)
            <input type="number" min="0.1" step="any" required value={fadeUpDuration} onChange={(event) => { setFadeUpDuration(event.target.value); setApplied(false) }} />
          </label>
          <label>
            Fade out (seconds)
            <input type="number" min="0.1" step="any" required value={fadeDownDuration} onChange={(event) => { setFadeDownDuration(event.target.value); setApplied(false) }} />
          </label>
        </div>
        <p>Manual volume changes override automation until the next marker. Stop resets markers and loop counts; pause preserves them. Seeking resets loop counts and restores the volume at the new position. Fade sections cannot overlap other fades, and loop sections cannot overlap other loops. Section loops use media seeking and are not guaranteed to be gapless.</p>
        {(error || applied) && <p className={error ? 'settings-error' : 'settings-success'} role={error ? 'alert' : 'status'}>{error || 'Track settings applied. Use Save set in the mixer to keep them.'}</p>}
        <button className="primary-button settings-submit" type="submit">Apply track settings</button>
      </form>
    </main>
  )
}
