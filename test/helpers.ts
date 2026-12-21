import type { AssistantMessage, ToolCall, ToolResultMessage, UserMessage } from "@earendil-works/pi-ai";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import type { ScanOptions } from "../src/regions.ts";

export const SCAN: ScanOptions = { cwd: "/project", protectTokens: 0, protectedTools: new Set(["skill"]), openTurn: false };

export const user = (content: UserMessage["content"]): UserMessage => ({ role: "user", content, timestamp: 1 });

export const assistant = (content: AssistantMessage["content"], api = "anthropic-messages"): AssistantMessage => ({
  role: "assistant",
  content,
  api,
  provider: "test",
  model: "test",
  usage: {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 0,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  },
  stopReason: "stop",
  timestamp: 1,
});

export const text = (value: string) => ({ type: "text" as const, text: value });
export const thinking = (value: string) => ({ type: "thinking" as const, thinking: value, thinkingSignature: "sig" });
export const image = { type: "image" as const, data: "aGk=", mimeType: "image/png" };
export const call = (id: string, name: string, args: ToolCall["arguments"]) => ({
  type: "toolCall" as const,
  id,
  name,
  arguments: args,
});

export const result = (
  toolCallId: string,
  toolName: string,
  content: string | ToolResultMessage["content"],
  extra: Partial<ToolResultMessage> = {},
): ToolResultMessage => ({
  role: "toolResult",
  toolCallId,
  toolName,
  content: typeof content === "string" ? [text(content)] : content,
  isError: false,
  timestamp: 1,
  ...extra,
});

export const log = (tag: string, lines = 80, middle?: string): string =>
  Array.from({ length: lines }, (_, i) =>
    middle !== undefined && i === lines >> 1 ? middle : `${tag} line ${i}: alpha beta gamma delta epsilon zeta`,
  ).join("\n");

export const fence = (body: string): string => `\`\`\`ts\n${body}\n\`\`\``;

/** A real Pi session manager holding the given messages. */
export function sessionOf(...messages: Array<UserMessage | AssistantMessage | ToolResultMessage>): SessionManager {
  const manager = SessionManager.inMemory("/project");
  for (const message of messages) manager.appendMessage(message);
  return manager;
}

/** Text of one message as the model receives it. */
export function visibleText(message: object | undefined): string {
  if (!message || !("content" in message)) return "";
  if (typeof message.content === "string") return message.content;
  if (!Array.isArray(message.content)) return "";
  return message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");
}

/** Reads the location out of a placeholder and returns those lines, as Pi's `read` tool would. */
export function readBack(placeholder: string, fileText: string): string {
  const match = /offset=(\d+) limit=(\d+)\]/.exec(placeholder);
  if (!match) throw new Error(`No location in: ${placeholder}`);
  const offset = Number(match[1]);
  return fileText.split("\n").slice(offset - 1, offset - 1 + Number(match[2])).join("\n");
}
