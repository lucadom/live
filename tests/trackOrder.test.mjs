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
  const track = { id: 'a', name: 'Intro', volume: 100, loop: false, fadeDownDuration: 5, fadeUpDuration: 5, automation: { enabled: false, initialVolume: 100, markers: [] } }
  const markup = renderToStaticMarkup(createElement(TrackChannel, {
    track, index: 0, playing: false, paused: false, progress: 0, duration: 0,
    currentTime: 0, dragging: false, dropTarget: true, fade: null,
  }))
  assert.match(markup, /data-track-id="a"/)
  assert.match(markup, /class="track-order"/)
  assert.match(markup, /aria-label="Reorder Intro, position 1\. Use the up and down arrow keys"/)
  assert.match(markup, /is-drop-target/)
  assert.doesNotMatch(markup, /draggable="true"/)
  assert.ok(markup.indexOf('aria-label="Settings for Intro"') > markup.indexOf('aria-label="Fade in"'))
  assert.ok(markup.indexOf('class="transport"') < markup.indexOf('class="track-timeline"'))
  assert.doesNotMatch(markup, /aria-label="Loop"/)
})

test('the settings preview keeps transport, seeking, volume and fades visible without mixer-only actions', () => {
  const markup = renderToStaticMarkup(createElement(TrackChannel, {
    track: { id: 'a', fileId: 'audio', name: 'Intro', volume: 20, loop: false, fadeDownDuration: 3, fadeUpDuration: 3, automation: { enabled: false, initialVolume: 20, markers: [] } },
    index: 0, playing: true, paused: false, progress: 0.4, duration: 100,
    currentTime: 40, dragging: false, dropTarget: false, fade: null, settingsView: true,
    markerActions: createElement('div', { className: 'marker-capture-actions', 'aria-label': 'Create markers' }, 'Capture markers'),
  }))
  for (const label of ['Stop', 'Pause', 'Playback position for Intro', 'Volume for Intro', 'Fade out', 'Fade in']) {
    assert.ok(markup.includes(`aria-label="${label}"`))
  }
  assert.doesNotMatch(markup, /hidden=""/)
  assert.doesNotMatch(markup, /aria-label="Loop"/)
  assert.doesNotMatch(markup, /aria-label="(Remove Intro|Settings for Intro|Reorder Intro)/)
  assert.ok(markup.indexOf('class="transport"') > markup.indexOf('class="time-display"'))
  assert.ok(markup.indexOf('class="transport"') < markup.indexOf('aria-label="Volume for Intro"'))
  assert.match(markup, /class="waveform-toolbar">[\s\S]*class="waveform-zoom"[\s\S]*<div class="time-display">0:40 \/ 1:40<\/div><\/div>/)
  assert.ok(markup.indexOf('class="time-display"') < markup.indexOf('class="track-waveform"'))
  assert.equal((markup.match(/class="time-display"/g) ?? []).length, 1)
  assert.match(markup, /class="track-transport-row"><div class="transport">[\s\S]*aria-label="Pause"[\s\S]*<\/button><\/div><div class="marker-capture-actions" aria-label="Create markers">/)
  assert.ok(markup.indexOf('aria-label="Create markers"') < markup.indexOf('aria-label="Volume for Intro"'))
})

test('mixer marker annotations belong to the collapsed volume panel while settings keep them above transport', () => {
  const props = {
    track: { id: 'a', name: 'Intro', volume: 20, loop: false, fadeDownDuration: 3, fadeUpDuration: 3,
      automation: { enabled: true, initialVolume: 20, markers: [
        { id: 'fade', kind: 'fade-in', start: 4, end: 7, targetVolume: 80 },
      ] } },
    index: 0, playing: false, paused: false, progress: 0, duration: 100,
    currentTime: 0, dragging: false, dropTarget: false, fade: null,
  }
  const mixer = renderToStaticMarkup(createElement(TrackChannel, props))
  const panelStart = mixer.indexOf('class="track-details" hidden=""')
  assert.ok(panelStart > 0)
  assert.ok(mixer.indexOf('aria-label="Playback position for Intro"') < panelStart)
  assert.ok(mixer.indexOf('aria-label="Markers for Intro"') > panelStart)
  assert.equal((mixer.match(/class="progress-slider"/g) ?? []).length, 1)
  assert.equal((mixer.match(/class="timeline-annotations"/g) ?? []).length, 1)

  const settings = renderToStaticMarkup(createElement(TrackChannel, { ...props, settingsView: true }))
  assert.ok(settings.indexOf('aria-label="Markers for Intro"') < settings.indexOf('class="transport"'))
  assert.equal((settings.match(/class="timeline-annotations"/g) ?? []).length, 1)
})
