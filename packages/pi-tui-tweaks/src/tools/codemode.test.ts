import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  createAgentSession,
  createCodemodeExtension,
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";
import extension from "../../index";
import { loadConfig } from "../config/store";
import {
  mkTheme,
  mkToolCtx,
  writeTestConfig,
  nativeCodemodeDefinition,
} from "../testing/helpers";
import { createCodemodeRenderers } from "./codemode";
import { shouldWrapRenderers } from "./custom-tools/definition-adapter";

const originalPath = process.env.PI_TUI_TWEAKS_CONFIG_PATH;
let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "pi-tui-tweaks-codemode-wrapper-"));
  process.env.PI_TUI_TWEAKS_CONFIG_PATH = join(directory, "pi-tui-tweaks.json");
  loadConfig();
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
  if (originalPath === undefined) delete process.env.PI_TUI_TWEAKS_CONFIG_PATH;
  else process.env.PI_TUI_TWEAKS_CONFIG_PATH = originalPath;
  loadConfig();
});

describe("Codemode wrapper integration", () => {
  it("returns only renderer overrides without modifying the native definition", () => {
    const native = nativeCodemodeDefinition();
    const original = { ...native };
    const wrapped = createCodemodeRenderers(native, {
      isToolCallActive: () => false,
      reportIssue: () => {},
    });
    expect(Object.keys(wrapped).sort()).toEqual([
      "renderCall",
      "renderResult",
      "renderShell",
    ]);
    expect(native).toEqual(original);
    expect(wrapped.renderShell).toBe("self");
    expect(wrapped.renderCall).not.toBe(native.renderCall);
    expect(wrapped.renderResult).not.toBe(native.renderResult);
    expect(shouldWrapRenderers(wrapped)).toBe(false);
  });

  it("retains Pi's built-in extension without duplicate registration or startup warnings", async () => {
    const settings = SettingsManager.inMemory({
      defaultTools: ["read", "bash", "edit", "write"],
    });
    const loader = new DefaultResourceLoader({
      cwd: directory,
      agentDir: directory,
      settingsManager: settings,
      noSkills: true,
      noPromptTemplates: true,
      noThemes: true,
      noContextFiles: true,
      extensionFactories: [
        {
          name: "codemode",
          builtin: true,
          replaceable: true,
          factory: createCodemodeExtension(),
        },
        extension,
      ],
    });
    await loader.reload();
    const modelRuntime = await ModelRuntime.create({
      authPath: join(directory, "auth.json"),
      modelsPath: null,
      modelsStorePath: join(directory, "models.json"),
      refreshOnCreate: false,
      allowModelNetwork: false,
    });
    for (const { tools, excludeTools, defaultTools, available, active } of [
      {
        tools: undefined,
        excludeTools: undefined,
        defaultTools: ["read"],
        available: true,
        active: false,
      },
      {
        tools: ["codemode"],
        excludeTools: undefined,
        defaultTools: ["read"],
        available: true,
        active: true,
      },
      {
        tools: [],
        excludeTools: undefined,
        defaultTools: ["read"],
        available: false,
        active: false,
      },
      {
        tools: undefined,
        excludeTools: undefined,
        defaultTools: ["codemode"],
        available: true,
        active: true,
      },
      {
        tools: ["codemode"],
        excludeTools: ["codemode"],
        defaultTools: ["codemode"],
        available: false,
        active: false,
      },
    ]) {
      writeTestConfig({
        tools: {
          enhanceCustomTools: false,
        },
      });
      await loader.reload();
      settings.applyOverrides({ defaultTools });
      const { session } = await createAgentSession({
        cwd: directory,
        agentDir: directory,
        resourceLoader: loader,
        settingsManager: settings,
        modelRuntime,
        tools,
        excludeTools,
        sessionManager: SessionManager.inMemory(directory),
      });
      try {
        await session.bindExtensions({ mode: "json" });
        const nativeExtension = loader
          .getExtensions()
          .extensions.find((entry) => entry.path === "builtin:codemode")!;
        expect(nativeExtension).toBeDefined();
        expect(loader.getExtensions().errors).toEqual([]);
        expect(loader.getExtensions().warnings ?? []).toEqual([]);
        expect(
          loader
            .getExtensions()
            .extensions.filter((entry) => entry.tools.has("codemode")),
        ).toHaveLength(1);
        expect(
          session.getAllTools().filter((tool) => tool.name === "codemode"),
        ).toHaveLength(available ? 1 : 0);
        expect(session.getActiveToolNames().includes("codemode")).toBe(active);
        const native = nativeExtension.tools.get("codemode")!.definition;
        const getRegistered = () =>
          session.extensionRunner
            .getAllRegisteredTools()
            .find((tool) => tool.definition.name === "codemode")!;
        for (const enabled of [true, false, true]) {
          writeTestConfig({
            tools: {
              enhanceCustomTools: enabled,
            },
          });
          const registered = getRegistered();
          expect(registered.sourceInfo.path).toBe("builtin:codemode");
          expect(registered.definition).toBe(native);
          const resolved = session.extensionRunner.resolveToolRenderers(
            "codemode",
            () => session.getToolDefinition("codemode"),
          );
          if (!available) expect(resolved).toBeUndefined();
          else if (enabled) {
            expect(resolved!.renderCall).not.toBe(native.renderCall);
            expect(
              resolved!.renderResult!(
                {
                  content: [{ type: "text", text: "a\nb\nc\nd" }],
                  details: { calls: [] },
                },
                { expanded: false, isPartial: false },
                mkTheme(),
                mkToolCtx(),
              )
                .render(120)
                .join("\n"),
            ).toContain("+2 lines");
          } else expect(resolved).toBe(native);
          expect(session.getActiveToolNames().includes("codemode")).toBe(
            active,
          );
        }
        session.setActiveToolsByName(["codemode", "read"]);
        expect(session.getActiveToolNames().includes("codemode")).toBe(
          available,
        );
        await session.reload();
        expect(
          loader
            .getExtensions()
            .extensions.find((entry) => entry.path === "builtin:codemode"),
        ).toBeDefined();
        expect(loader.getExtensions().warnings ?? []).toEqual([]);
        if (available) {
          const reloadedNative = session.getToolDefinition("codemode")!;
          expect(
            session.extensionRunner.resolveToolRenderers(
              "codemode",
              () => reloadedNative,
            )!.renderCall,
          ).not.toBe(reloadedNative.renderCall);
        }
        expect(session.getActiveToolNames().includes("codemode")).toBe(
          available,
        );
        session.setActiveToolsByName([]);
        expect(session.getActiveToolNames()).toEqual([]);
      } finally {
        await session.extensionRunner.emit({
          type: "session_shutdown",
          reason: "quit",
        });
        session.dispose();
      }
    }
  });
});
