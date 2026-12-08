import { sortMarkers } from './trackAutomation'
import type { TrackMarker } from './types'

export const markerNames = { 'fade-in': 'Fade in', 'fade-out': 'Fade out', loop: 'Loop' }

export function labelMarkers(markers: TrackMarker[]) {
  const counts = { 'fade-in': 0, 'fade-out': 0, loop: 0 }
  return sortMarkers(markers).map((marker) => ({
    marker,
    label: `${markerNames[marker.kind]} ${++counts[marker.kind]}`,
  }))
}
