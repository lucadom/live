import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createElement, isValidElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
after(() => vite.close())
const { zoomViewport, visibleMarkerRange } = await vite.ssrLoadModule('/src/timelineViewport.ts')
const { TrackTimeline } = await vite.ssrLoadModule('/src/components/TrackTimeline.tsx')
const { ZoomableTrackTimeline } = await vite.ssrLoadModule('/src/components/ZoomableTrackTimeline.tsx')

test('zoom centers on the playhead and preserves the window size at song boundaries', () => {
  assert.deepEqual(zoomViewport(1, 0.9), { start: 0, end: 1 })
  assert.deepEqual(zoomViewport(4, 0.5), { start: 0.375, end: 0.625 })
  assert.deepEqual(zoomViewport(4, 0), { start: 0, end: 0.25 })
  assert.deepEqual(zoomViewport(4, 1), { start: 0.75, end: 1 })
  assert.deepEqual(zoomViewport(64, 1), { start: 0.96875, end: 1 })
})

test('marker regions are projected, clipped, or hidden within the zoom window', () => {
  const viewport = { start: 0.25, end: 0.5 }
  assert.deepEqual(visibleMarkerRange(0.3125, 0.375, viewport), { left: 25, width: 25 })
  assert.deepEqual(visibleMarkerRange(0.125, 0.375, viewport), { left: 0, width: 50 })
  assert.deepEqual(visibleMarkerRange(0.375, 0.75, viewport), { left: 50, width: 50 })
  assert.deepEqual(visibleMarkerRange(0, 1, viewport), { left: 0, width: 100 })
  assert.equal(visibleMarkerRange(0, 0.25, viewport), null)
  assert.equal(visibleMarkerRange(0.5, 1, viewport), null)
})

test('zoomed seeking uses absolute seconds and keeps waveform, markers and playhead aligned', () => {
  const seeks = []
  const props = {
    name: 'Intro', duration: 100, progress: 0.375, enabled: true, waveformFileId: 'audio',
    viewport: { start: 0.25, end: 0.5 }, pending: { kind: 'loop', start: 31.25 },
    markers: [{ id: 'up', kind: 'fade-in', start: 31.25, end: 37.5, targetVolume: 80 }],
    onSeek: (fraction) => seeks.push(fraction),
  }
  const markup = renderToStaticMarkup(createElement(TrackTimeline, props))
  assert.match(markup, /viewBox="250 0 250 100"/)
  assert.match(markup, /min="25" max="50" step="0.001"/)
  assert.match(markup, /class="timeline-playhead" style="left:50%"/)
  assert.match(markup, /class="timeline-pending" style="left:25%"/)
  assert.match(markup, /class="timeline-region" style="left:25%;width:25%"/)
  const tree = TrackTimeline(props)
  function visit(node) {
    if (Array.isArray(node)) node.forEach(visit)
    else if (isValidElement(node)) {
      if (node.type === 'input') node.props.onChange({ target: { value: '31.251' } })
      visit(node.props.children)
    }
  }
  visit(tree)
  assert.deepEqual(seeks, [0.31251])
  const offscreen = renderToStaticMarkup(createElement(TrackTimeline, { ...props, progress: 0.9 }))
  assert.doesNotMatch(offscreen, /class="timeline-playhead"/)
})

test('settings expose zoom and fit controls without submitting the settings form', () => {
  const markup = renderToStaticMarkup(createElement(ZoomableTrackTimeline, {
    name: 'Intro', duration: 100, progress: 0.5, enabled: true,
    waveformFileId: 'audio', markers: [], onSeek() {},
  }))
  assert.match(markup, /type="button" aria-label="Zoom in"/)
  assert.match(markup, /type="button" aria-label="Zoom out" disabled=""/)
  for (const label of ['Zoom out', 'Zoom in', 'Fit song', 'Show playhead']) {
    assert.ok(markup.includes(`aria-label="${label}"`))
    assert.ok(markup.includes(`title="${label}"`))
  }
  assert.equal((markup.match(/class="icon-button"/g) ?? []).length, 4)
  for (const [button] of markup.matchAll(/<button class="icon-button"[\s\S]*?<\/button>/g)) {
    assert.match(button, /<svg[^>]*aria-hidden="true"/)
  }
  assert.doesNotMatch(markup, />Fit song<|>Show playhead</)
})
