/** The `/shake` workflow: plan, save the originals, then change the context. */
import * as Effect from "effect/Effect";
import { prepareShake } from "./prepare.ts";
import { RecoveryStore } from "./recovery-store.ts";
import type { ScanOptions } from "./regions.ts";
import type { ShakeMode } from "./report.ts";
import { ShakeSession } from "./shake-session.ts";

/** Returns the report to show. Nothing changes unless the originals are saved first. */
export const shake = Effect.fn("pi-shake.shake")(
  function* (mode: ShakeMode, scan: ScanOptions) {
    const session = yield* ShakeSession;
    const store = yield* RecoveryStore;
    const snapshot = yield* session.snapshot;
    const slot = yield* store.allocate;
    const prepared = prepareShake({ mode, entries: snapshot.entries, contextTokens: snapshot.contextTokens, scan, recoveryPath: slot.displayPath });
    if (prepared.kind === "nothing") return prepared.message;

    const { edits, message, recoveryText, tokensBefore, tokensAfter } = prepared;
    const marker = { mode, message, tokensBefore, tokensAfter };
    if (recoveryText === undefined) {
      yield* session.apply(snapshot, edits, marker);
      return message;
    }
    const saved = yield* store.save(slot, recoveryText);
    yield* session.apply(snapshot, edits, { ...marker, recoveryPath: slot.displayPath }).pipe(
      Effect.tapError((error) => (error._tag === "EditFailed" && error.applied > 0 ? saved.keep : Effect.void)),
    );
    yield* saved.keep;
    return message;
  },
  Effect.scoped,
);
