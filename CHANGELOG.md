# Changelog

## 2026-11-21

### Added

- Parallel lanes: the `codex` tool takes an optional `lane`. Each lane has its
  own Codex session and lock, so up to 4 requests can run at once.
- The status line, `/codex-status` and the side pane show the lanes.

## 0.1.0

First version.

### Added

- Commands `/codex`, `/codex-raw`, `/codex-image`, `/codex-new` and
  `/codex-status`.
- The `codex` tool and the `codex-bridge:codex` subagent.
- Per-request project access and reference images, each confirmed by a dialog.
- Secret check before sending, read-only sandbox, Windows launcher fallback,
  image collection and a side pane.

### Fixed during stress testing

- Sessions were never resumed because the stored id was read incorrectly.
- Ignoring the user's Codex config also dropped the Windows elevated sandbox
  setting.
- Sandbox errors were not recognised as such.
- A type mismatch broke type checking.

### Known limits

- On Windows, the read restriction is not enforced by the operating system.
- A Codex run stopped by a timeout may leave child processes running on Windows.
