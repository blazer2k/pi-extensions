import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { getConfig } from "../config/store";
import { setTestConfig } from "../testing/helpers";
import type { Config } from "../config/definition";
import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { registerEditor } from "./registration";

const footerTheme = { fg: (_color: string, text: string) => text };
const plainBorder = (text: string) => text;

let previousConfig: Config;
beforeEach(() => {
  previousConfig = getConfig();
});
afterEach(() => {
  setTestConfig(previousConfig);
});

describe("registerEditor", () => {
  it("leaves editor and footer untouched in native mode", () => {
    setTestConfig({
      editor: {
        style: "native",
      },
    });
    expect(() => {
      const handle = registerEditor({} as ExtensionAPI, {} as ExtensionContext);
      handle.dispose();
      handle.dispose();
    }).not.toThrow();
  });

  it.each(["compact", "rounded"] as const)(
    "owns and restores the %s editor and footer lifecycle",
    (editorStyle) => {
      setTestConfig({
        editor: {
          style: editorStyle,
        },
      });
      const pi = {
        getThinkingLevel: () => "off",
        getSettings: () => ({}),
      } as unknown as ExtensionAPI;
      const previousEditor = () => ({ render: () => [] });
      let editorFactory: Function = previousEditor;
      let footerFactory: Function | undefined;
      let footerCleared = false;
      let footerClearCount = 0;
      const entries: unknown[] = [];
      let leafId: string | null = null;
      let usageScans = 0;
      let providerCount = 1;
      const ctx = {
        cwd: "/repo",
        model: { id: "m", provider: "forge" },
        getContextUsage: () => undefined,
        sessionManager: {
          getEntries: () => {
            usageScans++;
            return entries;
          },
          getLeafId: () => leafId,
        },
        ui: {
          theme: {
            fg: (_color: string, text: string) => text,
            getThinkingBorderColor: () => (text: string) => text,
            getBashModeBorderColor: () => (text: string) => text,
          },
          getEditorComponent: () => editorFactory,
          setEditorComponent: (factory: Function) => {
            editorFactory = factory;
          },
          setFooter: (factory: Function | undefined) => {
            footerFactory = factory;
            footerCleared = factory === undefined;
            if (factory === undefined) footerClearCount++;
          },
        },
      } as unknown as ExtensionContext;

      const handle = registerEditor(pi, ctx);
      expect(editorFactory).not.toBe(previousEditor);

      const tui = {
        terminal: { rows: 24 },
        requestRender: () => {},
      };
      const footer = footerFactory!(tui, footerTheme, {
        getGitBranch: () => "main",
        getAvailableProviderCount: () => providerCount,
        getExtensionStatuses: () => new Map([["status", "ready"]]),
        onBranchChange: () => () => {},
      });
      expect(footer.render(80)).toEqual(["", "ready"]);

      const editor = editorFactory(
        tui,
        { borderColor: plainBorder, selectList: {} },
        { matches: () => false },
      );
      expect(editor.render(40).join("\n")).toContain("/repo (main)");
      expect(editor.render(80).join("\n")).not.toContain("$");

      expect(editor.render(80).join("\n")).not.toContain("(forge)");
      providerCount = 2;
      expect(editor.render(80).join("\n")).toContain(" (forge) m ");

      // Usage recorded between turns (pi.appendUsage(), cache warming) shows
      // on the next render without waiting for an agent event.
      const scansBefore = usageScans;
      editor.render(80);
      expect(usageScans).toBe(scansBefore);
      entries.push({
        type: "usage",
        id: "usage-1",
        usage: {
          input: 1200,
          output: 300,
          cacheRead: 0,
          cacheWrite: 0,
          cost: { total: 0.5 },
        },
      });
      leafId = "usage-1";
      const rendered = editor.render(80).join("\n");
      expect(rendered).toContain("$0.50");
      expect(rendered).toContain("↑1.2k");
      expect(usageScans).toBe(scansBefore + 1);

      handle.dispose();
      handle.dispose();
      expect(editorFactory).toBe(previousEditor);
      expect(footerCleared).toBe(true);
      expect(footerClearCount).toBe(1);

      const next = registerEditor(pi, ctx);
      const replacement = () => ({ render: () => [] });
      editorFactory = replacement;
      const nextFooter = footerFactory!(tui, footerTheme, {
        getGitBranch: () => "main",
        getAvailableProviderCount: () => providerCount,
        getExtensionStatuses: () => new Map(),
        onBranchChange: () => () => {},
      });
      nextFooter.dispose();
      next.dispose();
      next.dispose();
      expect(editorFactory).toBe(replacement);
      expect(footerClearCount).toBe(1);
    },
  );
});
