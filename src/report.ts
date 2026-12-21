/** What a shake did, as counts and as text. */

export const SHAKE_MODES = ["elide", "images", "thinking"] as const;
export type ShakeMode = (typeof SHAKE_MODES)[number];

export interface ShakeCounts {
  readonly toolResults: number;
  readonly toolCalls: number;
  readonly blocks: number;
  readonly images: number;
  readonly thinkingBlocks: number;
  /** Regions included in the counts above that were shortened instead of replaced. */
  readonly shortened: number;
}

export const NO_COUNTS: ShakeCounts = {
  toolResults: 0,
  toolCalls: 0,
  blocks: 0,
  images: 0,
  thinkingBlocks: 0,
  shortened: 0,
};

export function parseMode(args: string): ShakeMode | undefined {
  const word = args.trim().toLowerCase();
  return word === "" ? "elide" : SHAKE_MODES.find((mode) => mode === word);
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function keptThinking(kept: number): string {
  return `${plural(kept, "thinking block")} kept because the provider needs ${kept === 1 ? "it" : "them"} to continue`;
}

export function describeShake(counts: ShakeCounts, tokensFreed: number, thinkingKept: number): string {
  const parts = [
    counts.toolResults > 0 && plural(counts.toolResults, "tool result"),
    counts.toolCalls > 0 && plural(counts.toolCalls, "tool call"),
    counts.blocks > 0 && plural(counts.blocks, "block"),
    counts.images > 0 && plural(counts.images, "image"),
    counts.thinkingBlocks > 0 && plural(counts.thinkingBlocks, "thinking block"),
  ].filter((part) => part !== false);
  const shortened = counts.shortened > 0 ? ` (${counts.shortened} shortened)` : "";
  const kept = thinkingKept > 0 ? `; ${keptThinking(thinkingKept)}` : "";
  return `Shook ${parts.join(" + ")}${shortened}, ~${tokensFreed} tokens freed${kept}.`;
}

export function describeNothing(mode: ShakeMode, thinkingKept: number): string {
  if (mode === "images") return "No images in the model context.";
  if (mode === "elide") return "Nothing to shake.";
  return thinkingKept > 0 ? `${keptThinking(thinkingKept)}.` : "No thinking blocks in the model context.";
}
