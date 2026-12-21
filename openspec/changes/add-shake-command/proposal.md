# Proposal

## Why

Long Pi sessions fill up with old tool output, large code blocks, screenshots and reasoning that the model no longer needs. The only built-in remedy is `/compact`, which spends a model call and replaces the conversation with a summary. oh-my-pi solves this with `/shake`: a local pass that drops the heavy parts, keeps the conversation, and leaves a pointer to every original.

## What Changes

- Add a `/shake` command with three modes: `elide` (default), `images` and `thinking`.
- Rank what `elide` finds. Stale content goes first, the most relevant part of the rest is shortened, and the remainder becomes a placeholder.
- Save every original that `elide` removes to a recovery file, and put the exact file and line range in the placeholder so the model can read it back.
- Show a marker in the transcript with what was shaken and the estimated tokens freed.
- Read optional settings from `pi-shake.json` in Pi's agent directory.

## Capabilities

### New Capabilities

- `context-shake`: the `/shake` command, its modes, what is eligible, what is protected and how results are reported.
- `shake-recovery`: where originals are saved and how the model gets them back.

### Modified Capabilities

None.

## Out of scope

- Shaking automatically when the context fills up. The `add-auto-shake` change covers it.
- oh-my-pi's Spotlight ranking, which needs a hosted service.
- Shaking to a token budget, and trimming long prose.
- A dedicated undo. `/tree` can return to a point before the shake.

## Impact

- New package with one runtime dependency, `effect`.
- Needs Pi 0.87 or later, the first release with append-only context edits.
- The first request after a shake misses the provider's prompt cache from the earliest changed message onward.
