/** The parts of Pi's session projection that shake reads and edits. */
import type { AssistantMessage, ImageContent, TextContent, ThinkingContent, ToolCall, ToolResultMessage } from "@earendil-works/pi-ai";
import type { ContextEditableContent, SessionProjection } from "@earendil-works/pi-coding-agent";

export type ProjectedEntry = SessionProjection["entries"][number];
export type ContextMessage = SessionProjection["messages"][number];
/** Messages whose content Pi lets a context edit replace. */
export type EditableMessage = Extract<ContextMessage, { role: "user" | "assistant" | "toolResult" | "custom" }>;
export type EditableContent = ContextEditableContent;
export type { AssistantMessage, ImageContent, TextContent, ThinkingContent, ToolCall, ToolResultMessage };

/** Replacement content for one session entry. */
export interface ContextEdit {
  readonly entryId: string;
  readonly content: EditableContent;
}

/** The single editable message of an entry, or undefined for summaries, shell runs, state and omitted entries. */
export function editableMessage(entry: ProjectedEntry): EditableMessage | undefined {
  const message = entry.messages[0];
  switch (message?.role) {
    case "user":
    case "assistant":
    case "toolResult":
    case "custom":
      return message;
    default:
      return undefined;
  }
}

const RESPONSES_APIS: ReadonlySet<string> = new Set([
  "openai-responses",
  "azure-openai-responses",
  "openai-codex-responses",
]);

/**
 * OpenAI Responses links a reasoning item to the item after it by id. Pi stores that id inside the
 * tool call id (`call_x|fc_y`), which a content edit cannot change on the paired result.
 */
export function hasProviderBoundThinking(message: AssistantMessage): boolean {
  return (
    RESPONSES_APIS.has(message.api) ||
    message.content.some((block) => block.type === "toolCall" && block.id.includes("|"))
  );
}

export function withoutThinking(content: AssistantMessage["content"]): AssistantMessage["content"] {
  return content.filter((block) => block.type !== "thinking");
}

export function resultText(message: ToolResultMessage): string {
  return message.content
    .flatMap((block) => (block.type === "text" && block.text.length > 0 ? [block.text] : []))
    .join("\n");
}
