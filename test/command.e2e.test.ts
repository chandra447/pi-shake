import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";
import { createReadTool, SessionManager } from "@earendil-works/pi-coding-agent";
import { log, visibleText } from "./helpers.ts";
import { startPi } from "./pi-session.ts";

test("/shake in a real session: the next request holds placeholders and the model can read an original back", async () => {
  const requests: string[][] = [];
  const reply = (message: ReturnType<typeof fauxAssistantMessage>) => (context: { messages: object[] }) => {
    requests.push(context.messages.map(visibleText));
    return message;
  };
  const original = log("file");
  await using pi = await startPi({
    settings: { protectTokens: 0 },
    responses: [
      reply(fauxAssistantMessage(fauxToolCall("read", { path: "big.txt" }), { stopReason: "toolUse" })),
      reply(fauxAssistantMessage("Read it.")),
      (context) => {
        const placeholder = context.messages.map(visibleText).find((value) => value.startsWith("[shaken")) ?? "";
        const [, path = "", offset, limit] = /path="(.+)" offset=(\d+) limit=(\d+)/.exec(placeholder) ?? [];
        return fauxAssistantMessage(fauxToolCall("read", { path, offset: Number(offset), limit: Number(limit) }), {
          stopReason: "toolUse",
        });
      },
      reply(fauxAssistantMessage("Recovered.")),
    ],
  });
  assert.deepEqual(pi.loadErrors, []);
  await writeFile(join(pi.root, "big.txt"), original);

  await pi.session.prompt("read big.txt");
  assert.ok(requests[1]?.includes(original));

  await pi.session.prompt("/shake");
  assert.match(pi.notices.at(-1)?.message ?? "", /^~[\d.]+k → ~[\d.]+k? tokens \([\d.]+k? freed, \d+%\)$/);

  await pi.session.prompt("and again");
  const last = requests.at(-1) ?? [];
  assert.equal(last.filter((value) => value.startsWith("[shaken")).length, 1);
  assert.ok(last.at(-1)?.startsWith(original), "the read tool returned the original");

  const file = pi.sessionManager.getSessionFile();
  assert.ok(file);
  const resumed = SessionManager.open(file).buildSessionProjection().messages.map(visibleText);
  assert.ok(resumed.some((value) => value.startsWith("[shaken")));
});

test("Pi's read tool says how to continue an original beyond its limit", async () => {
  await using pi = await startPi({ responses: [] });
  await writeFile(join(pi.root, "big.txt"), log("n", 3_000).replaceAll(/: .*/g, ""));
  const { content } = await createReadTool(pi.root).execute("r", { path: "big.txt", offset: 1, limit: 3_000 });
  assert.match(visibleText({ content }), /offset=2001/);
});

test("/shake reports an unknown mode and an invalid settings file", async () => {
  await using pi = await startPi({ settings: { protectTokens: -1 }, responses: [] });
  assert.equal(pi.notices.length, 1, "the invalid file is reported at startup");
  assert.match(pi.notices[0]?.message ?? "", /pi-shake\.json: "protectTokens"/);
  await pi.session.prompt("/shake everything");
  assert.deepEqual(pi.notices[1], { message: 'Unknown /shake mode "everything". Use elide, images, thinking.', level: "warning" });
  await pi.session.prompt("/shake IMAGES");
  assert.match(pi.notices[2]?.message ?? "", /pi-shake\.json: "protectTokens"/);
  assert.equal(pi.notices[3]?.message, "No images in the model context.");
});
