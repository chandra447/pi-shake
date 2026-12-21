/**
 * Decides what happens to each region and renders the result. Pure.
 *
 * The ranking follows oh-my-pi's unbudgeted `/shake` (MIT, see LICENSE).
 */
import { type ContextEdit, editableMessage, type EditableMessage, type ProjectedEntry, type ToolCall, withoutThinking } from "./messages.ts";
import type { BlockRegion, ExchangeRegion, Region, ResultRegion, ThinkingRegion } from "./regions.ts";
import { estimateTextTokens, shortenText } from "./text.ts";

/** Share of the ranked regions that is shortened instead of replaced. */
const SHORTEN_SHARE = 0.3;
/** Below this many regions, a share is meaningless and everything is replaced. */
const MIN_RANKED_TO_SHORTEN = 3;
const MIN_SHORTEN_SAVINGS = 48;

export type Action =
  | { readonly kind: "replace"; readonly region: ResultRegion | BlockRegion }
  | { readonly kind: "shorten"; readonly region: ResultRegion | BlockRegion }
  | { readonly kind: "collapse"; readonly region: ExchangeRegion }
  | { readonly kind: "drop"; readonly region: ThinkingRegion };

/** Where the original of one action starts in the recovery file. */
export interface RecoveryLocation {
  readonly path: string;
  readonly line: number;
  readonly lines: number;
}

function recover({ path, line, lines }: RecoveryLocation): string {
  return `recover: read path="${path}" offset=${line} limit=${lines}`;
}

function placeholder(region: Region, at: RecoveryLocation): string {
  return `[shaken ~${region.tokens} tokens — ${recover(at)}]`;
}

function shorten(region: Region, at: RecoveryLocation): string | undefined {
  return shortenText(
    region.original,
    ({ lines, cutLines }) => {
      const cut = cutLines > 0 ? `, ${cutLines} cut short` : "";
      return `[… ${lines} ${lines === 1 ? "line" : "lines"} omitted${cut} (~${region.tokens} tokens before) — ${recover(at)}]`;
    },
  );
}

function collapseNote(region: ExchangeRegion, at: RecoveryLocation): string {
  return `[collapsed 1 tool call (${region.toolName}) — ${recover(at)}]`;
}

/**
 * Keeps top-level text arguments as empty strings. Pi cannot build a request when a grammar tool
 * call lacks its text argument, and any real or placeholder text would be copied by the model.
 */
function blankCall(call: ToolCall): ToolCall {
  const { thoughtSignature: _signature, ...rest } = call;
  const blank = Object.entries(call.arguments).flatMap(([name, value]: [string, unknown]) =>
    typeof value === "string" ? [[name, ""] as const] : [],
  );
  return { ...rest, arguments: Object.fromEntries(blank) };
}

/** Relevance in `[0, 1]`. Lower scores are shaken harder. */
function relevance(region: Region, entryCount: number): number {
  const recency = region.index / Math.max(1, entryCount - 1);
  let bonus = 0;
  if (region.kind === "result" || region.kind === "exchange") {
    if (region.isError) bonus = 0.25;
    else if (region.toolName === "edit" || region.toolName === "write") bonus = 0.15;
  } else if (region.kind === "block") {
    bonus = region.fromUser ? 0.14 : 0.06;
  }
  return Math.min(1, 0.1 + 0.65 * recency + bonus);
}

/** A location at least as long as any real one, for deciding whether an action saves anything. */
function widestLocation(path: string): RecoveryLocation {
  return { path, line: 9_999_999, lines: 999_999 };
}

/** Estimated tokens an action frees. */
export function savedTokens(action: Action, path: string): number {
  const { region } = action;
  const at = widestLocation(path);
  switch (action.kind) {
    case "replace":
      return region.tokens - estimateTextTokens(placeholder(region, at));
    case "shorten":
      return region.tokens - estimateTextTokens(shorten(region, at) ?? region.original);
    case "collapse":
      return region.tokens - estimateTextTokens(collapseNote(action.region, at));
    case "drop":
      return region.tokens;
  }
}

