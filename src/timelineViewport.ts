export type TimelineViewport = { start: number; end: number }

export function zoomViewport(zoom: number, center: number): TimelineViewport {
  const width = 1 / Math.min(32, Math.max(1, zoom))
  const start = Math.max(0, Math.min(1 - width, center - width / 2))
  return { start, end: start + width }
}

export function visibleMarkerRange(start: number, end: number, viewport: TimelineViewport) {
  if (end <= viewport.start || start >= viewport.end) return null
  const width = viewport.end - viewport.start
  return {
    left: (Math.max(start, viewport.start) - viewport.start) / width * 100,
    width: (Math.min(end, viewport.end) - Math.max(start, viewport.start)) / width * 100,
  }
}
