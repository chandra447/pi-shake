import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionManager } from "@earendil-works/pi-coding-agent";
import type { ToolCall } from "@earendil-works/pi-ai";
import { prepareShake } from "../src/prepare.ts";
import type { ShakeMode } from "../src/report.ts";
import { assistant, call, fence, image, log, readBack, result, SCAN, sessionOf, text, thinking, user, visibleText } from "./helpers.ts";

/** Prepares a shake, applies its edits through Pi, and returns what the model then receives. */
function run(manager: SessionManager, scan = SCAN, mode: ShakeMode = "elide") {
  const prepared = prepareShake({
    mode,
    entries: manager.buildSessionProjection().entries,
    scan,
    contextTokens: 10_000,
    recoveryPath: "~/r.txt",
  });
  if (prepared.kind === "changes") {
    for (const { entryId, content } of prepared.edits) manager.appendContextEdit(entryId, { content });
  }
  const messages = manager.buildSessionProjection().messages;
  return {
    prepared,
    messages,
    texts: messages.map(visibleText),
    recovery: prepared.kind === "changes" ? (prepared.recoveryText ?? "") : "",
  };
}

const bash = (id: string, output: string, extra = {}) => [
  assistant([call(id, "bash", { command: `run ${id}` })]),
  result(id, "bash", output, extra),
];
const read = (id: string, args: ToolCall["arguments"], output = log(id), extra = {}) => [
  assistant([call(id, "read", args)]),
  result(id, "read", output, extra),
];

test("an old tool result becomes a placeholder that locates its original", () => {
  const { texts, recovery } = run(sessionOf(user("go"), ...bash("a", log("old"))));
  assert.match(texts[2] ?? "", /^\[shaken ~\d+ tokens — recover: read path="~\/r\.txt" offset=\d+ limit=80\]$/);
  assert.equal(readBack(texts[2] ?? "", recovery), log("old"));
});

test("every location resolves when several regions are shaken", () => {
  const outputs = ["one", "two", "three", "four"].map((tag) => `${log(tag, 60)}\n`);
  const { texts, recovery } = run(sessionOf(user("go"), ...outputs.flatMap((output, i) => bash(`c${i}`, output))));
  outputs.forEach((output, i) => assert.equal(readBack(texts[2 + i * 2] ?? "", recovery), output));
});

test("only the block inside a message is replaced, even with several blocks", () => {
  const first = fence(log("a", 40));
  const second = fence(log("b", 50));
  const { texts, recovery } = run(sessionOf(user("go"), assistant([text(`before\n${first}\nmiddle\n${second}\nafter`)])));
  const lines = (texts[1] ?? "").split("\n");
  assert.deepEqual([lines[0], lines[2], lines[4]], ["before", "middle", "after"]);
  assert.equal(readBack(lines[1] ?? "", recovery), first);
  assert.equal(readBack(lines[3] ?? "", recovery), second);
});

