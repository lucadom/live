import { useState, type ComponentProps, type ReactNode } from 'react'
import { zoomViewport } from '../timelineViewport'
import { TrackTimeline } from './TrackTimeline'

type Props = ComponentProps<typeof TrackTimeline> & { timeDisplay?: ReactNode }

export function ZoomableTrackTimeline({ timeDisplay, ...props }: Props) {
  const [window, setWindow] = useState({ zoom: 1, center: 0.5 })
  const viewport = zoomViewport(window.zoom, window.center)
  const ready = Number.isFinite(props.duration) && props.duration > 0

  function zoomTo(zoom: number) {
    const next = zoomViewport(zoom, props.progress)
    setWindow({ zoom, center: (next.start + next.end) / 2 })
  }

  return (
    <div className="zoomable-timeline">
      <div className="waveform-toolbar">
        <div className="waveform-zoom" role="group" aria-label="Waveform zoom">
          <button className="icon-button" type="button" aria-label="Zoom out" disabled={!ready || window.zoom === 1} title="Zoom out" onClick={() => zoomTo(window.zoom / 2)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="M4 8h8" />
            </svg>
          </button>
          <span>{window.zoom}x</span>
          <button className="icon-button" type="button" aria-label="Zoom in" disabled={!ready || window.zoom === 32} title="Zoom in" onClick={() => zoomTo(window.zoom * 2)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="M4 8h8M8 4v8" />
            </svg>
          </button>
          <button className="icon-button" type="button" aria-label="Fit song" disabled={window.zoom === 1} title="Fit song" onClick={() => zoomTo(1)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 3v10M14 3v10M6 5L3 8l3 3M10 5l3 3-3 3M3 8h10" />
            </svg>
          </button>
          <button className="icon-button" type="button" aria-label="Show playhead" disabled={!ready || window.zoom === 1} title="Show playhead" onClick={() => zoomTo(window.zoom)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 3v10M1 8h4L3 6M5 8l-2 2M15 8h-4l2-2M11 8l2 2" />
              <path d="M6 2h4L8 4z" fill="currentColor" />
            </svg>
          </button>
        </div>
        {timeDisplay}
      </div>
      {window.zoom > 1 && (
        <label className="waveform-navigation">
          Visible section: {(viewport.start * props.duration).toFixed(3)} - {(viewport.end * props.duration).toFixed(3)} s
          <input type="range" min="0" max={1 - 1 / window.zoom} step="any"
            value={viewport.start} aria-label="Move visible waveform section"
            onChange={(event) => setWindow({ zoom: window.zoom, center: Number(event.target.value) + 0.5 / window.zoom })} />
        </label>
      )}
      <TrackTimeline {...props} viewport={viewport} onSeek={(fraction) => {
        if (fraction < viewport.start || fraction > viewport.end) {
          setWindow({ zoom: window.zoom, center: fraction })
        }
        props.onSeek(fraction)
      }} />
    </div>
  )
}
