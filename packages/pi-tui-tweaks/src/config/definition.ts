import { Type, type Static } from "typebox";
import { Create, Repair } from "typebox/value";

// Literal unions prevent Repair from coercing strings or numbers to booleans.
const flag = (defaultValue: boolean) =>
  Type.Union([Type.Literal(true), Type.Literal(false)], {
    default: defaultValue,
  });

const ConfigSchema = Type.Object(
  {
    header: Type.Object(
      {
        style: Type.Union(
          [
            Type.Literal("native"),
            Type.Literal("compact"),
            Type.Literal("large"),
            Type.Literal("off"),
          ],
          { default: "compact" },
        ),
        align: Type.Union([Type.Literal("left"), Type.Literal("center")], {
          default: "left",
        }),
      },
      { additionalProperties: false },
    ),
    workingIndicator: Type.Object(
      {
        position: Type.Union([Type.Literal("above"), Type.Literal("border")], {
          default: "above",
        }),
        style: Type.Union(
          [
            Type.Literal("native"),
            Type.Literal("shimmer"),
            Type.Literal("rainbow"),
            Type.Literal("pulse"),
            Type.Literal("ink"),
            Type.Literal("decode"),
            Type.Literal("cycle"),
          ],
          { default: "cycle" },
        ),
        color: Type.Union(
          [
            Type.Literal("accent"),
            Type.Literal("thinking"),
            Type.Literal("text"),
          ],
          { default: "accent" },
        ),
        showInterruptHint: flag(true),
        showDuration: flag(true),
      },
      { additionalProperties: false },
    ),
    thinking: Type.Object(
      { showLabel: flag(true) },
      { additionalProperties: false },
    ),
    tools: Type.Object(
      {
        enabled: flag(true),
        enhanceCustomTools: flag(true),
        capitalizeNames: flag(true),
        capitalizeMetadata: flag(true),
        treeCorner: Type.Union(
          [Type.Literal("rounded"), Type.Literal("square")],
          {
            default: "rounded",
          },
        ),
        indicator: Type.Object(
          {
            style: Type.Union(
              [
                Type.Literal("dot"),
                Type.Literal("circle"),
                Type.Literal("diamond"),
              ],
              { default: "circle" },
            ),
            color: Type.Union(
              [
                Type.Literal("success"),
                Type.Literal("text"),
                Type.Literal("toolTitle"),
              ],
              { default: "success" },
            ),
          },
          { additionalProperties: false },
        ),
        expandedOutputLimit: Type.Union(
          [Type.Literal(-1), Type.Integer({ minimum: 1 })],
          { default: 20 },
        ),
        collapsedOutputDisplay: Type.Union(
          [Type.Literal("preview"), Type.Literal("summary")],
          { default: "preview" },
        ),
        showReadOutput: flag(true),
        showExpansionHint: flag(true),
      },
      { additionalProperties: false },
    ),
    editor: Type.Object(
      {
        style: Type.Union(
          [
            Type.Literal("native"),
            Type.Literal("compact"),
            Type.Literal("rounded"),
          ],
          { default: "rounded" },
        ),
        color: Type.Union(
          [
            Type.Literal("thinking"),
            Type.Literal("dim"),
            Type.Literal("muted"),
          ],
          { default: "dim" },
        ),
        showProvider: flag(true),
        showThinkingLevel: flag(true),
        showTokens: flag(true),
        showCacheTokens: flag(false),
        showCacheHitRate: flag(false),
        showCost: flag(true),
        showBranch: flag(true),
      },
      { additionalProperties: false },
    ),
  },
  { additionalProperties: false },
);

export type Config = Static<typeof ConfigSchema>;

export function getDefaultConfig(): Config {
  return Create(ConfigSchema);
}

/** Carries over settings saved before `position` and `color` existed. */
function upgradeWorkingIndicator(saved: object): void {
  const indicator = (saved as { workingIndicator?: unknown }).workingIndicator;
  if (typeof indicator !== "object" || indicator === null) return;

  const settings = indicator as Record<string, unknown>;
  // The native style was always drawn in the border.
  if (settings.style === "native" && !("position" in settings))
    settings.position = "border";
  if ("shimmerColor" in settings && !("color" in settings))
    settings.color = settings.shimmerColor;
}

export function validateConfig(raw: unknown): Config {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return getDefaultConfig();
  const saved = structuredClone(raw);
  upgradeWorkingIndicator(saved);
  return Repair(ConfigSchema, saved);
}
