import type { Config } from "../config/definition";
import { shortenPath } from "../shared/path";
import type { EditorFrameData } from "./frame";
import { formatTokens, type SessionUsage } from "./usage";

type EditorStatusConfig = Pick<Config, "editor">;

export type EditorStatusInput = {
  cwd: string;
  modelId?: string;
  /** Set only when Pi has models from more than one provider. */
  provider: string | null;
  modelContextWindow?: number;
  modelSupportsReasoning: boolean;
  activeThinkingLevel: string | null;
  activeThinkingLevelSupported: boolean;
  contextPercent: number | null;
  autoCompact: boolean;
  gitBranch: string | null;
  usage: SessionUsage;
};

function getVisibleThinkingLevel(
  input: EditorStatusInput,
  config: EditorStatusConfig,
): string | null {
  const level = input.activeThinkingLevel;
  if (
    !config.editor.showThinkingLevel ||
    !input.modelSupportsReasoning ||
    !level ||
    level === "off" ||
    !input.activeThinkingLevelSupported
  ) {
    return null;
  }
  return level;
}

export function buildEditorFrameData(
  input: EditorStatusInput,
  config: EditorStatusConfig,
): EditorFrameData {
  const contextWindow = input.modelContextWindow
    ? formatTokens(input.modelContextWindow)
    : "?";
  const pct =
    input.contextPercent === null
      ? `?%/${contextWindow}`
      : `${input.contextPercent.toFixed(1)}%/${contextWindow}`;
  const branch = config.editor.showBranch ? input.gitBranch : null;
  const cwd = branch
    ? `${shortenPath(input.cwd)} (${branch})`
    : shortenPath(input.cwd);

  return {
    cwd,
    modelId: input.modelId ?? "?",
    provider: config.editor.showProvider ? input.provider : null,
    thinkingLevel: getVisibleThinkingLevel(input, config),
    pct,
    pctValue: input.contextPercent,
    autoCompact: input.autoCompact,
    ...input.usage,
    showTokens: config.editor.showTokens,
    showCacheTokens: config.editor.showCacheTokens,
    showCacheHitRate: config.editor.showCacheHitRate,
    showCost: config.editor.showCost,
  };
}
