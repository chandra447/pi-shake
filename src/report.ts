/** The modes of `/shake` and the text that reports a result. */

export const SHAKE_MODES = ["elide", "images", "thinking"] as const;
export type ShakeMode = (typeof SHAKE_MODES)[number];

export function parseMode(args: string): ShakeMode | undefined {
  const word = args.trim().toLowerCase();
  return word === "" ? "elide" : SHAKE_MODES.find((mode) => mode === word);
}

function keptThinking(kept: number): string {
  return kept === 1
    ? "1 thinking block kept because the provider needs it to continue"
    : `${kept} thinking blocks kept because the provider needs them to continue`;
}

/** 850, 1.2k, 92k */
function compact(tokens: number): string {
  if (tokens < 1_000) return String(tokens);
  return tokens < 9_950 ? `${(tokens / 1_000).toFixed(1).replace(/\.0$/, "")}k` : `${Math.round(tokens / 1_000)}k`;
}

export interface ShakeSize {
  readonly tokensBefore: number;
  readonly tokensAfter: number;
}

export function describeShake({ tokensBefore, tokensAfter }: ShakeSize, thinkingKept = 0): string {
  const freed = tokensBefore - tokensAfter;
  const percent = tokensBefore > 0 ? Math.round((freed / tokensBefore) * 100) : 0;
  const share = percent === 0 ? "<1%" : `${percent}%`;
  const kept = thinkingKept > 0 ? `; ${keptThinking(thinkingKept)}` : "";
  return `~${compact(tokensBefore)} → ~${compact(tokensAfter)} tokens (${compact(freed)} freed, ${share})${kept}`;
}

export function describeNothing(mode: ShakeMode, thinkingKept: number): string {
  if (mode === "images") return "No images in the model context.";
  if (mode === "elide") return "Nothing to shake.";
  return thinkingKept > 0 ? `${keptThinking(thinkingKept)}.` : "No thinking blocks in the model context.";
}
