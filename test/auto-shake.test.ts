import assert from "node:assert/strict";
import { test } from "node:test";
import * as Effect from "effect/Effect";
import { autoShake } from "../src/auto-shake.ts";
import { RecoveryStore } from "../src/recovery-store.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { assistant, call, log, result, sessionOf, text, user } from "./helpers.ts";

/** One old result of `oldLines` lines, then `tail` recent tokens of text. */
async function run(options: { oldLines: number; tail: number; used: number; threshold: number; protectTokens?: number }) {
  const saved: string[] = [];
  const manager = sessionOf(
    user("go"),
    assistant([call("a", "bash", {})]),
    result("a", "bash", log("old", options.oldLines)),
    assistant([text("x".repeat(options.tail * 4))]),
  );
  const outcome = await Effect.runPromise(
    autoShake({
      entries: manager.buildSessionProjection().entries,
      usedTokens: options.used,
      threshold: options.threshold,
      settings: { ...DEFAULT_SETTINGS, protectTokens: options.protectTokens ?? 0 },
      cwd: "/project",
    }).pipe(
      Effect.provideService(RecoveryStore, {
        allocate: Effect.succeed({ path: "/r.txt", displayPath: "/r.txt" }),
        save: (_slot, content) => Effect.sync(() => (saved.push(content), { keep: Effect.void })),
      }),
    ),
  );
  return { types: outcome?.entries.map((entry) => entry.type), saved: saved.length };
}

const applied = { types: ["context_edit", "custom"], saved: 1 };
const skipped = { types: undefined, saved: 0 };
// 1,000 lines are about 12,900 tokens and 200 lines about 2,500.
const base = { oldLines: 1_000, tail: 16_000, used: 40_000, threshold: 35_000 };

test("applies when it reaches 80 percent of the threshold, and only then", async () => {
  assert.deepEqual(await run(base), applied);
  assert.deepEqual(await run({ ...base, used: 42_000 }), skipped);
});

test("needs a minimum saving", async () => {
  assert.deepEqual(await run({ ...base, oldLines: 200, used: 20_000 }), skipped);
});

test("trusts the larger of the reported and the estimated size", async () => {
  assert.deepEqual(await run({ ...base, tail: 30_000 }), skipped);
});

test("protects 16,000 tokens, or more when the setting is larger", async () => {
  assert.deepEqual(await run({ ...base, tail: 15_900 }), skipped);
  assert.deepEqual(await run({ ...base, protectTokens: 17_000 }), skipped);
});
