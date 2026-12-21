import { type ExtensionAPI, type ExtensionCommandContext, type ExtensionContext, getAgentDir, SettingsManager } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import * as Effect from "effect/Effect";
import { autoShake } from "./auto-shake.ts";
import { makeRecoveryStore, RecoveryStore } from "./recovery-store.ts";
import { parseMode, SHAKE_MODES, type ShakeMode } from "./report.ts";
import { DEFAULT_SETTINGS, loadSettings, type ShakeSettings } from "./settings.ts";
import { shake } from "./shake.ts";
import { makeShakeSession, MARKER_TYPE, type ShakeMarker, ShakeSession } from "./shake-session.ts";

const MODE_DESCRIPTIONS: Record<ShakeMode, string> = {
  elide: "Old tool results, large blocks and reasoning (default)",
  images: "Every image",
  thinking: "All assistant reasoning",
};

const settingsOrDefaults = (agentDir: string, ctx: ExtensionContext) =>
  loadSettings(agentDir).pipe(
    Effect.catch((error) => {
      ctx.ui.notify(error.message, "warning");
      return Effect.succeed(DEFAULT_SETTINGS);
    }),
  );

const runCommand = Effect.fn("pi-shake.command")(function* (args: string, ctx: ExtensionCommandContext, agentDir: string) {
  const mode = parseMode(args);
  if (!mode) {
    ctx.ui.notify(`Unknown /shake mode "${args.trim()}". Use ${SHAKE_MODES.join(", ")}.`, "warning");
    return;
  }
  const settings = yield* settingsOrDefaults(agentDir, ctx);
  yield* shake(mode, { ...settings, cwd: ctx.cwd, openTurn: false }).pipe(
    Effect.match({
      onSuccess: (message) => ctx.ui.notify(message, "info"),
      onFailure: (error) =>
        ctx.ui.notify(error.message, error._tag === "AgentBusy" || error._tag === "SessionChanged" ? "warning" : "error"),
    }),
  );
});

export default function piShake(pi: ExtensionAPI): void {
  pi.registerCommand("shake", {
    description: "Drop heavy content from the model context and keep it recoverable",
    getArgumentCompletions: (prefix) => {
      const matches = SHAKE_MODES.filter((mode) => mode.startsWith(prefix.trim().toLowerCase()));
      return matches.length > 0
        ? matches.map((mode) => ({ value: mode, label: mode, description: MODE_DESCRIPTIONS[mode] }))
        : null;
    },
    handler: (args, ctx) => {
      const agentDir = getAgentDir();
      return Effect.runPromise(
        runCommand(args, ctx, agentDir).pipe(
          Effect.provideService(ShakeSession, makeShakeSession(pi, ctx)),
          Effect.provideService(RecoveryStore, makeRecoveryStore(agentDir, ctx.sessionManager.getSessionId())),
        ),
      );
    },
  });

  let auto: { readonly settings: ShakeSettings; readonly piSettings: SettingsManager } | undefined;

  pi.on("session_start", async (_event, ctx) => {
    const agentDir = getAgentDir();
    const settings = await Effect.runPromise(settingsOrDefaults(agentDir, ctx));
    auto = settings.auto
      ? { settings, piSettings: SettingsManager.create(ctx.cwd, agentDir, { projectTrusted: ctx.isProjectTrusted() }) }
      : undefined;
  });

  // Pi checks its compaction threshold after this event, so freeing enough room here avoids a summary.
  pi.on("turn_end", async (event, ctx) => {
    if (!auto || event.outcome !== "completed") return;
    const usage = ctx.getContextUsage();
    if (!usage || usage.tokens === null) return;
    const threshold = usage.contextWindow - auto.piSettings.getCompactionSettings(ctx.model).reserveTokens;
    if (usage.tokens <= threshold) return;

    const drafts = await Effect.runPromise(
      autoShake({
        // Entries that other handlers only proposed so far cannot be edited.
        entries: event.context.contextEntries.filter((entry) => ctx.sessionManager.getEntry(entry.sourceEntry.id)),
        usedTokens: usage.tokens,
        threshold,
        settings: auto.settings,
        cwd: ctx.cwd,
      }).pipe(
        Effect.provideService(RecoveryStore, makeRecoveryStore(getAgentDir(), ctx.sessionManager.getSessionId())),
        Effect.catch((error) => {
          ctx.ui.notify(error.message, "warning");
          return Effect.succeed(undefined);
        }),
      ),
    );
    if (!drafts) return;
    ctx.ui.notify(drafts.message, "info");
    return { entries: [...event.entries, ...drafts.entries] };
  });

  pi.registerEntryRenderer<ShakeMarker>(MARKER_TYPE, (entry, { expanded }, theme) => {
    if (!entry.data) return undefined;
    const { message, recoveryPath } = entry.data;
    const lines = [`◇ ${message}`];
    if (expanded && recoveryPath) lines.push(`  Originals: ${recoveryPath}`);
    return new Text(theme.fg("muted", lines.join("\n")), 1, 0);
  });
}
