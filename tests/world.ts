import type { On, ProcessRunResult } from 'claude-code'


// Stress tests of the run path. Nothing here starts Codex: each test plays the
// engine (process, files, dialogs, clock) and checks what the mod asks of it.

export const TOOL = 'mcp__codex-bridge__codex'
export const TID = '01a1f0d2-9136-7303-8f32-d426cebc3484'
export const TID2 = '01a1f0d2-aaaa-7303-8f32-d426cebc3484'
export const SECRET_PROMPT = 'Fix my config: password = hunter2hunter2 in the file'

export type RunCall = { argv: readonly string[]; stdin?: string; env?: Record<string, string>; cwd?: string; timeoutMs?: number }
export type Reply = Partial<ProcessRunResult> | { fail: string }

export const ev = (o: object) => JSON.stringify(o)
export const message = (text: string) => ev({ type: 'item.completed', item: { id: 'i', type: 'agent_message', text } })
export const okRun = (text: string, thread = TID): Reply => ({
  stdout: [ev({ type: 'thread.started', thread_id: thread }), ev({ type: 'turn.started' }), message(text), ev({ type: 'turn.completed' })].join('\n'),
})

export type World = {
  calls: RunCall[]
  writes: string[]
  asked: string[]
  codexCalls: () => RunCall[]
}

export function world(
  on: On,
  opts: {
    runs: (call: RunCall, n: number) => Reply | Promise<Reply>
    answer?: string | 'dismiss' | ((question: string) => string)
    stat?: (path: string) => { size: number } | undefined
    images?: string[]
    nodeJs?: boolean
    clockStep?: number
  },
): World {
  const w: World = { calls: [], writes: [], asked: [], codexCalls: () => w.calls.filter(c => c.argv.includes('exec') || c.argv.includes('--version')) }
  let t = 1_000
  const step = opts.clockStep ?? 1
  on('env.get', (_, e) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\Test' : undefined }))
  on('session.root', () => ({ value: 'C:\\proj' }))
  on('clock.now', () => ({ value: (t += step) }))
  on('fs.exists', (_, e) => ({
    value: e.path.includes('generated_images') ? (opts.images?.length ?? 0) > 0 : e.path.endsWith('.gitignore') ? false : e.path.endsWith('codex.js') ? opts.nodeJs === true : true,
  }))
  on('fs.list', (_, e) => ({
    value: e.path.includes('generated_images') ? (opts.images ?? []).map(name => ({ name, kind: 'file' as const, size: 1, mtimeMs: 1, isLink: false })) : [],
  }))
  on('fs.write', (_, e) => (w.writes.push(e.path), { value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const question = (e as unknown as { questions: { question: string }[] }).questions[0]?.question ?? ''
    w.asked.push(question)
    if (opts.answer === 'dismiss' || opts.answer === undefined) return { deny: 'dismissed' }
    const answer = typeof opts.answer === 'function' ? opts.answer(question) : opts.answer
    return { result: { questions: [], answers: { [question]: answer } } }
  })
  on('fs.stat', (_, e) => {
    const found = opts.stat ? opts.stat(e.path) : { size: 1000 }
    return found ? { value: { kind: 'file' as const, size: found.size, mtimeMs: 1, isLink: false } } : { deny: 'ENOENT' }
  })
  on('process.run', async (_, e) => {
    const call: RunCall = { argv: e.argv, ...e.init }
    w.calls.push(call)
    const r = await opts.runs(call, w.calls.length)
    if ('fail' in r) return { deny: r.fail }
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...r } }
  })
  return w
}

export async function ask($: { tool: { call: (i: never) => Promise<{ result?: unknown }> } }, prompt: string, mode?: 'chat' | 'image'): Promise<string> {
  const r = await $.tool.call({ tool: TOOL, prompt, mode } as never)
  return typeof r.result === 'string' ? r.result : JSON.stringify(r)
}

