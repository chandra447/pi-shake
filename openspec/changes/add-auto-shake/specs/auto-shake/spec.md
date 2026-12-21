# Spec Delta

## Purpose

Frees context locally when a session reaches Pi's compaction threshold, so a summary is needed only when shaking is not enough.

## ADDED Requirements

### Requirement: Opt-in setting
Automatic shaking SHALL run only when `auto` is `true` in `pi-shake.json`. The default MUST be `false`.

#### Scenario: Default settings
- **WHEN** no settings file exists and the context crosses the threshold
- **THEN** no automatic shake runs

### Requirement: Trigger matches compaction
An automatic shake SHALL run after a completed turn when the context exceeds the model's window minus Pi's `compaction.reserveTokens` setting, including per-model overrides. It MUST run before Pi decides whether to compact.

#### Scenario: Threshold crossed between tool calls
- **WHEN** a tool result pushes the context over the threshold and a shake frees enough room
- **THEN** the next request holds placeholders and Pi does not compact

#### Scenario: Below the threshold
- **WHEN** the context is under the threshold after a turn
- **THEN** nothing is shaken

#### Scenario: Failed turn
- **WHEN** a turn ends with an error or is aborted
- **THEN** nothing is shaken

### Requirement: Give way to compaction
An automatic shake SHALL apply only if it frees at least 4,000 estimated tokens and brings the context to 80 percent of the threshold or lower. Otherwise it MUST change nothing, so Pi summarizes the full originals.

#### Scenario: Not enough to shake
- **WHEN** the context is mostly conversation text
- **THEN** no shake is applied and Pi compacts as usual

### Requirement: Work in progress is protected
An automatic shake SHALL leave the most recent 16,000 estimated tokens unchanged, or `protectTokens` when that is larger. It MUST NOT change assistant messages sent since the newest user message, because providers require the reasoning and tool calls of an unfinished turn.

#### Scenario: Reasoning in the current turn
- **WHEN** an automatic shake runs during a long tool loop
- **THEN** reasoning and tool calls since the newest user message are unchanged

#### Scenario: Old results in the current turn
- **WHEN** a tool result of the current turn lies outside the protected tail
- **THEN** it can be shaken

### Requirement: Failures do not stop the agent
If an automatic shake fails, the agent SHALL continue as if it had not run, and the user MUST see a warning.

#### Scenario: Recovery file cannot be written
- **WHEN** the recovery directory is not writable during an automatic shake
- **THEN** a warning is shown, the context is unchanged and the agent continues
