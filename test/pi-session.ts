/** A real Pi agent session with this extension loaded from source and a scripted provider. */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type FauxModelDefinition, type FauxResponseStep, fauxProvider } from "@earendil-works/pi-ai";
import {
  createAgentSession,
  DefaultResourceLoader,
  type ExtensionUIContext,
  ModelRuntime,
  SessionManager,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";

export interface PiSessionOptions {
  readonly responses: FauxResponseStep[];
  readonly settings?: object;
  readonly model?: FauxModelDefinition;
  readonly compaction?: { enabled: boolean; reserveTokens?: number; keepRecentTokens?: number };
}

export async function startPi(options: PiSessionOptions) {
  const root = await mkdtemp(join(tmpdir(), "pi-shake-e2e-"));
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = root;
  if (options.settings) await writeFile(join(root, "pi-shake.json"), JSON.stringify(options.settings));
  if (options.compaction) await writeFile(join(root, "settings.json"), JSON.stringify({ compaction: options.compaction }));

  const faux = fauxProvider({ models: [options.model ?? { id: "faux", contextWindow: 200_000 }] });
  faux.setResponses(options.responses);
  const modelRuntime = await ModelRuntime.create({ authPath: join(root, "auth.json"), modelsPath: join(root, "models.json") });
  modelRuntime.registerNativeProvider(faux.provider);

  const settingsManager = SettingsManager.create(root, root);
  const resourceLoader = new DefaultResourceLoader({
    cwd: root,
    agentDir: root,
    settingsManager,
    additionalExtensionPaths: [join(import.meta.dirname, "..")],
    noSkills: true,
    noContextFiles: true,
  });
  await resourceLoader.reload();
  const sessionManager = SessionManager.create(root, join(root, "sessions"));
  const { session, extensionsResult } = await createAgentSession({
    cwd: root,
    agentDir: root,
    model: faux.getModel(),
    modelRuntime,
    settingsManager,
    resourceLoader,
    sessionManager,
  });

  const notices: Array<{ message: string; level: string | undefined }> = [];
  const notify = (message: string, level?: string) => void notices.push({ message, level });
  // Pi copies members off the context, so `notify` must be an own property.
  const uiContext = new Proxy({ notify } as unknown as ExtensionUIContext, {
    get: (target, name) => Reflect.get(target, name) ?? (() => undefined),
  });
  await session.bindExtensions({ uiContext, mode: "rpc" });

  return {
    root,
    session,
    sessionManager,
    notices,
    faux,
    loadErrors: extensionsResult.errors,
    async [Symbol.asyncDispose]() {
      session.dispose();
      if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
      else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
      await rm(root, { recursive: true, force: true });
    },
  };
}
