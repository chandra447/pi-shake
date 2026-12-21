import assert from "node:assert/strict";
import { test } from "node:test";
import { findBlocks, shortenText } from "../src/text.ts";

const blocks = (text: string) => findBlocks(text).map(({ start, end }) => text.slice(start, end));

test("finds closed fences and XML blocks without the text around them", () => {
  assert.deepEqual(blocks("a\n```ts\nx\n```\nb\n<out>\ny\n</out>\nc"), ["```ts\nx\n```", "<out>\ny\n</out>"]);
});

test("reports nested blocks once, as the outermost", () => {
  assert.deepEqual(blocks("<a>\n<b>\nx\n</b>\n</a>"), ["<a>\n<b>\nx\n</b>\n</a>"]);
  assert.deepEqual(blocks("````md\n```ts\nx\n```\n````"), ["````md\n```ts\nx\n```\n````"]);
});

test("leaves unterminated blocks alone", () => {
  assert.deepEqual(blocks("```ts\nconst a = 1;"), []);
  assert.deepEqual(blocks("<out>\nx"), []);
});

test("shortening keeps the start, the end and notable lines", () => {
  const lines = Array.from({ length: 100 }, (_, i) => `line ${i} with some padding text`);
  lines[50] = "error: connection refused";
  const short = shortenText(lines.join("\n"), (omitted) => `[${omitted} omitted]`);
  assert.ok(short);
  assert.ok(short.startsWith("line 0 "));
  assert.match(short, /error: connection refused/);
  assert.match(short, /line 99 .*\n\[89 omitted\]$/);
});

test("shortening clamps one huge line and declines short text", () => {
  assert.ok((shortenText("x".repeat(5_000), () => "[f]") ?? "x".repeat(9_999)).length < 300);
  assert.equal(shortenText("one\ntwo\nthree", () => "[f]"), undefined);
});
