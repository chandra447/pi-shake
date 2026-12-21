/** Finds the parts of the model context that `elide` may shake. Pure: no I/O and no mutation. */
import { basename, resolve } from "node:path";
import { estimateTokens } from "@earendil-works/pi-coding-agent";
import {
  type AssistantMessage,
  editableMessage,
  hasProviderBoundThinking,
  type ProjectedEntry,
  resultText,
  type ToolCall,
  type ToolResultMessage,
} from "./messages.ts";
import { estimateTextTokens, findBlocks } from "./text.ts";

/** A placeholder costs about 30 tokens, so smaller results are not worth replacing. */
const MIN_RESULT_TOKENS = 64;
const MIN_BLOCK_TOKENS = 400;
const MIN_CALL_INPUT_TOKENS = 200;

interface RegionBase {
  readonly entryId: string;
  /** Position in the projection. Orders regions by age. */
  readonly index: number;
  readonly tokens: number;
  /** Text saved to the recovery file. */
  readonly original: string;
  /** Heading in the recovery file. */
  readonly title: string;
}

export interface ResultRegion extends RegionBase {
  readonly kind: "result";
  readonly toolName: string;
  readonly isError: boolean;
  readonly stale: boolean;
}

/** A tool call with an oversized input, together with its result. */
export interface ExchangeRegion extends RegionBase {
  readonly kind: "exchange";
  readonly toolName: string;
  readonly isError: boolean;
  readonly callEntryId: string;
  readonly toolCallId: string;
  /** The result on its own, when it is large enough to shake without the call. */
  readonly result: ResultRegion | undefined;
}

export interface BlockRegion extends RegionBase {
  readonly kind: "block";
  readonly fromUser: boolean;
  /** Undefined when the message content is a plain string. */
  readonly blockIndex: number | undefined;
  readonly start: number;
  readonly end: number;
}

export interface ThinkingRegion extends RegionBase {
  readonly kind: "thinking";
  readonly blocks: number;
}

export type Region = ResultRegion | ExchangeRegion | BlockRegion | ThinkingRegion;

export interface ScanOptions {
  readonly cwd: string;
  readonly protectTokens: number;
  readonly protectedTools: ReadonlySet<string>;
  /**
   * The model still has to answer the newest user message. Providers then need the assistant
   * messages since that message unchanged, reasoning included.
   */
  readonly openTurn: boolean;
}

interface OwnedCall {
  readonly call: ToolCall;
  readonly entryId: string;
}

function indexToolCalls(entries: readonly ProjectedEntry[]): Map<string, OwnedCall> {
  const calls = new Map<string, OwnedCall>();
  for (const entry of entries) {
    const message = editableMessage(entry);
    if (message?.role !== "assistant") continue;
    for (const block of message.content) {
      if (block.type === "toolCall") calls.set(block.id, { call: block, entryId: entry.sourceEntry.id });
    }
  }
  return calls;
}

