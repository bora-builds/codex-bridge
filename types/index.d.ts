export type CodexLogEntry = {
  at: number
  who: 'you' | 'codex' | 'note' | 'error'
  text: string
  images: string[]
}

declare module 'claude-code' {
  interface PluginState {
    'codex-bridge': {
      // The Codex session (thread) id, '' before the first reply or after /codex-new.
      sessionId: Shaped<string>
      // Parallel lanes: lane name -> that lane's own Codex session (thread) id.
      lanes: Shaped<Record<string, string>>
      // The conversation shown in the pane, newest last.
      log: Shaped<CodexLogEntry[]>
    }
  }
}
