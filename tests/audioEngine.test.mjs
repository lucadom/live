import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
after(() => vite.close())
const { AudioEngine } = await vite.ssrLoadModule('/src/audioEngine.ts')
const { FadeButton } = await vite.ssrLoadModule('/src/components/FadeButton.tsx')

class MockParam {
  constructor(context) {
    this.context = context
    this.base = 1
  }
  get value() {
    if (this.staleValue !== undefined) return this.staleValue
    return this.renderedValue
  }
  get renderedValue() {
    if (!this.ramp) return this.base
    const { from, to, start, end } = this.ramp
    const fraction = Math.min(1, Math.max(0, (this.context.currentTime - start) / (end - start)))
    return from + (to - from) * fraction
  }
  set value(value) { this.base = value }
  cancelScheduledValues() { this.ramp = undefined }
  cancelAndHoldAtTime() {
    const value = this.value
    this.ramp = undefined
    this.base = value
  }
  setValueAtTime(value) { this.base = value }
  linearRampToValueAtTime(to, end) {
    this.ramp = { from: this.renderedValue, to, start: this.context.currentTime, end }
  }
}

class MockContext {
  currentTime = 0
  state = 'running'
  destination = {}
  createGain() { return { gain: new MockParam(this), connect() {} } }
  createMediaElementSource() { return { connect() {} } }
}

globalThis.AudioContext = MockContext
globalThis.Audio = class extends EventTarget {
  currentTime = 0
  duration = 100
  paused = true
  ended = false
  constructor(src) { super(); this.src = src }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')) }
  async play() { this.paused = false; this.ended = false; this.dispatchEvent(new Event('playing')) }
}

test('registering audio does not wait for a suspended context, and play starts within the gesture', async (t) => {
  class SuspendedContext extends MockContext {
    state = 'suspended'
    resumeCalls = 0
    resume() {
      this.resumeCalls += 1
      return new Promise((resolve) => {
        this.finishResume = () => {
          this.state = 'running'
          resolve()
        }
      })
    }
  }
  globalThis.AudioContext = SuspendedContext
  t.after(() => { globalThis.AudioContext = MockContext })
  const engine = new AudioEngine()
  engine.register('track', new Blob())
  const entry = engine.getEntry('track')
  const context = entry.gain.gain.context
  assert.equal(context.resumeCalls, 0)
  engine.setVolume('track', 40)
  engine.setMasterVolume(60)
  assert.equal(engine.getSnapshot().tracks[0].volume, 40)
  assert.equal(engine.getSnapshot().masterVolume, 60)
  const playing = engine.play('track')
  assert.equal(context.resumeCalls, 1)
  assert.equal(entry.element.paused, false)
  context.finishResume()
  await playing
  assert.equal(engine.getSnapshot().tracks[0].playing, true)
  engine.unregisterSet()
})

test('a fade resumes a suspended context when invoked before playback', async (t) => {
  class SuspendedContext extends MockContext {
    state = 'suspended'
    async resume() { this.state = 'running' }
  }
  globalThis.AudioContext = SuspendedContext
  t.after(() => { globalThis.AudioContext = MockContext })
  const engine = new AudioEngine()
  engine.register('track', new Blob())
  await engine.fade('track', 0, 3)
  const context = engine.getEntry('track').gain.gain.context
  assert.equal(context.state, 'running')
  assert.equal(engine.getSnapshot().tracks[0].fade, 'out')
  engine.unregisterSet()
  const master = new AudioEngine()
  await master.fadeMaster(0, 3)
  assert.equal(master.getSnapshot().masterFade, 'out')
})

test('playback failures are propagated and leave the track paused', async () => {
  const engine = new AudioEngine()
  engine.register('track', new Blob())
  const entry = engine.getEntry('track')
  entry.element.play = async () => {
    entry.element.paused = false
    throw new Error('Playback denied')
  }
  await assert.rejects(engine.play('track'), /Playback denied/)
  assert.equal(entry.element.paused, true)
  engine.unregisterSet()
})

test('play/stop button state follows playback, pause, stop and track end', async () => {
  const engine = new AudioEngine()
  await engine.register('track', new Blob())
  const element = engine.getEntry('track').element
  assert.equal(engine.getSnapshot().tracks[0].playing, false)
  await engine.play('track')
  assert.equal(engine.getSnapshot().tracks[0].playing, true)
  element.currentTime = 20
  engine.pause('track')
  assert.equal(engine.getSnapshot().tracks[0].playing, false)
  await engine.play('track')
  assert.equal(element.currentTime, 20)
  engine.stop('track')
  assert.equal(element.currentTime, 0)
  assert.equal(engine.getSnapshot().tracks[0].playing, false)
  await engine.play('track')
  element.ended = true
  assert.equal(engine.getSnapshot().tracks[0].playing, false)
  engine.unregisterSet()
})