function stringArgument(call: ToolCall, name: string): string | undefined {
  const value: unknown = call.arguments[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function wasTruncated(message: ToolResultMessage): boolean {
  const details: unknown = message.details;
  if (typeof details !== "object" || details === null || !("truncation" in details)) return false;
  const { truncation } = details;
  return typeof truncation === "object" && truncation !== null && "truncated" in truncation && truncation.truncated === true;
}

/** Entry ids of reads whose content a later read repeats or a later file change outdates. */
function findStaleReads(
  entries: readonly ProjectedEntry[],
  calls: ReadonlyMap<string, OwnedCall>,
  cwd: string,
): Set<string> {
  const stale = new Set<string>();
  const covered = new Set<string>();
  const coveredRequests = new Set<string>();
  for (const entry of entries.toReversed()) {
    const message = editableMessage(entry);
    if (message?.role !== "toolResult" || message.isError) continue;
    const call = calls.get(message.toolCallId)?.call;
    const path = call && stringArgument(call, "path");
    if (!path) continue;
    const file = resolve(cwd, path);
    if (call.name === "edit" || call.name === "write") {
      covered.add(file);
    } else if (call.name === "read") {
      const { offset, limit } = call.arguments;
      const request = JSON.stringify([file, offset, limit]);
      if (covered.has(file) || coveredRequests.has(request)) stale.add(entry.sourceEntry.id);
      coveredRequests.add(request);
      if (offset === undefined && limit === undefined && !wasTruncated(message)) covered.add(file);
    }
  }
  return stale;
}

function describeCall(call: ToolCall): string {
  const subject = ["path", "command", "pattern", "query", "url"].map((name) => stringArgument(call, name)).find(Boolean);
  if (!subject) return call.name;
  const line = subject.replace(/\s+/g, " ").trim();
  return `${call.name} ${line.length > 120 ? `${line.slice(0, 119)}…` : line}`;
}

/** Arguments as raw text, so a long file stays readable line by line. */
function renderArguments(call: ToolCall): string {
  return Object.entries(call.arguments)
    .map(([name, value]: [string, unknown]) => {
      const text = typeof value === "string" ? value : (JSON.stringify(value, null, 2) ?? "");
      return text.includes("\n") ? `${name}:\n${text}` : `${name}: ${text}`;
    })
    .join("\n");
}

function isSkillRead(call: ToolCall | undefined): boolean {
  return call?.name === "read" && basename(stringArgument(call, "path") ?? "") === "SKILL.md";
}

function thinkingRegion(entryId: string, index: number, message: AssistantMessage): ThinkingRegion | undefined {
  if (hasProviderBoundThinking(message)) return undefined;
  const thinking = message.content.flatMap((block) => (block.type === "thinking" ? [block.thinking] : []));
  const original = thinking.join("\n\n");
  if (thinking.length === 0) return undefined;
  return {
    kind: "thinking",
    entryId,
    index,
    tokens: estimateTextTokens(original),
    original: original || "(redacted by the provider)",
    title: "assistant reasoning",
    blocks: thinking.length,
  };
}

export function findRegions(entries: readonly ProjectedEntry[], options: ScanOptions): Region[] {
  const calls = indexToolCalls(entries);
  const stale = findStaleReads(entries, calls, options.cwd);
  const newestUser = entries.findLastIndex((entry) => entry.messages[0]?.role === "user");

  // Everything from `tailStart` on lies in the protected tail. The newest entry always does,
  // unless the tail is set to zero.
  let tailStart = entries.length;
  for (let newer = 0; tailStart > 0 && newer < options.protectTokens; tailStart--) {
    for (const message of entries[tailStart - 1]?.messages ?? []) {
      if (message.role !== "system") newer += estimateTokens(message);
    }
  }

  const regions: Region[] = [];
  for (let index = 0; index < tailStart; index++) {
    const entry = entries[index];
    const message = entry && editableMessage(entry);
    if (!message || index === newestUser) continue;
    const entryId = entry.sourceEntry.id;

    if (message.role === "toolResult") {
      const owner = calls.get(message.toolCallId);
      if (options.protectedTools.has(message.toolName) || isSkillRead(owner?.call)) continue;

      const text = resultText(message);
      const tokens = estimateTextTokens(text);
      const title = owner ? describeCall(owner.call) : message.toolName;
      const common = { entryId, index, toolName: message.toolName, isError: message.isError };
      const result: ResultRegion | undefined =
        tokens >= MIN_RESULT_TOKENS
          ? { ...common, kind: "result", tokens, original: text, title, stale: stale.has(entryId) }
          : undefined;

      const callIsFixed = options.openTurn && index > newestUser;
      const callTokens = owner && !callIsFixed ? estimateTextTokens(JSON.stringify(owner.call.arguments)) : 0;
      if (owner && callTokens >= MIN_CALL_INPUT_TOKENS && message.content.every((block) => block.type === "text")) {
        regions.push({
          ...common,
          kind: "exchange",
          tokens: callTokens + tokens,
          original: `${renderArguments(owner.call)}\n--- result ---\n${text}`,
          title: `${title} (call and result)`,
          callEntryId: owner.entryId,
          toolCallId: message.toolCallId,
          result,
        });
      } else if (result) {
        regions.push(result);
      }
      continue;
    }

    if (message.role === "assistant") {
      if (options.openTurn && index > newestUser) continue;
      const thinking = thinkingRegion(entryId, index, message);
      if (thinking) regions.push(thinking);
    }

    const texts: Array<readonly [blockIndex: number | undefined, text: string]> =
      typeof message.content === "string"
        ? [[undefined, message.content]]
        : message.content.flatMap((block, i) => (block.type === "text" ? [[i, block.text] as const] : []));
    for (const [blockIndex, text] of texts) {
      for (const { start, end } of findBlocks(text)) {
        const original = text.slice(start, end);
        const tokens = estimateTextTokens(original);
        if (tokens < MIN_BLOCK_TOKENS) continue;
        regions.push({
          kind: "block",
          entryId,
          index,
          tokens,
          original,
          title: `block in ${message.role} message`,
          fromUser: message.role === "user",
          blockIndex,
          start,
          end,
        });
      }
    }
  }
  return regions;
}
