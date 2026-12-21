import * as Data from "effect/Data";

export function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

export class AgentBusy extends Data.TaggedError("AgentBusy")<{ readonly message: string }> {}

export class SessionChanged extends Data.TaggedError("SessionChanged")<{ readonly message: string }> {}

export class EditsUnsupported extends Data.TaggedError("EditsUnsupported")<{ readonly message: string }> {}

export class EditFailed extends Data.TaggedError("EditFailed")<{
  readonly message: string;
  /** Edits already in the session. Their placeholders need the recovery file. */
  readonly applied: number;
}> {}

export class RecoveryWriteFailed extends Data.TaggedError("RecoveryWriteFailed")<{ readonly message: string }> {}

export class SettingsInvalid extends Data.TaggedError("SettingsInvalid")<{ readonly message: string }> {}