test('track and master snapshots follow independent proportional fades and reach their targets', async () => {
  const engine = new AudioEngine()
  await engine.register('track', new Blob(), 80)
  const context = engine.getEntry('track').gain.gain.context
  engine.setMasterVolume(60)
  context.currentTime = 0.01
  engine.fade('track', 0, 4)
  await engine.fadeMaster(100, 8)
  context.currentTime = 2.01
  assert.ok(Math.abs(engine.getSnapshot().tracks[0].volume - 30) < 0.00001)
  assert.ok(Math.abs(engine.getSnapshot().masterVolume - 85) < 0.00001)
  context.currentTime = 3.21
  assert.equal(engine.getSnapshot().tracks[0].volume, 0)
  assert.equal(engine.getSnapshot().masterVolume, 100)
  engine.unregisterSet()
})

test('reversing or cancelling a fade holds the current volume without jumping', async () => {
  const engine = new AudioEngine()
  await engine.register('track', new Blob())
  const context = engine.getEntry('track').gain.gain.context
  engine.fade('track', 0, 10)
  context.currentTime = 4
  engine.fade('track', 100, 4)
  assert.equal(engine.getSnapshot().tracks[0].volume, 60)
  context.currentTime = 4.8
  assert.ok(Math.abs(engine.getSnapshot().tracks[0].volume - 80) < 0.00001)
  engine.cancelFade('track')
  context.currentTime = 10
  assert.ok(Math.abs(engine.getSnapshot().tracks[0].volume - 80) < 0.00001)
  engine.unregisterSet()
})

test('manual volume changes override active fades', async () => {
  const engine = new AudioEngine()
  await engine.register('track', new Blob())
  const context = engine.getEntry('track').gain.gain.context
  engine.fade('track', 0, 10)
  await engine.fadeMaster(0, 10)
  context.currentTime = 3
  engine.setVolume('track', 35)
  engine.setMasterVolume(25)
  context.currentTime = 10
  assert.equal(engine.getSnapshot().tracks[0].volume, 35)
  assert.equal(engine.getSnapshot().masterVolume, 25)
  engine.unregisterSet()
})

test('master fade works before any track has been imported', async () => {
  const engine = new AudioEngine()
  engine.setMasterVolume(45)
  await engine.fadeMaster(0, 2)
  assert.equal(engine.getSnapshot().masterVolume, 45)
  assert.deepEqual(engine.getSnapshot().tracks, [])
})

for (const target of [0, 100]) {
  test(`pressing the same track fade button again holds volume (target ${target})`, async () => {
    const engine = new AudioEngine()
    await engine.register('track', new Blob(), 50)
    const context = engine.getEntry('track').gain.gain.context
    engine.fade('track', target, 10)
    context.currentTime = 4
    const held = engine.getSnapshot().tracks[0].volume
    engine.fade('track', target, 10)
    context.currentTime = 8
    assert.equal(engine.getSnapshot().tracks[0].volume, held)
    engine.fade('track', target, 2)
    context.currentTime = 10
    assert.equal(engine.getSnapshot().tracks[0].volume, target)
    engine.unregisterSet()
  })

  test(`pressing the same master fade button again holds volume (target ${target})`, async () => {
    const engine = new AudioEngine()
    await engine.register('track', new Blob())
    const context = engine.getEntry('track').gain.gain.context
    engine.setMasterVolume(50)
    await engine.fadeMaster(target, 10)
    context.currentTime = 4
    const held = engine.getSnapshot().masterVolume
    await engine.fadeMaster(target, 10)
    context.currentTime = 8
    assert.equal(engine.getSnapshot().masterVolume, held)
    await engine.fadeMaster(target, 2)
    context.currentTime = 10
    assert.equal(engine.getSnapshot().masterVolume, target)
    engine.unregisterSet()
  })
}

test('a manual volume adjustment clears the previous fade toggle state', async () => {
  const engine = new AudioEngine()
  await engine.register('track', new Blob())
  const context = engine.getEntry('track').gain.gain.context
  engine.fade('track', 0, 10)
  await engine.fadeMaster(0, 10)
  context.currentTime = 2
  engine.setVolume('track', 60)
  engine.setMasterVolume(40)
  context.currentTime = 2.01
  engine.fade('track', 0, 4)
  await engine.fadeMaster(0, 4)
  context.currentTime = 3.01
  assert.ok(Math.abs(engine.getSnapshot().tracks[0].volume - 35) < 0.00001)
  assert.ok(Math.abs(engine.getSnapshot().masterVolume - 15) < 0.00001)
  engine.unregisterSet()
})