test("the recent tail is protected", () => {
  const { texts } = run(sessionOf(user("go"), ...bash("a", log("old")), ...bash("b", log("new"))), { ...SCAN, protectTokens: 100 });
  assert.match(texts[2] ?? "", /^\[shaken/);
  assert.equal(texts[4], log("new"));
});

test("the newest user message is protected and older ones are not", () => {
  const block = fence(log("paste", 60));
  const { texts } = run(sessionOf(user(block), user(block), ...bash("a", "ok")));
  assert.match(texts[0] ?? "", /^\[shaken/);
  assert.equal(texts[1], block);
});

test("protected tools and skill reads are untouched", () => {
  const manager = sessionOf(
    user("go"),
    assistant([call("s", "skill", {})]),
    result("s", "skill", log("skill")),
    ...read("r", { path: "/skills/x/SKILL.md" }),
  );
  assert.equal(run(manager).prepared.kind, "nothing");
});

test("a stale read is replaced while other results may be shortened", () => {
  const manager = sessionOf(
    user("go"),
    ...bash("a", log("a")),
    ...bash("b", log("b")),
    ...bash("c", log("c")),
    ...read("r", { path: "src/x.ts" }),
    assistant([call("e", "edit", { path: "./src/x.ts", edits: [] })]),
    result("e", "edit", "ok"),
  );
  const { texts } = run(manager);
  assert.match(texts[8] ?? "", /^\[shaken/);
  assert.match(texts[6] ?? "", /^c line 0/);
});

test("a read goes stale only when it is really covered", () => {
  const isStale = (...later: Parameters<typeof sessionOf>) => {
    // Filler with a lower rank fills the replaced share, so a live read ranks high enough to be shortened.
    const filler = ["f1", "f2", "f3"].flatMap((id) => bash(id, log(id)));
    const texts = run(sessionOf(user("go"), ...filler, ...read("r", { path: "x.ts", offset: 10, limit: 80 }), ...later)).texts;
    return (texts[8] ?? "").startsWith("[shaken");
  };
  const failedEdit = [assistant([call("e", "edit", { path: "x.ts" })]), result("e", "edit", "no match", { isError: true })];
  const skillTail = (args: ToolCall["arguments"], extra = {}) => read("n", args, "short", extra);
  assert.equal(isStale(), false);
  assert.equal(isStale(...failedEdit), false);
  assert.equal(isStale(...skillTail({ path: "x.ts", offset: 1, limit: 5 })), false);
  assert.equal(isStale(...skillTail({ path: "x.ts" }, { details: { truncation: { truncated: true } } })), false);
  assert.equal(isStale(...skillTail({ path: "x.ts" })), true);
  assert.equal(isStale(...skillTail({ path: "x.ts", offset: 10, limit: 80 })), true);
});

test("the most relevant results are shortened and keep their error line", () => {
  const manager = sessionOf(
    user("go"),
    ...bash("a", log("a")),
    ...bash("b", log("b")),
    ...bash("c", log("c", 80, "error: port 5432 refused")),
  );
  const { texts, recovery } = run(manager);
  assert.match(texts[2] ?? "", /^\[shaken/);
  assert.match(texts[6] ?? "", /^c line 0:[\s\S]*error: port 5432 refused[\s\S]*c line 79:/);
  assert.equal(readBack(texts[6] ?? "", recovery), log("c", 80, "error: port 5432 refused"));
});

test("an oversized call collapses with blank text arguments and a note in its result", () => {
  const source = log("source", 100);
  const manager = sessionOf(
    user("go"),
    assistant([text("Writing."), call("w", "write", { path: "gen.ts", content: source, mode: 4 })]),
    result("w", "write", "Wrote gen.ts"),
  );
  const { messages, texts, recovery } = run(manager);
  const reply = messages[1];
  assert.ok(reply?.role === "assistant");
  assert.deepEqual(reply.content, [text("Writing."), call("w", "write", { path: "", content: "" })]);
  assert.match(texts[2] ?? "", /^\[collapsed 1 tool call \(write\) — recover: /);
  const original = readBack(texts[2] ?? "", recovery);
  assert.ok(original.includes(source) && original.endsWith("Wrote gen.ts"));
});

test("an oversized call whose result has an image keeps its input", () => {
  const manager = sessionOf(
    user("go"),
    assistant([call("w", "draw", { script: log("s") })]),
    result("w", "draw", [text(log("out")), image]),
  );
  const { messages } = run(manager);
  const [, reply, drawn] = messages;
  assert.ok(reply?.role === "assistant" && drawn?.role === "toolResult");
  assert.deepEqual(reply.content, [call("w", "draw", { script: log("s") })]);
  assert.match(visibleText(drawn), /^\[shaken/);
  assert.deepEqual(drawn.content[1], image);
});

test("a second shake finds nothing new", () => {
  const manager = sessionOf(
    user("go"),
    ...bash("a", log("a")),
    assistant([thinking("hmm ".repeat(200)), call("w", "write", { path: "g", content: log("w") })]),
    result("w", "write", "ok"),
  );
  assert.equal(run(manager).prepared.kind, "changes");
  assert.equal(run(manager).prepared.kind, "nothing");
});

test("a top-ranked oversized call keeps its input", () => {
  const writes = ["a", "b", "c"].flatMap((id) => [assistant([call(id, "write", { path: id, content: log(id) })]), result(id, "write", "ok")]);
  const { messages } = run(sessionOf(user("go"), ...writes));
  const contents = [1, 3, 5].map((i) => {
    const block = messages[i]?.role === "assistant" ? messages[i].content[0] : undefined;
    return block?.type === "toolCall" ? block.arguments.content : undefined;
  });
  assert.deepEqual(contents, ["", "", log("c")]);
});

test("elide drops redacted reasoning too", () => {
  const redacted = { type: "thinking" as const, thinking: "", thinkingSignature: "enc", redacted: true };
  const { messages } = run(sessionOf(user("go"), assistant([redacted, text("one")])));
  assert.deepEqual(messages[1]?.role === "assistant" && messages[1].content, [text("one")]);
});

test("elide drops reasoning outside the tail only", () => {
  const manager = sessionOf(
    user("go"),
    assistant([thinking("old ".repeat(300)), text("one")]),
    user("more"),
    assistant([thinking("new ".repeat(300)), text("two")]),
  );
  const { messages } = run(manager, { ...SCAN, protectTokens: 50 });
  assert.deepEqual(messages[1]?.role === "assistant" && messages[1].content, [text("one")]);
  assert.equal(messages[3]?.role === "assistant" && messages[3].content.length, 2);
});

test("an open turn keeps its assistant messages but not its old results", () => {
  const turn = [thinking("plan ".repeat(200)), text(fence(log("b", 60))), call("w", "write", { path: "g", content: log("w") })];
  const manager = sessionOf(user("go"), assistant([thinking("old ".repeat(200)), text("one")]), user("more"), assistant(turn), result("w", "write", log("out")));
  const { messages, texts } = run(manager, { ...SCAN, openTurn: true });
  assert.deepEqual(messages[1]?.role === "assistant" && messages[1].content, [text("one")]);
  assert.deepEqual(messages[3]?.role === "assistant" && messages[3].content, turn);
  assert.match(texts[4] ?? "", /^\[shaken/);
});

test("thinking mode keeps provider-bound reasoning and reports it", () => {
  const manager = sessionOf(
    user("go"),
    assistant([thinking("a".repeat(400)), text("one")]),
    assistant([thinking("b"), text("two")], "openai-responses"),
    assistant([thinking("c"), call("call_1|fc_1", "bash", {})], "proxy"),
  );
  const { prepared, messages } = run(manager, SCAN, "thinking");
  assert.equal(
    prepared.message,
    "~10k → ~9.9k tokens (100 freed, 1%); 2 thinking blocks kept because the provider needs them to continue",
  );
  const lengths = messages.map((message) => (message.role === "assistant" ? message.content.length : 0));
  assert.deepEqual(lengths, [0, 1, 2, 2]);
  assert.equal(run(manager, SCAN, "thinking").prepared.kind, "nothing");
});

test("images mode swaps every image for a marker and keeps text", () => {
  const manager = sessionOf(user([text("look"), image]), assistant([call("a", "shot", {})]), result("a", "shot", [text("saved"), image]));
  const { prepared, texts } = run(manager, SCAN, "images");
  assert.deepEqual(texts, ["look\n[image shaken]", "", "saved\n[image shaken]"]);
  assert.match(prepared.message, /^~10k → ~7\.6k tokens \(2\.4k freed, 24%\)$/);
  assert.equal(run(manager, SCAN, "images").prepared.kind, "nothing");
});

test("content summarized by a compaction is not considered", () => {
  const manager = sessionOf(user("go"), ...bash("a", log("a")));
  manager.appendCompaction("summary", null, 1_000);
  assert.equal(run(manager).prepared.kind, "nothing");
});
