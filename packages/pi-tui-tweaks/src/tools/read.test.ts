import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import {
  createReadTool,
  getPackageDir,
  type Theme,
} from "@earendil-works/pi-coding-agent";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripAnsi } from "./rendering/text";
import { patchReadTool } from "./read";
import { getConfig } from "../config/store";
import {
  mkTheme,
  mkToolCtx,
  setTestConfig,
  setupTool,
} from "../testing/helpers";
import { PI_0_84_3_OUTPUT } from "./test-fixtures/pi-0.84.3";

function setupReadTool() {
  return setupTool(patchReadTool);
}

describe("read renderCall", () => {
  it("renders normal path", () => {
    const def = setupReadTool();
    const renderCall = def.renderCall!;
    const theme = mkTheme();
    const ctx = mkToolCtx();

    const component = renderCall({ path: "src/index.ts" }, theme, ctx);

    const text = component.render(120).join("\n");
    expect(text).toContain("Read");
    expect(text).toContain("src/index.ts");
  });

  it("renders line range as dim", () => {
    const def = setupReadTool();
    const renderCall = def.renderCall!;
    const theme = {
      ...mkTheme(),
      fg: (color: string, text: string) => `${color}:${text}`,
    } as Theme;
    const ctx = mkToolCtx();

    const component = renderCall(
      { path: "src/index.ts", offset: 10, limit: 5 },
      theme,
      ctx,
    );

    const text = component.render(120).join("\n");
    expect(text).toContain("dim::10-14");
  });

  for (const { name, args, range } of [
    {
      name: "null offset and limit",
      args: { offset: null, limit: null },
      range: "",
    },
    { name: "null offset", args: { offset: null, limit: 5 }, range: ":1-5" },
    { name: "null limit", args: { offset: 10, limit: null }, range: ":10" },
  ]) {
    it(`treats ${name} as absent`, () => {
      const def = setupReadTool();
      const path = "src/index.ts";

      for (const expanded of [false, true]) {
        const text = stripAnsi(
          def.renderCall!({ path, ...args }, mkTheme(), mkToolCtx({ expanded }))
            .render(120)
            .join("\n"),
        );

        expect(text).toContain(`${path}${range}`);
        if (!range) expect(text).not.toContain(`${path}:`);
        if (range === ":10") expect(text).not.toContain(`${path}:10-`);
      }
    });
  }

  it("formats raw ranges consistently in normal, resource, docs, and skill headers", () => {
    const def = setupReadTool();
    const paths = [
      "src/index.ts",
      "/tmp/read-ranges/AGENTS.md",
      join(getPackageDir(), "docs", "extensions.md"),
      "/tmp/read-ranges/my-skill/SKILL.md",
    ];
    for (const [offset, limit, range] of [
      [25, 13, ":25-37"],
      ["25", "13", ":25-37"],
      [null, "13", ":1-13"],
      ["25", null, ":25"],
      ["abc", 13, ""],
      [25, "", ""],
      [25, "Infinity", ""],
      [NaN, 13, ""],
      [false, 13, ""],
      [25, [], ""],
    ] as const) {
      for (const path of paths)
        for (const expanded of [false, true]) {
          const ranges: string[] = [];
          const theme = {
            ...mkTheme(),
            fg: (color: string, value: string) => {
              if (color === "dim" && value.startsWith(":")) ranges.push(value);
              return value;
            },
          } as Theme;
          const args = { path, offset, limit };
          const snapshot = structuredClone(args);
          const output = def.renderCall!(
            args,
            theme,
            mkToolCtx({
              expanded,
              executionStarted: false,
              state: { hasResult: true },
            }),
          )
            .render(240)
            .map(stripAnsi)
            .join("\n");
          expect([...new Set(ranges)]).toEqual(range ? [range] : []);
          if (range) expect(output).toContain(range);
          expect(args).toEqual(snapshot);
        }
    }
  });

  it("expands a truncated path and adds call-driven result hints", () => {
    const def = setupReadTool();
    const state = {};
    const path = `/tmp/${"segment/".repeat(12)}target.txt`;
    const args = { path };
    const collapsedCtx = mkToolCtx({ state, args });
    const collapsed = def.renderCall!(args, mkTheme(), collapsedCtx)
      .render(120)
      .join("\n");
    expect(collapsed).toContain("...");

    const collapsedResult = def.renderResult!(
      {
        content: [{ type: "text", text: "line1\nline2" }],
        details: undefined,
      },
      { expanded: false, isPartial: false },
      mkTheme(),
      collapsedCtx,
    );
    expect(collapsedResult.render(120).join("\n")).toContain("to expand");

    const expandedCtx = mkToolCtx({ expanded: true, state, args });
    const expanded = def.renderCall!(args, mkTheme(), expandedCtx)
      .render(40)
      .join("\n");
    expect(expanded).toContain("segment");
    expect(expanded).toContain("│  ");

    const expandedResult = def.renderResult!(
      {
        content: [{ type: "text", text: "line1\nline2" }],
        details: undefined,
      },
      { expanded: true, isPartial: false },
      mkTheme(),
      expandedCtx,
    );
    expect(expandedResult.render(120).join("\n")).toContain("to collapse");
  });

  it("uses the compact resource format for project instruction files", () => {
    const { renderCall } = setupReadTool();
    for (const name of ["AGENTS.override.md", "AGENTS.md", "CLAUDE.md"]) {
      const path = `${process.cwd()}/nested/${name}`;
      const draw = (expanded: boolean) =>
        stripAnsi(
          renderCall!({ path }, mkTheme(), mkToolCtx({ expanded }))
            .render(200)
            .join("\n"),
        );
      expect(draw(false)).toContain(`Read resource nested/${name}`);
      expect(draw(true)).not.toContain("resource");
    }
  });

  it("uses compact skill format for SKILL.md and expands to its full path", () => {
    const def = setupReadTool();
    const renderCall = def.renderCall!;
    const theme = mkTheme();
    const ctx = mkToolCtx();

    const skillPath = `${process.cwd()}/some-skill/SKILL.md`;
    const component = renderCall({ path: skillPath }, theme, ctx);

    const text = component.render(120).join("\n");
    expect(text).toContain("[skill]");
    expect(text).toContain("some-skill");

    const expanded = renderCall({ path: skillPath }, theme, {
      ...ctx,
      expanded: true,
    })
      .render(50)
      .join("\n");
    expect(expanded).toContain("Read");
    expect(expanded).toContain("SKILL.md");
    expect(expanded).not.toContain("[skill]");
  });
});

