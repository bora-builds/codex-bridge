# codex-bridge

**Use OpenAI's Codex CLI from inside a Claude Code chat, with the user in control of what gets sent.**

A Claude Code plugin, written in TypeScript/TSX, that connects two AI coding
agents: Claude turns a rough request into a clear prompt, shows it to you, hands
it to Codex, and brings the reply (or generated image) back into the chat.

```text
/codex review my retry logic for race conditions
/codex-image a flat icon of a bridge, 512x512
```

Built with AI assistance. I designed the behaviour and tested it.

## Highlights

- **Persistent conversations.** Codex remembers earlier messages; later requests
  resume the same session, and a lost session is replaced once, with a notice.
- **Parallel lanes.** Up to 4 independent Codex conversations run at the same
  time, each with its own history and lock.
- **Consent before anything sensitive.** Prompts that look like they contain a
  secret are held until you approve them. Project access and image uploads each
  need a confirmation dialog, and no answer means no.
- **Image generation.** New images are detected, copied into your project and
  kept out of Git automatically.
- **Plain-language errors** for a missing CLI, expired sign-in, usage limits and
  timeouts.
- **43 tests** that run against a stand-in engine, so they never call OpenAI.

## How it works

```mermaid
flowchart LR
    U([You]) -->|/codex request| C[Claude<br/>refines the prompt]
    C --> G{codex-bridge<br/>validate and check<br/>for secrets}
    G -->|looks sensitive| D[Confirmation dialog]
    D -->|approved| X
    D -->|declined| S([Nothing is sent])
    G -->|clean| X[Codex CLI<br/>read-only sandbox]
    X -->|JSON event stream| P[Parse reply<br/>and collect images]
    P --> R([Chat and side pane])
```

## Engineering decisions

| Problem | Approach |
| --- | --- |
| A prompt is untrusted text and could be read as shell syntax | Codex is started with an argument array, and the prompt is passed on **stdin**, never as part of the command. |
| API keys in the environment could be picked up by accident | `OPENAI_API_KEY` and `CODEX_API_KEY` are blanked for the child process. It uses your `codex login` only. |
| The model should not be able to approve its own risky request | Confirmations are dialogs only the user can answer. If none can be shown, the request is refused. |
| A secret warning must not leak the secret | Findings are reported by type, and the flagged prompt is left out of the log. |
| One Codex conversation can only take one turn at a time | A lock per lane: different lanes overlap, a busy lane refuses rather than queues. |
| On Windows, npm installs `codex.cmd`, which cannot start without a shell | Falls back to running Codex's JavaScript entry point with Node. |
| A user's Codex config could loosen the sandbox | Every run ignores it and sets its own permissions. |

## Security model, including its limits

- **Writes are blocked** by Codex's read-only sandbox. Tested on Windows: the
  operating system denied the write.
- **Read restrictions are a guard rail, not a wall.** Codex is given a
  permission profile that denies your home folder, but testing showed Windows
  does **not** enforce it. Codex's model usually obeys, which is not a
  guarantee. Don't rely on it to protect secrets.
- **Secret detection is pattern-based.** It catches common key and token formats,
  not everything.
- **No telemetry.** The plugin makes no network calls of its own; only the
  official Codex CLI talks to OpenAI.

## Set up with Claude

Paste this into Claude Code and it will walk you through the installation:

```text
Help me set up the codex-bridge plugin from https://github.com/bora-builds/codex-bridge

1. Read the README and look through the code first, and tell me what it does and anything I should be careful about.
2. Check that Node.js, Git and the Codex CLI are installed. Ask me before installing anything.
3. Clone the repo into ~/.claude/mods/codex-bridge.
4. Have me run "codex login" myself and choose "Sign in with ChatGPT".
5. Add the folder's full path to CLAUDE_CODE_PLUGIN_DIRS under "env" in ~/.claude/settings.json, keeping my existing settings. Show me the change before saving.
6. Tell me to restart Claude Code, then run /codex-status to check it works.
```

## Getting started

Prefer to do it by hand? You need
[Claude Code](https://claude.com/claude-code), Node.js, Git and a ChatGPT
account.

```bash
npm i -g @openai/codex
codex login                      # choose "Sign in with ChatGPT"

git clone https://github.com/bora-builds/codex-bridge.git
claude --plugin-dir ./codex-bridge
```

To load it in every session, add the folder's path to `CLAUDE_CODE_PLUGIN_DIRS`
under `env` in `~/.claude/settings.json`.

On Windows the read restriction needs Codex's elevated sandbox, which Codex
offers to set up the first time you run it interactively. Without it the plugin
says so and sends nothing.

## Commands

| Command | What it does |
| --- | --- |
| `/codex <request>` | Claude refines your request, shows the prompt, sends it and shows the reply. If the request is ambiguous, it asks one question first. |
| `/codex-raw <prompt>` | Sends your words exactly as typed. |
| `/codex-image <request>` | Asks Codex to generate images. |
| `/codex-new` | Starts a fresh conversation and clears all lanes. |
| `/codex-status` | Checks the CLI and sign-in, and shows the current settings. |

Optional flags, placed before the text:

- `--project`: let Codex read the current project folder for this request.
- `--ref <image path>`: attach a reference image (png, jpg, gif or webp; up to 4,
  20 MB each).

Claude can also call Codex directly when you say "ask Codex ...", or delegate a
task to the `codex-bridge:codex` subagent.

## Settings

Available in `/config`: Codex executable, timeout (30 to 600 seconds, default
300), model, working folder, image output folder, and whether to restrict
Codex's file reads.

## Tests

```bash
claude plugin test .
```

The 43 tests cover the side pane on every surface, session resume, parallel
lanes, the consent dialogs, secret handling, error messages, image collection and
the Windows launcher fallback.

## Project layout

```text
.claude-plugin/plugin.json   Manifest and user settings
hooks/register.tsx           The plugin: commands, tool, subagent, side pane
types/index.d.ts             Types for the plugin's stored state
tests/                       Test suites and the stand-in engine
```

## Conversation history

Codex stores each session under `~/.codex/sessions/`. `/codex-new` only forgets
the current session id; it deletes nothing. Reopen a session with
`codex resume <id>`, or remove it with `codex delete <id>`.
