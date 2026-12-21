/** Reads the model context of the current Pi session and applies edits to it. */
import { type ContextEditEntry, estimateTokens, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { AgentBusy, EditFailed, EditsUnsupported, errorText, SessionChanged } from "./errors.ts";
import type { ContextEdit, ProjectedEntry } from "./messages.ts";
import type { ShakeMode, ShakeSize } from "./report.ts";

export const MARKER_TYPE = "pi-shake";

/** Transcript marker. Pi never sends custom entries to the model. */
export interface ShakeMarker extends ShakeSize {
  readonly mode: ShakeMode;
  readonly message: string;
  readonly recoveryPath?: string;
}

export interface SessionSnapshot {
  readonly leafId: string | null;
  readonly entries: readonly ProjectedEntry[];
  readonly contextTokens: number;
}

/** Context size from text length, for when Pi has no figure yet, such as right after a compaction. */
export function estimateContextTokens(entries: readonly ProjectedEntry[]): number {
  let tokens = 0;
  for (const entry of entries) for (const message of entry.messages) tokens += estimateTokens(message);
  return tokens;
}

export class ShakeSession extends Context.Service<
  ShakeSession,
  {
    readonly snapshot: Effect.Effect<SessionSnapshot, AgentBusy>;
    /** Applies all edits and the marker in one synchronous step, if the session is still at the snapshot. */
    readonly apply: (
      snapshot: SessionSnapshot,
      edits: readonly ContextEdit[],
      marker: ShakeMarker,
    ) => Effect.Effect<void, AgentBusy | SessionChanged | EditsUnsupported | EditFailed>;
  }
>()("pi-shake/ShakeSession") {}

interface ContextEditor {
  appendContextEdit(targetId: string, replacement: ContextEditEntry["replacement"]): string;
}

/** Pi types the command's session manager as read-only, but passes the full one. */
function canEditContext(manager: object): manager is ContextEditor {
  return "appendContextEdit" in manager && typeof manager.appendContextEdit === "function";
}

export function makeShakeSession(
  pi: Pick<ExtensionAPI, "appendEntry">,
  ctx: Pick<ExtensionContext, "getContextUsage" | "isIdle" | "sessionManager">,
): ShakeSession["Service"] {
  const requireIdle = Effect.suspend(() =>
    ctx.isIdle()
      ? Effect.void
      : Effect.fail(new AgentBusy({ message: "The agent is working. Run /shake again when it is idle." })),
  );

  const apply = Effect.fn("ShakeSession.apply")(function* (
    snapshot: SessionSnapshot,
    edits: readonly ContextEdit[],
    marker: ShakeMarker,
  ) {
    yield* requireIdle;
    const manager = ctx.sessionManager;
    if (manager.getLeafId() !== snapshot.leafId) {
      return yield* new SessionChanged({ message: "The session changed while shaking, so nothing was applied. Run /shake again." });
    }
    if (!canEditContext(manager)) {
      return yield* new EditsUnsupported({ message: "This Pi version does not let extensions edit the context. Update Pi and try again." });
    }
    let applied = 0;
    yield* Effect.try({
      try: () => {
        for (const { entryId, content } of edits) {
          manager.appendContextEdit(entryId, { content });
          applied++;
        }
        pi.appendEntry(MARKER_TYPE, marker);
      },
      catch: (cause) =>
        new EditFailed({ message: `Shake stopped after ${applied} of ${edits.length} changes: ${errorText(cause)}`, applied }),
    });
  });

  return ShakeSession.of({
    snapshot: requireIdle.pipe(
      Effect.map(() => {
        const { entries } = ctx.sessionManager.buildSessionProjection();
        return {
          leafId: ctx.sessionManager.getLeafId(),
          entries,
          contextTokens: ctx.getContextUsage()?.tokens ?? estimateContextTokens(entries),
        };
      }),
    ),
    apply,
  });
}
