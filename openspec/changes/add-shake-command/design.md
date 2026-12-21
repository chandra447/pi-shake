# Design

## Context

Pi builds each request from a projection of its append-only session. A `context_edit` entry replaces the content of one earlier entry in that projection, and the newest edit of an entry wins. This is close to oh-my-pi's own shake journal, so nothing has to be rewritten on disk.

Three facts about Pi shape the design:

- A context edit can change message content only. It cannot change a tool call id, `toolCallId` or other metadata.
- `ctx.sessionManager` is typed read-only for commands. The value is the full session manager, and `appendContextEdit` is a public method of that class.
- Pi's token estimate is characters divided by four, with 4,800 characters per image. Shake uses the same estimate so its numbers match Pi's context meter.

## Goals / Non-Goals

**Goals:**

- Planning is pure and synchronous, so every rule can be tested without Pi.
- A failed shake leaves the context as it was.
- No provider rejects a conversation because of a shake.

**Non-Goals:**

- Exact token counts.
- Cleaning up recovery files of deleted sessions.

## Decisions

### Plan over the projection

The planner reads projected entries, not raw ones. Earlier shakes, compaction boundaries and omitted messages are already applied there, so a second shake sees what the model sees. Planning over raw entries would need its own copy of those rules.

### One edit per entry

Several regions can fall in one message. The newest edit wins, so edits per region would undo each other. All changes to an entry are combined into one replacement, applied from the last offset to the first.

### Effect at the edges, plain TypeScript inside

```mermaid
flowchart LR
  Command["/shake"] --> Run["shake workflow (Effect)"]
  Run --> Plan["planner (pure)"]
  Run --> Store["RecoveryStore service"]
  Run --> Session["ShakeSession service"]
```

Effect owns the parts that can fail or need cleanup: file writes, session access, typed errors, and removal of the recovery file when applying fails. Scanning, ranking and text handling are ordinary functions. Wrapping them would add a dependency without adding a failure mode.

`effect` is pinned and imported by subpath (`effect/Effect`), because Pi loads the extension on every start and the package root loads far more modules. Errors use `Data.TaggedError` for the same reason. Both choices follow pi-hermes-memory.

### Write the file, then apply without a pause

The workflow records the current leaf, plans, writes the recovery file, checks that the leaf is the same and the agent is idle, then appends all edits in one synchronous step. No other event can run between the check and the edits. The recovery file is a scoped resource: any failure before the edits land removes it.

### Point to exact lines

oh-my-pi names a region number inside a spill file. Pi's `read` tool takes `offset` and `limit`, so placeholders carry those instead and the model needs one call. Arguments of a collapsed call are written as raw text rather than JSON, which keeps long files readable by line.

### Blank arguments instead of an empty object

oh-my-pi replaces the arguments of a collapsed call with `{}`. Pi throws while building a request if a grammar-constrained tool call lacks its text argument, which would block the session. Shake keeps every top-level text argument as an empty string and drops the rest.

### Keep reasoning for OpenAI Responses

Those APIs tie a reasoning item to the item after it by id. The id is part of the tool call id, which an edit cannot change on the paired result. Dropping the reasoning would leave an orphan that the API rejects. Shake keeps reasoning when the message came from a Responses API or has a tool call id with an item id part.

### Guard the session write

The gateway checks at runtime that `appendContextEdit` exists and reports a clear error otherwise. The alternative, rewriting messages in the `context` event, uses only typed API, but Pi's context meter and compaction would not see the savings.

## Risks / Trade-offs

- [Pi could pass commands a session manager without the write method] → The runtime check fails before anything changes.
- [Recovery files hold tool output, which can include secrets] → Same data as the session file next to them; files are created with mode 0600 in 0700 directories.
- [Recovery files outlive deleted sessions] → Documented. The directory is named after the session, so it can be deleted by hand.
- [A shake costs one prompt cache miss] → Documented. Shake runs only when asked.
- [Token figures are estimates] → Reports mark them with `~`.
