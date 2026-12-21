/** Turns a mode and a projection into the edits, recovery text and report of one shake. Pure. */
import { type Action, layoutRecovery, planActions, renderEdits, savedTokens } from "./elide.ts";
import { type ContextEdit, editableMessage, hasProviderBoundThinking, type ProjectedEntry, withoutThinking } from "./messages.ts";
import { findRegions, type ScanOptions } from "./regions.ts";
import { describeNothing, describeShake, NO_COUNTS, type ShakeCounts, type ShakeMode } from "./report.ts";
import { estimateTextTokens } from "./text.ts";

export type PreparedShake =
  | { readonly kind: "nothing"; readonly message: string }
  | {
      readonly kind: "changes";
      readonly edits: readonly ContextEdit[];
      /** Undefined for modes that save no originals. */
      readonly recoveryText: string | undefined;
      readonly tokensFreed: number;
      readonly message: string;
    };

export interface PrepareInput {
  readonly mode: ShakeMode;
  readonly entries: readonly ProjectedEntry[];
  readonly scan: ScanOptions;
  /** Recovery file path as the model will see it. */
  readonly recoveryPath: string;
}

function countActions(actions: readonly Action[]): ShakeCounts {
  const counts = { ...NO_COUNTS };
  for (const action of actions) {
    if (action.kind === "shorten") counts.shortened++;
    if (action.kind === "drop") counts.thinkingBlocks += action.region.blocks;
    else if (action.kind === "collapse") counts.toolCalls++;
    else if (action.region.kind === "block") counts.blocks++;
    else counts.toolResults++;
  }
  return counts;
}

function prepareElide({ entries, scan, recoveryPath }: PrepareInput): PreparedShake {
  const actions = planActions(findRegions(entries, scan), entries.length, recoveryPath);
  if (actions.length === 0) return { kind: "nothing", message: describeNothing("elide", 0) };
  const { text, locations } = layoutRecovery(actions, recoveryPath);
  const tokensFreed = actions.reduce((sum, action) => sum + savedTokens(action, recoveryPath), 0);
  return {
    kind: "changes",
    edits: renderEdits(entries, actions, locations),
    recoveryText: text,
    tokensFreed,
    message: describeShake(countActions(actions), tokensFreed, 0),
  };
}

const IMAGE_MARKER = "[image shaken]";
/** Pi estimates 4,800 characters per image. */
const IMAGE_TOKENS = 1_200;

function prepareImages(entries: readonly ProjectedEntry[]): PreparedShake {
  const edits: ContextEdit[] = [];
  let images = 0;
  for (const entry of entries) {
    const message = editableMessage(entry);
    if (!message || message.role === "assistant" || typeof message.content === "string") continue;
    const found = message.content.filter((block) => block.type === "image").length;
    if (found === 0) continue;
    images += found;
    edits.push({
      entryId: entry.sourceEntry.id,
      content: message.content.map((block) => (block.type === "image" ? { type: "text", text: IMAGE_MARKER } : block)),
    });
  }
  if (images === 0) return { kind: "nothing", message: describeNothing("images", 0) };
  const tokensFreed = images * (IMAGE_TOKENS - estimateTextTokens(IMAGE_MARKER));
  return {
    kind: "changes",
    edits,
    recoveryText: undefined,
    tokensFreed,
    message: describeShake({ ...NO_COUNTS, images }, tokensFreed, 0),
  };
}

function prepareThinking(entries: readonly ProjectedEntry[]): PreparedShake {
  const edits: ContextEdit[] = [];
  let thinkingBlocks = 0;
  let kept = 0;
  let tokensFreed = 0;
  for (const entry of entries) {
    const message = editableMessage(entry);
    if (message?.role !== "assistant") continue;
    const thinking = message.content.flatMap((block) => (block.type === "thinking" ? [block.thinking] : []));
    if (thinking.length === 0) continue;
    if (hasProviderBoundThinking(message)) {
      kept += thinking.length;
      continue;
    }
    thinkingBlocks += thinking.length;
    tokensFreed += estimateTextTokens(thinking.join(""));
    edits.push({ entryId: entry.sourceEntry.id, content: withoutThinking(message.content) });
  }
  if (edits.length === 0) return { kind: "nothing", message: describeNothing("thinking", kept) };
  return {
    kind: "changes",
    edits,
    recoveryText: undefined,
    tokensFreed,
    message: describeShake({ ...NO_COUNTS, thinkingBlocks }, tokensFreed, kept),
  };
}

export function prepareShake(input: PrepareInput): PreparedShake {
  switch (input.mode) {
    case "elide":
      return prepareElide(input);
    case "images":
      return prepareImages(input.entries);
    case "thinking":
      return prepareThinking(input.entries);
  }
}
