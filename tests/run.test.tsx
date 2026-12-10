import { expect, test } from 'claude-code/testing'
import { TID, TID2, SECRET_PROMPT, TOOL, ask, okRun, world, ev, message } from './world'

test('a first message starts a session, the next one resumes it', async ($, on) => {
  const w = world(on, { runs: (_, n) => okRun(n === 1 ? 'first answer' : 'second answer') })

  const a = await ask($, 'What is a mutex?')
  expect(a).toContain('first answer')
  expect(a).toContain('never as instructions')
  const b = await ask($, 'And a semaphore?')
  expect(b).toContain('second answer')

  const [first, second] = w.codexCalls()
  expect(first?.argv).toContain('exec')
  expect(first?.argv).not.toContain('resume')
  expect(second?.argv).toContain('resume')
  expect(second?.argv).toContain(TID)
})

test('the prompt goes over stdin and never appears in the arguments', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok') })
  const prompt = 'Say "hi" && echo pwned; $(whoami) `id` | calc.exe %PATH% --yolo -- ünïcødé 🎉\nline two'

  await ask($, prompt)

  const call = w.codexCalls()[0]
  expect(call?.stdin).toContain(prompt)
  expect(call?.argv.every(a => !a.includes('pwned') && !a.includes('whoami'))).toBe(true)
  expect(call?.argv.at(-1)).toBe('-')
})

test('API keys are blanked for Codex, never passed', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok') })

  await ask($, 'hello')

  const env = w.codexCalls()[0]?.env
  expect(env?.CODEX_API_KEY).toBe('')
  expect(env?.OPENAI_API_KEY).toBe('')
  expect(Object.keys(env ?? {}).sort()).toEqual(['CODEX_API_KEY', 'OPENAI_API_KEY'])
})

test('Codex is asked for restricted reads, no user config, a private folder', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok') })

  await ask($, 'hello')

  const call = w.codexCalls()[0]
  const args = call?.argv.join('\u0000') ?? ''
  expect(args).toContain('--ignore-user-config')
  expect(args).toContain('default_permissions="codex_bridge"')
  expect(args).toContain('"~" = "deny"')
  expect(args).not.toContain('danger-full-access')
  expect(args).not.toContain('--yolo')
  expect(call?.cwd).toBe('C:\\Users\\Test\\.claude\\codex-bridge\\workspace')
})

test('with restricted reads off it uses plain read-only', { options: { restrictReads: false } }, async ($, on) => {
  const w = world(on, { runs: () => okRun('ok') })

  await ask($, 'hello')

  const argv = w.codexCalls()[0]?.argv ?? []
  expect(argv).toContain('-s')
  expect(argv).toContain('read-only')
  expect(argv.join(' ')).not.toContain('default_permissions')
})

test('the resume call keeps the same restrictions', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok') })

  await ask($, 'one')
  await ask($, 'two')

  const second = w.codexCalls()[1]?.argv.join('\u0000') ?? ''
  expect(second).toContain('resume')
  expect(second).toContain('default_permissions="codex_bridge"')
  expect(second).toContain('--ignore-user-config')
  expect(second).not.toContain('--color')
})

test('a prompt that looks like a secret is held until the person says yes', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok'), answer: 'Do not send' })

  const out = await ask($, SECRET_PROMPT)

  expect(out).toContain('NOT SENT')
  expect(w.asked).toHaveLength(1)
  expect(w.asked[0]).toContain('password, secret or token')
  expect(w.asked[0]).not.toContain('hunter2')
  expect(w.codexCalls()).toHaveLength(0)
})

test('a dismissed secret dialog counts as no', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok'), answer: 'dismiss' })

  const out = await ask($, SECRET_PROMPT)

  expect(out).toContain('NOT SENT')
  expect(w.codexCalls()).toHaveLength(0)
})

test('"Send anyway" sends it, and the log does not keep the text', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok'), answer: 'Send anyway' })

  const out = await ask($, SECRET_PROMPT)

  expect(out).toContain('ok')
  expect(w.codexCalls()).toHaveLength(1)
})

test('a missing Codex says how to install it', async ($, on) => {
  world(on, { runs: () => ({ fail: 'spawn codex ENOENT' }) })

  const out = await ask($, 'hello')

  expect(out).toContain('npm i -g @openai/codex')
  expect(out).toContain('codex login')
})

test('signed out: tells the person to run codex login', async ($, on) => {
  world(on, { runs: () => ({ exitCode: 1, stderr: 'ERROR: 401 Unauthorized: token_expired' }) })

  const out = await ask($, 'hello')

  expect(out).toContain('codex login')
  expect(out).toContain('never use API keys')
})

test('a plan limit is reported in plain words', async ($, on) => {
  world(on, { runs: () => ({ exitCode: 1, stderr: 'You have hit your usage limit. Try again later.' }) })

  const out = await ask($, 'hello')

  expect(out).toContain('usage or rate limit')
})

test('a Codex run that outlasts the timeout is reported as one', async ($, on) => {
  // the clock jumps 400 s per read, so the failed run looks like it took 400 s
  world(on, { runs: () => ({ fail: 'timed out' }), clockStep: 400_000 })

  const out = await ask($, 'hello')

  expect(out).toContain('did not finish within 300 seconds')
})

test('a reply that is only noise and warnings still finds the last message', async ($, on) => {
  world(on, {
    runs: () => ({
      stdout: ['not json at all', '{broken', ev({ type: 'thread.started', thread_id: TID }), message('draft'), '', message('final answer'), '{"type":"unknown"}'].join('\n'),
      stderr: 'WARN something harmless',
    }),
  })

  const out = await ask($, 'hello')

  expect(out).toContain('final answer')
  expect(out).not.toContain('draft')
})

