import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AudioEngine, type FadeDirection } from './audioEngine'
import { db, deleteSet, saveSet } from './db'
import { MixerHeader } from './components/MixerHeader'
import { MasterPanel } from './components/MasterPanel'
import { MasterSettings } from './components/MasterSettings'
import { TrackChannel } from './components/TrackChannel'
import { ConfirmDialog } from './components/ConfirmDialog'
import { TrackSettingsPage } from './components/TrackSettingsPage'
import type { PendingTimelineMarker } from './components/TrackTimeline'
import { createAutomation } from './trackAutomation'
import { reorderTracks } from './trackOrder'
import { useTrackDrag } from './useTrackDrag'
import type { LiveSet, TrackSettings } from './types'

const engine = new AudioEngine()

function makeId() {
  return crypto.randomUUID()
}

export default function App() {
  const [view, setView] = useState<'home' | 'mixer' | 'settings' | 'track-settings'>('home')
  const [settingsTrackId, setSettingsTrackId] = useState<string | null>(null)
  const [sets, setSets] = useState<LiveSet[]>([])
  const [activeSet, setActiveSet] = useState<LiveSet | null>(null)
  const [newSetName, setNewSetName] = useState('')
  const [error, setError] = useState('')
  const [removal, setRemoval] = useState<{ type: 'track'; track: TrackSettings } | { type: 'set'; set: LiveSet } | null>(null)
  const [playing, setPlaying] = useState<Record<string, boolean>>({})
  const [paused, setPaused] = useState<Record<string, boolean>>({})
  const [progress, setProgress] = useState<Record<string, number>>({})
  const [duration, setDuration] = useState<Record<string, number>>({})
  const [currentTime, setCurrentTime] = useState<Record<string, number>>({})
  const [fades, setFades] = useState<{ setId?: string; master: FadeDirection; tracks: Record<string, FadeDirection> }>({ master: null, tracks: {} })
  const fileInput = useRef<HTMLInputElement>(null)
  const session = useRef(0)
  const activeSetId = activeSet?.id
  const { listRef, drag, start, move, end, cancel } = useTrackDrag(reorder, `${activeSetId ?? ''}:${view}`)

  useEffect(() => {
    db.sets.orderBy('updatedAt').reverse().toArray().then(setSets)
  }, [view])

  useEffect(() => {
    engine.onPlaybackError = (cause) => {
      console.error('Unable to continue track playback.', cause)
      setError('Unable to continue track playback. Please press Play to retry.')
    }
    return () => { engine.onPlaybackError = undefined }
  }, [])

  useEffect(() => {
    if (!activeSetId) return
    let frame: number
    function updatePlayback() {
      const nextProgress: Record<string, number> = {}
      const nextTime: Record<string, number> = {}
      const nextDuration: Record<string, number> = {}
      const snapshot = engine.getSnapshot()
      setPlaying(Object.fromEntries(snapshot.tracks.map((track) => [track.id, track.playing])))
      setFades({
        setId: activeSetId,
        master: snapshot.masterFade,
        tracks: Object.fromEntries(snapshot.tracks.map((track) => [track.id, track.fade])),
      })
      const volumes = new Map(snapshot.tracks.map((track) => [track.id, track.volume]))
      for (const track of snapshot.tracks) {
        nextProgress[track.id] = track.duration ? track.currentTime / track.duration : 0
        nextTime[track.id] = track.currentTime
        nextDuration[track.id] = track.duration
      }
      setActiveSet((current) => {
        if (!current || current.id !== activeSetId) return current
        const tracks = current.tracks.map((track) => {
          const volume = volumes.get(track.id)
          return volume === undefined || volume === track.volume ? track : { ...track, volume }
        })
        if (current.masterVolume === snapshot.masterVolume && tracks.every((track, index) => track === current.tracks[index])) return current
        return { ...current, tracks, masterVolume: snapshot.masterVolume, updatedAt: Date.now() }
      })
      setProgress(nextProgress)
      setCurrentTime(nextTime)
      setDuration(nextDuration)
      frame = window.requestAnimationFrame(updatePlayback)
    }
    frame = window.requestAnimationFrame(updatePlayback)
    return () => window.cancelAnimationFrame(frame)
  }, [activeSetId])

  async function openSet(set: LiveSet) {
    session.current += 1
    engine.unregisterSet()
    engine.setMasterVolume(set.masterVolume)
    setActiveSet(structuredClone(set))
    setPlaying({})
    setPaused({})
    setProgress({})
    setView('mixer')
    for (const track of set.tracks) {
      const stored = await db.audio.get(track.fileId)
      if (stored) {
        engine.register(track.id, stored.blob, track.volume)
        engine.setLoop(track.id, track.loop)
        engine.configureAutomation(track.id, track.automation)
      }
    }
  }

  function startTemporary() {
    session.current += 1
    const set: LiveSet = {
      id: makeId(),
      name: 'Temporary session',
      tracks: [],
      masterVolume: 100,
      fadeDownDuration: 3,
      fadeUpDuration: 3,
      updatedAt: Date.now(),
    }
    engine.unregisterSet()
    engine.setMasterVolume(set.masterVolume)
    setActiveSet(set)
    setPlaying({})
    setPaused({})
    setView('mixer')
  }

  function createSet() {
    const name = newSetName.trim()
    if (!name) return
    session.current += 1
    const set: LiveSet = {
      id: makeId(),
      name,
      tracks: [],
      masterVolume: 100,
      fadeDownDuration: 3,
      fadeUpDuration: 3,
      updatedAt: Date.now(),
    }
    engine.unregisterSet()
    engine.setMasterVolume(set.masterVolume)
    setActiveSet(set)
    setNewSetName('')
    setPlaying({})
    setPaused({})
    setView('mixer')
  }

  function reportError(message: string, cause: unknown) {
    console.error(message, cause)
    setError(message)
  }

  async function importFiles(files: File[]) {
    if (!activeSet) return
    const setId = activeSet.id
    const importSession = session.current
    setError('')
    try {
      for (const file of files) {
        if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name)) {
          throw new Error(`Unsupported format: ${file.name}`)
        }
        const fileId = makeId()
        const trackId = makeId()
        const blob = file.slice(0, file.size, file.type)
        await db.audio.put({ id: fileId, name: file.name, blob })
        if (session.current !== importSession) {
          await db.audio.delete(fileId)
          return
        }
        const track: TrackSettings = {
          id: trackId,
          fileId,
          name: file.name.replace(/\.[^.]+$/, ''),
          volume: 100,
          loop: false,
          fadeDownDuration: 3,
          fadeUpDuration: 3,
          automation: createAutomation(100),
        }
        try {
          engine.register(track.id, blob)
        } catch (cause) {
          await db.audio.delete(fileId)
          throw cause
        }
        engine.setLoop(track.id, false)
        setActiveSet((current) => current?.id === setId
          ? { ...current, tracks: [...current.tracks, track], updatedAt: Date.now() }
          : current)
      }
    } catch (cause) {
      reportError('Unable to add tracks. Check the file format and available storage, then try again.', cause)
    }
  }

  function updateActive(patch: Partial<LiveSet>) {
    setActiveSet((current) => current ? { ...current, ...patch, updatedAt: Date.now() } : current)
  }

  function updateTrack(id: string, patch: Partial<TrackSettings>) {
    setActiveSet((current) => current ? {
      ...current,
      tracks: current.tracks.map((track) => track.id === id ? { ...track, ...patch } : track),
      updatedAt: Date.now(),
    } : current)
  }

  async function playTrack(track: TrackSettings) {
    try {
      await engine.play(track.id)
      setPaused((value) => ({ ...value, [track.id]: false }))
      setPlaying((value) => ({ ...value, [track.id]: true }))
    } catch (cause) {
      reportError(`Unable to play ${track.name}.`, cause)
    }
  }

  function pauseTrack(track: TrackSettings) {
    engine.pause(track.id)
    setPaused((value) => ({ ...value, [track.id]: true }))
    setPlaying((value) => ({ ...value, [track.id]: false }))
  }

  function stopTrack(track: TrackSettings) {
    engine.stop(track.id)
    setPaused((value) => ({ ...value, [track.id]: false }))
    setPlaying((value) => ({ ...value, [track.id]: false }))
    setProgress((value) => ({ ...value, [track.id]: 0 }))
    setCurrentTime((value) => ({ ...value, [track.id]: 0 }))
  }

  function stopAll() {
    engine.stopAll()
    setPlaying({})
    setPaused({})
    setProgress({})
    setCurrentTime({})
  }

  async function removeTrack(track: TrackSettings) {
    if (!activeSet) return
    const setId = activeSet.id
    await db.audio.delete(track.fileId)
    engine.stop(track.id)
    setActiveSet((current) => current?.id === setId
      ? { ...current, tracks: current.tracks.filter((item) => item.id !== track.id), updatedAt: Date.now() }
      : current)
  }

  async function saveActiveSet() {
    if (!activeSet) return
    await saveSet({ ...activeSet, updatedAt: Date.now() })
  }

  async function openHome() {
    session.current += 1
    stopAll()
    engine.unregisterSet()
    setView('home')
    setActiveSet(null)
  }

  function reorder(fromId: string, toId: string) {
    setActiveSet((current) => {
      if (!current) return current
      const tracks = reorderTracks(current.tracks, fromId, toId)
      return tracks === current.tracks ? current : { ...current, tracks, updatedAt: Date.now() }
    })
  }

  function moveTrack(id: string, direction: -1 | 1) {
    setActiveSet((current) => {
      if (!current) return current
      const index = current.tracks.findIndex((track) => track.id === id)
      const target = index < 0 ? undefined : current.tracks[index + direction]
      if (!target) return current
      const tracks = reorderTracks(current.tracks, id, target.id)
      return { ...current, tracks, updatedAt: Date.now() }
    })
  }

  async function deleteSavedSet(set: LiveSet) {
    await deleteSet(set.id)
    setSets((value) => value.filter((item) => item.id !== set.id))
  }

  function renderTrack(track: TrackSettings, index: number, settingsView = false, pendingMarker?: PendingTimelineMarker | null, markerActions?: ReactNode) {
    return (
      <TrackChannel
        key={track.id}
        track={track}
        index={index}
        playing={Boolean(playing[track.id])}
        paused={Boolean(paused[track.id])}
        progress={progress[track.id] ?? 0}
        duration={duration[track.id] ?? 0}
        currentTime={currentTime[track.id] ?? 0}
        dragging={drag?.trackId === track.id}
        dropTarget={drag?.targetId === track.id && drag.trackId !== track.id}
        fade={fades.setId === activeSet?.id ? fades.tracks[track.id] ?? null : null}
        onPointerDown={(event) => start(track.id, event)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={cancel}
        onMove={(direction) => moveTrack(track.id, direction)}
        onPlay={() => playTrack(track)}
        onPause={() => pauseTrack(track)}
        onStop={() => stopTrack(track)}
        onSeek={(fraction) => engine.seek(track.id, fraction)}
        onVolume={(volume) => {
          updateTrack(track.id, { volume })
          engine.setVolume(track.id, volume)
        }}
        onFade={(target, seconds) => {
          void engine.fade(track.id, target, seconds).catch((cause) => reportError('Unable to start the fade.', cause))
        }}
        onRemove={() => setRemoval({ type: 'track', track })}
        onSettings={() => {
          setSettingsTrackId(track.id)
          setView('track-settings')
        }}
        settingsView={settingsView}
        pendingMarker={pendingMarker}
        markerActions={markerActions}
      />
    )
  }

  const confirmation = removal && (
    <ConfirmDialog
      title={removal.type === 'track' ? 'Remove track?' : 'Delete live set?'}
      message={removal.type === 'track'
        ? `Remove "${removal.track.name}" from this live set?`
        : `Delete "${removal.set.name}" and its audio files? This cannot be undone.`}
      confirmLabel={removal.type === 'track' ? 'Remove track' : 'Delete set'}
      onConfirm={() => removal.type === 'track' ? removeTrack(removal.track) : deleteSavedSet(removal.set)}
      onCancel={() => setRemoval(null)}
    />
  )

  if (view === 'home') {
    return (
      <main className="home-screen">
        <header className="brand-header">
          <div className="brand-mark"><span /><span /><span /></div>
          <div>
            <p>OFFLINE LIVE AUDIO</p>
            <h1>LIVE MIXER</h1>
          </div>
        </header>

        <section className="home-actions">
          <div className="set-list">
            <div className="section-heading">
              <span>LIVE SETS</span>
              <span>{sets.length.toString().padStart(2, '0')}</span>
            </div>
            {sets.length === 0 ? (
              <div className="empty-state">NO SAVED SETS</div>
            ) : sets.map((set) => (
              <article className="saved-set" key={set.id}>
                <button className="saved-set-open" onClick={() => openSet(set)}>
                  <strong>{set.name}</strong>
                  <span>{set.tracks.length} {set.tracks.length === 1 ? 'track' : 'tracks'} · {new Date(set.updatedAt).toLocaleDateString('en')}</span>
                </button>
                <button className="saved-set-delete" onClick={() => setRemoval({ type: 'set', set })} title="Delete set" aria-label="Delete set">×</button>
              </article>
            ))}
          </div>

          <div className="new-set-panel">
            <label htmlFor="new-set-name">NEW LIVE SET</label>
            <input
              id="new-set-name"
              value={newSetName}
              onChange={(event) => setNewSetName(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && createSet()}
              placeholder="Set name"
            />
            <button className="primary-button" onClick={createSet} disabled={!newSetName.trim()}>
              CREATE SET
            </button>
            <div className="divider"><span>or</span></div>
            <button className="secondary-button" onClick={startTemporary}>
              TEMPORARY SESSION
            </button>
          </div>
        </section>
        {confirmation}
      </main>
    )
  }

  if (!activeSet) return null

  if (view === 'track-settings') {
    const index = activeSet.tracks.findIndex((track) => track.id === settingsTrackId)
    const track = activeSet.tracks[index]
    if (track) {
      return (
        <TrackSettingsPage
          key={track.id}
          track={track}
          controls={(automation, pending, markerActions) => renderTrack({ ...track, automation }, index, true, pending, markerActions)}
          currentTime={currentTime[track.id] ?? 0}
          duration={duration[track.id] ?? 0}
          error={error}
          onBack={() => setView('mixer')}
          onReadPosition={() => engine.getEntry(track.id)?.element.currentTime ?? 0}
          onApply={(patch) => {
            engine.configureAutomation(track.id, patch.automation)
            updateTrack(track.id, patch)
          }}
        />
      )
    }
  }

  if (view === 'settings') {
    return (
      <MasterSettings
        setName={activeSet.name}
        fadeUpDuration={activeSet.fadeUpDuration}
        fadeDownDuration={activeSet.fadeDownDuration}
        onCancel={() => setView('mixer')}
        onApply={(fadeUpDuration, fadeDownDuration) => {
          updateActive({ fadeUpDuration, fadeDownDuration })
          setView('mixer')
        }}
      />
    )
  }

  return (
    <main className="mixer-screen">
      <MixerHeader
        setName={activeSet.name}
        onHome={openHome}
        onAdd={() => fileInput.current?.click()}
        onSave={saveActiveSet}
        onSettings={() => setView('settings')}
      />
      <input
        ref={fileInput}
        className="file-input"
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        multiple
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          void importFiles(files)
        }}
      />
      {error && (
        <div className="mixer-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss alert">×</button>
        </div>
      )}
      <section className="mixer-main">
        <div className="track-list" ref={listRef}>
          {activeSet.tracks.length === 0 ? (
            <div className="empty-mixer">
              <span>01</span>
              <strong>No tracks</strong>
            </div>
          ) : activeSet.tracks.map((track, index) => renderTrack(track, index))}
        </div>
      </section>

      <MasterPanel
        fade={fades.setId === activeSet.id ? fades.master : null}
        volume={activeSet.masterVolume}
        fadeDownDuration={activeSet.fadeDownDuration}
        fadeUpDuration={activeSet.fadeUpDuration}
        onVolume={(volume) => {
          updateActive({ masterVolume: volume })
          engine.setMasterVolume(volume)
        }}
        onFade={(target, duration) => {
          void engine.fadeMaster(target, duration).catch((cause) => reportError('Unable to start the master fade.', cause))
        }}
      />

      <footer className="transport-footer">
        <button className="footer-stop" onClick={stopAll} title="Stop all" aria-label="Stop all">■</button>
      </footer>
      {confirmation}
    </main>
  )
}
