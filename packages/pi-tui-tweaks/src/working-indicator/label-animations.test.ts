import { describe, expect, it } from "bun:test";
import type { ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import { colorToOkhsl, rgbColor } from "@earendil-works/pi-tui";
import { stripAnsi } from "../tools/rendering/text";
import {
  animateLabel,
  countCycledAnimations,
  getHighlight,
  type LabelStyle,
} from "./label-animations";

const theme = {
  colors: {
    dim: rgbColor(0, 0, 0),
    muted: rgbColor(50, 50, 50),
    accent: rgbColor(250, 0, 0),
    thinkingHigh: rgbColor(0, 200, 250),
    text: rgbColor(250, 250, 250),
  },
  fg: (color: string, text: string) => `[${color}]${text}`,
  getColorMode: () => "truecolor",
} as unknown as Theme;

// In the order "cycle" plays them.
const animations = ["shimmer", "decode", "pulse", "ink", "rainbow"] as const;
function at(
  time: number,
  style: LabelStyle,
  label = "Working",
  color: "accent" | "text" | "thinkingHigh" = "accent",
  firstInCycle = 0,
): string {
  return animateLabel(label, theme, style, color, time * 1000, firstInCycle);
}

function reds(frame: string): number[] {
  return [...frame.matchAll(/\x1b\[38;2;(\d+);/g)].map((match) =>
    Number(match[1]),
  );
}

describe("getHighlight", () => {
  it("follows the thinking level, using accent for the lowest ones", () => {
    const at = (level: ReturnType<ExtensionAPI["getThinkingLevel"]>) =>
      getHighlight("thinking", () => level);
    expect(at("off")).toBe("accent");
    expect(at("minimal")).toBe("accent");
    expect(at("low")).toBe("thinkingLow");
    expect(at("medium")).toBe("thinkingMedium");
    expect(at("high")).toBe("thinkingHigh");
    expect(at("xhigh")).toBe("thinkingXhigh");
    expect(at("max")).toBe("thinkingMax");
  });

  it("does not need the thinking level for other colors", () => {
    const unused = () => {
      throw new Error("Not needed");
    };
    expect(getHighlight("accent", unused)).toBe("accent");
    expect(getHighlight("text", unused)).toBe("text");
  });
});

describe("animateLabel", () => {
  it("keeps the label's length and shows the plain label except while decoding", () => {
    for (const label of ["Working", "Compacting", "Auto-compacting"])
      for (const style of [...animations, "cycle"] as const) {
        const frames = new Set<string>();
        for (let step = 0; step < 1_050; step++) {
          const frame = at(step / 10, style, label);
          const text = stripAnsi(frame);
          expect(text).toHaveLength(label.length);
          if (style !== "decode" && style !== "cycle") expect(text).toBe(label);
          frames.add(frame);
        }
        expect(frames.size).toBeGreaterThan(10);
      }
  });

  it("falls back to static dim text without truecolor", () => {
    const basic = {
      fg: theme.fg,
      getColorMode: () => "256color",
      get colors(): never {
        throw new Error("Colors must not be resolved");
      },
    } as unknown as Theme;
    for (const style of [...animations, "cycle"] as const)
      expect(animateLabel("Working", basic, style, "accent", 0)).toBe(
        "[dim]Working",
      );
  });

  it("pulses all letters together between dim and the highlight", () => {
    expect(reds(at(0, "pulse"))).toEqual(Array(7).fill(0));
    expect(reds(at(1.25, "pulse"))).toEqual(Array(7).fill(250));
  });

  it("fills and drains ink from the left", () => {
    const filling = reds(at(20 / 28, "ink"));
    expect(filling[0]).toBe(250);
    expect(filling.at(-1)).toBe(0);
    const draining = reds(at((20 / 28) * 3, "ink"));
    expect(draining[0]).toBe(0);
    expect(draining.at(-1)).toBe(250);
  });

  const letterColors = (frame: string) =>
    [...frame.matchAll(/\x1b\[38;2;(\d+);(\d+);(\d+)m/g)].map((match) =>
      colorToOkhsl(
        rgbColor(Number(match[1]), Number(match[2]), Number(match[3])),
      ),
    );

  it("rolls every hue through the label at the accent's brightness", () => {
    const { l: brightness } = colorToOkhsl(theme.colors.accent);
    const hues = new Set<number>();
    for (let step = 0; step < 50; step++) {
      const frame = at(step / 10, "rainbow");
      expect(at(step / 10, "rainbow", "Working", "text")).toBe(frame);
      for (const { h, l } of letterColors(frame)) {
        expect(Math.abs(l - brightness)).toBeLessThan(0.02);
        hues.add(Math.floor(h / 30));
      }
    }
    expect(hues.size).toBe(12);
  });

  it("shows only a narrow part of the rainbow at once", () => {
    for (const label of ["Working", "Auto-compacting"])
      for (let step = 0; step < 50; step++) {
        const hues = letterColors(at(step / 10, "rainbow", label));
        for (let index = 1; index < hues.length; index++) {
          const turn = Math.abs(hues[index]!.h - hues[index - 1]!.h);
          expect(Math.min(turn, 360 - turn)).toBeLessThan(12);
        }
      }
  });

  it("decodes from the left and rests on the finished label", () => {
    expect(stripAnsi(at(0, "decode"))).not.toBe("Working");
    expect(stripAnsi(at(1, "decode"))).toStartWith("Work");
    for (const [label, loop] of [
      ["Working", 4],
      ["Compacting", 4],
      ["Auto-compacting", 5],
    ] as const) {
      expect(stripAnsi(at(loop - 0.7, "decode", label))).toBe(label);
      expect(reds(at(loop - 0.1, "decode", label)).at(-1)).toBe(50);
    }
  });

  it("cycles through every animation, twenty seconds each", () => {
    animations.forEach((style, slot) => {
      for (const offset of [0.75, 5, 19.5])
        for (const round of [0, 100])
          expect(at(round + slot * 20 + offset, "cycle")).toBe(
            at(offset, style),
          );
    });
  });

  it("starts from the beginning of any animation in the cycle", () => {
    for (let first = 0; first < 12; first++)
      for (const time of [0, 0.5, 19.5])
        expect(at(time, "cycle", "Working", "accent", first)).toBe(
          at(time, animations[first % 5]!),
        );
  });

  it("finishes whole loops within each animation's turn", () => {
    for (const style of ["shimmer", "pulse", "ink", "rainbow"] as const) {
      const end = reds(at(19.9999, style));
      reds(at(0, style)).forEach((red, index) =>
        expect(Math.abs(red - end[index]!)).toBeLessThanOrEqual(1),
      );
    }
    for (const label of ["Working", "Compacting", "Auto-compacting"])
      expect(at(20, "decode", label)).toBe(at(0, "decode", label));
  });

  it("counts the animations a run has shown", () => {
    expect([0, 19_999, 20_000, 65_000].map(countCycledAnimations)).toEqual([
      1, 1, 2, 4,
    ]);
  });

  it("starts cycling with plain shimmer, without fading in", () => {
    for (const time of [0, 0.1, 0.5])
      expect(at(time, "cycle")).toBe(at(time, "shimmer"));
  });

  it("blends colors instead of jumping between cycled animations", () => {
    for (let slot = 1; slot <= 5; slot++) {
      const before = reds(at(slot * 20 - 0.001, "cycle"));
      const after = reds(at(slot * 20, "cycle"));
      after.forEach((red, index) =>
        expect(Math.abs(red - before[index]!)).toBeLessThanOrEqual(2),
      );
    }
  });
});
