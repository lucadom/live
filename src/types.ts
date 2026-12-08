export type FadeMarker = {
  id: string
  kind: 'fade-in' | 'fade-out'
  start: number
  end: number
  targetVolume: number
}

export type LoopMarker = {
  id: string
  kind: 'loop'
  start: number
  end: number
  passes: number | null
}

export type TrackMarker = FadeMarker | LoopMarker

export type TrackAutomation = {
  enabled: boolean
  initialVolume: number
  markers: TrackMarker[]
}

export type TrackSettings = {
  id: string
  fileId: string
  name: string
  volume: number
  loop: boolean
  fadeDownDuration: number
  fadeUpDuration: number
  automation: TrackAutomation
}

export type LiveSet = {
  id: string
  name: string
  tracks: TrackSettings[]
  masterVolume: number
  fadeDownDuration: number
  fadeUpDuration: number
  updatedAt: number
}

export type StoredAudio = {
  id: string
  name: string
  blob: Blob
}
