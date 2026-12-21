/** Settings from `pi-shake.json` in Pi's agent directory. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import * as Effect from "effect/Effect";
import { errorText, SettingsInvalid } from "./errors.ts";

export interface ShakeSettings {
  /** Recent tokens that `elide` leaves alone. */
  readonly protectTokens: number;
  readonly protectedTools: ReadonlySet<string>;
  /** Shake when the context crosses Pi's compaction threshold. */
  readonly auto: boolean;
}

const DEFAULT_PROTECTED_TOOLS = ["skill"];

export const DEFAULT_SETTINGS: ShakeSettings = {
  protectTokens: 4_000,
  protectedTools: new Set(DEFAULT_PROTECTED_TOOLS),
  auto: false,
};

/** Throws an Error that names the offending key. */
function parseSettings(text: string): ShakeSettings {
  const value: unknown = JSON.parse(text);
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("expected a JSON object");

  let { protectTokens, protectedTools, auto } = DEFAULT_SETTINGS;
  if ("protectTokens" in value) {
    const tokens = value.protectTokens;
    if (typeof tokens !== "number" || !Number.isInteger(tokens) || tokens < 0) {
      throw new Error('"protectTokens" must be a whole number of 0 or more');
    }
    protectTokens = tokens;
  }
  if ("protectedTools" in value) {
    const tools = value.protectedTools;
    if (!Array.isArray(tools) || !tools.every((tool) => typeof tool === "string")) {
      throw new Error('"protectedTools" must be a list of tool names');
    }
    protectedTools = new Set([...DEFAULT_PROTECTED_TOOLS, ...tools]);
  }
  if ("auto" in value) {
    if (typeof value.auto !== "boolean") throw new Error('"auto" must be true or false');
    auto = value.auto;
  }
  return { protectTokens, protectedTools, auto };
}

/** A missing file means defaults. Any other problem fails with a message that names the file. */
export const loadSettings = Effect.fn("pi-shake.loadSettings")(function* (agentDir: string) {
  const path = join(agentDir, "pi-shake.json");
  return yield* Effect.tryPromise({
    try: async () => {
      const text = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined;
        throw error;
      });
      return text === undefined ? DEFAULT_SETTINGS : parseSettings(text);
    },
    catch: (cause) => new SettingsInvalid({ message: `Using default shake settings. ${path}: ${errorText(cause)}` }),
  });
});
