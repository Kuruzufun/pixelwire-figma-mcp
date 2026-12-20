import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { FileInfo } from "../../../shared/protocol";
import type { PluginToolName, ToolName } from "../../../shared/tools";

export type ToolOutput = CallToolResult;

export interface ToolContext {
  /** Run a plugin-side tool in the target file. */
  plugin(tool: PluginToolName, args: Record<string, unknown>): Promise<unknown>;
  files(): Promise<FileInfo[]>;
}

export interface ToolDef<S extends z.ZodRawShape = z.ZodRawShape> {
  name: ToolName;
  description: string;
  input: S;
  annotations?: ToolAnnotations;
  /** Omit to forward the validated args to the plugin handler of the same name. */
  run?: (args: z.infer<z.ZodObject<S>>, ctx: ToolContext) => Promise<ToolOutput>;
}

/** Identity helper that keeps each tool's args typed from its own schema. */
export const defineTool = <S extends z.ZodRawShape>(def: ToolDef<S>): ToolDef<S> => def;

export const json = (value: unknown): ToolOutput => ({
  content: [{ type: "text", text: JSON.stringify(value ?? null) }],
});

export const failure = (err: unknown): ToolOutput => ({
  content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
  isError: true,
});

// ── shared schema pieces ─────────────────────────────────────

/** "12:34", or an instance sublayer such as "I12:34;56:78". */
export const nodeId = z
  .string()
  .regex(
    /^(\d+:\d+|I\d+:\d+(;\d+:\d+)+)$/,
    "Node ids look like '12:34' (colon, not hyphen) or 'I12:34;56:78' for instance sublayers"
  );

export const nodeIds = z.array(nodeId).min(1).max(500).describe("Target node ids, e.g. ['12:34']");

export const hexColor = z
  .string()
  .regex(
    /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i,
    "Colors are hex: #RGB, #RGBA, #RRGGBB or #RRGGBBAA"
  );

export const fileKey = z
  .string()
  .optional()
  .describe("Which open file to use. Only needed when several files are connected (see list_files).");

export const depth = (fallback: number) =>
  z
    .number()
    .int()
    .min(0)
    .max(50)
    .optional()
    .describe(`How many child levels to include (default ${fallback}). Deeper levels only report childCount.`);

export const includeHidden = z
  .boolean()
  .optional()
  .describe("Include hidden layers (default false)");

export const placement = {
  parentId: nodeId.optional().describe("Page, frame, group or section to create inside. Default: current page"),
  x: z.number().optional().describe("X relative to the parent. Default: centre of the viewport"),
  y: z.number().optional().describe("Y relative to the parent. Default: centre of the viewport"),
  name: z.string().optional().describe("Layer name"),
};

const gradientStop = z.object({
  color: hexColor,
  position: z.number().min(0).max(1).describe("0 = start, 1 = end"),
});

export const paint = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("solid"),
    color: hexColor,
    opacity: z.number().min(0).max(1).optional(),
  }),
  z.object({
    type: z.literal("gradient"),
    kind: z.enum(["linear", "radial", "angular", "diamond"]).default("linear"),
    angle: z
      .number()
      .optional()
      .describe("CSS-style degrees: 90 = left→right, 180 = top→bottom, 135 = top-left→bottom-right (default 180)"),
    stops: z.array(gradientStop).min(2),
    opacity: z.number().min(0).max(1).optional(),
  }),
]);

export const paints = z
  .array(paint)
  .max(16)
  .describe("Paint layers, bottom first. [] removes all paints.");

export const autoLayoutFields = {
  direction: z.enum(["horizontal", "vertical", "none"]).describe("'none' turns auto layout off"),
  gap: z.number().optional().describe("Space between children"),
  padding: z
    .union([
      z.number(),
      z.object({
        top: z.number().optional(),
        right: z.number().optional(),
        bottom: z.number().optional(),
        left: z.number().optional(),
      }),
    ])
    .optional()
    .describe("One number for all sides, or per side"),
  alignMain: z.enum(["start", "center", "end", "space_between"]).optional(),
  alignCross: z.enum(["start", "center", "end", "baseline"]).optional(),
  sizeMain: z.enum(["fixed", "hug"]).optional().describe("Main-axis sizing of the frame itself"),
  sizeCross: z.enum(["fixed", "hug"]).optional().describe("Cross-axis sizing of the frame itself"),
  wrap: z.boolean().optional().describe("Wrap children onto new lines (horizontal only)"),
  wrapGap: z.number().optional().describe("Gap between wrapped lines"),
};