test('fade indicators follow direction, cancellation, manual changes and completion', async () => {
  const engine = new AudioEngine()
  await engine.register('track', new Blob(), 50)
  const context = engine.getEntry('track').gain.gain.context
  assert.equal(engine.getSnapshot().tracks[0].fade, null)
  assert.equal(engine.getSnapshot().masterFade, null)
  engine.fade('track', 0, 5)
  engine.setMasterVolume(50)
  context.currentTime = 0.01
  await engine.fadeMaster(100, 5)
  assert.equal(engine.getSnapshot().tracks[0].fade, 'out')
  assert.equal(engine.getSnapshot().masterFade, 'in')
  engine.fade('track', 100, 5)
  assert.equal(engine.getSnapshot().tracks[0].fade, 'in')
  engine.fade('track', 100, 5)
  assert.equal(engine.getSnapshot().tracks[0].fade, null)
  engine.setMasterVolume(40)
  assert.equal(engine.getSnapshot().masterFade, null)
  context.currentTime = 0.02
  engine.fade('track', 0, 2)
  await engine.fadeMaster(0, 2)
  context.currentTime = 2.02
  assert.equal(engine.getSnapshot().tracks[0].fade, null)
  assert.equal(engine.getSnapshot().masterFade, null)
  engine.unregisterSet()
})

test('partial fades use the configured duration for the full 0–100% range', async () => {
  const engine = new AudioEngine()
  await engine.register('track', new Blob(), 40)
  const context = engine.getEntry('track').gain.gain.context
  engine.setMasterVolume(40)
  context.currentTime = 0.01
  engine.fade('track', 0, 5)
  await engine.fadeMaster(100, 5)
  context.currentTime = 1.01
  assert.ok(Math.abs(engine.getSnapshot().tracks[0].volume - 20) < 0.00001)
  assert.ok(Math.abs(engine.getSnapshot().masterVolume - 60) < 0.00001)
  context.currentTime = 2.01
  assert.equal(engine.getSnapshot().tracks[0].volume, 0)
  assert.ok(Math.abs(engine.getSnapshot().masterVolume - 80) < 0.00001)
  context.currentTime = 3.01
  assert.equal(engine.getSnapshot().masterVolume, 100)
  engine.unregisterSet()
})

test('fade reversal and cancellation follow the scheduled ramp even if AudioParam.value is stale', async () => {
  const engine = new AudioEngine()
  await engine.register('track', new Blob())
  const param = engine.getEntry('track').gain.gain
  const context = param.context
  engine.fade('track', 0, 10)
  param.staleValue = 1
  context.currentTime = 4
  assert.equal(engine.getSnapshot().tracks[0].volume, 60)
  engine.fade('track', 100, 10)
  assert.equal(param.renderedValue, 0.6)
  context.currentTime = 6
  assert.equal(param.renderedValue, 0.8)
  engine.cancelFade('track')
  context.currentTime = 8
  assert.equal(param.renderedValue, 0.8)
  assert.equal(engine.getSnapshot().tracks[0].volume, 80)
  engine.unregisterSet()
})

test('play and resume do not cancel an active fade', async () => {
  const engine = new AudioEngine()
  await engine.register('track', new Blob())
  const context = engine.getEntry('track').gain.gain.context
  engine.fade('track', 0, 10)
  context.currentTime = 2
  await engine.play('track')
  engine.pause('track')
  context.currentTime = 4
  await engine.play('track')
  assert.equal(engine.getSnapshot().tracks[0].volume, 60)
  assert.equal(engine.getSnapshot().tracks[0].fade, 'out')
  engine.unregisterSet()
})

test('fading to the current endpoint does not activate a fade', async () => {
  const engine = new AudioEngine()
  await engine.register('track', new Blob(), 0)
  engine.fade('track', 0, 5)
  await engine.fadeMaster(100, 5)
  assert.equal(engine.getSnapshot().tracks[0].fade, null)
  assert.equal(engine.getSnapshot().masterFade, null)
  engine.unregisterSet()
})

test('fade snapshots preserve fractional volume between percentage steps', async () => {
  const engine = new AudioEngine()
  await engine.register('track', new Blob())
  const context = engine.getEntry('track').gain.gain.context
  engine.fade('track', 0, 5)
  await engine.fadeMaster(0, 5)
  context.currentTime = 0.016
  const first = engine.getSnapshot()
  context.currentTime = 0.032
  const second = engine.getSnapshot()
  assert.ok(Math.abs(first.tracks[0].volume - 99.68) < 0.00001)
  assert.ok(Math.abs(second.tracks[0].volume - 99.36) < 0.00001)
  assert.ok(Math.abs(first.masterVolume - 99.68) < 0.00001)
  assert.ok(Math.abs(second.masterVolume - 99.36) < 0.00001)
  engine.unregisterSet()
})

