import type { FadeMarker, TrackAutomation, TrackMarker } from './types'

export function createAutomation(volume: number): TrackAutomation {
  return { enabled: false, initialVolume: volume, markers: [] }
}

export function migrateTrackAutomation<T extends { volume: number; automation?: TrackAutomation }>(track: T) {
  return { ...track, automation: track.automation ?? createAutomation(track.volume) }
}

export function sortMarkers(markers: TrackMarker[]) {
  return [...markers].sort((a, b) => a.start - b.start || a.end - b.end)
}

export function validateAutomation(automation: TrackAutomation, duration?: number): string | null {
  if (!Number.isFinite(automation.initialVolume) || automation.initialVolume < 0 || automation.initialVolume > 100) {
    return 'Initial volume must be between 0% and 100%.'
  }
  const ids = new Set<string>()
  const fades: FadeMarker[] = []
  const loops: TrackMarker[] = []
  for (const marker of sortMarkers(automation.markers)) {
    if (!marker.id || ids.has(marker.id)) return 'Each marker pair must have a unique ID.'
    ids.add(marker.id)
    if (!Number.isFinite(marker.start) || !Number.isFinite(marker.end) || marker.start < 0 || marker.end <= marker.start) {
      return 'Each end marker must be after its start marker, at a valid position.'
    }
    if (duration !== undefined && Number.isFinite(duration) && duration > 0 && marker.end > duration) {
      return 'Markers must be within the track duration.'
    }
    if (marker.kind === 'loop') {
      if (marker.passes !== null && (!Number.isSafeInteger(marker.passes) || marker.passes < 1)) {
        return 'Loop passes must be a positive whole number, or infinite.'
      }
      if (loops.some((loop) => marker.start < loop.end)) return 'Loop sections cannot overlap.'
      loops.push(marker)
    } else {
      if (!Number.isFinite(marker.targetVolume) || marker.targetVolume < 0 || marker.targetVolume > 100) {
        return 'Fade target volume must be between 0% and 100%.'
      }
      if (fades.some((fade) => marker.start < fade.end)) return 'Fade sections cannot overlap.'
      const from = fades.at(-1)?.targetVolume ?? automation.initialVolume
      if ((marker.kind === 'fade-in' && marker.targetVolume < from) || (marker.kind === 'fade-out' && marker.targetVolume > from)) {
        return 'A fade-in target cannot be lower than its starting volume; a fade-out target cannot be higher.'
      }
      fades.push(marker)
    }
  }
  return null
}

export function automationVolumeAt(automation: TrackAutomation, time: number) {
  let volume = automation.initialVolume
  let key = 'initial'
  for (const marker of sortMarkers(automation.markers)) {
    if (marker.kind === 'loop') continue
    if (time < marker.start) break
    if (time < marker.end) {
      const fraction = (time - marker.start) / (marker.end - marker.start)
      return {
        volume: volume + (marker.targetVolume - volume) * fraction,
        target: marker.targetVolume,
        end: marker.end,
        key: marker.id,
      }
    }
    volume = marker.targetVolume
    key = `after:${marker.id}`
  }
  return { volume, target: volume, end: time, key }
}

export function nextAutomationBoundary(automation: TrackAutomation, time: number) {
  return Math.min(Infinity, ...automation.markers.flatMap((marker) => [marker.start, marker.end]).filter((at) => at > time))
}
