import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { SessionManager } from "@earendil-works/pi-coding-agent";
import * as Effect from "effect/Effect";
import { makeRecoveryStore, RecoveryStore } from "../src/recovery-store.ts";
import { loadSettings } from "../src/settings.ts";
import { shake } from "../src/shake.ts";
import { makeShakeSession, ShakeSession } from "../src/shake-session.ts";
import { assistant, call, log, readBack, result, SCAN, sessionOf, user, visibleText } from "./helpers.ts";

let agentDir: string;
before(async () => {
  agentDir = await mkdtemp(join(tmpdir(), "pi-shake-"));
});
after(() => rm(agentDir, { recursive: true, force: true }));

const oneResult = () => sessionOf(user("go"), assistant([call("a", "bash", {})]), result("a", "bash", log("a")));
const files = (session: string) => readdir(join(agentDir, "pi-shake", session)).catch(() => []);

function run(manager: SessionManager, id: string, options: { dir?: string; idle?: () => boolean; beforeApply?: () => void } = {}) {
  const session = makeShakeSession(
    { appendEntry: (type, data) => void manager.appendCustomEntry(type, data) },
    { isIdle: options.idle ?? (() => true), getContextUsage: () => undefined, sessionManager: manager },
  );
  return Effect.runPromise(
    shake("elide", SCAN).pipe(
      Effect.provideService(ShakeSession, {
        ...session,
        apply: (...args) => Effect.suspend(() => (options.beforeApply?.(), session.apply(...args))),
      }),
      Effect.provideService(RecoveryStore, makeRecoveryStore(options.dir ?? agentDir, id)),
      Effect.match({ onSuccess: (message) => ({ tag: "ok", message }), onFailure: (error) => ({ tag: error._tag, message: error.message }) }),
    ),
  );
}

const modelText = (manager: SessionManager) => visibleText(manager.buildSessionProjection().messages[2]);

test("saves the original privately and leaves raw history intact", async () => {
  const manager = oneResult();
  assert.match((await run(manager, "s1")).message, /^~\d+ → ~\d+ tokens \(\d+ freed, \d+%\)$/);
  const [name = ""] = await files("s1");
  const path = join(agentDir, "pi-shake", "s1", name);
  assert.equal(readBack(modelText(manager), await readFile(path, "utf8")), log("a"));
  if (process.platform !== "win32") assert.equal((await stat(path)).mode & 0o777, 0o600);
  const raw = manager.getBranch()[2];
  assert.equal(raw?.type === "message" && visibleText(raw.message), log("a"));
});

test("a second shake keeps the first recovery file", async () => {
  const manager = oneResult();
  await run(manager, "s2");
  manager.appendMessage(assistant([call("b", "bash", {})]));
  manager.appendMessage(result("b", "bash", log("b")));
  await run(manager, "s2");
  assert.equal((await files("s2")).length, 2);
});

test("nothing to shake adds no entries and no file", async () => {
  const manager = sessionOf(user("go"));
  assert.deepEqual(await run(manager, "s3"), { tag: "ok", message: "Nothing to shake." });
  assert.equal(manager.getBranch().length, 1);
  assert.deepEqual(await files("s3"), []);
});

test("refuses while the agent works", async () => {
  const manager = oneResult();
  assert.equal((await run(manager, "s4", { idle: () => false })).tag, "AgentBusy");
  assert.equal(modelText(manager), log("a"));
});

test("a session that moved on is left alone and the file is removed", async () => {
  const manager = oneResult();
  const outcome = await run(manager, "s5", { beforeApply: () => void manager.appendMessage(user("wait")) });
  assert.equal(outcome.tag, "SessionChanged");
  assert.equal(modelText(manager), log("a"));
  assert.deepEqual(await files("s5"), []);
});

test("an unwritable recovery directory changes nothing", async () => {
  const blocked = join(agentDir, "file");
  await writeFile(blocked, "");
  const manager = oneResult();
  assert.equal((await run(manager, "s6", { dir: blocked })).tag, "RecoveryWriteFailed");
  assert.equal(modelText(manager), log("a"));
});

test("a Pi without context edits gets a clear error and no file", async () => {
  const manager = oneResult();
  Object.defineProperty(manager, "appendContextEdit", { value: undefined });
  assert.equal((await run(manager, "s7")).tag, "EditsUnsupported");
  assert.deepEqual(await files("s7"), []);
});

test("the recovery file survives when only some edits landed", async () => {
  const manager = sessionOf(
    user("go"),
    assistant([call("a", "bash", {})]),
    result("a", "bash", log("a")),
    assistant([call("b", "bash", {})]),
    result("b", "bash", log("b")),
  );
  const append = manager.appendContextEdit.bind(manager);
  let calls = 0;
  manager.appendContextEdit = (...args) => {
    if (++calls === 2) throw new Error("disk full");
    return append(...args);
  };
  const outcome = await run(manager, "s8");
  assert.equal(outcome.message, "Shake stopped after 1 of 2 changes: disk full");
  assert.equal((await files("s8")).length, 1);
});

test("settings: defaults, custom values and named problems", async () => {
  const load = () => Effect.runPromise(loadSettings(agentDir).pipe(Effect.match({ onSuccess: (s) => s, onFailure: (e) => e.message })));
  const path = join(agentDir, "pi-shake.json");
  assert.equal(existsSync(path), false);
  assert.deepEqual(await load(), { protectTokens: 4_000, protectedTools: new Set(["skill"]), auto: false });
  await writeFile(path, '{"protectTokens": 9, "protectedTools": ["memory_search"], "auto": true}');
  assert.deepEqual(await load(), { protectTokens: 9, protectedTools: new Set(["skill", "memory_search"]), auto: true });
  for (const [content, problem] of [
    ['{"protectTokens": -1}', "protectTokens"],
    ['{"protectedTools": "bash"}', "protectedTools"],
    ['{"auto": "yes"}', "auto"],
    ["[]", "JSON object"],
    ["{", "JSON"],
  ] as const) {
    await writeFile(path, content);
    const message = await load();
    assert.ok(typeof message === "string" && message.includes(path) && message.includes(problem), String(message));
  }
});
