import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
after(() => vite.close())
const { MasterPanel } = await vite.ssrLoadModule('/src/components/MasterPanel.tsx')

test('master fader has one accessible range and a decorative scale from 100 to 0', () => {
  const markup = renderToStaticMarkup(createElement(MasterPanel, {
    volume: 40, fadeDownDuration: 3, fadeUpDuration: 3, fade: null,
  }))
  assert.match(markup, /class="master-scale" aria-hidden="true"/)
  assert.equal((markup.match(/class="master-scale-step /g) ?? []).length, 21)
  const labels = [...markup.matchAll(/class="master-scale-number">(\d+)</g)].map((match) => Number(match[1]))
  assert.deepEqual(labels, [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0])
  assert.equal((markup.match(/type="range"/g) ?? []).length, 1)
  assert.match(markup, /aria-label="Master volume"/)
  assert.match(markup, /value="40"/)
})
