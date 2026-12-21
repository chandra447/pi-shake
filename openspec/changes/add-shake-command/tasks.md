# Tasks

## 1. Text and region detection

- [x] 1.1 Port block detection and structural shortening, verified by unit tests for nested, unterminated and single-line input
- [x] 1.2 Scan projected entries for eligible regions, verified by unit tests for each protected and eligible kind

## 2. Planning

- [x] 2.1 Score regions and decide shorten, replace or collapse, verified by unit tests for stale reads, the 30 percent share and oversized calls
- [x] 2.2 Lay out the recovery text and render one replacement per entry, verified by a test that reads every named line range back
- [x] 2.3 Implement the images and thinking modes, verified by unit tests including provider-bound reasoning

## 3. Workflow

- [x] 3.1 Add the recovery store with cleanup on failure, verified by tests against a temporary directory
- [x] 3.2 Add the shake workflow with typed errors, verified by tests for busy, changed and unsupported sessions
- [x] 3.3 Load settings from `pi-shake.json`, verified by tests for missing, valid and invalid files

## 4. Pi integration

- [x] 4.1 Register `/shake`, completions and the transcript marker, and document usage in the README, verified by an end-to-end test that runs a real Pi session with a scripted provider
- [x] 4.2 Verify that `npm run check`, `npm test` and `npm run check:spec` pass and that Pi loads the packed package
