import { useId, useState } from 'react'
import type { TrackSettings } from '../types'
import type { FadeDirection } from '../audioEngine'
import { FadeButton } from './FadeButton'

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
  onLoop: (loop: boolean) => void
  onRemove: () => void
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return '0:00'
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`
}

export function TrackChannel({
  track, index, playing, paused, progress, duration, currentTime, dragging, dropTarget, fade,
  onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onMove, onPlay, onPause, onStop, onSeek,
  onVolume, onFade, onLoop, onRemove,
}: Props) {
  const [expanded, setExpanded] = useState(false)
  const controlsId = useId()

  return (
    <article
      className={`track-channel ${playing ? 'is-playing' : ''} ${dragging ? 'is-dragging' : ''} ${dropTarget ? 'is-drop-target' : ''}`}
      data-track-id={track.id}
    >
      <div className="track-heading">
        <button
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
        </button>
        <div className="track-title" title={track.name}>
          <span className={`led ${playing ? 'on' : ''}`} />
          <span className="track-name" tabIndex={0} role="region" aria-label={`Track title: ${track.name}`}>{track.name}</span>
        </div>
        <button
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
        </button>
        <button className="icon-button danger ghost" onClick={onRemove} title="Remove" aria-label={`Remove ${track.name}`}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>

      <div className="track-playback">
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
          <button className={`transport-button loop ${track.loop ? 'active' : ''}`} onClick={() => onLoop(!track.loop)} title="Loop" aria-label="Loop" aria-pressed={track.loop}>↻</button>
        </div>

        <div className="time-row">
          <input
            className="progress-slider"
            type="range"
            min="0"
            max="1000"
            value={Math.round(progress * 1000)}
            onChange={(event) => onSeek(Number(event.target.value) / 1000)}
            aria-label={`Playback position for ${track.name}`}
            style={{ '--progress': `${progress * 100}%` } as React.CSSProperties}
          />
          <div className="time-display">{formatTime(currentTime)} / {formatTime(duration)}</div>
        </div>
      </div>

      <div id={controlsId} className="track-details" hidden={!expanded}>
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
        </div>
      </div>
    </article>
  )
}
