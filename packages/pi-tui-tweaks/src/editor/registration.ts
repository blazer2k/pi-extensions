import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import type { Handle } from "../shared/handle";
import { getConfig } from "../config/store";
import { EnhancedEditor } from "./component";
import { formatStatusLine, type EditorStatusIndicator } from "./frame";
import { getTotalUsage, type SessionUsage } from "./usage";

export function registerEditor(
  pi: ExtensionAPI,
  ctx: ExtensionContext,
  onStatusIndicator?: (indicator: EditorStatusIndicator | undefined) => void,
): Handle {
  const style = getConfig().editor.style;
  if (style === "native") return { dispose() {} };

  let getGitBranch: () => string | null = () => null;
  let getProviderCount: () => number = () => 0;
  let footerOwned = false;
  let disposed = false;
  // Every appended entry becomes the new leaf, so the leaf ID changes whenever
  // the totals can change, including usage recorded between turns (cache
  // warming, or other extensions calling pi.appendUsage()).
  let usageLeafId = ctx.sessionManager.getLeafId();
  let cachedUsage = getTotalUsage(ctx);
  const getCurrentUsage = (): SessionUsage => {
    const leafId = ctx.sessionManager.getLeafId();
    if (leafId !== usageLeafId) {
      usageLeafId = leafId;
      cachedUsage = getTotalUsage(ctx);
    }
    return cachedUsage;
  };

  // The editor already displays model, context, cost, cwd, and branch data;
  // keep only extension-owned statuses in the footer.
  ctx.ui.setFooter((tui, theme, footerData) => {
    footerOwned = true;
    getGitBranch = () => footerData.getGitBranch();
    getProviderCount = () => footerData.getAvailableProviderCount();
    const statuses = footerData.getExtensionStatuses();
    const disposeBranchChange = footerData.onBranchChange?.(() =>
      tui.requestRender(),
    );

    return {
      render: (width: number) => formatStatusLine(statuses, width, theme),
      invalidate() {},
      dispose() {
        footerOwned = false;
        disposeBranchChange?.();
      },
    };
  });

  const previousEditorFactory = ctx.ui.getEditorComponent();
  const editorFactory: NonNullable<
    ReturnType<ExtensionContext["ui"]["getEditorComponent"]>
  > = (tui, theme, keybindings) =>
    new EnhancedEditor(
      tui,
      theme,
      keybindings,
      ctx,
      pi,
      () => getGitBranch(),
      () => getProviderCount(),
      getCurrentUsage,
      style,
      onStatusIndicator,
    );

  ctx.ui.setEditorComponent(editorFactory);

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      if (ctx.ui.getEditorComponent() === editorFactory) {
        ctx.ui.setEditorComponent(previousEditorFactory);
      }
      if (footerOwned) {
        footerOwned = false;
        ctx.ui.setFooter(undefined);
      }
    },
  };
}
