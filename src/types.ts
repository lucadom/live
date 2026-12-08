export type TrackSettings = {
  id: string
  fileId: string
  name: string
  volume: number
  loop: boolean
  fadeDownDuration: number
  fadeUpDuration: number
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
