# Changelog

## [0.1.1] - 2026-12-22

### Changed

- The package homepage is now the [documentation site](https://chandra447.github.io/pi-shake/), which has an interactive demo.

## [0.1.0] - 2026-12-22

### Added

- `/shake` drops old tool results, large blocks, oversized tool calls and old reasoning from the model context, and leaves placeholders that say how to read each original back.
- `/shake images` and `/shake thinking` drop every image or all removable reasoning.
- With `"auto": true`, a shake runs when the context crosses Pi's compaction threshold, and Pi compacts only when that is not enough.
- `pi-shake.json` sets the protected recent tokens and protected tools.
