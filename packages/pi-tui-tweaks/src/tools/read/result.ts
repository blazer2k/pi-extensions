import {
  getLanguageFromPath,
  highlightCode,
  type KeybindingHints,
  type Theme,
  type ToolRenderResultOptions,
} from "@earendil-works/pi-coding-agent";
import { getConfig } from "../../config/store";
import {
  buildResultStatusParts,
  buildToolExpansionHint,
  getExpandedOutputLimit,
} from "../rendering/state";
import { formatSimpleErrorResult } from "../rendering/results";
import {
  countLines,
  extractTextContent,
  normalizeOutput,
  sanitizeDisplayText,
} from "../rendering/text";
import {
  formatOmissionRow,
  formatTreeLine,
  getTreeEndPrefix,
} from "../rendering/tree";
import type {
  BaseRenderState,
  ResultStatusState,
  ToolTextResult,
} from "../rendering/types";

type ReadHighlight = {
  source: string;
  lang: string;
  colors: Theme["colors"];
  lines: string[];
};

type ReadRenderState = BaseRenderState & { readHighlight?: ReadHighlight };

export function clearReadHighlight(state: BaseRenderState): void {
  (state as ReadRenderState).readHighlight = undefined;
}

function highlightLines(
  state: ReadRenderState,
  lines: string[],
  lang: string,
  theme: Theme,
): string[] {
  const source = lines.join("\n");
  const cached = state.readHighlight;
  if (
    cached?.source === source &&
    cached.lang === lang &&
    cached.colors === theme.colors
  )
    return cached.lines;

  const highlighted = highlightCode(source, lang);
  state.readHighlight = {
    source,
    lang,
    colors: theme.colors,
    lines: lines.map((line, index) => highlighted[index] ?? line),
  };
  return state.readHighlight.lines;
}

/** The first lines of the file, one row each, then how many are left out. */
function formatFileContent(
  content: string,
  state: ReadRenderState,
  theme: Theme,
  lang: string | undefined,
): string {
  const lines = content.split("\n");
  const visible = lines.slice(0, getExpandedOutputLimit());
  const rows = (
    lang ? highlightLines(state, visible, lang, theme) : visible
  ).map(
    (line) =>
      formatTreeLine(line, {
        theme,
        prefix: "│  ",
        color: lang ? undefined : "toolOutput",
      }).text,
  );
  const hidden = lines.length - visible.length;
  if (hidden > 0)
    rows.push(
      formatOmissionRow(hidden, { singular: "line", plural: "lines" }, theme),
    );
  return rows.join("\n") + "\n";
}

function stripReadContinuationNotice(text: string): string {
  const normalized = text.endsWith("\n") ? text.slice(0, -1) : text;
  const footerStart = normalized.lastIndexOf("\n\n[");
  if (footerStart === -1) return normalized;

  const footer = normalized.slice(footerStart + 2);
  const isContinuation =
    /^\[\d+ more lines? in file\. Use offset=\d+ to continue\.\]$/.test(
      footer,
    ) ||
    /^\[Showing lines \d+-\d+ of \d+(?: \([^)]+ limit\))?\. Use offset=\d+ to continue\.\]$/.test(
      footer,
    );
  return isContinuation
    ? normalized.slice(0, footerStart).trimEnd()
    : normalized;
}

function getImageReadMarker(text: string): { reason?: string } | undefined {
  const match = text.match(
    /^Read image file (?:.+ )?\[image\/[^\]\n]+\](?:\n([\s\S]*))?$/,
  );
  if (!match) return undefined;

  const reasonLine = match[1]
    ?.split("\n")
    .map((line) => line.trim())
    .find(Boolean);
  const reason = reasonLine?.replace(/^\[|\]$/g, "");
  return { reason: reason ? sanitizeDisplayText(reason) : undefined };
}

export function formatReadResult(
  result: ToolTextResult,
  state: ResultStatusState,
  options: ToolRenderResultOptions,
  theme: Theme,
  width: number,
  keyText: KeybindingHints["keyText"],
  args: unknown,
): string {
  const hasImage = result.content.some((content) => content.type === "image");
  const textContent = extractTextContent(result);

  if (state.isError) {
    return formatSimpleErrorResult(
      textContent,
      state,
      options,
      theme,
      width,
      keyText,
    );
  }

  const metadataParts = buildResultStatusParts(state, theme);
  const imageMarker = getImageReadMarker(textContent);
  let resultExpandable = false;
  let body = "";

  if (hasImage) {
    const match = textContent.match(/\[Image: original (\d+)x(\d+)/);
    metadataParts.push(
      theme.fg("muted", match ? `Image (${match[1]}x${match[2]})` : "Image"),
    );
    const unsupportedBy = (
      result.details as { imageUnsupportedByModel?: unknown } | undefined
    )?.imageUnsupportedByModel;
    if (typeof unsupportedBy === "string" && unsupportedBy) {
      const model = sanitizeDisplayText(unsupportedBy);
      body =
        theme.fg("dim", "│  ") +
        theme.fg(
          "warning",
          `[${model} does not support images; it saw a placeholder instead]`,
        ) +
        "\n";
    }
  } else if (imageMarker) {
    metadataParts.push(theme.fg("warning", "Image unavailable"));
    const summary =
      metadataParts.join(theme.fg("muted", " · ")) +
      buildToolExpansionHint(theme, state, options, false, keyText);
    if (!imageMarker.reason)
      return theme.fg("dim", getTreeEndPrefix()) + summary;

    const reason = formatTreeLine(imageMarker.reason, {
      theme,
      prefix: "│  ",
      color: "muted",
    }).text;
    return reason + "\n" + theme.fg("dim", getTreeEndPrefix()) + summary;
  } else {
    const fileContent = stripReadContinuationNotice(textContent);
    const lines = countLines(fileContent);
    metadataParts.push(
      theme.fg(
        "muted",
        lines > 0 ? `${lines} ${lines === 1 ? "line" : "lines"}` : "no content",
      ),
    );
    resultExpandable = lines > 0 && getConfig().tools.showReadOutput;
    if (resultExpandable && options.expanded) {
      const path = (args as { path?: unknown } | undefined)?.path;
      const details = result.details as
        | { truncation?: { firstLineExceedsLimit?: boolean } }
        | undefined;
      // Pi replaces a first line over its size limit with a plain notice.
      const lang =
        typeof path === "string" && !details?.truncation?.firstLineExceedsLimit
          ? getLanguageFromPath(path)
          : undefined;
      body = formatFileContent(
        normalizeOutput(fileContent),
        state,
        theme,
        lang,
      );
    }
  }

  return (
    body +
    theme.fg("dim", getTreeEndPrefix()) +
    metadataParts.join(theme.fg("muted", " · ")) +
    buildToolExpansionHint(theme, state, options, resultExpandable, keyText)
  );
}
