import { useEffect, useRef, useState, type PointerEvent } from 'react'

type Drag = {
  pointerId: number
  trackId: string
  x: number
  y: number
  startX: number
  startY: number
  moved: boolean
  targetId: string | null
}

export function useTrackDrag(onReorder: (fromId: string, toId: string) => void, scope: string) {
  const listRef = useRef<HTMLDivElement>(null)
  const current = useRef<Drag | null>(null)
  const frame = useRef<number | null>(null)
  const [drag, setDrag] = useState<{ trackId: string; targetId: string | null } | null>(null)

  function targetAt(x: number, y: number) {
    const list = listRef.current
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-track-id]')
    return element && list?.contains(element) ? element.dataset.trackId ?? null : null
  }

  function stop() {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
    current.current = null
    setDrag(null)
  }

  useEffect(() => {
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      frame.current = null
      current.current = null
      setDrag(null)
    }
  }, [scope])

  function updateTarget() {
    const active = current.current
    if (!active) return
    const targetId = targetAt(active.x, active.y)
    if (targetId !== active.targetId) {
      active.targetId = targetId
      setDrag({ trackId: active.trackId, targetId })
    }
  }

  function scroll() {
    const active = current.current
    const list = listRef.current
    if (!active || !list) return
    const rect = list.getBoundingClientRect()
    if (active.x >= rect.left && active.x <= rect.right && active.y >= rect.top && active.y <= rect.bottom) {
      const edge = Math.min(60, rect.height / 3)
      if (active.y < rect.top + edge) list.scrollTop -= 12
      else if (active.y > rect.bottom - edge) list.scrollTop += 12
    }
    updateTarget()
    frame.current = requestAnimationFrame(scroll)
  }

  function start(trackId: string, event: PointerEvent<HTMLButtonElement>) {
    if (current.current || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    current.current = {
      pointerId: event.pointerId, trackId, x: event.clientX, y: event.clientY,
      startX: event.clientX, startY: event.clientY, moved: false, targetId: trackId,
    }
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const active = current.current
    if (!active || active.pointerId !== event.pointerId) return
    active.x = event.clientX
    active.y = event.clientY
    if (!active.moved) {
      if (Math.hypot(active.x - active.startX, active.y - active.startY) < 5) return
      active.moved = true
      setDrag({ trackId: active.trackId, targetId: active.targetId })
      frame.current = requestAnimationFrame(scroll)
    }
    updateTarget()
  }

  function end(event: PointerEvent<HTMLButtonElement>) {
    const active = current.current
    if (!active || active.pointerId !== event.pointerId) return
    const targetId = targetAt(event.clientX, event.clientY)
    if (active.moved && targetId) onReorder(active.trackId, targetId)
    stop()
  }

  function cancel(event: PointerEvent<HTMLButtonElement>) {
    if (current.current?.pointerId === event.pointerId) stop()
  }

  return { listRef, drag, start, move, end, cancel }
}
