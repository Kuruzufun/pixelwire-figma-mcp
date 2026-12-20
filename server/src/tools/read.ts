import path from "node:path";
import { z } from "zod";
import { writeWorkspaceFile } from "../workspace";
import { defineTool, depth, includeHidden, json, nodeId, nodeIds, type ToolOutput } from "./define";

const RO = { readOnlyHint: true } as const;

const exportFormat = z.enum(["PNG", "JPG", "SVG", "PDF"]);
const exportScale = z.number().min(0.1).max(4).optional().describe("Raster scale (default 1)");

interface ExportedImage {
  nodeId: string;
  name: string;
  format: z.infer<typeof exportFormat>;
  width: number;
  height: number;
  base64: string;
}

const MIME = { PNG: "image/png", JPG: "image/jpeg", SVG: "image/svg+xml", PDF: "application/pdf" };

export const readTools = [
  defineTool({
    name: "list_files",
    description:
      "List the Figma/FigJam files that currently have the Pixelwire plugin running: fileKey, name, editor, page and selection size.",
    input: {},
    annotations: RO,
    run: async (_args, ctx) => json(await ctx.files()),
  }),

  defineTool({
    name: "get_metadata",
    description: "File name, editor type, pages (id + name), current page and current selection ids.",
    input: {},
    annotations: RO,
  }),

  defineTool({
    name: "get_document",
    description:
      "Layer tree of the current page (or pageId). Compact JSON: geometry, fills, strokes, effects, auto layout, text. Use a small depth first, then get_node to drill in.",
    input: {
      pageId: nodeId.optional().describe("Another page to read. Default: current page"),
      depth: depth(3),
      includeHidden,
    },
    annotations: RO,
  }),

  defineTool({
    name: "get_selection",
    description: "Layer tree of whatever the user has selected in Figma right now.",
    input: { depth: depth(3), includeHidden },
    annotations: RO,
  }),

  defineTool({
    name: "get_node",
    description: "Layer tree of specific nodes by id.",
    input: { nodeIds, depth: depth(3), includeHidden },
    annotations: RO,
  }),

  defineTool({
    name: "find_nodes",
    description:
      "Search layers by name, type and/or text content. Returns id, name, type, parent and bounds for each match. Searches the current page unless withinId or allPages is given.",
    input: {
      name: z.string().optional().describe("Case-insensitive substring of the layer name"),
      types: z
        .array(z.string())
        .optional()
        .describe("Node types such as FRAME, TEXT, COMPONENT, INSTANCE, RECTANGLE"),
      text: z.string().optional().describe("Case-insensitive substring of a TEXT layer's content"),
      withinId: nodeId.optional().describe("Only search inside this node"),
      allPages: z.boolean().optional().describe("Search every page (slower)"),
      limit: z.number().int().min(1).max(1000).optional().describe("Max results (default 100)"),
    },
    annotations: RO,
  }),

  defineTool({
    name: "get_styles",
    description: "Local paint, text, effect and grid styles with their ids (use ids with apply_style).",
    input: {},
    annotations: RO,
  }),

  defineTool({
    name: "get_variables",
    description: "Local variable collections, modes and values (design tokens). Aliases are resolved to names.",
    input: {
      collection: z.string().optional().describe("Only the collection with this name"),
    },
    annotations: RO,
  }),

  defineTool({
    name: "get_screenshot",
    description:
      "Render nodes (or the selection) and return the images so you can see them. PNG/JPG come back as images, SVG as markup. For files on disk use save_screenshots.",
    input: {
      nodeIds: nodeIds.optional().describe("Nodes to render. Default: current selection"),
      format: z.enum(["PNG", "JPG", "SVG"]).optional().describe("Default PNG"),
      scale: exportScale,
    },
    annotations: RO,
    run: async (args, ctx) => {
      const { images } = (await ctx.plugin("get_screenshot", args)) as { images: ExportedImage[] };
      const content: ToolOutput["content"] = [];
      for (const img of images) {
        content.push({
          type: "text",
          text: `${img.name} (${img.nodeId}) ${Math.round(img.width)}×${Math.round(img.height)}`,
        });
        if (img.format === "SVG") {
          content.push({ type: "text", text: Buffer.from(img.base64, "base64").toString("utf8") });
        } else {
          content.push({ type: "image", data: img.base64, mimeType: MIME[img.format] });
        }
      }
      return { content };
    },
  }),

  defineTool({
    name: "save_screenshots",
    description:
      "Render nodes and write them to files inside the current workspace. Each item names a node and an output path (relative to the workspace).",
    input: {
      items: z
        .array(z.object({ nodeId, path: z.string().min(1) }))
        .min(1)
        .max(100),
      format: exportFormat.optional().describe("Default: from the file extension, else PNG"),
      scale: exportScale,
    },
    run: async ({ items, format, scale }, ctx) => {
      const results = [];
      for (const item of items) {
        const ext = path.extname(item.path).slice(1).toUpperCase().replace("JPEG", "JPG");
        const fmt = format ?? (exportFormat.safeParse(ext).success ? (ext as ExportedImage["format"]) : "PNG");
        try {
          const { images } = (await ctx.plugin("get_screenshot", {
            nodeIds: [item.nodeId],
            format: fmt,
            scale,
          })) as { images: ExportedImage[] };
          const data = Buffer.from(images[0].base64, "base64");
          const file = await writeWorkspaceFile(item.path, data);
          results.push({ nodeId: item.nodeId, ok: true, file, bytes: data.length, format: fmt });
        } catch (err) {
          results.push({ nodeId: item.nodeId, ok: false, error: (err as Error).message });
        }
      }
      return json({ saved: results.filter((r) => r.ok).length, results });
    },
  }),
];
