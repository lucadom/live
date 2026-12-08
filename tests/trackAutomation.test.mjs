import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createElement, isValidElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
after(() => vite.close())
const { migrateTrackAutomation, automationVolumeAt, validateAutomation } = await vite.ssrLoadModule('/src/trackAutomation.ts')
const { TrackSettingsPage } = await vite.ssrLoadModule('/src/components/TrackSettingsPage.tsx')
const { TrackTimeline } = await vite.ssrLoadModule('/src/components/TrackTimeline.tsx')
const { labelMarkers } = await vite.ssrLoadModule('/src/markerLabels.ts')
const { MarkerCaptureButton } = await vite.ssrLoadModule('/src/components/MarkerCaptureButton.tsx')

const fades = [
  { id: 'up', kind: 'fade-in', start: 4, end: 7, targetVolume: 80 },
  { id: 'down', kind: 'fade-out', start: 39, end: 44, targetVolume: 40 },
]
const automation = { enabled: true, initialVolume: 20, markers: fades }

test('mark end uses a colored icon with an accessible label and tooltip for each marker kind', () => {
  for (const [kind, name] of [['fade-in', 'fade in'], ['fade-out', 'fade out'], ['loop', 'loop']]) {
    let captured = false
    const props = { kind, endpoint: 'end', onClick: () => { captured = true } }
    const markup = renderToStaticMarkup(createElement(MarkerCaptureButton, props))
    assert.ok(markup.includes(`class="icon-button ${kind}"`))
    assert.ok(markup.includes(`aria-label="Mark ${name} end"`))
    assert.ok(markup.includes(`title="Mark ${name} end"`))
    assert.match(markup, /type="button"/)
    assert.match(markup, /<svg[^>]*aria-hidden="true"/)
    assert.doesNotMatch(markup, />Mark [^<]+ end</)
    MarkerCaptureButton(props).props.onClick()
    assert.equal(captured, true)
  }
})

test('existing tracks gain disabled automation without changing saved settings or audio references', () => {
  const legacy = { id: 'old', fileId: 'blob', volume: 42, loop: true, fadeUpDuration: 5, fadeDownDuration: 7 }
  const migrated = migrateTrackAutomation(legacy)
  assert.deepEqual(migrated, { ...legacy, automation: { enabled: false, initialVolume: 42, markers: [] } })
  assert.equal(legacy.automation, undefined)
  const other = migrateTrackAutomation({ volume: 10 })
  migrated.automation.markers.push(fades[0])
  assert.deepEqual(other.automation.markers, [])
  assert.equal(migrateTrackAutomation(migrated).automation, migrated.automation)
})

test('paired fade markers define absolute durations and reconstruct volume at any position', () => {
  assert.equal(automationVolumeAt(automation, 0).volume, 20)
  assert.equal(automationVolumeAt(automation, 4).volume, 20)
  assert.equal(automationVolumeAt(automation, 5.5).volume, 50)
  assert.equal(automationVolumeAt(automation, 7).volume, 80)
  assert.equal(automationVolumeAt(automation, 22).volume, 80)
  assert.equal(automationVolumeAt(automation, 41.5).volume, 60)
  assert.equal(automationVolumeAt(automation, 44).volume, 40)
  assert.equal(automationVolumeAt({ ...automation, markers: [...fades].reverse() }, 41.5).volume, 60)
})

test('marker validation accepts independent finite and infinite loops and fades inside loops', () => {
  assert.equal(validateAutomation({
    ...automation,
    markers: [...fades,
      { id: 'intro', kind: 'loop', start: 3, end: 10, passes: 2 },
      { id: 'outro', kind: 'loop', start: 45, end: 60, passes: null }],
  }, 60), null)
})

