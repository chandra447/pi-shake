<p align="center">
  <img src="assets/banner.svg" alt="pi-shake: Pi's logo rattling between vibration bars" width="100%">
</p>

# pi-shake

A [Pi](https://github.com/earendil-works/pi) extension that drops heavy content from the model's context and keeps every original within reach. It is a port of `/shake` from [oh-my-pi](https://github.com/can1357/oh-my-pi).

**[Read the docs and try the interactive demo](https://chandra447.github.io/pi-shake/)**

Long sessions fill up with old tool output, large code blocks, screenshots and reasoning. `/compact` replaces the conversation with a summary. `/shake` keeps the conversation and removes only the bulk, without a model call.

## How a shake starts

<p align="center">
  <img src="assets/triggers.svg" alt="Left: you type /shake while the agent is idle. Right: with auto on, a shake runs when the context crosses Pi's compaction threshold. Old tool results become short pointers in both." width="100%">
</p>

| | By hand | Automatically |
|---|---|---|
| **Start it** | Type `/shake` when the agent is idle | Set `"auto": true` in [`pi-shake.json`](#settings), then `/reload` |
| **When it runs** | Right away | When the context crosses Pi's compaction threshold |
| **Always protected** | The most recent 4,000 tokens or so | The most recent 16,000 tokens or so |
| **If there is little to shake** | It says so, or shakes what it can | Pi compacts as usual |

Automatic shaking is off until you turn it on.

## Install

Needs Pi 0.87 or later.

```bash
pi install npm:@chandra447/pi-shake
```

## Use

| Command | What it drops |
|---|---|
| `/shake` or `/shake elide` | Old tool results, large fenced or XML blocks, oversized tool calls and old reasoning |
| `/shake images` | Every image |
| `/shake thinking` | All assistant reasoning |

Each shake leaves one line in the transcript. The model never sees it:

```text
◇ ~92k → ~74k tokens (18k freed, 20%)
```

`elide` replaces most of what it finds with a placeholder, which tells the model how to read the original back:

```text
[shaken ~2100 tokens — recover: read path="~/.pi/agent/pi-shake/<session>/1f0c2a9b.txt" offset=4 limit=88]
```

The most relevant 30 percent is shortened instead. It keeps its first and last lines and notable lines such as errors.

`elide` leaves these alone:

- the most recent 4,000 tokens or so
- your newest message
- results of the `skill` tool, and reads of `SKILL.md` files

### Shake automatically

With `"auto": true` in the settings, `elide` also runs when the context crosses Pi's compaction threshold (the model's window minus `compaction.reserveTokens`). It applies only when it frees enough room, at least 4,000 tokens and down to 80 percent of the threshold. Otherwise Pi compacts as usual, with the full originals.

An automatic shake protects the most recent 16,000 tokens, or `protectTokens` if that is larger. It also leaves the reasoning and tool calls of the current turn alone. Changes to `auto` apply after `/reload`.

## Good to know

- **Session history stays complete.** A shake adds context edits to the session file and never changes earlier entries. To undo one, use `/tree` to go back to a point before it.
- **The next request costs more.** It misses the provider's prompt cache from the first changed message onward. Later requests are cached again, and smaller.
- **Some reasoning is kept.** OpenAI Responses models reject a conversation whose reasoning was removed, so `/shake` keeps theirs and `/shake thinking` tells you how much.
- **Images and `/shake thinking` have no recovery file.** The originals are still in the session file.
- **Recovery files stay until you delete them.** They hold raw tool output, which can include secrets, and only your user can read them. Each session has its own directory under `~/.pi/agent/pi-shake/`.
- **Token figures are estimates.** They use the same method as Pi's context meter.

## Settings

Optional, in `~/.pi/agent/pi-shake.json`:

```json
{
  "auto": true,
  "protectTokens": 8000,
  "protectedTools": ["memory_search"]
}
```

| Key | Default | Meaning |
|---|---|---|
| `auto` | `false` | Shake when the context crosses Pi's compaction threshold |
| `protectTokens` | `4000` | Recent tokens that `elide` leaves alone |
| `protectedTools` | `[]` | Tools whose results `elide` leaves alone, in addition to `skill` |

## Develop

```bash
npm install
npm run check        # types
npm test             # unit tests, and real Pi sessions with a scripted provider
npm run check:spec   # OpenSpec
```

Behavior is specified under [`openspec/`](openspec/). The planner in `src/` is plain TypeScript. [Effect](https://effect.website) handles the file writes, session edits, errors and cleanup around it.

The documentation site is in `website/`. Run `npm install && npm run dev` there. After a change to the planner, run `node website/scripts/demo.ts` from the repository root to refresh the demo.

## Release

1. Set the version with `npm version <version> --no-git-tag-version`, add it to `CHANGELOG.md`, and merge.
2. Publish a GitHub Release tagged `v<version>`. [`publish.yml`](.github/workflows/publish.yml) runs the checks and publishes to npm. Versions such as `1.0.0-rc.0` go to the `next` tag.

## License

MIT. Parts are derived from oh-my-pi; see [LICENSE](LICENSE).

The artwork uses the [Pi](https://pi.dev) logo to show what this extension is for. pi-shake is a community project and is not affiliated with the Pi team. `node assets/generate.mjs` rebuilds the SVG images, and `rsvg-convert -w 1600 assets/banner.svg -o assets/preview.png` the package gallery preview.
