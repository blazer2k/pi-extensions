import {
  keyText,
  type ExtensionAPI,
  type ExtensionContext,
  type SessionBeforeCompactEvent,
} from "@earendil-works/pi-coding-agent";
import { Text, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { getConfig } from "../config/store";
import type { BorderStatus, EditorStatusIndicator } from "../editor/frame";
import {
  animateLabel,
  countCycledAnimations,
  getHighlight,
} from "./label-animations";

export const WIDGET_KEY = "pi-tui-tweaks:working-status";
type CompactionReason = SessionBeforeCompactEvent["reason"];

// 10 FPS - position is wall-clock based, so sweep speed is unchanged;
// this only coarsens sampling to keep long-session frame costs down
const ANIM_INTERVAL_MS = 100;

type WorkingIndicatorAssistantMessage = {
  role: string;
  stopReason?: string;
};

type WorkingIndicatorSession = {
  start(): void;
  noteMessageEnd(message: WorkingIndicatorAssistantMessage | undefined): void;
  noteCompaction(reason: CompactionReason): void;
  setStatusIndicator(indicator: EditorStatusIndicator | undefined): void;
  getBorderStatus(): BorderStatus | undefined;
  noteInput(): void;
  pauseForPrompt(): void;
  resumeAfterPrompt(): void;
  settle(): void;
  dispose(): void;
};

type WorkingIndicatorRuntime = {
  current: WorkingIndicatorSession | null;
};

const runtimes = new WeakMap<ExtensionAPI, WorkingIndicatorRuntime>();

function getRuntime(pi: ExtensionAPI): WorkingIndicatorRuntime {
  let runtime = runtimes.get(pi);
  if (runtime) return runtime;

  runtime = { current: null };
  pi.on("agent_start", async () => {
    runtime.current?.start();
  });
  pi.on("message_end", async (event: { message?: unknown }) => {
    runtime.current?.noteMessageEnd(
      event.message as WorkingIndicatorAssistantMessage | undefined,
    );
  });
  pi.on("session_before_compact", async (event) => {
    runtime.current?.noteCompaction(event.reason);
  });
  pi.on("input", async () => {
    runtime.current?.noteInput();
  });
  pi.on("ui_prompt_start", async () => {
    runtime.current?.pauseForPrompt();
  });
  pi.on("ui_prompt_end", async () => {
    runtime.current?.resumeAfterPrompt();
  });
  pi.on("agent_settled", async () => {
    runtime.current?.settle();
  });
  runtimes.set(pi, runtime);
  return runtime;
}

export function assembleRunDuration(start: number): string {
  const duration = Date.now() - start;
  const totalSeconds = Math.round(duration / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);

  return parts.join(" ");
}

export function registerWorkingIndicator(
  pi: ExtensionAPI,
  ctx: ExtensionContext,
) {
  const runtime = getRuntime(pi);
  const { position, style: configuredStyle } = getConfig().workingIndicator;
  const inBorder = position === "border";
  const style = configuredStyle === "native" ? "shimmer" : configuredStyle;
  let runStartTime = 0;
  // Where the current run, or else the next one, starts in the cycle.
  let firstInCycle = 0;
  let animTimer: ReturnType<typeof setInterval> | null = null;
  let indicator: EditorStatusIndicator | undefined;
  let editorFactory: ReturnType<ExtensionContext["ui"]["getEditorComponent"]>;
  let compactionReason: CompactionReason | undefined;
  let compactionStartedAt = 0;
  let promptStartedAt = 0;
  let requestRender = () => {};
  let widgetOwned = false;
  let disposed = false;
  const compactionText = new Text("", 1, 0);

  ctx.ui.setWidget(
    WIDGET_KEY,
    (tui) => {
      widgetOwned = true;
      requestRender = () => tui.requestRender();
      return {
        render(width) {
          if (!indicator || disposed || width <= 0) return [];
          if (ctx.ui.getEditorComponent() !== editorFactory) {
            stopAnimation();
            return [];
          }
          if (inBorder) return [];
          const compacting =
            indicator.kind === "compaction" && compactionReason !== undefined;
          // The widget container supplies the leading gap; retain the gap below the status.
          return [
            ...(compacting
              ? compactionText.render(width)
              : indicator.render(width).slice(1)),
            "",
          ].map((line) => truncateToWidth(line, width, ""));
        },
        invalidate() {
          if (
            indicator?.kind === "compaction" &&
            compactionReason !== undefined
          )
            compactionText.setText(formatFrame());
          indicator?.invalidate();
        },
        dispose() {
          widgetOwned = false;
          stopAnimation();
          requestRender = () => {};
        },
      };
    },
    { placement: "aboveEditor" },
  );

  function stopAnimation(): void {
    if (animTimer) {
      clearInterval(animTimer);
      animTimer = null;
    }
  }

  function stopIndicator(): void {
    ctx.ui.setWorkingIndicator({ frames: [] });
    ctx.ui.setWorkingMessage("");
    stopAnimation();
  }

  /** Drops the key hint, then the time, then the overflow notice to fit. */
  function formatFrame(maxWidth = Infinity): string {
    const cfg = getConfig().workingIndicator;
    const compacting =
      indicator?.kind === "compaction" && compactionReason !== undefined;
    const label = compacting
      ? compactionReason === "manual"
        ? "Compacting"
        : "Auto-compacting"
      : "Working";
    const startedAt = compacting ? compactionStartedAt : runStartTime;
    // Compaction during a run carries on with the animation already playing.
    const animatedSince = runStartTime || compactionStartedAt;
    const animated =
      promptStartedAt > 0
        ? ctx.ui.theme.fg("dim", label)
        : animateLabel(
            label,
            ctx.ui.theme,
            style,
            getHighlight(cfg.color, () => pi.getThinkingLevel()),
            animatedSince > 0 ? Date.now() - animatedSince : 0,
            firstInCycle,
          );
    const duration: string[] = [];
    const hint: string[] = [];
    if (startedAt > 0 && cfg.showDuration) {
      const paused = promptStartedAt > 0 ? Date.now() - promptStartedAt : 0;
      duration.push(assembleRunDuration(startedAt + paused));
    }
    const interrupt = keyText("app.interrupt");
    if (cfg.showInterruptHint && interrupt)
      hint.push(`${interrupt} to ${compacting ? "cancel" : "interrupt"}`);
    const overflow =
      compacting && compactionReason === "overflow"
        ? ctx.ui.theme.fg("dim", "Context overflow detected, ")
        : "";
    const withSuffix = (parts: string[]) =>
      overflow +
      animated +
      (parts.length > 0
        ? ctx.ui.theme.fg("dim", ` (${parts.join(" · ")})`)
        : "");
    const fitting = [
      withSuffix([...duration, ...hint]),
      withSuffix(duration),
      withSuffix([]),
    ].find((frame) => visibleWidth(frame) <= maxWidth);
    return fitting ?? truncateToWidth(animated, maxWidth, "");
  }

  const labelBorderStatus: BorderStatus = {
    // The frame keeps two columns free beside a full status.
    renderInBorder: (width) => formatFrame(Math.max(0, width - 2)),
    renderSpinnerInBorder: (width) => formatFrame(Math.max(0, width)),
    invalidate() {},
  };

  function renderFrame(): void {
    if (disposed) return;
    if (indicator && ctx.ui.getEditorComponent() !== editorFactory) {
      stopAnimation();
      return;
    }
    if (indicator?.kind === "compaction") {
      compactionText.setText(formatFrame());
    } else {
      ctx.ui.setWorkingIndicator({
        frames: [formatFrame()],
        intervalMs: ANIM_INTERVAL_MS,
      });
    }
    requestRender();
  }

  function startAnimation(): void {
    const compacting =
      indicator?.kind === "compaction" && compactionReason !== undefined;
    const working =
      runStartTime > 0 && (!indicator || indicator.kind === "working");
    if (
      disposed ||
      promptStartedAt > 0 ||
      (indicator && ctx.ui.getEditorComponent() !== editorFactory) ||
      (!compacting && !working)
    ) {
      stopAnimation();
      requestRender();
      return;
    }
    if (working) ctx.ui.setWorkingMessage("");
    renderFrame();
    if (!animTimer) animTimer = setInterval(renderFrame, ANIM_INTERVAL_MS);
  }

  /** Ends the current run, so that the next one starts a new animation. */
  function endRun(): void {
    if (runStartTime > 0)
      firstInCycle += countCycledAnimations(
        (promptStartedAt || Date.now()) - runStartTime,
      );
    runStartTime = 0;
  }

  let newTaskPending = false;
  let lastStopReason: string | undefined;

  const session: WorkingIndicatorSession = {
    start() {
      // Automatic continuations share the task clock until settlement or new input.
      if (newTaskPending) endRun();
      if (runStartTime === 0) runStartTime = Date.now();
      newTaskPending = false;
      startAnimation();
    },
    noteMessageEnd(message) {
      if (message?.role === "assistant") lastStopReason = message.stopReason;
    },
    noteCompaction(reason) {
      compactionReason = reason;
      startAnimation();
    },
    setStatusIndicator(next) {
      if (disposed) return;
      if (next !== indicator) {
        if (indicator?.kind === "compaction") {
          compactionReason = undefined;
          compactionStartedAt = 0;
        }
        indicator = next;
        if (next?.kind === "compaction") compactionStartedAt = Date.now();
      }
      editorFactory = ctx.ui.getEditorComponent();
      startAnimation();
    },
    getBorderStatus() {
      if (!inBorder || disposed || !indicator) return undefined;
      if (indicator.kind === "working")
        return runStartTime > 0 && promptStartedAt === 0
          ? labelBorderStatus
          : undefined;
      return indicator.kind === "compaction" && compactionReason !== undefined
        ? labelBorderStatus
        : indicator;
    },
    noteInput() {
      // New user input starts a new task: drop task-bound state.
      newTaskPending = true;
      promptStartedAt = 0;
      lastStopReason = undefined;
    },
    pauseForPrompt() {
      if (
        (runStartTime === 0 && compactionStartedAt === 0) ||
        promptStartedAt > 0
      )
        return;
      promptStartedAt = Date.now();
      stopIndicator();
      if (indicator?.kind === "compaction" && compactionReason !== undefined) {
        compactionText.setText(formatFrame());
        requestRender();
      }
    },
    resumeAfterPrompt() {
      if (promptStartedAt === 0) return;

      const promptDuration = Math.max(0, Date.now() - promptStartedAt);
      promptStartedAt = 0;
      if (runStartTime > 0) runStartTime += promptDuration;
      if (compactionStartedAt > 0) compactionStartedAt += promptDuration;
      if (runStartTime > 0 || compactionStartedAt > 0) startAnimation();
    },
    settle() {
      // agent_settled fires only when no retry, compaction, or queued
      // continuation will run, so this is the true end of the task.
      const startedAt = runStartTime;
      endRun();
      stopIndicator();

      if (
        startedAt > 0 &&
        lastStopReason === "stop" &&
        getConfig().workingIndicator.showDuration
      ) {
        ctx.ui.notify(`Worked for ${assembleRunDuration(startedAt)}`);
      }
      lastStopReason = undefined;
      newTaskPending = false;
      promptStartedAt = 0;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopAnimation();
      if (runtime.current === session) {
        runtime.current = null;
        ctx.ui.setWorkingMessage();
        ctx.ui.setWorkingIndicator();
      }
      indicator = undefined;
      if (widgetOwned) ctx.ui.setWidget(WIDGET_KEY, undefined);
    },
  };

  runtime.current = session;
  return session;
}