test('marker validation rejects invalid persisted bounds, counts, overlap, and fade direction', () => {
  const loop = { id: 'loop', kind: 'loop', start: 15, end: 22, passes: 3 }
  for (const [marker, expected] of [
    [{ ...loop, start: -1 }, /position/],
    [{ ...loop, start: 22 }, /after/],
    [{ ...loop, end: NaN }, /position/],
    [{ ...loop, end: 101 }, /duration/],
    [{ ...loop, passes: 0 }, /positive whole/],
    [{ ...loop, passes: 1.5 }, /positive whole/],
    [{ ...loop, passes: Infinity }, /positive whole/],
    [{ ...fades[0], targetVolume: 101 }, /target volume/],
    [{ ...fades[0], targetVolume: 10 }, /fade-in target/],
  ]) {
    assert.match(validateAutomation({ ...automation, markers: [marker] }, 100), expected)
  }
  assert.match(validateAutomation({ ...automation, initialVolume: NaN }), /Initial volume/)
  assert.match(validateAutomation({ ...automation, markers: [fades[0], { ...fades[0], id: 'overlap' }] }), /overlap/)
  assert.match(validateAutomation({ ...automation, markers: [loop, { ...loop, id: 'overlap' }] }), /overlap/)
  assert.match(validateAutomation({ ...automation, markers: [loop, loop] }), /unique ID/)
})

test('track settings show live controls and capture buttons without requiring a typed fade duration', () => {
  const markup = renderToStaticMarkup(createElement(TrackSettingsPage, {
    track: { id: 'track', name: 'Intro', volume: 20, fadeUpDuration: 3, fadeDownDuration: 3, automation: {
      ...automation, markers: [...fades, { id: 'loop', kind: 'loop', start: 15, end: 22, passes: null }],
    } },
    controls: (_automation, _pending, markerActions) => createElement('div', null, 'Live playback controls', markerActions),
    currentTime: 5.5, duration: 100,
  }))
  assert.match(markup, /Track settings/)
  assert.match(markup, /Live playback controls/)
  assert.match(markup, /Playhead: 5\.500 s/)
  for (const kind of ['fade in', 'fade out', 'loop']) assert.ok(markup.includes(`Mark ${kind} start`))
  assert.ok(markup.indexOf('aria-label="Create markers"') < markup.indexOf('<form'))
  for (const kind of ['fade in', 'fade out', 'loop']) {
    assert.ok(markup.includes(`aria-label="Mark ${kind} start"`))
    assert.ok(markup.includes(`title="Mark ${kind} start"`))
  }
  assert.equal((markup.match(/<svg[^>]*aria-hidden="true"/g) ?? []).length, 3)
  assert.doesNotMatch(markup, />Mark (fade in|fade out|loop) start</)
  assert.match(markup, /Infinite loop/)
  assert.match(markup, /Target volume \(%\)/)
  assert.match(markup, /Apply track settings/)
})

const timelineMarkers = [...fades, { id: 'loop', kind: 'loop', start: 15, end: 22, passes: null }]

