import {
  basename,
  dirname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from "node:path";
import {
  getPackageDir,
  formatReadLineRange,
  type ReadToolInput,
  type Theme,
} from "@earendil-works/pi-coding-agent";
import {
  truncateToWidth,
  visibleWidth,
  type Text,
} from "@earendil-works/pi-tui";
import { renderPath } from "../rendering/text";
import {
  getCallRenderParts,
  formatExpandableCallText,
} from "../rendering/tree";
import type { BaseRenderState } from "../rendering/types";
import { formatToolLabel } from "../rendering/labels";

const COMPACT_RESOURCE_FILE_NAMES = new Set([
  "AGENTS.override.md",
  "AGENTS.md",
  "AGENTS.MD",
  "CLAUDE.md",
  "CLAUDE.MD",
]);

type CompactReadClassification =
  | { kind: "docs"; label: string }
  | { kind: "skill"; label: string }
  | { kind: "resource"; label: string };

type ReadCallContext = {
  state: unknown;
  cwd: string;
  expanded: boolean;
  executionStarted?: boolean;
  isPartial?: boolean;
  invalidate: () => void;
};

function toPosixPath(filePath: string): string {
  return filePath.split(sep).join("/");
}

function resolveToCwd(filePath: string, cwd: string): string {
  return isAbsolute(filePath) ? filePath : resolve(cwd, filePath);
}

function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel !== "" && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function getPiDocsClassification(
  absolutePath: string,
): CompactReadClassification | undefined {
  const packageRoot = getPackageDir();

  if (!isInside(packageRoot, absolutePath)) return undefined;

  const label = toPosixPath(relative(packageRoot, absolutePath));
  if (
    label === "README.md" ||
    label.startsWith("docs/") ||
    label.startsWith("examples/")
  ) {
    return { kind: "docs", label };
  }

  return undefined;
}

function getCompactReadClassification(
  args: ReadToolInput,
  cwd: string,
): CompactReadClassification | undefined {
  if (!args.path) return undefined;

  const absolutePath = resolveToCwd(args.path, cwd);
  const fileName = basename(absolutePath);

  if (fileName === "SKILL.md") {
    return {
      kind: "skill",
      label: basename(dirname(absolutePath)) || fileName,
    };
  }

  const docsClassification = getPiDocsClassification(absolutePath);
  if (docsClassification) return docsClassification;

  if (COMPACT_RESOURCE_FILE_NAMES.has(fileName)) {
    return {
      kind: "resource",
      label: toPosixPath(relative(cwd, absolutePath)),
    };
  }

  return undefined;
}

function styledReadLineRange(args: ReadToolInput, theme: Theme): string {
  const range = formatReadLineRange(args.offset, args.limit);
  return range ? theme.fg("dim", range) : "";
}

function formatCompactReadCall(
  classification: CompactReadClassification,
  args: ReadToolInput,
  theme: Theme,
  maxWidth: number,
): string {
  const lineRange = styledReadLineRange(args, theme);

  if (classification.kind === "skill") {
    const title = theme.fg("customMessageLabel", theme.bold("[skill] "));
    const label = truncateToWidth(
      classification.label,
      Math.max(1, maxWidth - visibleWidth(title + lineRange)),
      "...",
    );

    return title + theme.fg("customMessageText", label) + lineRange;
  }

  const title = theme.fg(
    "toolTitle",
    theme.bold(`${formatToolLabel("read")} ${classification.kind} `),
  );
  const label = truncateToWidth(
    classification.label,
    Math.max(1, maxWidth - visibleWidth(title + lineRange)),
    "...",
  );

  return title + theme.fg("accent", label) + lineRange;
}

export function renderReadCall(
  args: ReadToolInput,
  theme: Theme,
  toolContext: ReadCallContext,
): Text {
  const state = toolContext.state as BaseRenderState;
  const { text, prefix } = getCallRenderParts(state, theme, toolContext);
  const classification = getCompactReadClassification(args, toolContext.cwd);
  const lineRange = styledReadLineRange(args, theme);
  const fullPath = renderPath(args.path, theme, toolContext.cwd);

  text.setText((width) => {
    const title = theme.fg(
      "toolTitle",
      theme.bold(formatToolLabel("read") + " "),
    );
    const fullText = prefix + title + fullPath + lineRange;
    const callWidth = Math.max(1, width - 3);
    let collapsedText: string;
    let compactIsLossy = classification !== undefined;
    if (classification) {
      collapsedText =
        prefix +
        formatCompactReadCall(
          classification,
          args,
          theme,
          Math.max(1, callWidth - visibleWidth(prefix)),
        );
    } else {
      const pathWidth = Math.max(
        1,
        callWidth - visibleWidth(prefix + title + lineRange),
      );
      collapsedText =
        prefix +
        title +
        renderPath(args.path, theme, toolContext.cwd, pathWidth) +
        lineRange;
      compactIsLossy ||= visibleWidth(fullPath) > pathWidth;
    }
    return formatExpandableCallText(
      state,
      {
        expanded: toolContext.expanded,
        collapsedText,
        fullText,
        compactIsLossy,
        ellipsis: theme.fg("accent", "..."),
      },
      callWidth,
      toolContext.invalidate,
    );
  });
  return text;
}
