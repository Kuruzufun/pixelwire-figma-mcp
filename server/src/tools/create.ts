import { z } from "zod";
import { fetchPublic, readWorkspaceFile } from "../workspace";
import { autoLayoutFields, defineTool, hexColor, json, nodeId, nodeIds, paints, placement } from "./define";

const MAX_SVG_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

async function loadImage(source: string): Promise<Buffer> {
  const dataUri = /^data:image\/[a-z0-9.+-]+;base64,(.+)$/i.exec(source);
  if (dataUri) return Buffer.from(dataUri[1], "base64");
  if (/^https?:\/\//i.test(source)) return fetchPublic(source, MAX_IMAGE_BYTES);
  return readWorkspaceFile(source, MAX_IMAGE_BYTES);
}

const { direction: _direction, ...layoutRest } = autoLayoutFields;
const autoLayout = z
  .object({ direction: z.enum(["horizontal", "vertical"]), ...layoutRest })
  .optional()
  .describe("Make the new frame an auto-layout frame");

export const createTools = [
  defineTool({
    name: "create_page",
    description: "Add a page to the document. Returns its id, which works as parentId for create_* tools.",
    input: {
      name: z.string().min(1),
      switchTo: z.boolean().optional().describe("Make it the current page (default false)"),
    },
  }),

  defineTool({
    name: "create_frame",
    description: "Create a frame (optionally auto layout). Returns the new node.",
    input: {
      ...placement,
      width: z.number().positive(),
      height: z.number().positive(),
      fills: paints.optional().describe("Default: white"),
      cornerRadius: z.number().min(0).optional(),
      clipsContent: z.boolean().optional(),
      autoLayout,
    },
  }),

  defineTool({
    name: "create_shape",
    description: "Create a rectangle, ellipse, line, polygon or star.",
    input: {
      ...placement,
      kind: z.enum(["rectangle", "ellipse", "line", "polygon", "star"]),
      width: z.number().positive(),
      height: z.number().min(0).describe("Ignored for lines"),
      fills: paints.optional(),
      stroke: z.object({ color: hexColor, weight: z.number().min(0).default(1) }).optional(),
      cornerRadius: z.number().min(0).optional(),
      pointCount: z.number().int().min(3).max(60).optional().describe("Polygon / star points"),
    },
  }),

  defineTool({
    name: "create_text",
    description:
      "Create a text layer. Defaults: Inter Regular 16px. Give width to get a fixed-width box that wraps.",
    input: {
      ...placement,
      characters: z.string(),
      fontFamily: z.string().optional(),
      fontStyle: z.string().optional(),
      fontSize: z.number().positive().optional(),
      color: hexColor.optional(),
      width: z.number().positive().optional(),
      align: z.enum(["left", "center", "right", "justified"]).optional(),
    },
  }),

  defineTool({
    name: "create_svg",
    description:
      "Import SVG as editable vector layers. Pass svg markup, or path to an .svg file inside the workspace.",
    input: {
      ...placement,
      svg: z.string().optional(),
      path: z.string().optional(),
    },
    run: async ({ svg, path, ...rest }, ctx) => {
      if (!svg === !path) throw new Error("create_svg: pass exactly one of svg or path");
      const markup = svg ?? (await readWorkspaceFile(path as string, MAX_SVG_BYTES)).toString("utf8");
      if (Buffer.byteLength(markup) > MAX_SVG_BYTES) throw new Error("create_svg: SVG is larger than 2 MiB");
      if (!/<svg[\s>]/i.test(markup)) throw new Error("create_svg: input does not contain an <svg> element");
      return json(await ctx.plugin("create_svg", { ...rest, svg: markup }));
    },
  }),

  defineTool({
    name: "create_image",
    description:
      "Create a rectangle filled with an image. source is a workspace file path, a public http(s) URL or a data: URI. Size defaults to the image's own size.",
    input: {
      ...placement,
      source: z.string().min(1),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      scaleMode: z.enum(["FILL", "FIT", "CROP", "TILE"]).optional(),
    },
    run: async ({ source, ...rest }, ctx) => {
      const bytes = await loadImage(source);
      return json(await ctx.plugin("create_image", { ...rest, imageBase64: bytes.toString("base64") }));
    },
  }),

  defineTool({
    name: "create_component",
    description:
      "Turn frames/groups into main components in place. The old ids stop existing; new ids are returned.",
    input: { nodeIds },
  }),

  defineTool({
    name: "combine_variants",
    description:
      "Combine 2+ components into a component set. Name components like 'State=Hover, Size=Large' first to get proper variant properties. Variants are laid out in a row or column.",
    input: {
      nodeIds: z.array(nodeId).min(2),
      name: z.string().optional(),
      layout: z.enum(["row", "column"]).optional(),
      gap: z.number().min(0).optional().describe("Default 40"),
    },
  }),
];
