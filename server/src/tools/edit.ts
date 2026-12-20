import { z } from "zod";
import { autoLayoutFields, defineTool, hexColor, nodeIds, paints } from "./define";

const constraint = z.enum(["MIN", "MAX", "CENTER", "STRETCH", "SCALE"]);
const sizing = z.enum(["FIXED", "HUG", "FILL"]);

export const editTools = [
  defineTool({
    name: "set_properties",
    description:
      "Change common layer properties on one or more nodes: name, position, size, rotation, opacity, visibility, lock, corner radius, clipping, constraints and auto-layout child sizing. Only the fields you pass change. Returns before/after values per node.",
    input: {
      nodeIds,
      name: z.string().optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      width: z.number().positive().optional(),
      height: z.number().min(0).optional(),
      rotation: z.number().optional().describe("Degrees"),
      opacity: z.number().min(0).max(1).optional(),
      visible: z.boolean().optional(),
      locked: z.boolean().optional(),
      cornerRadius: z.number().min(0).optional(),
      cornerRadii: z
        .object({
          topLeft: z.number().min(0).optional(),
          topRight: z.number().min(0).optional(),
          bottomRight: z.number().min(0).optional(),
          bottomLeft: z.number().min(0).optional(),
        })
        .optional(),
      clipsContent: z.boolean().optional(),
      constraints: z
        .object({ horizontal: constraint.optional(), vertical: constraint.optional() })
        .optional()
        .describe("MIN = left/top, MAX = right/bottom, STRETCH = both sides"),
      layoutSizingHorizontal: sizing.optional().describe("Sizing inside an auto-layout parent"),
      layoutSizingVertical: sizing.optional().describe("Sizing inside an auto-layout parent"),
      layoutPositioning: z
        .enum(["AUTO", "ABSOLUTE"])
        .optional()
        .describe("ABSOLUTE lets a child ignore its auto-layout parent"),
    },
  }),

  defineTool({
    name: "set_fill",
    description:
      "Replace the fill (or stroke) paints of nodes with solid colors and/or gradients. Pass [] to remove them.",
    input: {
      nodeIds,
      target: z.enum(["fill", "stroke"]).optional().describe("Default fill"),
      paints,
    },
  }),

  defineTool({
    name: "set_stroke",
    description:
      "Change stroke geometry: weight, alignment, dashes, caps, joins. Pass color as a shortcut for a single solid stroke paint.",
    input: {
      nodeIds,
      color: hexColor.optional(),
      weight: z.number().min(0).optional(),
      align: z.enum(["INSIDE", "OUTSIDE", "CENTER"]).optional(),
      dash: z.array(z.number().min(0)).optional().describe("Dash pattern, e.g. [4, 4]. [] = solid"),
      cap: z.enum(["NONE", "ROUND", "SQUARE", "ARROW_LINES", "ARROW_EQUILATERAL"]).optional(),
      join: z.enum(["MITER", "BEVEL", "ROUND"]).optional(),
    },
  }),

  defineTool({
    name: "set_effects",
    description: "Replace the effects of nodes: drop/inner shadows and layer/background blurs. [] clears.",
    input: {
      nodeIds,
      effects: z
        .array(
          z.discriminatedUnion("type", [
            z.object({
              type: z.enum(["drop_shadow", "inner_shadow"]),
              color: hexColor.describe("Include alpha, e.g. #00000040"),
              x: z.number().default(0),
              y: z.number().default(4),
              blur: z.number().min(0).default(8),
              spread: z.number().default(0),
            }),
            z.object({
              type: z.enum(["layer_blur", "background_blur"]),
              radius: z.number().min(0),
            }),
          ])
        )
        .max(16),
    },
  }),

  defineTool({
    name: "set_auto_layout",
    description:
      "Turn auto layout on/off and set direction, gap, padding, alignment, sizing and wrapping on frames.",
    input: { nodeIds, ...autoLayoutFields },
  }),

  defineTool({
    name: "set_text",
    description:
      "Edit text layers (and FigJam sticky/shape labels): content, font, size, color, alignment, auto-resize, line height, letter spacing. Fonts are loaded automatically.",
    input: {
      nodeIds,
      characters: z.string().optional().describe("New text content"),
      fontFamily: z.string().optional(),
      fontStyle: z.string().optional().describe("e.g. Regular, Medium, Bold"),
      fontSize: z.number().positive().optional(),
      color: hexColor.optional(),
      align: z.enum(["left", "center", "right", "justified"]).optional(),
      verticalAlign: z.enum(["top", "center", "bottom"]).optional(),
      autoResize: z.enum(["none", "width_and_height", "height", "truncate"]).optional(),
      lineHeight: z.union([z.number().positive(), z.literal("auto")]).optional().describe("Pixels or 'auto'"),
      letterSpacing: z.number().optional().describe("Pixels"),
      textCase: z.enum(["original", "upper", "lower", "title"]).optional(),
      decoration: z.enum(["none", "underline", "strikethrough"]).optional(),
    },
  }),

  defineTool({
    name: "apply_style",
    description: "Link a local style (id from get_styles) to nodes.",
    input: {
      nodeIds,
      styleId: z.string().min(1),
      target: z.enum(["fill", "stroke", "text", "effect", "grid"]).describe("Which property the style drives"),
    },
  }),
];
