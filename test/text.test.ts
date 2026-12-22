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

test("inline triple backticks do not open a fence", () => {
  assert.deepEqual(blocks("```inline``` text\nprose\n```js\ncode\n```"), ["```js\ncode\n```"]);
});

test("a long line that almost looks like a tag is scanned quickly", () => {
  const started = performance.now();
  assert.deepEqual(blocks(`<a${" ".repeat(200_000)}x`), []);
  assert.ok(performance.now() - started < 1_000);
});

test("shortening keeps named errors", () => {
  const errors = ['AssertionError: expected "a"', "Caused by: java.lang.NullPointerException: x", "ValueError"];
  const lines = Array.from({ length: 90 }, (_, i) => errors[i / 20 - 1] ?? `line ${i}: handleErrorState(alpha, beta)`);
  const shortened = shortenText(lines.join("\n"), () => "[footer]") ?? "";
  assert.deepEqual(errors.filter((error) => shortened.includes(error)), errors);
  assert.equal(shortened.match(/handleErrorState/g)?.length, 10);
});

test("shortening reports lines that were only cut", () => {
  const long = Array.from({ length: 4 }, () => "x".repeat(3_000)).join("\n");
  assert.match(shortenText(long, ({ lines, cutLines }) => `[${lines} omitted, ${cutLines} cut]`) ?? "", /\[0 omitted, 4 cut\]$/);
});

test("shortening keeps the start, the end and notable lines", () => {
  const lines = Array.from({ length: 100 }, (_, i) => `line ${i} with some padding text`);
  lines[50] = "error: connection refused";
  const short = shortenText(lines.join("\n"), ({ lines: omitted }) => `[${omitted} omitted]`);
  assert.ok(short);
  assert.ok(short.startsWith("line 0 "));
  assert.match(short, /error: connection refused/);
  assert.match(short, /line 99 .*\n\[89 omitted\]$/);
});

test("shortening clamps one huge line and declines short text", () => {
  assert.ok((shortenText("x".repeat(5_000), () => "[f]") ?? "x".repeat(9_999)).length < 300);
  assert.equal(shortenText("one\ntwo\nthree", () => "[f]"), undefined);
});
