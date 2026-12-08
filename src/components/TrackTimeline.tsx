import type { CSSProperties } from 'react'
import { labelMarkers } from '../markerLabels'
import type { TrackMarker } from '../types'
import { TrackWaveform } from './TrackWaveform'
import { visibleMarkerRange, type TimelineViewport } from '../timelineViewport'

export type PendingTimelineMarker = {
  kind: TrackMarker['kind']
  start: number
}

type Props = {
  name: string
  progress: number
  duration: number
  markers: TrackMarker[]
  enabled: boolean
  pending?: PendingTimelineMarker | null
  draft?: boolean
  view?: 'full' | 'progress' | 'markers'
  waveformFileId?: string
  viewport?: TimelineViewport
  onSeek: (fraction: number) => void
}

const kinds = [
  { kind: 'fade-in', label: 'Fade in', short: 'IN' },
  { kind: 'fade-out', label: 'Fade out', short: 'OUT' },
  { kind: 'loop', label: 'Loop', short: 'LOOP' },
] as const

function markerDescription(marker: TrackMarker, label: string) {
  const detail = marker.kind === 'loop'
    ? marker.passes === null ? 'infinite loop' : `${marker.passes} total passes`
    : `target ${marker.targetVolume}%`
  return `${label}: ${marker.start.toFixed(3)} s to ${marker.end.toFixed(3)} s, ${detail}`
}

export function TrackTimeline({ name, progress, duration, markers, enabled, pending, draft = false, view = 'full', waveformFileId, viewport = { start: 0, end: 1 }, onSeek }: Props) {
  const ready = Number.isFinite(duration) && duration > 0
  const fraction = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0
  const visible = ready ? labelMarkers(markers).filter(({ marker }) =>
    Number.isFinite(marker.start) && Number.isFinite(marker.end)
    && marker.start >= 0 && marker.end > marker.start && marker.end <= duration) : []
  const pendingVisible = ready && pending && Number.isFinite(pending.start) && pending.start >= 0 && pending.start <= duration
  const showMarkers = view !== 'progress' && (markers.length > 0 || pending != null)
  const windowWidth = viewport.end - viewport.start
  const playheadPosition = (fraction - viewport.start) / windowWidth * 100
  const playheadVisible = fraction >= viewport.start && fraction <= viewport.end
  const pendingPosition = pendingVisible ? (pending.start / duration - viewport.start) / windowWidth * 100 : -1
  const preciseSeek = waveformFileId != null

  if (view === 'markers' && !showMarkers) return null
  const slider = (
    <input
      className="progress-slider"
      type="range"
      min={preciseSeek && ready ? viewport.start * duration : 0}
      max={preciseSeek && ready ? viewport.end * duration : 1000}
      step={preciseSeek ? 0.001 : 1}
      disabled={!ready}
      value={preciseSeek ? Math.min(viewport.end, Math.max(viewport.start, fraction)) * (ready ? duration : 0) : Math.round(fraction * 1000)}
      onChange={(event) => onSeek(Number(event.target.value) / (preciseSeek ? duration : 1000))}
      aria-label={`Playback position for ${name}`}
      aria-valuetext={ready ? `${(fraction * duration).toFixed(3)} seconds` : undefined}
      style={{ '--progress': `${Math.min(100, Math.max(0, playheadPosition))}%` } as CSSProperties}
    />
  )

  return (
    <div className="track-timeline">
      {view !== 'markers' && (waveformFileId
        ? <TrackWaveform fileId={waveformFileId} progress={fraction} viewport={viewport}>{slider}</TrackWaveform>
        : slider)}
      {showMarkers && (
        <div className="timeline-annotations" role="group" aria-label={`Markers for ${name}`}>
          <div className="timeline-legend">
            {kinds.map(({ kind, label, short }) => <span className={`timeline-key ${kind}`} title={label} key={kind}>{short}</span>)}
            {draft && <span>Draft</span>}
            {!enabled && <span>Markers off</span>}
          </div>
          {ready ? (
            <>
              <div className={`timeline-lanes ${enabled ? '' : 'markers-disabled'}`}>
                {kinds.map(({ kind, label }) => (
                  <div className={`timeline-lane ${kind}`} key={kind} role="group" aria-label={`${label} markers`}>
                    {visible.filter(({ marker }) => marker.kind === kind).map(({ marker, label: markerLabel }) => {
                      const range = visibleMarkerRange(marker.start / duration, marker.end / duration, viewport)
                      if (!range) return null
                      return (
                        <button
                          key={marker.id}
                          type="button"
                          className="timeline-region"
                          style={{ left: `${range.left}%`, width: `${range.width}%` }}
                          title={`${markerDescription(marker, markerLabel)}. Seek to start`}
                          aria-label={`${markerDescription(marker, markerLabel)}. Seek to start`}
                          onClick={() => onSeek(marker.start / duration)}
                        ><span className="timeline-region-label">{markerLabel}</span></button>
                      )
                    })}
                    {pendingVisible && pending.kind === kind && pendingPosition >= 0 && pendingPosition <= 100 && (
                      <span className="timeline-pending" style={{ left: `${pendingPosition}%` }} title={`Pending ${label.toLowerCase()} start at ${pending.start.toFixed(3)} s`} />
                    )}
                  </div>
                ))}
                {playheadVisible && <span className="timeline-playhead" style={{ left: `${playheadPosition}%` }} aria-hidden="true" />}
              </div>
              <div className="timeline-bounds" aria-hidden="true"><span>{viewport.start === 0 ? '0' : (viewport.start * duration).toFixed(3)} s</span><span>{(viewport.end * duration).toFixed(3)} s</span></div>
              {visible.length !== markers.length && <p className="timeline-pending-label">Some marker positions are invalid. Check their start and end points.</p>}
              {pendingVisible && <p className="timeline-pending-label" role="status">Pending {kinds.find((item) => item.kind === pending.kind)!.label.toLowerCase()} start: {pending.start.toFixed(3)} s</p>}
              {visible.length > 0 && (
                <details className="timeline-points">
                  <summary>Marker details ({visible.length})</summary>
                  <ul>
                    {visible.map(({ marker, label }) => (
                      <li key={marker.id} className={marker.kind}>
                        <div className="marker-detail-header">
                          <strong>{label}</strong>
                          <span className="marker-detail-target">
                            {marker.kind === 'loop'
                              ? marker.passes === null ? 'Infinite loop' : `${marker.passes} total passes`
                              : `${marker.targetVolume}%`}
                          </span>
                        </div>
                        <div className="marker-detail-interval">
                          <button type="button" title={`Seek to start of ${label}`} onClick={() => onSeek(marker.start / duration)} aria-label={`Seek to start of ${markerDescription(marker, label)}`}>{marker.start.toFixed(3)} s</button>
                          <span aria-hidden="true">-</span>
                          <button type="button" title={`Seek to end of ${label}`} onClick={() => onSeek(marker.end / duration)} aria-label={`Seek to end of ${markerDescription(marker, label)}`}>{marker.end.toFixed(3)} s</button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          ) : <p className="timeline-pending-label">Marker positions will appear when the track duration is available.</p>}
        </div>
      )}
    </div>
  )
}
