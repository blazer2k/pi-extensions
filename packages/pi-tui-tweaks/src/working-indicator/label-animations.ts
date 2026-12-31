import type { ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import {
  colorToOkhsl,
  mixColors,
  okhslColor,
  styleText,
  type Color,
} from "@earendil-works/pi-tui";
import type { Config } from "../config/definition";

type IndicatorConfig = Config["workingIndicator"];
export type LabelStyle = Exclude<IndicatorConfig["style"], "native">;
type Animation = Exclude<LabelStyle, "cycle">;

type Highlight = keyof Theme["colors"];

type Letter = {
  char: string;
  index: number;
  /** Letters in the whole label. */
  length: number;
  /** Seconds on the task or compaction clock. */
  time: number;
  colors: Theme["colors"];
  highlight: Highlight;
};
type Painted = { char: string; color: Color };

// Every loop divides this evenly, so cycling never cuts an animation short.
const CYCLE_SECONDS = 20;
const CYCLE_FADE_SECONDS = 0.6;
const PULSE_LOOP = CYCLE_SECONDS / 8;
const INK_LOOP = CYCLE_SECONDS / 7;
const RAINBOW_LOOP = CYCLE_SECONDS / 4;
/** Degrees of hue between letters; small, so a label shows few colors at once. */
const RAINBOW_HUE_STEP = 8;
const SCRAMBLE = "abcdefghkmnopqrstuvxyz#%&$";

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const mix = (from: Color, to: Color, amount: number) =>
  mixColors(from, to, amount, "srgb");

const animations: Record<Animation, (letter: Letter) => Painted> = {
  /** A light sweeps across the label. */
  shimmer({ char, index, length, time, colors, highlight }) {
    const pad = 10;
    const position = ((time % 2) / 2) * (length + pad * 2);
    const half = 5;
    const distance = Math.abs(index + pad - position);
    const intensity =
      distance <= half ? 0.5 * (1 + Math.cos((Math.PI * distance) / half)) : 0;
    return {
      char,
      color: mix(colors.muted, colors[highlight], intensity * 0.9),
    };
  },
  /** Every hue rolls through the letters, as bright as the accent color. */
  rainbow({ char, index, time, colors }) {
    const { l } = colorToOkhsl(colors.accent);
    return {
      char,
      color: okhslColor(
        index * RAINBOW_HUE_STEP - (time / RAINBOW_LOOP) * 360,
        0.65,
        l,
      ),
    };
  },
  /** The whole label breathes. */
  pulse({ char, time, colors, highlight }) {
    const amount = 0.5 - 0.5 * Math.cos((time * 2 * Math.PI) / PULSE_LOOP);
    return { char, color: mix(colors.dim, colors[highlight], amount) };
  },
  /** Color fills the label from the left, then drains the same way. */
  ink({ char, index, length, time, colors, highlight }) {
    const phase = ((time % INK_LOOP) / INK_LOOP) * 2;
    const front = (phase % 1) * (length + 4) - 2;
    const filled = clamp((front - index) / 2 + 0.5);
    return {
      char,
      color: mix(
        colors.dim,
        colors[highlight],
        phase < 1 ? filled : 1 - filled,
      ),
    };
  },
  /** Scrambled letters settle into the label, which then rests. */
  decode({ char, index, length, time, colors, highlight }) {
    const step = Math.floor((time % (length > 10 ? 5 : 4)) * 10);
    const settled = step - (index * 2 + 4);
    if (settled < 0) {
      const noise = Math.sin(step * 127.1 + index * 311.7) * 43758.5453;
      const pick = Math.floor((noise - Math.floor(noise)) * SCRAMBLE.length);
      return { char: SCRAMBLE[pick]!, color: colors.dim };
    }
    return {
      char,
      color: mix(colors.muted, colors[highlight], clamp(1 - settled / 10)),
    };
  },
};

const CYCLE: readonly Animation[] = [
  "shimmer",
  "decode",
  "pulse",
  "ink",
  "rainbow",
];

const animationAt = (position: number) =>
  animations[CYCLE[position % CYCLE.length]!];

/** How many animations a run of this length has shown while cycling. */
export function countCycledAnimations(elapsedMs: number): number {
  return Math.floor(Math.max(0, elapsedMs) / 1000 / CYCLE_SECONDS) + 1;
}

/**
 * Plays each animation in turn from its beginning, starting at `first` and
 * blending the colors as they change over.
 */
function cycle(letter: Letter, first: number): Painted {
  const slot = Math.floor(letter.time / CYCLE_SECONDS);
  const elapsed = letter.time % CYCLE_SECONDS;
  const current = animationAt(first + slot)({ ...letter, time: elapsed });
  if (slot === 0 || elapsed >= CYCLE_FADE_SECONDS) return current;

  // Hold the previous animation's last frame; its loop would start over here.
  const previous = animationAt(first + slot - 1)({
    ...letter,
    time: CYCLE_SECONDS - 0.001,
  });
  return {
    char: current.char,
    color: mix(previous.color, current.color, elapsed / CYCLE_FADE_SECONDS),
  };
}

/**
 * The theme color to highlight with. The lowest thinking levels use grays that
 * can match the resting label, which would hide the animation.
 */
export function getHighlight(
  color: IndicatorConfig["color"],
  getThinkingLevel: () => ReturnType<ExtensionAPI["getThinkingLevel"]>,
): Highlight {
  if (color !== "thinking") return color;
  switch (getThinkingLevel()) {
    case "low":
      return "thinkingLow";
    case "medium":
      return "thinkingMedium";
    case "high":
      return "thinkingHigh";
    case "xhigh":
      return "thinkingXhigh";
    case "max":
      return "thinkingMax";
    default:
      return "accent";
  }
}

/** Never changes the label's width. Static, dim text without truecolor. */
export function animateLabel(
  label: string,
  theme: Theme,
  style: LabelStyle,
  highlight: Highlight,
  elapsedMs: number,
  /** Position in the cycle to start from; other styles ignore it. */
  firstInCycle = 0,
): string {
  if (theme.getColorMode() !== "truecolor") return theme.fg("dim", label);

  const { colors } = theme;
  const time = Math.max(0, elapsedMs) / 1000;
  const paint =
    style === "cycle"
      ? (letter: Letter) => cycle(letter, firstInCycle)
      : animations[style];
  const letters = [...label];
  return letters
    .map((letter, index) => {
      const { char, color } = paint({
        char: letter,
        index,
        length: letters.length,
        time,
        colors,
        highlight,
      });
      return styleText(char, { fg: color }, "truecolor");
    })
    .join("");
}
