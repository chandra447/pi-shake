# Spec Delta

## Purpose

Lets the user drop heavy content from the model's context without summarizing the conversation or losing session history.

## ADDED Requirements

### Requirement: Shake command
The extension SHALL register a `/shake` command that accepts `elide`, `images` or `thinking`, ignoring case. An empty argument MUST mean `elide`. Any other argument MUST change nothing and show a warning that lists the three modes.

#### Scenario: Default mode
- **WHEN** the user runs `/shake`
- **THEN** the `elide` mode runs

#### Scenario: Unknown mode
- **WHEN** the user runs `/shake everything`
- **THEN** a warning lists `elide`, `images` and `thinking`, and the context is unchanged

### Requirement: Session history is preserved
A shake SHALL change only what later model requests contain. It MUST NOT delete or rewrite earlier session entries, and its effect MUST survive closing and resuming the session.

#### Scenario: Raw history after a shake
- **WHEN** a shake removes a tool result from the context
- **THEN** the session file still holds the original tool result

#### Scenario: Resumed session
- **WHEN** a shaken session is loaded again
- **THEN** the model context still holds the placeholders

### Requirement: Shake waits for an idle agent
The command SHALL refuse to run while the agent is working, and MUST NOT apply a result if the session moved on while the shake was being prepared.

#### Scenario: Agent is working
- **WHEN** the user runs `/shake` during a response
- **THEN** a warning says to try again when the agent is idle, and the context is unchanged

#### Scenario: Session changed during the shake
- **WHEN** a new entry is added after the shake was planned and before it is applied
- **THEN** the shake is not applied and its recovery file is removed

### Requirement: Eligible content for elide
The `elide` mode SHALL consider tool result text, fenced code blocks and top-level XML blocks of at least 400 estimated tokens, tool calls whose input is at least 200 estimated tokens, and assistant reasoning. Unterminated blocks MUST be left alone.

#### Scenario: Old tool result
- **WHEN** a large tool result lies outside the protected tail
- **THEN** the model receives a shorter version or a placeholder instead

#### Scenario: Block inside a message
- **WHEN** an old assistant message holds a large fenced block between two sentences
- **THEN** only the block is replaced and both sentences stay

#### Scenario: Unterminated fence
- **WHEN** a message opens a fence and never closes it
- **THEN** the message is unchanged

### Requirement: Protected content
The `elide` mode SHALL leave the most recent 4,000 estimated tokens, the newest user message, results of tools named in the protected list, and reads of `SKILL.md` files unchanged.

#### Scenario: Recent tool result
- **WHEN** the newest tool result is large
- **THEN** it is unchanged

#### Scenario: Skill instructions
- **WHEN** an old result is a read of a `SKILL.md` file
- **THEN** it is unchanged

#### Scenario: Newest user message
- **WHEN** the newest user message holds a large block and lies outside the recent tail
- **THEN** it is unchanged

### Requirement: Stale reads go first
A successful file read SHALL count as stale when a later successful read covers the same request or the whole file, or when a later successful edit or write changed that file. Stale reads MUST be replaced with a placeholder and never merely shortened.

#### Scenario: File edited after it was read
- **WHEN** a file is read and then edited successfully
- **THEN** the earlier read is replaced with a placeholder

#### Scenario: Failed edit
- **WHEN** a file is read and a later edit of it fails
- **THEN** the earlier read does not count as stale

### Requirement: Most relevant content is shortened
Of three or more remaining regions, `elide` SHALL shorten the top 30 percent by relevance and replace the rest. Relevance MUST rise with recency, errors and file changes. A shortened region keeps its first lines, last lines and notable lines such as errors and declarations.

#### Scenario: Shortened tool result
- **WHEN** a long log with an error in the middle ranks in the top share
- **THEN** the model receives its first lines, its last lines and the error line

#### Scenario: Oversized call in the top share
- **WHEN** an oversized tool call ranks in the top share
- **THEN** its input is unchanged and only its result can be shortened

#### Scenario: Region too small to shorten
- **WHEN** a region ranks in the top share but shortening would save little
- **THEN** it is replaced with a placeholder

### Requirement: Oversized tool calls collapse as a pair
When `elide` removes a tool call with an oversized input, the call and its result SHALL both stay in the context. The call's text arguments MUST be blank, and the note MUST appear in the tool result and never in the assistant message.

#### Scenario: Large file write
- **WHEN** an old `write` call carries a large file
- **THEN** the call remains with blank text arguments and its result says one `write` call was collapsed

#### Scenario: Result with an image
- **WHEN** the result paired with an oversized call contains an image
- **THEN** the pair is not collapsed

### Requirement: Images mode
The `images` mode SHALL replace every image in the model context with a short text marker and keep the surrounding text.

#### Scenario: Screenshot in a tool result
- **WHEN** a tool result holds text and a screenshot
- **THEN** the model receives the text and an image marker

### Requirement: Thinking mode
The `thinking` mode SHALL remove assistant reasoning from the model context and keep replies and tool calls. The `elide` mode MUST follow the same rule outside its protected tail.

#### Scenario: Reasoning removed
- **WHEN** the user runs `/shake thinking`
- **THEN** no removable reasoning remains and the visible replies are unchanged

### Requirement: Provider-bound reasoning is kept
Reasoning that a provider ties to the reply or tool call after it SHALL be kept, because removing it makes the provider reject the conversation. This applies to the OpenAI Responses family. The `thinking` mode MUST report how many blocks it kept.

#### Scenario: OpenAI Responses session
- **WHEN** the user runs `/shake thinking` and every reply came from an OpenAI Responses model
- **THEN** the context is unchanged and the message says how many blocks were kept

### Requirement: Shake report
A shake that changes the context SHALL show the estimated context size before and after, the tokens freed and the share they make up, both as a notification and as a transcript marker that is not sent to the model. A shake that finds nothing MUST say so and add nothing to the session.

#### Scenario: Something shaken
- **WHEN** a shake frees 18,000 of 92,000 tokens
- **THEN** the report reads `~92k → ~74k tokens (18k freed, 20%)`

#### Scenario: Nothing to shake
- **WHEN** nothing is eligible
- **THEN** the message says so and the session has no new entries

### Requirement: Shake settings
The extension SHALL read `pi-shake.json` from Pi's agent directory. `protectTokens` sets the protected tail and `protectedTools` adds tool names to the default `skill`. A missing file MUST mean defaults. An invalid file MUST mean defaults plus a warning that names the file and the problem.

#### Scenario: Custom protected tool
- **WHEN** `protectedTools` contains `memory_search`
- **THEN** old `memory_search` results are unchanged by a shake

#### Scenario: Invalid value
- **WHEN** `protectTokens` is negative
- **THEN** defaults apply and a warning names the file and `protectTokens`