test('fade buttons show stop only while active, with an accessible cancellation label', () => {
  for (const direction of ['in', 'out']) {
    for (const master of [false, true]) {
      const active = renderToStaticMarkup(createElement(FadeButton, { direction, master, active: true, onClick() {} }))
      assert.match(active, /■/)
      assert.match(active, /aria-label="Stop (master )?fade"/)
      assert.match(active, /aria-pressed="true"/)
      const idle = renderToStaticMarkup(createElement(FadeButton, { direction, master, active: false, onClick() {} }))
      assert.ok(idle.includes(direction === 'in' ? '↗' : '↘'))
      assert.ok(!idle.includes('■'))
      assert.match(idle, /aria-pressed="false"/)
    }
  }
})

function markerEngine(t, markers, initialVolume = 20) {
  const engine = new AudioEngine()
  engine.register('track', new Blob())
  engine.configureAutomation('track', { enabled: true, initialVolume, markers })
  t.after(() => engine.unregisterSet())
  const entry = engine.getEntry('track')
  const context = entry.gain.gain.context
  function advance(position, elapsed = position - entry.element.currentTime) {
    context.currentTime += elapsed
    entry.element.currentTime = position
    entry.element.dispatchEvent(new Event('timeupdate'))
    if (entry.internalSeek) entry.element.dispatchEvent(new Event('seeked'))
  }
  return { engine, entry, context, advance }
}

test('marker fades follow captured start/end times and initial volume independently of the UI', async (t) => {
  const { engine, advance } = markerEngine(t, [
    { id: 'in', kind: 'fade-in', start: 4, end: 7, targetVolume: 80 },
    { id: 'out', kind: 'fade-out', start: 39, end: 44, targetVolume: 40 },
  ])
  await engine.play('track')
  assert.equal(engine.getSnapshot().tracks[0].volume, 20)
  advance(4)
  assert.equal(engine.getSnapshot().tracks[0].fade, 'in')
  advance(5.5)
  assert.equal(engine.getSnapshot().tracks[0].volume, 50)
  advance(7)
  assert.equal(engine.getSnapshot().tracks[0].volume, 80)
  advance(39)
  assert.equal(engine.getSnapshot().tracks[0].fade, 'out')
  advance(41.5)
  assert.ok(Math.abs(engine.getSnapshot().tracks[0].volume - 60) < 0.00001)
  advance(44)
  assert.equal(engine.getSnapshot().tracks[0].volume, 40)
})

test('pause holds marker fades, resume continues them, and stop restores initial volume', async (t) => {
  const { engine, advance, context, entry } = markerEngine(t, [
    { id: 'in', kind: 'fade-in', start: 4, end: 7, targetVolume: 80 },
  ])
  await engine.play('track')
  advance(5.5)
  engine.pause('track')
  context.currentTime += 20
  assert.equal(engine.getSnapshot().tracks[0].volume, 50)
  await engine.play('track')
  advance(7)
  assert.equal(engine.getSnapshot().tracks[0].volume, 80)
  engine.stop('track')
  assert.equal(entry.element.currentTime, 0)
  assert.equal(engine.getSnapshot().tracks[0].volume, 20)
  await engine.play('track')
  advance(5.5)
  assert.equal(engine.getSnapshot().tracks[0].volume, 50)
})

test('finite loop sections have independent pass counts and replay volume markers on each pass', async (t) => {
  const { engine, entry, advance } = markerEngine(t, [
    { id: 'intro', kind: 'loop', start: 2, end: 8, passes: 2 },
    { id: 'in', kind: 'fade-in', start: 4, end: 7, targetVolume: 80 },
    { id: 'second', kind: 'loop', start: 15, end: 22, passes: 3 },
  ])
  await engine.play('track')
  advance(5.5)
  assert.equal(engine.getSnapshot().tracks[0].volume, 50)
  advance(8)
  assert.equal(entry.element.currentTime, 2)
  assert.equal(engine.getSnapshot().tracks[0].volume, 20)
  advance(5.5)
  assert.equal(engine.getSnapshot().tracks[0].volume, 50)
  advance(8)
  assert.equal(entry.element.currentTime, 8)
  advance(22)
  assert.equal(entry.element.currentTime, 15)
  advance(22)
  assert.equal(entry.element.currentTime, 15)
  advance(22)
  assert.equal(entry.element.currentTime, 22)
  advance(23)
  assert.equal(entry.element.currentTime, 23)
})

