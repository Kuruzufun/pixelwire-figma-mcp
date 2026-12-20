import { parseHex, rgb } from "../lib/color";
import { DEFAULT_FONT, loadFont } from "../lib/fonts";
import { applyAutoLayout, type AutoLayoutArgs } from "../lib/layout";
import { brief, getNodes, getParent, isFigJam, place } from "../lib/nodes";
import { toFigmaPaints, type PaintArg } from "../lib/paint";
import { handler, type HandlerMap } from "./types";

interface Placement {
  parentId?: string;
  x?: number;
  y?: number;
  name?: string;
}

const ALIGN_H = { left: "LEFT", center: "CENTER", right: "RIGHT", justified: "JUSTIFIED" } as const;

export const createHandlers: HandlerMap = {
  create_page: handler<{ name: string; switchTo?: boolean }>(async ({ name, switchTo }) => {
    if (isFigJam()) throw new Error("create_page is not available in FigJam");
    const page = figma.createPage();
    page.name = name;
    if (switchTo) await figma.setCurrentPageAsync(page);
    return { id: page.id, name: page.name, current: figma.currentPage === page };
  }),

  create_frame: handler<
    Placement & {
      width: number;
      height: number;
      fills?: PaintArg[];
      cornerRadius?: number;
      clipsContent?: boolean;
      autoLayout?: Omit<AutoLayoutArgs, "direction"> & { direction: "horizontal" | "vertical" };
    }
  >(async (a) => {
    const parent = await getParent(a.parentId);
    const frame = figma.createFrame();
    frame.resize(a.width, a.height);
    if (a.fills) frame.fills = toFigmaPaints(a.fills);
    if (a.cornerRadius !== undefined) frame.cornerRadius = a.cornerRadius;
    if (a.clipsContent !== undefined) frame.clipsContent = a.clipsContent;
    if (a.autoLayout) applyAutoLayout(frame, a.autoLayout);
    place(frame, parent, { ...a, name: a.name ?? "Frame" });
    return brief(frame);
  }),

  create_shape: handler<
    Placement & {
      kind: "rectangle" | "ellipse" | "line" | "polygon" | "star";
      width: number;
      height: number;
      fills?: PaintArg[];
      stroke?: { color: string; weight: number };
      cornerRadius?: number;
      pointCount?: number;
    }
  >(async (a) => {
    const parent = await getParent(a.parentId);
    const shape =
      a.kind === "rectangle"
        ? figma.createRectangle()
        : a.kind === "ellipse"
          ? figma.createEllipse()
          : a.kind === "line"
            ? figma.createLine()
            : a.kind === "polygon"
              ? figma.createPolygon()
              : figma.createStar();

    shape.resize(a.width, a.kind === "line" ? 0 : a.height);
    if ((shape.type === "POLYGON" || shape.type === "STAR") && a.pointCount) shape.pointCount = a.pointCount;
    if (a.fills) shape.fills = toFigmaPaints(a.fills);
    if (a.stroke) {
      const c = parseHex(a.stroke.color);
      shape.strokes = [{ type: "SOLID", color: rgb(c), opacity: c.a }];
      shape.strokeWeight = a.stroke.weight;
    } else if (shape.type === "LINE") {
      shape.strokes = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }];
    }
    if (a.cornerRadius !== undefined && "cornerRadius" in shape) shape.cornerRadius = a.cornerRadius;
    place(shape, parent, a);
    return brief(shape);
  }),

  create_text: handler<
    Placement & {
      characters: string;
      fontFamily?: string;
      fontStyle?: string;
      fontSize?: number;
      color?: string;
      width?: number;
      align?: keyof typeof ALIGN_H;
    }
  >(async (a) => {
    const parent = await getParent(a.parentId);
    const font = await loadFont({
      family: a.fontFamily ?? DEFAULT_FONT.family,
      style: a.fontStyle ?? DEFAULT_FONT.style,
    });
    const text = figma.createText();
    text.fontName = font;
    text.characters = a.characters;
    if (a.fontSize) text.fontSize = a.fontSize;
    if (a.color) {
      const c = parseHex(a.color);
      text.fills = [{ type: "SOLID", color: rgb(c), opacity: c.a }];
    }
    if (a.width) {
      text.textAutoResize = "HEIGHT";
      text.resize(a.width, text.height);
    }
    if (a.align) text.textAlignHorizontal = ALIGN_H[a.align];
    place(text, parent, a);
    return brief(text);
  }),

  create_svg: handler<Placement & { svg: string }>(async (a) => {
    const parent = await getParent(a.parentId);
    const node = figma.createNodeFromSvg(a.svg);
    place(node, parent, { ...a, name: a.name ?? "SVG" });
    return { ...brief(node), childCount: node.children.length };
  }),

  create_image: handler<
    Placement & { imageBase64: string; width?: number; height?: number; scaleMode?: ImagePaint["scaleMode"] }
  >(async (a) => {
    const parent = await getParent(a.parentId);
    const image = figma.createImage(figma.base64Decode(a.imageBase64));
    const size = await image.getSizeAsync();
    const ratio = size.width / size.height;
    const width = a.width ?? (a.height ? a.height * ratio : size.width);
    const height = a.height ?? (a.width ? a.width / ratio : size.height);

    const rect = figma.createRectangle();
    rect.resize(width, height);
    rect.fills = [{ type: "IMAGE", imageHash: image.hash, scaleMode: a.scaleMode ?? "FILL" }];
    place(rect, parent, { ...a, name: a.name ?? "Image" });
    return { ...brief(rect), imageHash: image.hash, sourceSize: size };
  }),

  create_component: handler<{ nodeIds: string[] }>(async ({ nodeIds }) => {
    if (isFigJam()) throw new Error("Components are not available in FigJam");
    const nodes = await getNodes(nodeIds);
    const created = [];
    for (const node of nodes) {
      if (node.type === "COMPONENT" || node.type === "COMPONENT_SET") {
        throw new Error(`${node.name} is already a component`);
      }
      const oldId = node.id;
      const component = figma.createComponentFromNode(node);
      created.push({ oldId, ...brief(component) });
    }
    return { components: created };
  }),

  combine_variants: handler<{ nodeIds: string[]; name?: string; layout?: "row" | "column"; gap?: number }>(
    async (a) => {
      if (isFigJam()) throw new Error("Components are not available in FigJam");
      const nodes = await getNodes(a.nodeIds);
      const components = nodes.map((n) => {
        if (n.type !== "COMPONENT") throw new Error(`${n.name} is a ${n.type}; create_component it first`);
        if (n.parent?.type === "COMPONENT_SET") throw new Error(`${n.name} is already in a component set`);
        return n;
      });
      const parent = components[0].parent;
      if (!parent || !("appendChild" in parent)) throw new Error("Components need a parent");

      const set = figma.combineAsVariants(components, parent as BaseNode & ChildrenMixin);
      if (a.name) set.name = a.name;
      // Figma stacks every variant at 0,0; auto layout spaces them and hugs the set.
      applyAutoLayout(set, {
        direction: a.layout === "column" ? "vertical" : "horizontal",
        gap: a.gap ?? 40,
        padding: 24,
        sizeMain: "hug",
        sizeCross: "hug",
      });
      return {
        ...brief(set),
        variants: set.children.map((c) => ({ id: c.id, name: c.name })),
      };
    }
  ),
};