/** Chooses one action per region. Actions that would not free tokens are left out. */
export function planActions(regions: readonly Region[], entryCount: number, path: string): Action[] {
  const actions: Action[] = [];
  const ranked: Array<Exclude<Region, ThinkingRegion>> = [];
  for (const region of regions) {
    if (region.kind === "thinking") actions.push({ kind: "drop", region });
    else if (region.kind === "result" && region.stale) actions.push({ kind: "replace", region });
    else ranked.push(region);
  }

  ranked.sort((a, b) => relevance(a, entryCount) - relevance(b, entryCount) || b.tokens - a.tokens);
  const keepCount = ranked.length < MIN_RANKED_TO_SHORTEN ? 0 : Math.max(1, Math.round(ranked.length * SHORTEN_SHARE));
  const firstKept = ranked.length - keepCount;

  ranked.forEach((region, rank) => {
    if (rank < firstKept) {
      actions.push(region.kind === "exchange" ? { kind: "collapse", region } : { kind: "replace", region });
      return;
    }
    // A kept exchange stays callable as an example, so only its result is shortened.
    const target = region.kind === "exchange" ? region.result : region;
    if (!target) return;
    const shortened: Action = { kind: "shorten", region: target };
    if (savedTokens(shortened, path) >= MIN_SHORTEN_SAVINGS) actions.push(shortened);
    else if (region.kind !== "exchange") actions.push({ kind: "replace", region: target });
  });

  return actions
    // Redacted reasoning has no visible text, so dropping it counts as zero tokens.
    .filter((action) => action.kind === "drop" || savedTokens(action, path) > 0)
    .sort((a, b) => a.region.index - b.region.index);
}

export interface RecoveryDocument {
  readonly text: string;
  readonly locations: ReadonlyMap<Action, RecoveryLocation>;
}

/** Lays out the originals and records the exact lines of each. */
export function layoutRecovery(actions: readonly Action[], path: string): RecoveryDocument {
  const parts = ["Originals removed from the model context by pi-shake."];
  const locations = new Map<Action, RecoveryLocation>();
  let line = 2;
  for (const action of actions) {
    const { title, tokens, original } = action.region;
    parts.push("", `=== ${title.replace(/\s+/g, " ")} (~${tokens} tokens) ===`, original);
    const lines = original.split("\n").length;
    locations.set(action, { path, line: line + 2, lines });
    line += 2 + lines;
  }
  return { text: `${parts.join("\n")}\n`, locations };
}

function rewrite(message: EditableMessage, actions: readonly Action[], at: (action: Action) => RecoveryLocation): EditableMessage["content"] {
  if (message.role === "toolResult") {
    for (const action of actions) {
      if (action.kind === "drop") continue;
      const text =
        action.kind === "collapse"
          ? collapseNote(action.region, at(action))
          : ((action.kind === "shorten" ? shorten(action.region, at(action)) : undefined) ?? placeholder(action.region, at(action)));
      return [{ type: "text", text }, ...message.content.filter((block) => block.type !== "text")];
    }
    return message.content;
  }

  // Later blocks first, so earlier offsets stay valid.
  const splices = actions
    .flatMap((action) => (action.kind !== "collapse" && action.region.kind === "block" ? [{ action, region: action.region }] : []))
    .sort((a, b) => b.region.start - a.region.start);
  const splice = (text: string, blockIndex: number | undefined): string => {
    let out = text;
    for (const { action, region } of splices) {
      if (region.blockIndex !== blockIndex) continue;
      const replacement = (action.kind === "shorten" ? shorten(region, at(action)) : undefined) ?? placeholder(region, at(action));
      out = out.slice(0, region.start) + replacement + out.slice(region.end);
    }
    return out;
  };

  if (typeof message.content === "string") return splice(message.content, undefined);
  if (message.role !== "assistant") {
    return message.content.map((block, i) => (block.type === "text" ? { ...block, text: splice(block.text, i) } : block));
  }
  const collapsed = new Set(actions.flatMap((action) => (action.kind === "collapse" ? [action.region.toolCallId] : [])));
  const content = message.content.map((block, i) => {
    if (block.type === "text") return { ...block, text: splice(block.text, i) };
    return block.type === "toolCall" && collapsed.has(block.id) ? blankCall(block) : block;
  });
  return actions.some((action) => action.kind === "drop") ? withoutThinking(content) : content;
}

/** Renders one replacement per touched entry, since Pi applies only the newest edit of an entry. */
export function renderEdits(
  entries: readonly ProjectedEntry[],
  actions: readonly Action[],
  locations: ReadonlyMap<Action, RecoveryLocation>,
): ContextEdit[] {
  const byEntry = new Map<string, Action[]>();
  const touch = (entryId: string, action: Action) => {
    const list = byEntry.get(entryId);
    if (list) list.push(action);
    else byEntry.set(entryId, [action]);
  };
  for (const action of actions) {
    touch(action.region.entryId, action);
    if (action.kind === "collapse") touch(action.region.callEntryId, action);
  }

  const at = (action: Action): RecoveryLocation => {
    const location = locations.get(action);
    if (!location) throw new Error("Shake action has no recovery location");
    return location;
  };
  return entries.flatMap((entry) => {
    const entryId = entry.sourceEntry.id;
    const touched = byEntry.get(entryId);
    const message = touched && editableMessage(entry);
    return message ? [{ entryId, content: rewrite(message, touched, at) }] : [];
  });
}
