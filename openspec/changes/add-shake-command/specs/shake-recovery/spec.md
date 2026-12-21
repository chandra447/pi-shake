# Spec Delta

## Purpose

Keeps every original that a shake removes from the context within reach of the model, using the file reading tool it already has.

## ADDED Requirements

### Requirement: Originals are saved before the context changes
The `elide` mode SHALL save the original text of every region it changes to one recovery file before it changes the context. If the file cannot be saved, the context MUST stay unchanged and the user MUST see an error.

#### Scenario: Recovery file cannot be written
- **WHEN** the recovery directory is not writable
- **THEN** an error is shown and the context is unchanged

### Requirement: Placeholders locate the original
Every placeholder, shortened region and collapsed call SHALL name the recovery file and the first line and line count of its original, so reading that range returns exactly that original. An original beyond the `read` tool's limit takes more than one read.

#### Scenario: Reading an original back
- **WHEN** the lines named by a placeholder are read from the named file
- **THEN** they equal the original text

#### Scenario: Original larger than one read
- **WHEN** the model reads a range of 3,000 lines named by a placeholder
- **THEN** the `read` tool returns the first part and the offset that continues it

#### Scenario: Collapsed call
- **WHEN** the lines named by a collapsed call are read
- **THEN** they hold the call's arguments and its result

### Requirement: Recovery file location
Recovery files SHALL be stored in `pi-shake/<session id>/` under Pi's agent directory, readable only by the current user on systems with POSIX permissions. An existing recovery file MUST never be overwritten.

#### Scenario: Two shakes in one session
- **WHEN** a session is shaken twice
- **THEN** both recovery files exist and the placeholders of the first shake still resolve
