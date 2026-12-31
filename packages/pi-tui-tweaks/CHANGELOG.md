# Changelog

The initial `0.1.0` release was published as `@blazer2k/pi-ui-enhancements`.

## [Unreleased]

**Added**

- `thinking.showLabel` controls the label shown in place of hidden thinking blocks. It is on by default; with `false`, hidden blocks leave nothing in the transcript.
- Expanded Read results show the file's content with syntax highlighting, up to `tools.expandedOutputLimit` lines. Set `tools.showReadOutput` to `false` to show only the line count.

**Changed**

- With `workingIndicator.style: "cycle"`, each new run starts the next animation instead of always starting with shimmer. Animations change every 20 seconds instead of 12.
- The `"rainbow"` style moves more slowly and spreads its colors wider, so a label shows only a few neighboring hues at a time.
- Hidden thinking blocks show Pi's own `Thinking...` label instead of `(think)`.

**Fixed**

- Read uses the short `Read resource` header for `AGENTS.override.md`, as it does for `AGENTS.md` and `CLAUDE.md`.

## [0.3.0] - 2026-12-27

**Added**

- The compact and rounded editors show the model's provider, such as `(forge) model`, when more than one provider is available. Set `editor.showProvider` to `false` to hide it.
- `(auto)` follows the context usage while auto-compaction is on. When space is tight, the provider is hidden first, then `(auto)`.
- `editor.showTokens` controls the input and output token counts, such as `↑5.5k ↓827`. It is on by default.
- `editor.showCacheHitRate` shows how much of the latest prompt was read from cache, such as `CH68.2%`. It is off by default.
- `workingIndicator.position` puts the indicator above the editor (`"above"`, the default) or at the left of its top border (`"border"`).
- `workingIndicator.style` has four new label animations: `"decode"`, `"pulse"`, `"ink"`, and `"rainbow"`. `"cycle"` starts with `"shimmer"` and then plays these four in that order, 12 seconds each.
- `workingIndicator.color` accepts `"thinking"`, which follows the thinking level.

**Changed**

- The editor shows the thinking level as `model · high` instead of `model (high)`, using the same separator as tool rows.
- New configs use `workingIndicator.style: "cycle"` instead of `"shimmer"`. A saved style stays as it is.
- `workingIndicator.style` now sets only the animation. Existing configs with `"native"` get `position: "border"`, so Pi's spinner stays where it was.
- `workingIndicator.shimmerColor` is now `workingIndicator.color` and applies to every label animation except `"rainbow"`. Saved values carry over, except `"success"`, which is no longer available and becomes `"accent"`.
- Tested with Pi `1.12.0`. The minimum supported version remains `1.5.0`.

## [0.2.6] - 2026-12-25

**Fixed**

- Custom tools whose call display fails while arguments are still streaming, such as `get_search_content` from `pi-web-access`, no longer report an error. Like Pi, the row shows a fallback until the arguments arrive.
- Other tool display failures appear as a one-line warning in the transcript, instead of a stack trace drawn over the interface.

## [0.2.5] - 2026-12-24

**Changed**

- Tested with Pi `1.11.0`. The minimum supported version remains `1.5.0`.
- Unchanged tool rows reuse their rendered lines, so long sessions redraw faster on Pi `1.11.0`.

**Fixed**

- Read shows "Image unavailable" and Pi's reason again on Pi `1.11.0` when an image cannot be processed, instead of a line count.
- Read no longer takes image dimensions from the file name.

## [0.2.4] - 2026-12-04

**Changed**

- Tested with Pi `1.8.0`. The minimum supported version remains `1.5.0`.

**Fixed**

- Bash shows Pi's warning when truncated output could not be saved to a file.
- The editor's token and cost totals update as soon as usage is recorded between turns, such as Pi's cache warming or another extension calling `pi.appendUsage()`, instead of at the end of the next turn.

## [0.2.3] - 2026-11-21

**Changed**

- Updated renderer compatibility for Pi `1.6.0`.

**Fixed**

- Read shows Pi's warning when the selected model does not support images.

## [0.2.2] - 2026-11-10

**Changed**

- Tested with Pi `1.5.1`. The minimum supported version remains `1.5.0`.

**Fixed**

- Fixed Bash timeout results on Pi `1.5.1` being shown as a collapsed error when background processes kept writing output after the shell exited. The output and Pi's full status are shown normally.

## [0.2.1] - 2026-11-04

**Changed**