describe("read renderResult", () => {
  it("excludes continuation notices from text line counts", () => {
    const def = setupReadTool();
    const renderResult = def.renderResult!;
    const component = renderResult(
      {
        content: [
          {
            type: "text",
            text: `line1\nline2\nline3\nline4\n\n${PI_0_84_3_OUTPUT.read.moreLines}`,
          },
        ],
        details: undefined,
      },
      { expanded: false, isPartial: false },
      mkTheme(),
      mkToolCtx(),
    );

    expect(component.render(120).join("\n")).toContain("4 lines");
  });

  it("counts tool-truncated content without its generated footer", () => {
    const def = setupReadTool();
    const renderResult = def.renderResult!;
    const component = renderResult(
      {
        content: [
          {
            type: "text",
            text: `line1\nline2\n\n${PI_0_84_3_OUTPUT.read.showingLines}`,
          },
        ],
        details: { truncation: { truncated: true } },
      },
      { expanded: false, isPartial: false },
      mkTheme(),
      mkToolCtx(),
    );

    expect(component.render(120).join("\n")).toContain("Truncated · 2 lines");
  });

  it("does not strip ordinary bracketed file content", () => {
    const def = setupReadTool();
    const renderResult = def.renderResult!;
    const component = renderResult(
      {
        content: [{ type: "text", text: "line1\n\n[ordinary note]" }],
        details: undefined,
      },
      { expanded: false, isPartial: false },
      mkTheme(),
      mkToolCtx(),
    );

    expect(component.render(120).join("\n")).toContain("3 lines");
  });

  it("reports image dimensions", () => {
    const def = setupReadTool();
    const renderResult = def.renderResult!;
    const theme = mkTheme();
    const ctx = mkToolCtx();

    const component = renderResult(
      {
        content: [
          { type: "image", data: "image-data", mimeType: "image/png" },
          {
            type: "text",
            text: "Read image file shots/a.png [image/png]\n[Image: original 640x480, displayed at 320x240. Multiply coordinates by 2.00 to map to original image.]",
          },
        ],
        details: undefined,
      },
      { expanded: false, isPartial: false },
      theme,
      ctx,
    );

    const output = component.render(120).join("\n");
    expect(output).toContain("Image (640x480)");
  });

  // Runs Pi's own read tool, so a change to its image message fails here.
  it("recognizes the image messages Pi's read tool writes", async () => {
    const directory = mkdtempSync(join(tmpdir(), "pi-tui-tweaks-read-"));
    try {
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        "base64",
      );
      const broken = Buffer.from(png);
      broken.fill(0xff, 41, broken.length - 12);
      writeFileSync(join(directory, "broken [1].png"), broken);
      writeFileSync(join(directory, "Original 1920x1080.png"), png);

      const read = createReadTool(directory);
      const renderResult = setupReadTool().renderResult!;
      const render = async (path: string) =>
        renderResult(
          await read.execute("read-image", { path }),
          { expanded: false, isPartial: false },
          mkTheme(),
          mkToolCtx(),
        )
          .render(120)
          .join("\n");

      const unavailable = await render("broken [1].png");
      expect(unavailable).toContain("│  Image omitted:");
      expect(unavailable).toContain("╰─ Image unavailable");

      // Dimensions come from Pi's resize note, never from the file name.
      const image = await render("Original 1920x1080.png");
      expect(image).toContain("╰─ Image");
      expect(image).not.toContain("1920x1080");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("shows the model's image warning collapsed and expanded", () => {
    const renderResult = setupReadTool().renderResult!;
    for (const expanded of [false, true]) {
      const component = renderResult(
        {
          content: [
            { type: "image", data: "image-data", mimeType: "image/png" },
          ],
          details: { imageUnsupportedByModel: "text-only-model" },
        },
        { expanded, isPartial: false },
        mkTheme(),
        mkToolCtx({ expanded }),
      );

      const output = component.render(120).join("\n");
      expect(output).toContain(
        "text-only-model does not support images; it saw a placeholder instead",
      );
      expect(output).toContain("╰─ Image");
    }
  });

  it("reports image processing failures instead of text lines", () => {
    const def = setupReadTool();
    const renderResult = def.renderResult!;
    const theme = {
      ...mkTheme(),
      fg: (color: string, text: string) => `${color}:${text}`,
    } as Theme;
    const component = renderResult(
      {
        content: [
          {
            type: "text",
            text: "Read image file [image/png]\n[Image omitted: resize failed.]",
          },
        ],
        details: undefined,
      },
      { expanded: false, isPartial: false },
      theme,
      mkToolCtx(),
    );

    const output = component.render(120).join("\n");
    expect(output).toContain("│  muted:Image omitted: resize failed.");
    expect(output).toContain("╰─ warning:Image unavailable");
    expect(output).not.toContain("2 lines");
  });

  it("keeps the image warning style when the reason wraps", () => {
    const def = setupReadTool();
    const renderResult = def.renderResult!;
    const warningOpen = "\x1b[33m";
    const theme = {
      ...mkTheme(),
      fg: (color: string, text: string) => {
        const open =
          color === "warning"
            ? warningOpen
            : color === "muted"
              ? "\x1b[90m"
              : color === "dim"
                ? "\x1b[2m"
                : "";
        return `${open}${text}\x1b[0m`;
      },
    } as Theme;
    const component = renderResult(
      {
        content: [
          {
            type: "text",
            text: "Read image file [image/png]\n[Image omitted: could not be resized below the inline image size limit.]",
          },
        ],
        details: undefined,
      },
      { expanded: false, isPartial: false },
      theme,
      mkToolCtx(),
    );

    const warningLine = component
      .render(45)
      .find((line) => line.includes("Image unavailable"));
    expect(warningLine).toContain(`${warningOpen}Image unavailable`);
  });

  it("reports no content when empty", () => {
    const def = setupReadTool();
    const renderResult = def.renderResult!;
    const theme = mkTheme();
    const ctx = mkToolCtx();

    const component = renderResult(
      {
        content: [{ type: "text", text: "" }],
        details: undefined,
      },
      { expanded: false, isPartial: false },
      theme,
      ctx,
    );

    const output = component.render(120).join("\n");
    expect(output).toContain("no content");
  });
});

describe("read output", () => {
  const originalTools = { ...getConfig().tools };
  afterEach(() => setTestConfig({ tools: originalTools }));

  const file = (count: number) =>
    Array.from({ length: count }, (_, index) => `line ${index + 1}`).join("\n");

  function render(
    text: string,
    {
      expanded = true,
      path = "notes.txt",
      details = undefined as unknown,
    } = {},
  ): string[] {
    return setupReadTool().renderResult!(
      { content: [{ type: "text", text }], details },
      { expanded, isPartial: false },
      mkTheme(),
      mkToolCtx({ expanded, args: { path }, keyText: () => "ctrl+o" }),
    )
      .render(80)
      .map((line) => stripAnsi(line).trim())
      .filter(Boolean);
  }

  it("shows content only when expanded and hints at it when collapsed", () => {
    expect(render("one\n\ntwo\n", { expanded: false })).toEqual([
      "╰─ 3 lines · ctrl+o to expand",
    ]);
    expect(render("one\n\ntwo\n")).toEqual([
      "│  one",
      "│",
      "│  two",
      "╰─ 3 lines · ctrl+o to collapse",
    ]);
  });

  it("shows the first lines up to expandedOutputLimit", () => {
    expect(render(file(20))).toHaveLength(21);
    const limited = render(file(94));
    expect(limited).toHaveLength(22);
    expect(limited.slice(-3)).toEqual([
      "│  line 20",
      "┊  +74 lines",
      "╰─ 94 lines · ctrl+o to collapse",
    ]);
    expect(render(file(21)).at(-2)).toBe("┊  +1 line");

    setTestConfig({ tools: { expandedOutputLimit: -1 } });
    expect(render(file(94))).toHaveLength(95);
  });

  it("leaves out Pi's continuation notice", () => {
    const rows = render(`one\ntwo\n\n${PI_0_84_3_OUTPUT.read.moreLines}`);
    expect(rows).toEqual([
      "│  one",
      "│  two",
      "╰─ 2 lines · ctrl+o to collapse",
    ]);
  });

  it("keeps only the line count when turned off", () => {
    setTestConfig({ tools: { showReadOutput: false } });
    for (const expanded of [false, true])
      expect(render(file(94), { expanded })).toEqual(["╰─ 94 lines"]);
  });

  it("offers nothing to expand for empty files", () => {
    for (const expanded of [false, true])
      expect(render("", { expanded })).toEqual(["╰─ no content"]);
  });

  it("shows the whole file Pi's read tool returns", async () => {
    const directory = mkdtempSync(join(tmpdir(), "pi-tui-tweaks-read-"));
    try {
      writeFileSync(join(directory, "notes.txt"), file(8) + "\n");
      const read = createReadTool(directory);
      const draw = async (args: { offset?: number; limit?: number }) => {
        const result = await read.execute("read", {
          path: "notes.txt",
          ...args,
        });
        const [content] = result.content;
        return render(content?.type === "text" ? content.text : "", {
          details: result.details,
        });
      };
      expect((await draw({})).slice(0, 8)).toEqual(
        file(8)
          .split("\n")
          .map((line) => `│  ${line}`),
      );
      expect(await draw({ offset: 3, limit: 2 })).toEqual([
        "│  line 3",
        "│  line 4",
        "╰─ 2 lines · ctrl+o to collapse",
      ]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
