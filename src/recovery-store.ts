/** Saves the originals of a shake to a file that the model can read. */
import { randomUUID } from "node:crypto";
import { mkdir, open, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, sep } from "node:path";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";
import { errorText, RecoveryWriteFailed } from "./errors.ts";

export interface RecoverySlot {
  readonly path: string;
  /** `path` with the home directory as `~`, which Pi's `read` tool expands. */
  readonly displayPath: string;
}

export interface SavedRecovery {
  /** Keeps the file when the scope closes. Without this call the file is removed. */
  readonly keep: Effect.Effect<void>;
}

export class RecoveryStore extends Context.Service<
  RecoveryStore,
  {
    /** Picks an unused path. Creates nothing. */
    readonly allocate: Effect.Effect<RecoverySlot>;
    readonly save: (slot: RecoverySlot, text: string) => Effect.Effect<SavedRecovery, RecoveryWriteFailed, Scope.Scope>;
  }
>()("pi-shake/RecoveryStore") {}

function shortenHome(path: string): string {
  const home = homedir();
  return path.startsWith(home + sep) ? `~${path.slice(home.length)}` : path;
}

export function makeRecoveryStore(agentDir: string, sessionId: string): RecoveryStore["Service"] {
  const directory = join(agentDir, "pi-shake", sessionId);

  const write = Effect.fn("RecoveryStore.write")(function* (path: string, text: string) {
    yield* Effect.tryPromise({
      try: async () => {
        await mkdir(dirname(path), { recursive: true, mode: 0o700 });
        // "wx" refuses to replace a file that earlier placeholders may point to.
        const file = await open(path, "wx", 0o600);
        try {
          await file.writeFile(text);
        } catch (error) {
          await rm(path, { force: true });
          throw error;
        } finally {
          await file.close();
        }
      },
      catch: (cause) =>
        new RecoveryWriteFailed({ message: `Could not save the originals, so nothing was shaken: ${errorText(cause)}` }),
    });
    return { kept: false };
  });

  return RecoveryStore.of({
    allocate: Effect.sync(() => {
      const path = join(directory, `${randomUUID().slice(0, 8)}.txt`);
      return { path, displayPath: shortenHome(path) };
    }),
    save: (slot, text) =>
      Effect.acquireRelease(write(slot.path, text), (file) =>
        // A leftover file is harmless, so a failed removal must not hide the original error.
        file.kept ? Effect.void : Effect.promise(() => rm(slot.path, { force: true }).catch(() => undefined)),
      ).pipe(
        Effect.map((file) => ({
          keep: Effect.sync(() => {
            file.kept = true;
          }),
        })),
      ),
  });
}
