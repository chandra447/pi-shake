# Proposal

## Why

When a session reaches Pi's compaction threshold, Pi summarizes it, even when most of the context is old tool output that could simply be dropped. oh-my-pi can run a shake at that point and falls back to a summary only when the shake does not free enough room.

## What Changes

- Add an `auto` setting, off by default. When on, a shake runs as the context crosses Pi's own compaction threshold.
- Skip the shake and let Pi compact when shaking would not free enough room.

## Capabilities

### New Capabilities

- `auto-shake`: when an automatic shake runs, what it may touch and when it gives way to compaction.

### Modified Capabilities

None. The `context-shake` rules apply unchanged except for the larger protected tail stated in `auto-shake`.

## Out of scope

- Shaking when a session has been idle.
- Replacing Pi's overflow recovery.

## Impact

- Depends on `add-shake-command`.
- Sessions with `auto` on may keep detail that a summary would have lost, at the cost of one prompt cache miss per automatic shake.