- Updated editor and tool rendering compatibility for Pi `1.5.0`, which is now the minimum supported version.
- Declared the package changelog path so Pi can show release notes after updates.
- Bash and Codemode reuse syntax highlighting across unchanged renderer updates and highlight only the displayed command/script view. Streaming Write output skips unchanged context prefixes.

**Fixed**

- Tool expansion hints use Pi's host-provided keybindings, including when an extension resolves a separate copy of Pi.
- Cached syntax colors refresh on theme changes and native invalidation, including after deferred language grammars load.
- Completed streamed Write output uses full-document highlighting, correcting multiline syntax beyond the first 50 lines.
- Fixed stray terminal codes appearing in tool output while preserving normal text.

## 0.2.0 - 2026-10-25

**Breaking changes**

- Renamed the package to `@blazer2k/pi-tui-tweaks`, the settings file from `ui-settings.json` to `pi-tui-tweaks.json`, and the environment override to `PI_TUI_TWEAKS_CONFIG_PATH`.
- Replaced flat settings with nested `header`, `workingIndicator`, `tools`, and `editor` sections. `maxExpandedEntries` is now `tools.expandedOutputLimit`. Old keys and files are ignored; settings are not migrated automatically.
- Moved the extension entry point from `src/index.ts` to package-root `index.ts`. Local extension paths and filters need updating.
- Removed the in-session settings menu. Edit the JSON file and use Pi's `/reload`; configuration loads only at startup and on reload.

**Added**

- Native and compact editor styles alongside the rounded editor, with style-specific metadata and scroll indicators.
- A choice of native or shimmer Working indicators, with configurable `accent`, `success`, or `text` shimmer highlights.
- Shimmer `Compacting` and `Auto-compacting` indicators with separate elapsed-time clocks, shared display settings, and cancellation hints that follow Pi's keybindings.
- A tool-rendering master switch, configurable status-indicator shapes and colors, and square or rounded closing tree connectors.
- Native Codemode enhancements with script previews, nested-call details, recorded timing, and available model-call costs. Expanded output retains Pi's images and full-output links.
- Tool-name capitalization for built-in tools and a separate setting for generated metadata capitalization.

**Changed**

- Replaced figlet headers with `native`, `compact`, `large`, and `off` logo styles. Custom headers follow Pi's `quietStartup` setting and `--verbose` flag.
- Tool rendering uses Pi's public `registerToolRenderer()` API instead of replacing tools or patching Pi's prototypes. Pi retains control of tool activation, execution, and model-facing results.
- Tool output wraps to the available viewport width instead of a configured maximum width.
- Expanded list and generic custom-tool output limits accept any positive integer or `-1` for unlimited output, with a default of `20`.
- Collapsed Bash and Codemode output supports preview and summary modes. Previews show up to three lines; expanded Write output shows the full written content.
- Active expanded tool indicators blink in fullscreen mode and remain static in regular mode.
- Updated editor and renderer integrations for Pi releases through `1.4.0`.
- Reworked the README with screenshots and an animated demo. Documentation media stays in the repository and is excluded from the npm package.

**Fixed**

- Compact editor autocomplete stays above the bottom rule, with mouse selection aligned to the displayed suggestions.
- Preserved ANSI colors, tree prefixes, and blank lines when wrapping and truncating tool output.
- Completed Bash and Codemode calls use Pi's recorded durations, including when reopening sessions.
- Working duration survives automatic retries and compaction, includes retry backoff, and excludes time spent waiting for UI prompts.
- Corrected session token and cost totals, including standalone runs and refreshes after branch navigation.
- Read line ranges handle numeric strings and null values using Pi's native formatting helper.
- Embedded native Working and compaction indicators follow the editor border color.

## [0.1.0] - 2026-06-29

**Added**

- Configurable ASCII headers using figlet and bundled Greek Pi fonts, with color, alignment, and version display options.
- A rounded editor showing the working directory, Git branch, model, token usage, cost, and context usage.
- A shimmer Working label with elapsed time, an interrupt hint, and a completion-duration notification.
- Compact tree-style rendering for Read, Write, Edit, Bash, Ls, Find, Grep, and eligible third-party tools, with expandable results and clickable paths.
- A `/ui` settings menu, persistent JSON configuration, and the `PI_UI_ENHANCEMENTS_CONFIG_PATH` override.
- Optional capitalization of custom-tool labels.

[0.1.0]: https://github.com/blazer2k/pi-extensions/tree/a214f3c1c365f2f5b5775f73ac9937abbf5b9d3c/packages/pi-ui-enhancements
