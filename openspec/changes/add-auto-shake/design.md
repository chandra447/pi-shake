# Design

## Context

See proposal.md for motivation and the `add-shake-command` design for the planner, the recovery store and the edits. Pi emits `turn_end` after a turn is persisted and before it checks the compaction threshold. Handlers may return session entries, including context edits, which Pi validates and appends itself.

## Goals / Non-Goals

**Goals:**

- Use Pi's own threshold, so there is no second number to tune.
- Never make Pi both shake and compact for the same crossing when it can be predicted.

**Non-Goals:**

- Handling a provider overflow error. Pi's recovery already does.

## Decisions

### Return entries from `turn_end`

This is the documented way to edit context during a run, and it is ordered before the threshold check in both places Pi performs it: between tool calls and after the final reply. The alternative is to cancel `session_before_compact` and shake there. That needs a direct session write during a run, and Pi reports the compaction as cancelled.

### Read the threshold from Pi's settings

The reserve comes from Pi's settings manager, loaded once per session when `auto` is on, with project settings only for trusted projects.

### Predict with the larger estimate

After an edit Pi ignores the provider's reported usage and estimates from text length. The two can differ. The remaining context is computed as the larger of both figures minus the savings, so a shake that Pi would follow with a compaction is not applied.

### Leave the open turn's assistant messages alone

Anthropic rejects a tool loop whose latest assistant message lost its reasoning. Tool results have no such rule, so they stay eligible outside the protected tail.

## Risks / Trade-offs

- [Each automatic shake causes a cache miss in the middle of a run] → The 80 percent band leaves room, so shakes do not repeat every turn.
- [Compaction settings changed during a session are not seen] → They apply after `/reload`.
