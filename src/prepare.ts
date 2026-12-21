/** Turns a mode and a projection into the edits, recovery text and report of one shake. Pure. */
import { layoutRecovery, planActions, renderEdits, savedTokens } from "./elide.ts";
import { type ContextEdit, editableMessage, hasProviderBoundThinking, type ProjectedEntry, withoutThinking } from "./messages.ts";
import { findRegions, type ScanOptions } from "./regions.ts";
import { describeNothing, describeShake, type ShakeMode, type ShakeSize } from "./report.ts";
import { estimateTextTokens } from "./text.ts";

export type PreparedShake =
  | { readonly kind: "nothing"; readonly message: string }
  | (ShakeSize & {
      readonly kind: "changes";
      readonly edits: readonly ContextEdit[];
      /** Undefined for modes that save no originals. */
      readonly recoveryText: string | undefined;
      readonly message: string;
    });

export interface PrepareInput {
  readonly mode: ShakeMode;
  readonly entries: readonly ProjectedEntry[];
  readonly scan: ScanOptions;
  /** Context size as Pi reports it. */
  readonly contextTokens: number;
  /** Recovery file path as the model will see it. */
  readonly recoveryPath: string;
}

function changes(
  input: PrepareInput,
  result: { edits: readonly ContextEdit[]; tokensFreed: number; recoveryText?: string; thinkingKept?: number },
): PreparedShake {
  const tokensBefore = input.contextTokens;
  // The two estimates come from different sources, so the savings could exceed the reported size.
  const tokensAfter = Math.max(0, tokensBefore - result.tokensFreed);
  return {
    kind: "changes",
    edits: result.edits,
    recoveryText: result.recoveryText,
    tokensBefore,
    tokensAfter,
    message: describeShake({ tokensBefore, tokensAfter }, result.thinkingKept),
  };
}

function prepareElide(input: PrepareInput): PreparedShake {
  const { entries, scan, recoveryPath } = input;
  const actions = planActions(findRegions(entries, scan), entries.length, recoveryPath);
  if (actions.length === 0) return { kind: "nothing", message: describeNothing("elide", 0) };
  const { text, locations } = layoutRecovery(actions, recoveryPath);
  const tokensFreed = actions.reduce((sum, action) => sum + savedTokens(action, recoveryPath), 0);
  return changes(input, { edits: renderEdits(entries, actions, locations), recoveryText: text, tokensFreed });
}

const IMAGE_MARKER = "[image shaken]";
/** Pi estimates 4,800 characters per image. */
const IMAGE_TOKENS = 1_200;

function prepareImages(input: PrepareInput): PreparedShake {
  const edits: ContextEdit[] = [];
  let images = 0;
  for (const entry of input.entries) {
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
  return changes(input, { edits, tokensFreed: images * (IMAGE_TOKENS - estimateTextTokens(IMAGE_MARKER)) });
}

function prepareThinking(input: PrepareInput): PreparedShake {
  const edits: ContextEdit[] = [];
  let kept = 0;
  let tokensFreed = 0;
  for (const entry of input.entries) {
    const message = editableMessage(entry);
    if (message?.role !== "assistant") continue;
    const thinking = message.content.flatMap((block) => (block.type === "thinking" ? [block.thinking] : []));
    if (thinking.length === 0) continue;
    if (hasProviderBoundThinking(message)) {
      kept += thinking.length;
      continue;
    }
    tokensFreed += estimateTextTokens(thinking.join(""));
    edits.push({ entryId: entry.sourceEntry.id, content: withoutThinking(message.content) });
  }
  if (edits.length === 0) return { kind: "nothing", message: describeNothing("thinking", kept) };
  return changes(input, { edits, tokensFreed, thinkingKept: kept });
}

export function prepareShake(input: PrepareInput): PreparedShake {
  switch (input.mode) {
    case "elide":
      return prepareElide(input);
    case "images":
      return prepareImages(input);
    case "thinking":
      return prepareThinking(input);
  }
}
