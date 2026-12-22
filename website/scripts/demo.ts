/**
 * Runs the real shake planner on a sample session and saves the result for the interactive demo.
 * Run from the repository root after `npm ci`: node website/scripts/demo.ts
 */
import { writeFileSync } from "node:fs";
import { assistant, call, result, SCAN, sessionOf, text, thinking, user, visibleText } from "../../test/helpers.ts";
import { prepareShake } from "../../src/prepare.ts";
import { estimateContextTokens } from "../../src/shake-session.ts";
import { estimateTextTokens } from "../../src/text.ts";

const lines = (count: number, line: (i: number) => string) => Array.from({ length: count }, (_, i) => line(i)).join("\n");
const names = ["session", "login", "refresh", "account", "profile", "billing", "invite", "audit"];
const pick = (i: number) => names[i % names.length];

const search = lines(110, (i) => `src/${pick(i)}/${pick(i * 3 + 1)}.ts:${12 + i * 7}:  const token = await refreshToken(${pick(i)});`);
const source = `import { store } from "./store";\n\nexport async function refreshToken(user: string) {\n  const next = await issue(user);\n  const current = await store.read(user);\n  await store.save(user, next);\n  return current;\n}\n\n${lines(150, (i) => `export const ${pick(i)}Scope${i} = defineScope("${pick(i)}", { read: true, write: ${i % 2 === 0} });`)}`;
const build = `> build\n> vite build\n\n${lines(330, (i) => `dist/assets/${pick(i)}-${(i * 7919).toString(16).padStart(6, "0")}.js   ${(i % 40) + 3}.${i % 10} kB │ gzip: ${(i % 12) + 1}.${i % 10} kB`)}\n✓ built in 4.12s`;
const failing = `> test\n> vitest run\n\n${lines(130, (i) => ` ✓ test/${pick(i)}/${pick(i + 3)}-${i}.test.ts (${(i % 9) + 2} tests) ${i + 11}ms`)}\nAssertionError: expected "old-token" to be "new-token"\n    at test/login/refresh.test.ts:41:24\n${lines(125, (i) => ` ✓ test/${pick(i + 2)}/${pick(i)}-${i + 130}.test.ts (${(i % 7) + 1} tests) ${i + 9}ms`)}\n\n Tests  1 failed | 1274 passed (1275)`;
const passing = `> test\n> vitest run\n\n${lines(345, (i) => ` ✓ test/${pick(i)}/${pick(i + 3)}-${i}.test.ts (${(i % 9) + 2} tests) ${i + 11}ms`)}\n\n Tests  1275 passed (1275)`;
const reasoning = "The user is logged out after a refresh, so the stored token must be the old one. ".repeat(34).trim();

interface Row {
  readonly who: "you" | "pi" | "thinks" | "tool";
  readonly label: string;
  readonly why: string;
}
const session = sessionOf(
  user("Login breaks after a page refresh. Can you fix it?"),
  assistant([call("a", "bash", { command: "rg -n refreshToken src" })]),
  result("a", "bash", search),
  assistant([thinking(reasoning), call("b", "read", { path: "src/auth.ts" })]),
  result("b", "read", source),
  assistant([call("c", "bash", { command: "npm run build" })]),
  result("c", "bash", build),
  assistant([call("d", "bash", { command: "npm test" })]),
  result("d", "bash", failing, { isError: true }),
  assistant([text("It returns the old token. I'll return the new one."), call("e", "edit", { path: "src/auth.ts", edits: [] })]),
  result("e", "edit", "Edited src/auth.ts"),
  user("Great. Run everything again?"),
  assistant([call("f", "bash", { command: "npm test" })]),
  result("f", "bash", passing),
  assistant([text("All 1,275 tests pass.")]),
);
/** Which message each row shows, in order. `thinks` shows the reasoning of its message. */
const ROWS: ReadonlyArray<readonly [index: number, row: Row]> = [
  [0, { who: "you", label: "Login breaks after a page refresh. Can you fix it?", why: "Your messages stay." }],
  [2, { who: "tool", label: "bash rg -n refreshToken src", why: "Old output, so it becomes a pointer." }],
  [3, { who: "thinks", label: "Reasoning", why: "Old reasoning is dropped." }],
  [4, { who: "tool", label: "read src/auth.ts", why: "Outdated: the file was edited later." }],
  [6, { who: "tool", label: "bash npm run build", why: "Old output, so it becomes a pointer." }],
  [8, { who: "tool", label: "bash npm test", why: "It holds an error, so it is shortened and the error stays." }],
  [9, { who: "pi", label: "It returns the old token. I'll return the new one.", why: "Replies stay." }],
  [10, { who: "tool", label: "edit src/auth.ts", why: "Too small to be worth shaking." }],
  [11, { who: "you", label: "Great. Run everything again?", why: "Your messages stay." }],
  [13, { who: "tool", label: "bash npm test", why: "Recent, so it is protected." }],
  [14, { who: "pi", label: "All 1,275 tests pass.", why: "Replies stay." }],
];

const { entries, messages: before } = session.buildSessionProjection();
const file = "~/.pi/agent/pi-shake/3b9e…/1f0c2a9b.txt";
const prepared = prepareShake({
  mode: "elide",
  entries,
  contextTokens: estimateContextTokens(entries),
  scan: { ...SCAN, protectTokens: 4_000 },
  recoveryPath: file,
});
if (prepared.kind !== "changes") throw new Error("The sample session has nothing to shake");
for (const { entryId, content } of prepared.edits) session.appendContextEdit(entryId, { content });
const after = session.buildSessionProjection().messages;

const reasoningOf = (message: unknown): string => {
  const found = JSON.stringify(message).match(/"thinking":"([^"]*)","thinkingSignature/);
  return found?.[1] ?? "";
};
const rows = ROWS.map(([index, row]) => {
  const read = row.who === "thinks" ? reasoningOf : visibleText;
  const original = read(before[index]);
  const now = read(after[index]);
  const fate = now === original ? "kept" : now === "" ? "dropped" : now.startsWith("[shaken") ? "pointer" : "shortened";
  const all = original.split("\n");
  const at = /offset=(\d+) limit=(\d+)/.exec(now);
  return {
    ...row,
    fate,
    before: estimateTextTokens(original),
    after: estimateTextTokens(now),
    ...(fate === "kept" ? {} : { text: now }),
    ...(at ? { range: `offset=${at[1]} limit=${at[2]}`, preview: all.slice(0, 7).join("\n"), more: Math.max(0, all.length - 7) } : {}),
  };
});
const demo = { file, tokensBefore: prepared.tokensBefore, tokensAfter: prepared.tokensAfter, message: prepared.message, rows };
writeFileSync(new URL("../src/demo.json", import.meta.url), `${JSON.stringify(demo, null, 2)}\n`);
console.log(prepared.message);
for (const row of rows) console.log(row.fate.padEnd(10), String(row.before).padStart(5), "→", row.after, row.label);