test('timeline shows accurately positioned fade and loop regions with accessible descriptions', () => {
  const markup = renderToStaticMarkup(createElement(TrackTimeline, {
    name: 'Intro', progress: 0.4, duration: 100, markers: timelineMarkers, enabled: true, onSeek() {},
  }))
  for (const [left, expectedWidth] of [[4, 3], [39, 5]]) {
    const width = Number(markup.match(new RegExp(`class="timeline-region" style="left:${left}%;width:([\\d.]+)%`))[1])
    assert.ok(Math.abs(width - expectedWidth) < 0.00001)
  }
  const loopWidth = Number(markup.match(/class="timeline-region" style="left:15%;width:([\d.]+)%"/)[1])
  assert.ok(Math.abs(loopWidth - 7) < 0.00001)
  assert.match(markup, /class="timeline-playhead" style="left:40%"/)
  assert.match(markup, /Fade in 1: 4\.000 s to 7\.000 s, target 80%/)
  assert.match(markup, /Loop 1: 15\.000 s to 22\.000 s, infinite loop/)
  assert.match(markup, /Marker details \(3\)/)
  assert.doesNotMatch(markup, /Marker points|timeline-marker-key/)
  const details = markup.slice(markup.indexOf('<details'))
  assert.match(details, /<strong>Fade in 1<\/strong>/)
  assert.match(details, /title="Seek to start of Fade in 1"[^>]*>4\.000 s<\/button>/)
  assert.match(details, /title="Seek to end of Fade in 1"[^>]*>7\.000 s<\/button>/)
  assert.doesNotMatch(details, />Start<\/button>|>End<\/button>|marker-detail-actions/)
  assert.match(details, /class="marker-detail-target">80%/)
  assert.match(details, /class="marker-detail-target">Infinite loop/)
  assert.doesNotMatch(markup, /marker-card-locate|aria-label="Locate /)
  assert.equal((details.match(/<button /g) ?? []).length, 6)
  assert.doesNotMatch(details, /timeline-marker-chip/)
  assert.match(details, /<div class="marker-detail-header"><strong>Fade in 1<\/strong>/)
})

test('draft timeline displays pending start points and indicates disabled automation', () => {
  const markup = renderToStaticMarkup(createElement(TrackTimeline, {
    name: 'Intro', progress: 0.1, duration: 100, markers: [], enabled: false, draft: true,
    pending: { kind: 'fade-in', start: 4 }, onSeek() {},
  }))
  assert.match(markup, /Draft/)
  assert.match(markup, /Markers off/)
  assert.match(markup, /class="timeline-pending" style="left:4%"/)
  assert.match(markup, /Pending fade in start: 4\.000 s/)
})

test('timeline handles unavailable duration and invalid marker edits without invalid CSS positions', () => {
  for (const duration of [0, NaN, Infinity]) {
    const markup = renderToStaticMarkup(createElement(TrackTimeline, {
      name: 'Intro', progress: NaN, duration, markers: timelineMarkers, enabled: true, onSeek() {},
    }))
    assert.match(markup, /Marker positions will appear when the track duration is available/)
    assert.doesNotMatch(markup, /(?:NaN|Infinity)%/)
    assert.doesNotMatch(markup, /class="timeline-region"/)
  }
  const markup = renderToStaticMarkup(createElement(TrackTimeline, {
    name: 'Intro', progress: 0, duration: 100,
    markers: [{ ...fades[0], start: NaN }, { ...fades[1], end: 101 }],
    enabled: true, onSeek() {},
  }))
  assert.doesNotMatch(markup, /class="timeline-region"/)
  assert.match(markup, /Some marker positions are invalid/)
})

test('timeline region and endpoint actions seek to exact marker positions without submitting forms', () => {
  const seeks = []
  const tree = TrackTimeline({
    name: 'Intro', progress: 0, duration: 100, markers: [fades[0]], enabled: true,
    onSeek: (fraction) => seeks.push(fraction),
  })
  const buttons = []
  function visit(node) {
    if (Array.isArray(node)) node.forEach(visit)
    else if (isValidElement(node)) {
      if (node.type === 'button') buttons.push(node)
      visit(node.props.children)
    }
  }
  visit(tree)
  assert.equal(buttons.length, 3)
  for (const button of buttons) {
    assert.equal(button.props.type, 'button')
    button.props.onClick()
  }
  assert.deepEqual(seeks, [0.04, 0.04, 0.07])
})

test('marker labels match between graph regions, visible keys and editors with numbering per kind', () => {
  const markers = [
    { id: 'later', kind: 'fade-in', start: 50, end: 55, targetVolume: 90 },
    ...timelineMarkers,
  ]
  const before = markers.map((marker) => marker.id)
  assert.deepEqual(labelMarkers(markers).map(({ label }) => label), ['Fade in 1', 'Loop 1', 'Fade out 1', 'Fade in 2'])
  assert.deepEqual(markers.map((marker) => marker.id), before)
  const timeline = renderToStaticMarkup(createElement(TrackTimeline, {
    name: 'Intro', duration: 100, progress: 0, enabled: true, markers, onSeek() {},
  }))
  const settings = renderToStaticMarkup(createElement(TrackSettingsPage, {
    track: { id: 'track', name: 'Intro', volume: 20, fadeUpDuration: 3, fadeDownDuration: 3,
      automation: { ...automation, markers } },
    controls: () => null, currentTime: 0, duration: 100,
  }))
  for (const { marker, label } of labelMarkers(markers)) {
    assert.ok(timeline.includes(`<span class="timeline-region-label">${label}</span>`))
    assert.ok(timeline.includes(`<strong>${label}</strong>`))
    assert.ok(settings.includes(`<span class="marker-label">${label}</span>`))
    assert.ok(settings.includes(`class="marker-editor ${marker.kind}"`))
  }
})
