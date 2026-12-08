import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' })
after(() => vite.close())
const { MixerHeader } = await vite.ssrLoadModule('/src/components/MixerHeader.tsx')
const { ConfirmDialog } = await vite.ssrLoadModule('/src/components/ConfirmDialog.tsx')

test('header actions are icon-only buttons with accessible labels', () => {
  const markup = renderToStaticMarkup(createElement(MixerHeader, { setName: 'Test' }))
  const buttons = markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)
  assert.equal(buttons.length, 4)
  for (const [index, label] of ['Home', 'Add audio', 'Settings', 'Save set'].entries()) {
    assert.ok(buttons[index].includes(`aria-label="${label}"`))
    assert.match(buttons[index], /<svg\b[^>]*aria-hidden="true"/)
    assert.doesNotMatch(buttons[index].replace(/<svg[\s\S]*<\/svg>/, ''), />[^<\s]+</)
  }
})

test('removal confirmation identifies the action and provides separate cancel and confirm buttons', () => {
  const markup = renderToStaticMarkup(createElement(ConfirmDialog, {
    title: 'Remove track?',
    message: 'Remove "Intro" from this live set?',
    confirmLabel: 'Remove track',
    async onConfirm() {},
    onCancel() {},
  }))
  const titleId = markup.match(/aria-labelledby="([^"]+)"/)[1]
  const messageId = markup.match(/aria-describedby="([^"]+)"/)[1]
  assert.ok(markup.includes(`<h2 id="${titleId}">Remove track?</h2>`))
  assert.ok(markup.includes(`<p id="${messageId}">Remove &quot;Intro&quot; from this live set?</p>`))
  assert.match(markup, /<button[^>]*>Cancel<\/button>/)
  assert.match(markup, /<button[^>]*>Remove track<\/button>/)
})
