import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'codex-bridge',
  component: 'Pane',
  requestId: 'codex-bridge',
  props: {
    title: 'Codex',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

test('the pane says there is no conversation yet, on every surface', async $ => {
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect(await ui.find({ type: 'Text', text: /No conversation yet/ })).toBeDefined()
    await ui.unmount()
  }
})

test('the pane shows what was said and where an image was saved', async ($, on) => {
  // A call on `$` is answered { value }; a shaped value is kept as { shape, value }.
  on('state.get', (_, e) => ({
    value:
      e.key === 'log'
        ? {
            value: {
              shape: 'log-1',
              value: [
                { at: 1, who: 'you', text: 'draw a red circle', images: [] },
                { at: 2, who: 'codex', text: 'Done.', images: ['C:\\img\\circle.png'] },
              ],
            },
            version: 1,
          }
        : { value: { shape: 'session-1', value: '01a1f0d2-9136-7303-8f32-d426cebc3484' }, version: 1 },
  }))

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect(await ui.find({ type: 'Text', text: /draw a red circle/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /circle\.png/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Conversation 01a1f0d2/ })).toBeDefined()
    await ui.unmount()
  }
})
