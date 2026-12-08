import { useId, useState, type ReactNode } from 'react'
import type { TrackSettings } from '../types'
import type { FadeDirection } from '../audioEngine'
import { FadeButton } from './FadeButton'
import { TrackTimeline, type PendingTimelineMarker } from './TrackTimeline'
import { ZoomableTrackTimeline } from './ZoomableTrackTimeline'

type Props = {
  track: TrackSettings
  index: number
  playing: boolean
  paused: boolean
  progress: number
  duration: number
  currentTime: number
  dragging: boolean
  dropTarget: boolean
  fade: FadeDirection
  onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void
  onPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => void
  onPointerUp: (event: React.PointerEvent<HTMLButtonElement>) => void
  onPointerCancel: (event: React.PointerEvent<HTMLButtonElement>) => void
  onMove: (direction: -1 | 1) => void
  onPlay: () => void
  onPause: () => void
  onStop: () => void
  onSeek: (fraction: number) => void
  onVolume: (volume: number) => void
  onFade: (target: number, duration: number) => void
  onRemove: () => void
  onSettings: () => void
  settingsView?: boolean
  pendingMarker?: PendingTimelineMarker | null
  markerActions?: ReactNode
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return '0:00'
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`
}

export function TrackChannel({
  track, index, playing, paused, progress, duration, currentTime, dragging, dropTarget, fade,
  onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onMove, onPlay, onPause, onStop, onSeek,
  onVolume, onFade, onRemove, onSettings, settingsView = false, pendingMarker, markerActions,
}: Props) {
  const [expanded, setExpanded] = useState(false)
  const controlsId = useId()
  const timelineProps = {
    name: track.name,
    progress,
    duration,
    markers: track.automation.markers,
    enabled: track.automation.enabled,
    pending: pendingMarker,
    onSeek,
  }
  const timeDisplay = <div className="time-display">{formatTime(currentTime)} / {formatTime(duration)}</div>
  const transport = (
    <div className="transport">
      <button
        className={`transport-button ${playing ? 'stop' : 'play'}`}
        onClick={playing ? onStop : onPlay}
        title={playing ? 'Stop' : 'Play'}
        aria-label={playing ? 'Stop' : 'Play'}
      >{playing ? '■' : '▶'}</button>
      <button className={`transport-button pause ${paused ? 'active' : ''}`} onClick={onPause} title="Pause" aria-label="Pause">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <rect x="3" y="2" width="4" height="12" rx="1" />
          <rect x="9" y="2" width="4" height="12" rx="1" />
        </svg>
      </button>
    </div>
  )

  return (
    <article
      className={`track-channel ${playing ? 'is-playing' : ''} ${dragging ? 'is-dragging' : ''} ${dropTarget ? 'is-drop-target' : ''}`}
      data-track-id={track.id}
    >
      <div className={`track-heading ${settingsView ? 'settings-track-heading' : ''}`}>
        {!settingsView && <button
          type="button"
          className="track-order"
          title={`Track ${index + 1}: drag or use the arrow keys to reorder`}
          aria-label={`Reorder ${track.name}, position ${index + 1}. Use the up and down arrow keys`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onLostPointerCapture={onPointerCancel}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault()
              onMove(event.key === 'ArrowUp' ? -1 : 1)
            }
          }}
        >
          <span className="drag-grip" aria-hidden="true">⠿</span>
        </button>}
        <div className="track-title" title={track.name}>
          <span className={`led ${playing ? 'on' : ''}`} />
          <span className="track-name" tabIndex={0} role="region" aria-label={`Track title: ${track.name}`}>{track.name}</span>
        </div>
        {!settingsView && <button
          className="icon-button ghost track-expand"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-controls={controlsId}
          aria-label={`${expanded ? 'Hide' : 'Show'} volume and fades for ${track.name}`}
          title={expanded ? 'Hide volume and fades' : 'Show volume and fades'}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d={expanded ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} />
          </svg>
        </button>}
        {!settingsView && <button className="icon-button danger ghost" onClick={onRemove} title="Remove" aria-label={`Remove ${track.name}`}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>}
      </div>

      <div className="track-playback">
        {!settingsView && transport}

        <div className="time-row">
          {settingsView ? (
            <ZoomableTrackTimeline {...timelineProps} draft waveformFileId={track.fileId} timeDisplay={timeDisplay} />
          ) : (
            <>
              <TrackTimeline {...timelineProps} view="progress" />
              {timeDisplay}
            </>
          )}
        </div>
        {settingsView && <div className="track-transport-row">{transport}{markerActions}</div>}
      </div>

      <div id={controlsId} className="track-details" hidden={!settingsView && !expanded}>
        {!settingsView && (
          <TrackTimeline
            name={track.name}
            progress={progress}
            duration={duration}
            markers={track.automation.markers}
            enabled={track.automation.enabled}
            view="markers"
            onSeek={onSeek}
          />
        )}
        <div className="track-fader-row">
          <span className="signal-label" aria-hidden="true">🔊</span>
          <input
            className="volume-slider"
            type="range"
            min="0"
            max="100"
            step="any"
            value={track.volume}
            onChange={(event) => onVolume(Number(event.target.value))}
            aria-label={`Volume for ${track.name}`}
            style={{ '--value': `${track.volume}%` } as React.CSSProperties}
          />
          <div className="volume-display">{Math.round(track.volume)}%</div>
          <FadeButton direction="out" active={fade === 'out'} onClick={() => onFade(0, track.fadeDownDuration)} />
          <FadeButton direction="in" active={fade === 'in'} onClick={() => onFade(100, track.fadeUpDuration)} />
          {!settingsView && (
            <button type="button" className="icon-button track-settings-button" onClick={onSettings} title="Track settings" aria-label={`Settings for ${track.name}`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
                <circle cx="12" cy="12" r="7" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
