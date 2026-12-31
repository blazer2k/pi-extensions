import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import { getConfig, loadConfig } from "./src/config/store";
import { registerEditor } from "./src/editor/registration";
import { registerHeader } from "./src/header/header";
import type { Handle } from "./src/shared/handle";
import {
  createToolRendering,
  createUiReporter,
} from "./src/tools/tool-registration";
import { clearBlinkTimers } from "./src/tools/rendering/state";
import { registerTuiCapture } from "./src/tools/rendering/tui-runtime";
import { registerWorkingIndicator } from "./src/working-indicator/indicator";
import { registerNativeWorkingIndicator } from "./src/working-indicator/native";

function disposeHandles(handles: readonly Handle[], description: string): void {
  for (const handle of handles) {
    try {
      handle.dispose();
    } catch (error) {
      console.error(`Failed to dispose ${description} handle:`, error);
    }
  }
}

export default function (pi: ExtensionAPI) {
  loadConfig();
  let uiHandles: Handle[] = [];
  let renderingEnabled = true;
  const activeToolCallIds = new Set<string>();
  const isToolCallActive = (toolCallId: string) =>
    activeToolCallIds.has(toolCallId);
  pi.on("tool_execution_start", async (event) => {
    activeToolCallIds.add(event.toolCallId);
  });
  pi.on("tool_execution_end", async (event) => {
    activeToolCallIds.delete(event.toolCallId);
  });

  const toolRendering = createToolRendering(pi, {
    isToolCallActive,
    isEnabled: () => renderingEnabled,
  });
  pi.registerToolRenderer(toolRendering.resolve);

  pi.on("session_start", async (_event, ctx) => {
    renderingEnabled = true;
    loadConfig((err) => {
      ctx.ui.notify(
        `Config load failed: ${err instanceof Error ? err.message : String(err)}`,
        "error",
      );
    });

    const tools = getConfig().tools;
    if (!tools.enabled || !tools.enhanceCustomTools)
      toolRendering.clearCustomTimers();

    if (ctx.mode === "tui") {
      toolRendering.setReporter(
        createUiReporter((message, type) => ctx.ui.notify(message, type)),
      );
      if (tools.enabled) uiHandles.push(registerTuiCapture(ctx));
      uiHandles.push(registerHeader(pi, ctx));
      if (getConfig().editor.style !== "native") {
        const { style, position } = getConfig().workingIndicator;
        // Without a host, the editor draws Pi's own indicator in its border.
        const working =
          style !== "native"
            ? registerWorkingIndicator(pi, ctx)
            : position === "above"
              ? registerNativeWorkingIndicator(ctx)
              : undefined;
        if (working) uiHandles.push(working);
        uiHandles.push(registerEditor(pi, ctx, working));
      }
      if (!getConfig().thinking.showLabel) {
        // Pi renders nothing for a hidden block with an empty label.
        ctx.ui.setHiddenThinkingLabel("");
        uiHandles.push({
          dispose() {
            ctx.ui.setHiddenThinkingLabel();
          },
        });
      }
    }
  });

  pi.on("session_shutdown", async () => {
    renderingEnabled = false;
    activeToolCallIds.clear();
    toolRendering.reset();
    clearBlinkTimers();

    disposeHandles(uiHandles, "TUI tweak");
    uiHandles = [];
  });
}
