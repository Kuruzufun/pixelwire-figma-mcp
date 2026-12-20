import { z } from "zod";
import { defineTool, nodeId, nodeIds } from "./define";

export const arrangeTools = [
  defineTool({
    name: "duplicate",
    description: "Duplicate nodes next to the originals. offset moves each copy; count makes several copies, each offset further.",
    input: {
      nodeIds,
      offset: z.object({ x: z.number(), y: z.number() }).optional(),
      count: z.number().int().min(1).max(100).optional(),
    },
  }),

  defineTool({
    name: "move_into",
    description: "Move nodes into another parent (frame, group, section or page). Keeps their on-canvas position by default.",
    input: {
      nodeIds,
      parentId: nodeId,
      index: z.number().int().min(0).optional().describe("Child index. Default: on top"),
      keepPosition: z.boolean().optional().describe("Default true"),
    },
  }),

  defineTool({
    name: "arrange",
    description:
      "Lay out nodes in order as a row, column or grid with a fixed gap. Starts at the first node's position unless x/y is given.",
    input: {
      nodeIds,
      layout: z.enum(["row", "column", "grid"]),
      gap: z.number().optional().describe("Default 24"),
      columns: z.number().int().min(1).optional().describe("Grid columns (default ceil(sqrt(n)))"),
      align: z.enum(["start", "center", "end"]).optional().describe("Cross-axis alignment"),
      x: z.number().optional(),
      y: z.number().optional(),
    },
  }),

  defineTool({
    name: "group",
    description: "Group nodes that share a parent.",
    input: { nodeIds, name: z.string().optional() },
  }),

  defineTool({
    name: "ungroup",
    description: "Ungroup groups (children move up to the group's parent).",
    input: { nodeIds },
  }),

  defineTool({
    name: "delete_nodes",
    description: "Delete nodes. Requires confirm: true.",
    input: { nodeIds, confirm: z.literal(true) },
    annotations: { destructiveHint: true },
  }),
];

export const viewTools = [
  defineTool({
    name: "select",
    description: "Select nodes in Figma (switches page if needed).",
    input: { nodeIds },
  }),

  defineTool({
    name: "zoom_to",
    description: "Scroll and zoom the viewport to fit nodes.",
    input: { nodeIds },
  }),
];

export const scriptTools = [
  defineTool({
    name: "run_script",
    description:
      "Run Figma Plugin API JavaScript inside the file. The code is the body of an async function with `figma` in scope; `return` a JSON-serializable value. Code that calls .remove() needs allowRemove: true. Prefer the dedicated tools when one fits.",
    input: {
      code: z.string().min(1),
      allowRemove: z.boolean().optional(),
    },
    annotations: { destructiveHint: true },
  }),
];
