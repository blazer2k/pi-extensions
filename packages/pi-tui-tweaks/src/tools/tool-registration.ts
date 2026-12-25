import type {
  ExtensionAPI,
  ToolRendererResolver,
  ToolRenderers,
} from "@earendil-works/pi-coding-agent";
import { getConfig } from "../config/store";
import { patchTools } from "./built-ins";
import { createCodemodeRenderers } from "./codemode";
import { clearCodemodeTimers } from "./codemode/timing";
import {
  createWrappedRenderers,
  shouldWrapRenderers,
  type DefinitionAdapterOptions,
} from "./custom-tools/definition-adapter";
import type {
  CustomToolRenderingIssue,
  CustomToolRenderingReporter,
} from "./custom-tools/types";
import { updateBlinkTimer } from "./rendering/state";
import { sanitizeDisplayText } from "./rendering/text";
import type { BaseRenderState } from "./rendering/types";

function formatIssue(issue: CustomToolRenderingIssue): string {
  const tool = issue.toolName ? ` for ${issue.toolName}` : "";
  return `[pi-tui-tweaks] Tool rendering ${issue.stage} failed${tool}; continuing without that enhancement.`;
}

function defaultReporter(issue: CustomToolRenderingIssue): void {
  console.warn(formatIssue(issue), issue.error);
}

/** Reports in Pi's transcript: console output would be drawn over the live TUI. */
export function createUiReporter(
  notify: (message: string, type: "warning") => void,
): CustomToolRenderingReporter {
  return (issue) => {
    const { error } = issue;
    const reason = sanitizeDisplayText(
      error instanceof Error ? error.message : String(error),
    );
    // Issues surface while Pi renders; add to its transcript only afterwards.
    queueMicrotask(() => {
      try {
        notify(`${formatIssue(issue)} ${reason}`, "warning");
      } catch {
        /* The session may have ended. */
      }
    });
  };
}

export function createToolRendering(
  pi: Pick<ExtensionAPI, "getAllTools">,
  options: {
    isToolCallActive: (toolCallId: string) => boolean;
    isEnabled: () => boolean;
    reportIssue?: CustomToolRenderingReporter;
  },
) {
  const core = patchTools();
  const customStates = new Set<BaseRenderState>();
  const reported = new Set<string>();
  let sessionReporter: CustomToolRenderingReporter | undefined;
  const reportIssue = (issue: CustomToolRenderingIssue): void => {
    const key = `${issue.toolName ?? ""}:${issue.stage}`;
    if (reported.has(key)) return;
    reported.add(key);
    try {
      (sessionReporter ?? options.reportIssue ?? defaultReporter)(issue);
    } catch {
      /* Diagnostics must not interrupt rendering. */
    }
  };
  const isEnabled = () => options.isEnabled() && getConfig().tools.enabled;
  const customEnabled = () =>
    isEnabled() && getConfig().tools.enhanceCustomTools;
  function createAdapterOptions(toolName: string): DefinitionAdapterOptions {
    return {
      isToolCallActive(toolCallId) {
        try {
          return customEnabled() && options.isToolCallActive(toolCallId);
        } catch (error) {
          reportIssue({ stage: "activity", toolName, error });
          return false;
        }
      },
      reportIssue,
      trackState(state) {
        if (state.hasResult === true) {
          if (state.blinkTimer)
            updateBlinkTimer(state, false, state.blinkTimer.invalidate);
          customStates.delete(state);
        } else customStates.add(state);
      },
    };
  }

  const resolve: ToolRendererResolver = (toolName, next) => {
    const native = next();
    if (!native || !isEnabled()) return native;
    try {
      const source = pi
        .getAllTools()
        .find((tool) => tool.name === toolName)?.sourceInfo;
      const builtin =
        source?.source === "builtin" && source.path === `builtin:${toolName}`;
      const coreRenderers = builtin ? core.get(toolName) : undefined;
      if (coreRenderers) return coreRenderers;
      if (
        !getConfig().tools.enhanceCustomTools ||
        !source ||
        !shouldWrapRenderers(native)
      )
        return native;
      const adapterOptions = createAdapterOptions(toolName);
      const enhanced =
        builtin && toolName === "codemode"
          ? createCodemodeRenderers(native, adapterOptions)
          : createWrappedRenderers(toolName, native, adapterOptions);
      return enhanced;
    } catch (error) {
      reportIssue({ stage: "metadata", toolName, error });
      return native;
    }
  };

  function clearCustomTimers(): void {
    clearCodemodeTimers(customStates);
    customStates.clear();
  }

  return {
    resolve,
    clearCustomTimers,
    setReporter(reporter: CustomToolRenderingReporter | undefined) {
      sessionReporter = reporter;
    },
    reset() {
      clearCustomTimers();
      reported.clear();
    },
  };
}