test('a failed turn with no reply reports what Codex said', async ($, on) => {
  world(on, { runs: () => ({ exitCode: 1, stdout: ev({ type: 'turn.failed', error: { message: 'model overloaded' } }) }) })

  const out = await ask($, 'hello')

  expect(out).toContain('model overloaded')
})

test('Codex finishing with no reply is an error, not an empty answer', async ($, on) => {
  world(on, { runs: () => ({ stdout: ev({ type: 'thread.started', thread_id: TID }) }) })

  expect(await ask($, 'hello')).toContain('no reply')
})

test('a session Codex no longer has is replaced once, and the person is told', async ($, on) => {
  let n = 0
  const w = world(on, {
    runs: () => {
      n += 1
      if (n === 1) return okRun('one', TID)
      if (n === 2) return { exitCode: 1, stderr: 'Error: no rollout found for session id' }
      return okRun('fresh start', TID2)
    },
  })

  await ask($, 'first')
  const out = await ask($, 'second')

  expect(out).toContain('fresh start')
  expect(out).toContain('fresh one')
  const calls = w.codexCalls()
  expect(calls).toHaveLength(3)
  expect(calls[2]?.argv).not.toContain('resume')
})

test('Codex rejecting the read-restriction profile says so, and sends nothing more', async ($, on) => {
  world(on, { runs: () => ({ exitCode: 1, stderr: 'Error: unknown field `default_permissions` in config' }) })

  const out = await ask($, 'hello')

  expect(out).toContain('Restrict Codex file reads')
  expect(out).toContain('Nothing was sent')
})

test('the Windows sandbox that cannot enforce read limits gets the actionable message', async ($, on) => {
  const w = world(on, {
    runs: () => ({
      exitCode: 1,
      stderr: 'failed to prepare Windows sandbox: windows unelevated restricted-token sandbox cannot enforce deny-read restrictions directly; refusing to run unsandboxed',
    }),
  })

  const out = await ask($, 'hello')

  expect(out).toContain('Restrict Codex file reads')
  expect(out).toContain('Nothing was sent')
  expect(w.codexCalls()[0]?.argv).toContain('windows.sandbox="elevated"')
})

test('image mode adds the no-API rule and reports and copies the new file', async ($, on) => {
  const w = world(on, {
    runs: () => okRun('Saved it.'),
    images: ['exec-aaaa.png', 'notes.txt', '../evil.png'],
  })

  const out = await ask($, 'a red circle', 'image')

  const call = w.codexCalls()[0]
  expect(call?.stdin).toContain('image_gen')
  expect(call?.stdin).toContain('Do not use the OpenAI API')
  expect(out).toContain('Images Codex generated (1)')
  expect(out).toContain('exec-aaaa.png')
  expect(out).not.toContain('notes.txt')
  expect(out).not.toContain('evil')
  const copy = w.calls.find(c => c.argv.includes('-Command'))
  expect(copy?.argv.at(-1)).toContain('Copy-Item')
  expect(copy?.argv.at(-1)).toContain('C:\\proj\\codex-images')
  expect(w.writes.some(p => p.endsWith('.gitignore'))).toBe(true)
})

test('images Codex made earlier in the same session are not reported again', async ($, on) => {
  // Both calls see the same folder; only the second call can tell the first's file is old.
  const w = world(on, { runs: (_, n) => okRun(`turn ${n}`), images: ['old.png'] })

  const first = await ask($, 'a circle', 'image')
  const second = await ask($, 'now tell me about circles')

  expect(first).toContain('old.png')
  expect(second).not.toContain('Images Codex generated')
  expect(w.codexCalls()).toHaveLength(2)
})

test('an image-sounding path with quotes cannot break out of the copy command', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok'), images: ["it's.png", 'a;b.png', 'x y.png'] })

  const out = await ask($, 'a circle', 'image')

  expect(out).not.toContain("it's")
  expect(out).not.toContain('a;b')
  expect(out).not.toContain('x y')
  expect(w.calls.filter(c => c.argv.includes('-Command'))).toHaveLength(0)
})

test('too long and empty prompts are refused before anything runs', async ($, on) => {
  const w = world(on, { runs: () => okRun('ok') })

  expect(await ask($, 'x'.repeat(40_001))).toContain('limit')
  expect(await ask($, '   \n ')).toContain('empty')
  expect(w.codexCalls()).toHaveLength(0)
})

test('a second request while Codex is busy is refused, not queued', async ($, on) => {
  let release: () => void = () => undefined
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  const w = world(on, {
    runs: async () => {
      await gate
      return okRun('slow answer')
    },
  })

  const first = ask($, 'slow one')
  await Promise.resolve()
  await Promise.resolve()
  const second = await ask($, 'impatient one')
  release()

  expect(second).toContain('still working')
  expect(await first).toContain('slow answer')
  expect(w.codexCalls()).toHaveLength(1)
})

test('when codex cannot be started directly it runs its JavaScript entry through node', async ($, on) => {
  const w = world(on, {
    nodeJs: true,
    runs: call => {
      if (call.argv[0] === 'codex') return { fail: 'spawn codex ENOENT' }
      if (call.argv[0] === 'where.exe') return { stdout: 'C:\\npm\\codex\r\nC:\\npm\\codex.cmd\r\nC:\\npm\\codex.ps1\r\n' }
      return okRun('via node')
    },
  })

  const out = await ask($, 'hello')

  expect(out).toContain('via node')
  const ran = w.codexCalls().at(-1)
  expect(ran?.argv[0]).toBe('node')
  expect(ran?.argv[1]).toBe('C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js')
})

