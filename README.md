# codex-bridge

**Lets Claude ask Codex for help, without leaving the chat.**

## The idea

I use Claude Code a lot, but sometimes I want a second opinion from OpenAI's
Codex. Jumping between the two is annoying, so I connected them. Claude tidies
up your question, shows it to you, sends it to Codex and brings back the answer
(or the picture).

Nothing sensitive gets sent unless you say yes.

```text
/codex review my retry logic for race conditions
/codex-image a flat icon of a bridge, 512x512
```

## What it does

- **Remembers the conversation.** You can ask follow-up questions. If the old
  chat gets lost, it starts a new one and tells you.
- **Runs up to 4 chats at once,** and they don't get mixed up.
- **Asks before sending anything risky.** If your message looks like it has a
  password or key in it, it waits for you. Same for sharing your project or an
  image. If you don't answer, that's a no.
- **Makes images.** New ones get saved into your project and kept out of Git.
- **Explains problems normally,** like when you're not signed in or you've hit
  your limit.
- **Has 43 tests,** and none of them actually call OpenAI.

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

## Problems it had to solve

| Problem | Fix |
| --- | --- |
| Your message could accidentally be run as a command | It's passed to Codex as plain input (**stdin**), never as part of the command. |
| Codex could pick up API keys sitting on your computer | `OPENAI_API_KEY` and `CODEX_API_KEY` are blanked. It only uses your `codex login`. |
| The AI could try to approve its own risky request | Only you can click the confirmation. If it can't ask you, it says no. |
| Warning you about a password shouldn't leak the password | It only says what type it found, and keeps that message out of the log. |
| One Codex chat can only do one thing at a time | Each chat gets a lock. A busy one says so instead of queueing. |
| Windows installs Codex as `codex.cmd`, which won't start normally | It runs Codex through Node instead. |
| Your own Codex settings could make it less safe | It ignores them and sets its own permissions every time. |

## What it can't do

I'd rather be honest about this:

- **It can't change your files.** Codex runs read-only, and on Windows the
  system really did block it when tested.
- **But it can't fully stop Codex reading them.** It's told not to look in your
  home folder, but testing showed Windows **doesn't** enforce that. It usually
  listens, but don't rely on it to protect secrets.
- **The password check isn't perfect.** It spots common kinds of keys, not all
  of them.
- **It doesn't track you.** Only the official Codex tool talks to OpenAI.

## Set up with Claude

Paste this into Claude Code and it'll walk you through it:

```text
Help me set up the codex-bridge plugin from https://github.com/bora-builds/codex-bridge

1. Read the README and look through the code first, and tell me what it does and anything I should be careful about.
2. Check that Node.js, Git and the Codex CLI are installed. Ask me before installing anything.
3. Clone the repo into ~/.claude/mods/codex-bridge.
4. Have me run "codex login" myself and choose "Sign in with ChatGPT".
5. Add the folder's full path to CLAUDE_CODE_PLUGIN_DIRS under "env" in ~/.claude/settings.json, keeping my existing settings. Show me the change before saving.
6. Tell me to restart Claude Code, then run /codex-status to check it works.
```

## Or do it yourself

You need [Claude Code](https://claude.com/claude-code), Node.js, Git and a
ChatGPT account.

```bash
npm i -g @openai/codex
codex login                      # choose "Sign in with ChatGPT"

git clone https://github.com/bora-builds/codex-bridge.git
claude --plugin-dir ./codex-bridge
```

To have it load every time, add the folder's path to `CLAUDE_CODE_PLUGIN_DIRS`
under `env` in `~/.claude/settings.json`.

On Windows it needs Codex's elevated sandbox, which Codex offers to set up the
first time you run it. Without it, nothing gets sent and it tells you why.

## Commands

| Command | What it does |
| --- | --- |
| `/codex <request>` | Claude tidies up your question, shows it, sends it and shows the answer. If it's unclear, it asks you one question first. |
| `/codex-raw <prompt>` | Sends exactly what you typed. |
| `/codex-image <request>` | Asks Codex to make images. |
| `/codex-new` | Starts fresh. |
| `/codex-status` | Checks it's installed and signed in, and shows your settings. |

You can add these before your question:

- `--project`: let Codex read your current project folder, just this once.
- `--ref <image path>`: attach a picture (png, jpg, gif or webp; up to 4,
  20 MB each).

You can also just say "ask Codex ..." and Claude will do it, or hand a whole
task to the `codex-bridge:codex` subagent.

## Settings

In `/config` you can change where Codex is, the timeout (30 to 600 seconds,
normally 300), the model, the working folder, where images go and whether to
restrict what Codex reads.

## Tests

```bash
claude plugin test .
```

The 43 tests check the side pane, picking up old chats, running several at once,
the confirmations, password detection, error messages, saving images and the
Windows workaround.

## What's in here

```text
.claude-plugin/plugin.json   Manifest and user settings
hooks/register.tsx           The plugin: commands, tool, subagent, side pane
types/index.d.ts             Types for the plugin's stored state
tests/                       Test suites and the stand-in engine
```

## Old chats

Codex saves them in `~/.codex/sessions/`. `/codex-new` doesn't delete anything.
You can reopen one with `codex resume <id>`, or remove it with
`codex delete <id>`.

---

I built this with AI's help. I decided how it should work and tested it.
