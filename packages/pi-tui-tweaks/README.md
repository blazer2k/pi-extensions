# Pi TUI Tweaks

Compact tool output and configurable styling for [Pi's interactive TUI](https://pi.dev).

## Overview

This extension adds:

- A compact or enlarged Pi logo with the version below it. You can also use Pi's own header or hide the header content.
- Native, compact, or rounded editor styles. Directory, branch, model, and usage information appears in the borders of both custom styles.
- Working and compaction indicators for the compact and rounded styles, above the editor or in its top border. Use Pi's own spinner or an animated label.
- Customizable compact tool output with status indicators and tree-style lines. This also works with eligible third-party tools.

![Compact tool output, a rounded editor, and the shimmer Working indicator](https://raw.githubusercontent.com/blazer2k/pi-extensions/main/packages/pi-tui-tweaks/media/crm-task.gif)

## Installation

```bash
pi install npm:@blazer2k/pi-tui-tweaks
```

For local development:

```bash
git clone https://github.com/blazer2k/pi-extensions.git
cd pi-extensions
npm install
pi -e ./packages/pi-tui-tweaks/index.ts
```

## Configuration

Run Pi first, then edit `~/.pi/agent/pi-tui-tweaks.json` and run `/reload` in Pi. Changes are loaded only at startup and on reload.

The extension creates the file with defaults when it first loads. Each time it loads, it fills in missing keys, resets invalid values to their defaults, removes unknown keys, and writes the result back to the file.

Export the `PI_TUI_TWEAKS_CONFIG_PATH` environment variable to choose a different settings file.

The tables below use dotted paths for nested JSON keys. For example, `tools.expandedOutputLimit` belongs inside the `tools` object:

```json
{
  "tools": {
    "expandedOutputLimit": 7
  }
}
```

Write boolean and numeric settings without quotes.

## Header

| Setting        | Type                                        | Default     | Description                                                        |
| -------------- | ------------------------------------------- | ----------- | ------------------------------------------------------------------ |
| `header.style` | `"native" \| "compact" \| "large" \| "off"` | `"compact"` | Use Pi's header, a compact or enlarged logo, or no header content. |
| `header.align` | `"left" \| "center"`                        | `"left"`    | Align the compact or large header.                                 |

Compact and large headers follow Pi's [`quietStartup`](https://pi.dev/docs/latest/settings#terminal-and-display) setting: `false` and `"header"` show them; `true` hides them unless Pi starts with `--verbose`. The `"off"` style stays hidden even with `--verbose`. The `"native"` style leaves the header to Pi.

## Working indicator

| Setting                              | Type                                                                            | Default    | Description                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------- |
| `workingIndicator.position`          | `"above" \| "border"`                                                           | `"above"`  | Show the indicator above the editor or at the left of its top border.       |
| `workingIndicator.style`             | `"native" \| "shimmer" \| "rainbow" \| "pulse" \| "ink" \| "decode" \| "cycle"` | `"cycle"`  | Choose the animation.                                                       |
| `workingIndicator.color`             | `"accent" \| "text" \| "thinking"`                                              | `"accent"` | Highlight color; `thinking` follows the thinking level.                     |
| `workingIndicator.showInterruptHint` | boolean                                                                         | `true`     | Show the configured interrupt or cancel key beside the label.               |
| `workingIndicator.showDuration`      | boolean                                                                         | `true`     | Show elapsed Working and compaction time, and total Working time afterward. |

These settings apply only to compact and rounded editors. With `editor.style: "native"`, Pi manages the status indicators and all `workingIndicator` settings are ignored.

| Style       | Animation                                             |
| ----------- | ----------------------------------------------------- |
| `"native"`  | Pi's own spinner and message.                         |
| `"shimmer"` | A light sweeps across the label.                      |
| `"decode"`  | Scrambled letters settle into the label.              |
| `"pulse"`   | The whole label breathes.                             |
| `"ink"`     | Color fills the label, then drains.                   |
| `"rainbow"` | Every hue rolls through the letters; ignores `color`. |
| `"cycle"`   | Plays the five label animations in turn.              |

`"cycle"` plays the animations in this order, then starts over: shimmer, decode, pulse, ink, rainbow. Each new run starts the next animation, and longer runs move on every 20 seconds. It begins with shimmer again in a new session and after `/reload`.

Every style except `"native"` animates the label itself: `Working`, `Compacting`, or `Auto-compacting`. The color, interrupt hint, and duration settings apply only to these styles. Without truecolor, the label is static, dim text. With `color: "thinking"`, the off and minimal levels use the accent color because their own grays would hide the animation.

Any style works in either position. In a narrow border, the working directory is shortened first. An animated label then drops its key hint, its time, and finally any context-overflow notice.

Working and compaction have separate elapsed-time clocks. The Working total includes automatic compaction; the compaction clock shows only that operation. Both exclude time spent waiting for UI prompts. `Worked for...` shows the total; compaction has no separate completion notification.

Pi handles compaction and cancellation. Reloading during compaction may keep its native display for that operation.

![Rounded editor with the shimmer Working label and compact tool output](https://raw.githubusercontent.com/blazer2k/pi-extensions/main/packages/pi-tui-tweaks/media/rounded-editor.png)

## Thinking

| Setting              | Type    | Default | Description                                                       |
| -------------------- | ------- | ------- | ----------------------------------------------------------------- |
| `thinking.showLabel` | boolean | `true`  | Show Pi's `Thinking...` label in place of hidden thinking blocks. |

With `false`, hidden thinking blocks leave nothing in the transcript. This setting applies to every editor style.

## Tools

| Setting                        | Type                                 | Default     | Description                                                                                                                     |
| ------------------------------ | ------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `tools.enabled`                | boolean                              | `true`      | Enable tool display changes. Does not enable or disable tool execution.                                                         |
| `tools.enhanceCustomTools`     | boolean                              | `true`      | Apply compact display to eligible extension tools, including Codemode.                                                          |
| `tools.capitalizeNames`        | boolean                              | `true`      | Capitalize the first visible character of tool headers.                                                                         |
| `tools.capitalizeMetadata`     | boolean                              | `true`      | Use sentence case for generated labels such as `Took` and `Truncated`.                                                          |
| `tools.treeCorner`             | `"square" \| "rounded"`              | `"rounded"` | Choose square (`└─`) or rounded (`╰─`) closing connectors.                                                                      |
| `tools.indicator.style`        | `"dot" \| "circle" \| "diamond"`     | `"circle"`  | Choose the status indicator shape.                                                                                              |
| `tools.indicator.color`        | `"text" \| "toolTitle" \| "success"` | `"success"` | Choose the status indicator's theme color.                                                                                      |
| `tools.expandedOutputLimit`    | integer                              | `20`        | Limit expanded ls/find/grep items, Read lines, and generic custom-tool text lines. Any positive integer, or `-1` for unlimited. |
| `tools.collapsedOutputDisplay` | `"preview" \| "summary"`             | `"preview"` | Show up to three preview lines or an output line count for collapsed Bash and Codemode.                                         |
| `tools.showReadOutput`         | boolean                              | `true`      | Show file content when a Read result is expanded.                                                                               |
| `tools.showExpansionHint`      | boolean                              | `true`      | Show expand/collapse keybinding hints.                                                                                          |

Setting `tools.enabled` to `false` leaves tool display to Pi and other extensions.

When `tools.showExpansionHint` is enabled, expand/collapse hints follow Pi's configured keybindings.

`tools.expandedOutputLimit` counts logical items or lines, not wrapped screen rows. Lists show the beginning and end, with odd limits giving the extra item to the beginning. A limit of `1` shows one beginning item. Read and generic text show their first lines. The setting does not cap Bash, Write, Edit, Codemode, or expanded errors.

## Editor

| Setting                    | Type                                 | Default     | Description                                                                      |
| -------------------------- | ------------------------------------ | ----------- | -------------------------------------------------------------------------------- |
| `editor.style`             | `"native" \| "compact" \| "rounded"` | `"rounded"` | Use Pi's editor, horizontal rules, or a rounded border.                          |
| `editor.color`             | `"thinking" \| "dim" \| "muted"`     | `"dim"`     | Color custom editor borders and metadata; `thinking` follows the thinking level. |
| `editor.showProvider`      | boolean                              | `true`      | Show the provider before the model when more than one is available.              |
| `editor.showThinkingLevel` | boolean                              | `true`      | Show the thinking level beside the model.                                        |
| `editor.showTokens`        | boolean                              | `true`      | Show total input and output tokens, such as `↑5.5k ↓827`.                        |
| `editor.showCacheTokens`   | boolean                              | `false`     | Show cache read/write token usage.                                               |
| `editor.showCacheHitRate`  | boolean                              | `false`     | Show the share of the latest prompt read from cache, such as `CH68.2%`.          |
| `editor.showCost`          | boolean                              | `true`      | Show total session cost.                                                         |
| `editor.showBranch`        | boolean                              | `true`      | Show the Git branch beside the working directory.                                |

`editor.color` and the `editor.show*` settings apply only to compact and rounded styles. The native style keeps Pi's editor and footer unchanged.

As in Pi's footer, the provider appears only when models from more than one provider are available, and `(auto)` follows the context usage while auto-compaction is on. Narrow terminals hide the provider first, then `(auto)`.

![Compact editor with thinking-level colors, dot status indicators, and square tool-tree connectors](https://raw.githubusercontent.com/blazer2k/pi-extensions/main/packages/pi-tui-tweaks/media/compact-editor.png)

Compact editor with `editor.color: "thinking"`, square tool-tree connectors, and dot indicators colored with `toolTitle`.

## Compatibility

Requires Pi `1.5.0` or newer. Tested with Pi `1.12.0`.

Tools that draw their entire tool-call block keep their own layout.

Compact and rounded styles replace Pi's editor and footer. Pi supports one custom editor and one custom footer at a time, so other extensions that replace either component can conflict.

In shimmer mode, status rows share an above-editor widget. Retry and branch-summary statuses keep Pi's text, colors, and animation. The widget's position relative to other extensions' widgets follows extension load order.

## License

MIT
