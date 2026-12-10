import { expect, test } from 'claude-code/testing'
import { TID, TID2, TOOL, okRun, world } from './world'

// Parallel lanes: each lane is its own Codex conversation with its own lock.

const askIn = async (
  $: { tool: { call: (i: never) => Promise<{ result?: unknown }> } },
  prompt: string,
  lane?: string,
): Promise<string> => {
  const r = await $.tool.call({ tool: TOOL, prompt, lane } as never)
  return typeof r.result === 'string' ? r.result : JSON.stringify(r)
}

const TID3 = '01a1f0d2-bbbb-7303-8f32-d426cebc3484'

function gated() {
  let release: () => void = () => undefined
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  return { gate, release: () => release() }
}

test('requests in two lanes run at the same time', async ($, on) => {
  const { gate, release } = gated()
  let running = 0
  let most = 0
  const w = world(on, {
    runs: async call => {
      running += 1
      most = Math.max(most, running)
      await gate
      running -= 1
      return okRun(`answer for ${call.stdin?.trim()}`, call.stdin?.includes('one') ? TID : TID2)
    },
  })

  const a = askIn($, 'lane one', 'a')
  const b = askIn($, 'lane two', 'b')
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
  release()

  expect(await a).toContain('answer for lane one')
  expect(await b).toContain('answer for lane two')
  expect(most).toBe(2)
  expect(w.codexCalls()).toHaveLength(2)
})

test('each lane resumes its own conversation, separate from the main one', async ($, on) => {
  const threads: Record<string, string> = { main: TID, a: TID2, b: TID3 }
  const w = world(on, {
    runs: call => {
      const key = call.stdin?.split(':')[0] ?? 'main'
      return okRun('ok', threads[key] ?? TID)
    },
  })

  await askIn($, 'main: first')
  await askIn($, 'a: first', 'a')
  await askIn($, 'b: first', 'b')
  await askIn($, 'a: second', 'a')
  await askIn($, 'main: second')

  const calls = w.codexCalls()
  expect(calls[0]?.argv).not.toContain('resume')
  expect(calls[1]?.argv).not.toContain('resume')
  expect(calls[2]?.argv).not.toContain('resume')
  expect(calls[3]?.argv).toContain('resume')
  expect(calls[3]?.argv).toContain(TID2)
  expect(calls[3]?.argv).not.toContain(TID)
  expect(calls[4]?.argv).toContain('resume')
  expect(calls[4]?.argv).toContain(TID)
})

test('a second request in the same busy lane is refused, not queued', async ($, on) => {
  const { gate, release } = gated()
  const w = world(on, {
    runs: async () => {
      await gate
      return okRun('slow answer')
    },
  })

  const first = askIn($, 'slow one', 'x')
  await Promise.resolve()
  await Promise.resolve()
  const second = await askIn($, 'impatient one', 'x')
  release()

  expect(second).toContain('still working')
  expect(second).toContain('lane "x"')
  expect(await first).toContain('slow answer')
  expect(w.codexCalls()).toHaveLength(1)
})

test('no more than 4 requests run at once', async ($, on) => {
  const { gate, release } = gated()
  const w = world(on, {
    runs: async () => {
      await gate
      return okRun('done')
    },
  })

  const running = ['l1', 'l2', 'l3', 'l4'].map(lane => askIn($, `job ${lane}`, lane))
  await Promise.resolve()
  await Promise.resolve()
  const fifth = await askIn($, 'job l5', 'l5')
  release()

  expect(fifth).toContain('already running at once')
  expect(fifth).toContain('Nothing was sent')
  for (const r of await Promise.all(running)) expect(r).toContain('done')
  expect(w.codexCalls()).toHaveLength(4)
})

test('a lane name with odd characters is refused before anything runs', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok') })

  const r = await askIn($, 'hello', '../evil lane')

  expect(r).toContain('lane name')
  expect(r).toContain('Nothing was sent')
  expect(w.codexCalls()).toHaveLength(0)
})

test('the reply names the lane it came from', async ($, on) => {
  world(on, { runs: () => okRun('lane reply', TID2) })

  const r = await askIn($, 'hello', 'critic-1')

  expect(r).toContain('lane critic-1')
  expect(r).toContain('lane reply')
})
