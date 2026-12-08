import { markerNames } from '../markerLabels'
import type { TrackMarker } from '../types'

type Props = {
  kind: TrackMarker['kind']
  endpoint: 'start' | 'end'
  onClick: () => void
}

export function MarkerCaptureButton({ kind, endpoint, onClick }: Props) {
  const label = `Mark ${markerNames[kind].toLowerCase()} ${endpoint}`
  const path = endpoint === 'end'
    ? 'M15 3v14M3 10h9M9 7l3 3-3 3'
    : kind === 'loop'
      ? 'M16 7H6a3 3 0 0 0-3 3v2M13 4l3 3-3 3M4 13h10a3 3 0 0 0 3-3V8M7 10l-3 3 3 3'
      : kind === 'fade-in' ? 'M3 16h14V4L3 16z' : 'M3 4v12h14L3 4z'

  return (
    <button className={`icon-button ${kind}`} type="button" aria-label={label} title={label} onClick={onClick}>
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  )
}
