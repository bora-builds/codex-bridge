import { expect, test } from 'claude-code/testing'

import { TOOL, okRun, world } from './world'

// Per-request project access and reference images. Each is confirmed by the
// person in a dialog; with no dialog to answer, it is refused.

const yes = (q: string) => (q.includes('project folder') ? 'Allow' : q.includes('reference') ? 'Send images' : 'Send anyway')
const PRIVATE = 'C:\\Users\\Test\\.claude\\codex-bridge\\workspace'

async function askWith(
  $: { tool: { call: (i: never) => Promise<{ result?: unknown }> } },
  input: Record<string, unknown>,
): Promise<string> {
  const r = await $.tool.call({ tool: TOOL, ...input } as never)
  return typeof r.result === 'string' ? r.result : JSON.stringify(r)
}

test('project access asks first, then runs Codex in the project folder', async ($, on) => {
  const w = world(on, { runs: () => okRun('looked'), answer: yes })

  const out = await askWith($, { prompt: 'Read src/index.ts and summarise it', useProject: true })

  expect(out).toContain('looked')
  expect(w.asked).toHaveLength(1)
  expect(w.asked[0]).toContain('C:\\proj')
  expect(w.codexCalls()[0]?.cwd).toBe('C:\\proj')
})

test('without project access Codex stays in its private folder', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok') })

  await askWith($, { prompt: 'hello' })

  expect(w.codexCalls()[0]?.cwd).toBe(PRIVATE)
  expect(w.asked).toHaveLength(0)
})

test('declining project access sends nothing', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok'), answer: 'Not this time' })

  const out = await askWith($, { prompt: 'Read my code', useProject: true })

  expect(out).toContain('NOT SENT')
  expect(w.codexCalls()).toHaveLength(0)
})

test('with no dialog to answer (a subagent, a headless run) project access is refused', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok'), answer: 'dismiss' })

  const out = await askWith($, { prompt: 'Read my code', useProject: true })

  expect(out).toContain('NOT SENT')
  expect(w.codexCalls()).toHaveLength(0)
})

test('reference images are attached with -i before the other flags, after a dialog', async ($, on) => {
  const w = world(on, { runs: () => okRun('I see a circle'), answer: yes })

  const out = await askWith($, { prompt: 'What is in the picture?', referenceImages: ['C:\\pics\\a b.png', 'C:\\pics\\c.JPG'] })

  expect(out).toContain('I see a circle')
  expect(w.asked[0]).toContain('C:\\pics\\a b.png')
  const argv = w.codexCalls()[0]?.argv ?? []
  const i = argv.indexOf('-i')
  expect(argv.slice(i, i + 4)).toEqual(['-i', 'C:\\pics\\a b.png', '-i', 'C:\\pics\\c.JPG'])
  expect(argv.indexOf('--json')).toBeGreaterThan(i + 3)
  expect(argv.at(-1)).toBe('-')
})

test('reference images on a resumed conversation keep -i before the session id', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok'), answer: yes })

  await askWith($, { prompt: 'first' })
  await askWith($, { prompt: 'second', referenceImages: ['C:\\pics\\a.png'] })

  const argv = w.codexCalls()[1]?.argv ?? []
  expect(argv).toContain('resume')
  expect(argv.indexOf('-i')).toBeLessThan(argv.indexOf('--json'))
  expect(argv.at(-1)).toBe('-')
})

test('declined reference images send nothing', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok'), answer: 'Do not send' })

  const out = await askWith($, { prompt: 'Look', referenceImages: ['C:\\pics\\a.png'] })

  expect(out).toContain('NOT SENT')
  expect(w.codexCalls()).toHaveLength(0)
})

test('bad reference images are refused before any dialog or run', async ($, on) => {
  const w = world(on, {
    runs: () => okRun('ok'),
    answer: yes,
    stat: p => (p.includes('missing') ? undefined : { size: p.includes('huge') ? 30 * 1024 * 1024 : 10 }),
  })
  const bad = [
    ['relative\\a.png', 'absolute'],
    ['C:\\x\\secrets.txt', 'png, jpg'],
    ['C:\\x\\.env', 'png, jpg'],
    ['C:\\x\\missing.png', 'not found'],
    ['C:\\x\\huge.png', '20 MB'],
    ['--yolo', 'absolute'],
  ] as const

  for (const [path, why] of bad) {
    const out = await askWith($, { prompt: 'Look', referenceImages: [path] })
    expect(out).toContain(why)
    expect(out).toContain('Nothing was sent')
  }
  const five = ['C:\\a.png', 'C:\\b.png', 'C:\\c.png', 'C:\\d.png', 'C:\\e.png']
  expect(await askWith($, { prompt: 'Look', referenceImages: five })).toContain('At most 4')
  expect(w.asked).toHaveLength(0)
  expect(w.codexCalls()).toHaveLength(0)
})

test('/codex-raw understands --project and --ref flags, quoted paths included', async ($, on) => {
  const w = world(on, { runs: () => okRun('flags worked'), answer: yes })

  const r = await $.command.run({ command: 'codex-raw', args: '--project --ref "C:\\my pics\\x.png" --ref C:\\y.webp  what do you see?' } as never)

  expect(r.text).toContain('flags worked')
  const call = w.codexCalls()[0]
  expect(call?.cwd).toBe('C:\\proj')
  expect(call?.argv).toContain('C:\\my pics\\x.png')
  expect(call?.argv).toContain('C:\\y.webp')
  expect(call?.stdin).toBe('what do you see?\n')
})

test('a prompt that merely contains the words --project is not a flag', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok') })

  await $.command.run({ command: 'codex-raw', args: 'explain what the --project flag does in cargo' } as never)

  expect(w.codexCalls()[0]?.cwd).toBe(PRIVATE)
  expect(w.asked).toHaveLength(0)
})
