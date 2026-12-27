import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { truncateToWidth } from "@earendil-works/pi-tui";
import type { EditorStatusHost, EditorStatusIndicator } from "../editor/frame";
import type { Handle } from "../shared/handle";
import { WIDGET_KEY } from "./indicator";

/** Shows Pi's own status indicators, unchanged, above a custom editor. */
export function registerNativeWorkingIndicator(
  ctx: ExtensionContext,
): Handle & EditorStatusHost {
  let indicator: EditorStatusIndicator | undefined;
  let editorFactory: ReturnType<ExtensionContext["ui"]["getEditorComponent"]>;
  let requestRender = () => {};
  let widgetOwned = false;

  ctx.ui.setWidget(
    WIDGET_KEY,
    (tui) => {
      widgetOwned = true;
      requestRender = () => tui.requestRender();
      return {
        render(width) {
          if (
            !indicator ||
            width <= 0 ||
            ctx.ui.getEditorComponent() !== editorFactory
          )
            return [];
          // The widget container supplies the leading gap; retain the gap below.
          return [...indicator.render(width).slice(1), ""].map((line) =>
            truncateToWidth(line, width, ""),
          );
        },
        invalidate() {
          indicator?.invalidate();
        },
        dispose() {
          widgetOwned = false;
          requestRender = () => {};
        },
      };
    },
    { placement: "aboveEditor" },
  );

  return {
    setStatusIndicator(next) {
      indicator = next;
      editorFactory = ctx.ui.getEditorComponent();
      requestRender();
    },
    dispose() {
      indicator = undefined;
      if (widgetOwned) ctx.ui.setWidget(WIDGET_KEY, undefined);
    },
  };
}
