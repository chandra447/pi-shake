/**
 * Text helpers: block detection and structural shortening.
 *
 * Derived from oh-my-pi's `shake-text.ts` (MIT, see LICENSE).
 */

const CHARS_PER_TOKEN = 4;

/** Pi's own estimate, so shake's figures match the context meter. */
export function estimateTextTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

export interface TextRange {
  /** Inclusive. */
  readonly start: number;
  /** Exclusive. Never covers the newline after the block. */
  readonly end: number;
}

const OPENING_TAG = /^<([a-z_-]+)(?:\s[^>]*)?>$/;
const CLOSING_TAG = /^<\/([a-z_-]+)>$/;
/** The rest of a backtick fence line cannot hold a backtick, or it is inline code. */
const FENCE = /^(`{3,}(?=[^`]*$)|~{3,})(.*)$/;

/**
 * Finds closed fenced blocks and closed XML blocks whose opening tag starts a line.
 * Nested blocks are reported once, as the outermost range.
 */
export function findBlocks(text: string): TextRange[] {
  const ranges: TextRange[] = [];
  const openTags: string[] = [];
  let tagStart = 0;
  let fence: { readonly marker: string; readonly start: number } | undefined;
  let lineStart = 0;

  while (lineStart <= text.length) {
    const newline = text.indexOf("\n", lineStart);
    const lineEnd = newline < 0 ? text.length : newline;
    const line = text.slice(lineStart, lineEnd).trimEnd();
    const trimmed = line.trimStart();
    const fenceMatch = FENCE.exec(trimmed);

    if (fence) {
      // A fence closes only on its own character, at least as long, with nothing after it.
      if (fenceMatch?.[1]?.startsWith(fence.marker) && fenceMatch[2] === "") {
        ranges.push({ start: fence.start, end: lineEnd });
        fence = undefined;
      }
    } else if (fenceMatch?.[1]) {
      fence = { marker: fenceMatch[1], start: lineStart };
    } else {
      const opening = OPENING_TAG.exec(line)?.[1];
      const closing = CLOSING_TAG.exec(trimmed)?.[1];
      if (opening) {
        if (openTags.length === 0) tagStart = lineStart;
        openTags.push(opening);
      } else if (closing && openTags.at(-1) === closing) {
        openTags.pop();
        if (openTags.length === 0) ranges.push({ start: tagStart, end: lineEnd });
      }
    }
    lineStart = lineEnd + 1;
  }

  ranges.sort((a, b) => a.start - b.start);
  const outermost: TextRange[] = [];
  for (const range of ranges) {
    const previous = outermost.at(-1);
    if (!previous || range.start >= previous.end) outermost.push(range);
  }
  return outermost;
}

const HEAD_LINES = 6;
const TAIL_LINES = 4;
const NOTABLE_LINES = 10;
const MAX_LINE_CHARS = 240;
/** A shortened text must be clearly smaller, or it is not worth a cache miss. */
const MAX_LENGTH_RATIO = 0.6;
/** Includes named errors that end a line or a label, like `TypeError:` or `java.io.IOException`. */
const NOTABLE =
  /(?:^|\s)[\w.$]+(?:error|exception)(?=:|$)|(?:^|\s)(?:error|fail(?:ed|ure)?|panic|exception|traceback|assertion|warn(?:ing)?)\b|^(?:@@\s|---\s|\+\+\+\s|#{1,3}\s|(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const|enum)\s|(?:pub\s+)?(?:async\s+)?(?:fn|struct|enum|trait|impl|mod)\s|(?:async\s+)?def\s)/i;

function clampLine(line: string): string {
  return line.length <= MAX_LINE_CHARS ? line : `${line.slice(0, MAX_LINE_CHARS - 1)}…`;
}

export interface Omission {
  readonly lines: number;
  /** Kept lines that were cut to a maximum length. */
  readonly cutLines: number;
}

/**
 * Keeps the first lines, the last lines and an even sample of notable lines, in order.
 * Returns undefined when the result would not be clearly shorter.
 */
export function shortenText(text: string, footer: (omission: Omission) => string): string | undefined {
  const lines = text.split("\n");
  const tailStart = Math.max(HEAD_LINES, lines.length - TAIL_LINES);

  const notable: number[] = [];
  for (let i = HEAD_LINES; i < tailStart; i++) {
    if (NOTABLE.test((lines[i] ?? "").trim())) notable.push(i);
  }
  const sampled =
    notable.length <= NOTABLE_LINES
      ? notable
      : Array.from({ length: NOTABLE_LINES }, (_, k) => notable[Math.floor((k * notable.length) / NOTABLE_LINES)] ?? 0);

  const kept: number[] = [];
  for (let i = 0; i < Math.min(HEAD_LINES, lines.length); i++) kept.push(i);
  kept.push(...sampled);
  for (let i = tailStart; i < lines.length; i++) kept.push(i);

  const out: string[] = [];
  let next = 0;
  let cutLines = 0;
  for (const index of kept) {
    const skipped = index - next;
    if (skipped > 0) out.push(`… [${skipped} ${skipped === 1 ? "line" : "lines"} omitted]`);
    const line = lines[index] ?? "";
    if (line.length > MAX_LINE_CHARS) cutLines++;
    out.push(clampLine(line));
    next = index + 1;
  }
  out.push(footer({ lines: lines.length - kept.length, cutLines }));

  const shortened = out.join("\n");
  return shortened.length < text.length * MAX_LENGTH_RATIO ? shortened : undefined;
}
