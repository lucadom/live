import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
after(() => vite.close())
const { waveformPath } = await vite.ssrLoadModule('/src/waveform.ts')
const { TrackTimeline } = await vite.ssrLoadModule('/src/components/TrackTimeline.tsx')

test('waveform preserves positive and negative peaks from every channel and the last sample', () => {
  assert.equal(waveformPath([
    new Float32Array([0, 0.5, 0, -0.5, 0]),
    new Float32Array([-1, 0, 1, 0, 1]),
  ], 2), 'M250.00,27.00V96.00M750.00,4.00V73.00')
})

test('waveform handles silence, short audio, empty data and clipped peaks', () => {
  assert.equal(waveformPath([new Float32Array([0])]), 'M500.00,50.00V50.00')
  assert.equal(waveformPath([new Float32Array([2, -2])], 1), 'M500.00,4.00V96.00')
  assert.equal(waveformPath([]), '')
  assert.equal(waveformPath([new Float32Array()]), '')
  assert.throws(() => waveformPath([new Float32Array([1])], 0), /resolution/)
  assert.throws(() => waveformPath([new Float32Array([1]), new Float32Array()]), /equal lengths/)
})

test('settings waveform keeps an accessible seek control and aligned marker regions', () => {
  const props = {
    name: 'Intro', duration: 100, progress: 0.4, enabled: true, onSeek() {},
    markers: [{ id: 'up', kind: 'fade-in', start: 4, end: 7, targetVolume: 80 }],
  }
  const markup = renderToStaticMarkup(createElement(TrackTimeline, { ...props, waveformFileId: 'audio' }))
  assert.match(markup, /class="track-waveform"/)
  assert.match(markup, /aria-label="Playback position for Intro"/)
  assert.match(markup, /class="waveform-cursor" x1="400" x2="400"/)
  const width = Number(markup.match(/class="timeline-region" style="left:4%;width:([\d.]+)%"/)[1])
  assert.ok(Math.abs(width - 3) < 0.00001)
  assert.match(markup, /Generating waveform/)
  const mixer = renderToStaticMarkup(createElement(TrackTimeline, props))
  assert.doesNotMatch(mixer, /class="track-waveform"/)
})
