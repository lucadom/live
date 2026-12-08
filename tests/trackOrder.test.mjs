import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
after(() => vite.close())
const { reorderTracks } = await vite.ssrLoadModule('/src/trackOrder.ts')
const { TrackChannel } = await vite.ssrLoadModule('/src/components/TrackChannel.tsx')

test('moving tracks in either direction preserves their data and does not mutate the original order', () => {
  const tracks = [{ id: 'a', volume: 20 }, { id: 'b', volume: 40 }, { id: 'c', volume: 60 }]
  assert.deepEqual(reorderTracks(tracks, 'a', 'c'), [tracks[1], tracks[2], tracks[0]])
  assert.deepEqual(reorderTracks(tracks, 'c', 'a'), [tracks[2], tracks[0], tracks[1]])
  assert.deepEqual(tracks.map((track) => track.id), ['a', 'b', 'c'])
})

test('dropping on the same track or an invalid target leaves the order unchanged', () => {
  const tracks = [{ id: 'a' }, { id: 'b' }]
  assert.equal(reorderTracks(tracks, 'a', 'a'), tracks)
  assert.equal(reorderTracks(tracks, 'missing', 'b'), tracks)
  assert.equal(reorderTracks(tracks, 'a', 'missing'), tracks)
})

test('each track exposes a labelled reorder handle and a hit-test target', () => {
  const track = { id: 'a', name: 'Intro', volume: 100, loop: false, fadeDownDuration: 5, fadeUpDuration: 5 }
  const markup = renderToStaticMarkup(createElement(TrackChannel, {
    track, index: 0, playing: false, paused: false, progress: 0, duration: 0,
    currentTime: 0, dragging: false, dropTarget: true, fade: null,
  }))
  assert.match(markup, /data-track-id="a"/)
  assert.match(markup, /class="track-order"/)
  assert.match(markup, /aria-label="Reorder Intro, position 1\. Use the up and down arrow keys"/)
  assert.match(markup, /is-drop-target/)
  assert.doesNotMatch(markup, /draggable="true"/)
})