test('infinite loops keep repeating, and seeking beyond them allows playback to continue', async (t) => {
  const { engine, entry, advance } = markerEngine(t, [
    { id: 'outro', kind: 'loop', start: 15, end: 22, passes: null },
  ])
  await engine.play('track')
  for (let pass = 0; pass < 8; pass += 1) {
    advance(22)
    assert.equal(entry.element.currentTime, 15)
  }
  engine.seek('track', 0.3)
  advance(31)
  assert.equal(entry.element.currentTime, 31)
  engine.seek('track', 0.16)
  advance(22)
  assert.equal(entry.element.currentTime, 15)
})

test('seeking restores the correct fade volume and resets loop counts without mutating saved markers', async (t) => {
  const markers = [
    { id: 'in', kind: 'fade-in', start: 4, end: 7, targetVolume: 80 },
    { id: 'loop', kind: 'loop', start: 15, end: 22, passes: 2 },
  ]
  const { engine, entry, advance } = markerEngine(t, markers)
  await engine.play('track')
  advance(22)
  advance(22)
  assert.equal(entry.element.currentTime, 22)
  engine.seek('track', 0.055)
  assert.ok(Math.abs(engine.getSnapshot().tracks[0].volume - 50) < 0.00001)
  advance(22)
  assert.equal(entry.element.currentTime, 15)
  assert.deepEqual(markers[1], { id: 'loop', kind: 'loop', start: 15, end: 22, passes: 2 })
})

test('manual volume changes take priority until the next automation boundary', async (t) => {
  const { engine, advance } = markerEngine(t, [
    { id: 'in', kind: 'fade-in', start: 4, end: 7, targetVolume: 80 },
  ])
  await engine.play('track')
  advance(5)
  engine.setVolume('track', 30)
  advance(6)
  assert.equal(engine.getSnapshot().tracks[0].volume, 30)
  advance(7)
  assert.equal(engine.getSnapshot().tracks[0].volume, 80)
})

test('loops ending at the end of the file can restart playback and then finish', async (t) => {
  const { engine, entry, advance } = markerEngine(t, [
    { id: 'ending', kind: 'loop', start: 90, end: 100, passes: 2 },
  ])
  await engine.play('track')
  entry.element.ended = true
  entry.element.paused = true
  advance(100)
  assert.equal(entry.element.currentTime, 90)
  assert.equal(entry.element.paused, false)
  entry.element.ended = true
  entry.element.paused = true
  advance(100)
  assert.equal(entry.element.currentTime, 100)
  assert.equal(entry.element.paused, true)
})

test('marker playback runs on the engine timer without snapshots or React frames', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const { engine, entry, context } = markerEngine(t, [
    { id: 'loop', kind: 'loop', start: 15, end: 22, passes: 2 },
  ])
  await engine.play('track')
  context.currentTime = 22
  entry.element.currentTime = 22
  t.mock.timers.tick(25)
  assert.equal(entry.element.currentTime, 15)
})

test('buffering holds an automated fade until media playback actually resumes', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const { engine, entry, context, advance } = markerEngine(t, [
    { id: 'in', kind: 'fade-in', start: 4, end: 7, targetVolume: 80 },
  ])
  await engine.play('track')
  advance(5.5)
  entry.element.dispatchEvent(new Event('waiting'))
  context.currentTime += 10
  t.mock.timers.tick(100)
  assert.equal(engine.getSnapshot().tracks[0].volume, 50)
  entry.element.dispatchEvent(new Event('playing'))
  advance(7)
  assert.equal(engine.getSnapshot().tracks[0].volume, 80)
})

test('whole-track looping resets section counts and disabling automation preserves manual controls', async (t) => {
  const { engine, entry, advance } = markerEngine(t, [
    { id: 'loop', kind: 'loop', start: 15, end: 22, passes: 2 },
  ])
  engine.setLoop('track', true)
  assert.equal(entry.element.loop, false)
  await engine.play('track')
  advance(22)
  advance(22)
  entry.element.ended = true
  entry.element.paused = true
  advance(100)
  assert.equal(entry.element.currentTime, 0)
  advance(22)
  assert.equal(entry.element.currentTime, 15)
  engine.configureAutomation('track', { enabled: false, initialVolume: 20, markers: [] })
  assert.equal(entry.element.loop, true)
  engine.setVolume('track', 70)
  advance(30)
  assert.equal(engine.getSnapshot().tracks[0].volume, 70)
})
