# Tasks

## 1. Decision

- [ ] 1.1 Add the `auto` setting, verified by settings tests
- [ ] 1.2 Decide whether to shake from usage, threshold and savings, verified by unit tests at the threshold, the 80 percent band and the minimum savings
- [ ] 1.3 Exclude assistant messages of the open turn from planning, verified by unit tests

## 2. Pi integration

- [ ] 2.1 Return the edits and marker from `turn_end` and document `auto` in the README, verified by an end-to-end test in which a scripted session crosses the threshold and Pi does not compact
- [ ] 2.2 Continue with a warning when the recovery file cannot be written, verified by an end-to-end test
- [ ] 2.3 Verify that `npm run check`, `npm test` and `npm run check:spec` pass
