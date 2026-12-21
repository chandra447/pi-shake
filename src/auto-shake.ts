/** Decides whether shaking is enough to avoid a compaction, and prepares the session entries for it. */
import type { ContextEditEntry } from "@earendil-works/pi-coding-agent";
import * as Effect from "effect/Effect";
import type { ProjectedEntry } from "./messages.ts";
import { prepareShake } from "./prepare.ts";
import { RecoveryStore } from "./recovery-store.ts";
import type { ShakeSettings } from "./settings.ts";
import { estimateContextTokens, MARKER_TYPE, type ShakeMarker } from "./shake-session.ts";

const MIN_PROTECT_TOKENS = 16_000;
const MIN_FREED_TOKENS = 4_000;
/** Leaves room under the threshold, so the next turns do not shake again. */
const TARGET_SHARE = 0.8;

export interface AutoShakeInput {
  readonly entries: readonly ProjectedEntry[];
  /** Context size as Pi reports it. */
  readonly usedTokens: number;
  readonly threshold: number;
  readonly settings: ShakeSettings;
  readonly cwd: string;
}

export type AutoShakeEntry =
  | { type: "context_edit"; targetId: string; replacement: ContextEditEntry["replacement"] }
  | { type: "custom"; customType: string; data: ShakeMarker };

/** Returns undefined when Pi should compact instead. */
export const autoShake = Effect.fn("pi-shake.autoShake")(function* (input: AutoShakeInput) {
  const { entries, settings, threshold } = input;
  const store = yield* RecoveryStore;
  const slot = yield* store.allocate;
  const prepared = prepareShake({
    mode: "elide",
    entries,
    contextTokens: input.usedTokens,
    scan: {
      cwd: input.cwd,
      protectedTools: settings.protectedTools,
      protectTokens: Math.max(MIN_PROTECT_TOKENS, settings.protectTokens),
      openTurn: true,
    },
    recoveryPath: slot.displayPath,
  });
  if (prepared.kind === "nothing" || prepared.recoveryText === undefined) return undefined;

  // After an edit Pi estimates from text length instead of the provider's figure, so plan for the larger one.
  const { message, tokensBefore, tokensAfter } = prepared;
  const freed = tokensBefore - tokensAfter;
  const remaining = Math.max(tokensBefore, estimateContextTokens(entries)) - freed;
  if (freed < MIN_FREED_TOKENS || remaining > threshold * TARGET_SHARE) return undefined;

  // Pi applies the entries after this returns, so the file has to outlive the scope.
  yield* Effect.scoped(store.save(slot, prepared.recoveryText).pipe(Effect.flatMap((saved) => saved.keep)));

  const marker: ShakeMarker = { mode: "elide", message, tokensBefore, tokensAfter, recoveryPath: slot.displayPath };
  const drafts: AutoShakeEntry[] = prepared.edits.map(({ entryId, content }) => ({
    type: "context_edit",
    targetId: entryId,
    replacement: { content },
  }));
  drafts.push({ type: "custom", customType: MARKER_TYPE, data: marker });
  return { message, entries: drafts };
});
