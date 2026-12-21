import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";
import { log, visibleText } from "./helpers.ts";
import { type PiSessionOptions, startPi } from "./pi-session.ts";

/** Each file is about 9,000 tokens, so the fourth read crosses the threshold of 35,000. */
const FILES = ["one", "two", "three", "four"];

async function readFourFiles(options: Pick<PiSessionOptions, "settings"> & { compaction?: boolean; block?: boolean }) {
  let last: string[] = [];
  const pi = await startPi({
    ...(options.settings ? { settings: options.settings } : {}),
    model: { id: "small", contextWindow: 40_000 },
    compaction: { enabled: options.compaction ?? true, reserveTokens: 5_000 },
    responses: [
      ...FILES.map((name) => fauxAssistantMessage(fauxToolCall("read", { path: `${name}.txt` }), { stopReason: "toolUse" })),
      ...Array.from({ length: 4 }, () => (context: { messages: object[] }) => {
        last = context.messages.map(visibleText);
        return fauxAssistantMessage("Done.");
      }),
    ],
  });
  for (const name of FILES) await writeFile(join(pi.root, `${name}.txt`), log(name, 700));
  if (options.block) await writeFile(join(pi.root, "pi-shake"), "");
  let compactions = 0;
  pi.session.subscribe((event) => {
    if (event.type === "compaction_start") compactions++;
  });
  await pi.session.prompt("read the files");
  return { pi, compactions, last };
}

test("crossing the threshold inside a turn shakes old results instead of compacting", async () => {
  const { pi, compactions, last } = await readFourFiles({ settings: { auto: true } });
  await using _ = pi;
  assert.equal(compactions, 0);
  assert.equal(last.filter((value) => value.startsWith("[shaken")).length, 2);
  assert.ok(last.some((value) => value.startsWith("four line 0")), "the newest result is untouched");
  assert.equal(pi.notices.length, 1);
  assert.match(pi.notices[0]?.message ?? "", /^~\d+k → ~\d+k tokens \(\d+k freed, \d+%\)$/);
});

test("auto is off by default, so Pi compacts", async () => {
  const { pi, compactions } = await readFourFiles({});
  await using _ = pi;
  assert.ok(compactions > 0);
  assert.deepEqual(pi.notices, []);
});

test("a failed save warns and the agent finishes with an unchanged context", async () => {
  const { pi, last } = await readFourFiles({ settings: { auto: true }, compaction: false, block: true });
  await using _ = pi;
  assert.equal(pi.notices[0]?.level, "warning");
  assert.match(pi.notices[0]?.message ?? "", /Could not save the originals/);
  assert.equal(last.filter((value) => value.startsWith("[shaken")).length, 0);
  assert.ok(last.some((value) => value.startsWith("one line 0")));
});

test("a context without bulk is left to compaction", async () => {
  await using pi = await startPi({
    settings: { auto: true },
    model: { id: "small", contextWindow: 40_000 },
    compaction: { enabled: true, reserveTokens: 5_000, keepRecentTokens: 5_000 },
    responses: Array.from({ length: 5 }, () => fauxAssistantMessage("ok")),
  });
  let compactions = 0;
  pi.session.subscribe((event) => {
    if (event.type === "compaction_start") compactions++;
  });
  await pi.session.prompt("plain words ".repeat(6_000));
  assert.equal(compactions, 0);
  await pi.session.prompt("plain words ".repeat(6_000));
  assert.ok(compactions > 0);
  assert.deepEqual(pi.notices, []);
});
