export function reorderTracks<T extends { id: string }>(tracks: T[], fromId: string, toId: string): T[] {
  const from = tracks.findIndex((track) => track.id === fromId)
  const to = tracks.findIndex((track) => track.id === toId)
  if (from < 0 || to < 0 || from === to) return tracks
  const reordered = [...tracks]
  const [track] = reordered.splice(from, 1)
  reordered.splice(to, 0, track)
  return reordered
}
