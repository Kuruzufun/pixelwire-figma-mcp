import { parseHex, rgb } from "../lib/color";
import { loadFont, loadFontsOf, type TextLike } from "../lib/fonts";
import { applyAutoLayout, type AutoLayoutArgs } from "../lib/layout";
import { eachNode, round } from "../lib/nodes";
import { describePaints, toFigmaPaints, type PaintArg } from "../lib/paint";
import { handler, type HandlerMap } from "./types";

type Ids = { nodeIds: string[] };
type Snapshot = Record<string, unknown>;

interface PropsArgs extends Ids {
  name?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
  opacity?: number;
  visible?: boolean;
  locked?: boolean;
  cornerRadius?: number;
  cornerRadii?: { topLeft?: number; topRight?: number; bottomRight?: number; bottomLeft?: number };
  clipsContent?: boolean;
  constraints?: { horizontal?: ConstraintType; vertical?: ConstraintType };
  layoutSizingHorizontal?: "FIXED" | "HUG" | "FILL";
  layoutSizingVertical?: "FIXED" | "HUG" | "FILL";
  layoutPositioning?: "AUTO" | "ABSOLUTE";
}

function readProps(node: SceneNode, keys: string[]): Snapshot {
  const out: Snapshot = {};
  const n = node as SceneNode & Record<string, unknown>;
  for (const key of keys) {
    if (key === "cornerRadii" && "topLeftRadius" in node) {
      out.cornerRadii = [node.topLeftRadius, node.topRightRadius, node.bottomRightRadius, node.bottomLeftRadius];
    } else if (key === "constraints" && "constraints" in node) {
      out.constraints = { ...node.constraints };
    } else if (key in node) {
      const v = n[key];
      out[key] = typeof v === "symbol" ? "mixed" : typeof v === "number" ? round(v) : v;
    }
  }
  return out;
}

const need = (node: SceneNode, prop: string) => {
  if (!(prop in node)) throw new Error(`${node.name} (${node.type}) has no ${prop}`);
};

const ALIGN_H = { left: "LEFT", center: "CENTER", right: "RIGHT", justified: "JUSTIFIED" } as const;
const ALIGN_V = { top: "TOP", center: "CENTER", bottom: "BOTTOM" } as const;
const CASE = { original: "ORIGINAL", upper: "UPPER", lower: "LOWER", title: "TITLE" } as const;
const DECORATION = { none: "NONE", underline: "UNDERLINE", strikethrough: "STRIKETHROUGH" } as const;

interface TextArgs extends Ids {
  characters?: string;
  fontFamily?: string;
  fontStyle?: string;
  fontSize?: number;
  color?: string;
  align?: keyof typeof ALIGN_H;
  verticalAlign?: keyof typeof ALIGN_V;
  autoResize?: "none" | "width_and_height" | "height" | "truncate";
  lineHeight?: number | "auto";
  letterSpacing?: number;
  textCase?: keyof typeof CASE;
  decoration?: keyof typeof DECORATION;
}

function textOf(node: SceneNode): TextLike {
  if (node.type === "TEXT") return node;
  if (node.type === "STICKY" || node.type === "SHAPE_WITH_TEXT") return node.text;
  throw new Error(`${node.name} is a ${node.type}, not a text layer`);
}

export const editHandlers: HandlerMap = {
  set_properties: handler<PropsArgs>(async ({ nodeIds, ...p }) => {
    const keys = Object.keys(p).flatMap((k) => (k === "width" || k === "height" ? ["width", "height"] : [k]));
    return eachNode(nodeIds, (node) => {
      const before = readProps(node, keys);
      const n = node as unknown as Record<string, unknown>;

      for (const key of ["name", "visible", "locked", "opacity", "rotation", "x", "y", "clipsContent"] as const) {
        if (p[key] === undefined) continue;
        need(node, key);
        n[key] = p[key];
      }
      if (p.width !== undefined || p.height !== undefined) {
        if (!("resize" in node)) throw new Error(`${node.name} (${node.type}) cannot be resized`);
        const height = node.type === "LINE" ? 0 : (p.height ?? node.height);
        node.resize(p.width ?? node.width, height);
      }
      if (p.cornerRadius !== undefined) {
        need(node, "cornerRadius");
        (node as RectangleNode).cornerRadius = p.cornerRadius;
      }
      if (p.cornerRadii) {
        need(node, "topLeftRadius");
        const c = node as RectangleNode;
        const r = p.cornerRadii;
        if (r.topLeft !== undefined) c.topLeftRadius = r.topLeft;
        if (r.topRight !== undefined) c.topRightRadius = r.topRight;
        if (r.bottomRight !== undefined) c.bottomRightRadius = r.bottomRight;
        if (r.bottomLeft !== undefined) c.bottomLeftRadius = r.bottomLeft;
      }
      if (p.constraints) {
        need(node, "constraints");
        const c = node as FrameNode;
        c.constraints = {
          horizontal: p.constraints.horizontal ?? c.constraints.horizontal,
          vertical: p.constraints.vertical ?? c.constraints.vertical,
        };
      }
      for (const key of ["layoutSizingHorizontal", "layoutSizingVertical", "layoutPositioning"] as const) {
        if (p[key] === undefined) continue;
        need(node, key);
        n[key] = p[key];
      }
      return { before, after: readProps(node, keys) };
    });
  }),

  set_fill: handler<Ids & { target?: "fill" | "stroke"; paints: PaintArg[] }>(async ({ nodeIds, target, paints }) => {
    const prop = target === "stroke" ? "strokes" : "fills";
    const figmaPaints = toFigmaPaints(paints);
    return eachNode(nodeIds, (node) => {
      need(node, prop);
      const n = node as GeometryMixin & SceneNode;
      const before = describePaints(n[prop]);
      n[prop] = figmaPaints;
      return { before, after: describePaints(n[prop]) };
    });
  }),

  set_stroke: handler<
    Ids & { color?: string; weight?: number; align?: "INSIDE" | "OUTSIDE" | "CENTER"; dash?: number[]; cap?: StrokeCap; join?: StrokeJoin }
  >(async ({ nodeIds, ...s }) =>
    eachNode(nodeIds, (node) => {
      need(node, "strokes");
      const n = node as SceneNode & MinimalStrokesMixin & Partial<GeometryMixin>;
      if (s.color) {
        const c = parseHex(s.color);
        n.strokes = [{ type: "SOLID", color: rgb(c), opacity: c.a }];
      }
      if (s.weight !== undefined) n.strokeWeight = s.weight;
      if (s.align) n.strokeAlign = s.align;
      if (s.dash) n.dashPattern = s.dash;
      if (s.join) n.strokeJoin = s.join;
      if (s.cap) {
        need(node, "strokeCap");
        (n as GeometryMixin).strokeCap = s.cap;
      }
      return {
        strokes: describePaints(n.strokes),
        weight: typeof n.strokeWeight === "symbol" ? "mixed" : n.strokeWeight,
        align: n.strokeAlign,
        dash: [...n.dashPattern],
      };
    })
  ),

  set_effects: handler<
    Ids & {
      effects: Array<
        | { type: "drop_shadow" | "inner_shadow"; color: string; x: number; y: number; blur: number; spread: number }
        | { type: "layer_blur" | "background_blur"; radius: number }
      >;
    }
  >(async ({ nodeIds, effects }) => {
    const list: Effect[] = effects.map((e): Effect => {
      if ("radius" in e) {
        return { type: e.type === "layer_blur" ? "LAYER_BLUR" : "BACKGROUND_BLUR", blurType: "NORMAL", radius: e.radius, visible: true };
      }
      const shadow = {
        color: parseHex(e.color),
        offset: { x: e.x, y: e.y },
        radius: e.blur,
        spread: e.spread,
        visible: true,
        blendMode: "NORMAL" as const,
      };
      return e.type === "drop_shadow" ? { type: "DROP_SHADOW", ...shadow } : { type: "INNER_SHADOW", ...shadow };
    });
    return eachNode(nodeIds, (node) => {
      need(node, "effects");
      const n = node as SceneNode & BlendMixin;
      const before = n.effects.length;
      n.effects = list;
      return { before: `${before} effect(s)`, after: `${n.effects.length} effect(s)` };
    });
  }),

  set_auto_layout: handler<Ids & AutoLayoutArgs>(async ({ nodeIds, ...layout }) =>
    eachNode(nodeIds, (node) => ({ applied: applyAutoLayout(node, layout) }))
  ),

  set_text: handler<TextArgs>(async ({ nodeIds, ...t }) =>
    eachNode(nodeIds, async (node) => {
      const text = textOf(node);
      await loadFontsOf(text);

      if (t.characters !== undefined) text.characters = t.characters;
      const len = text.characters.length;

      if (t.fontFamily || t.fontStyle) {
        const current = typeof text.fontName === "symbol" ? null : text.fontName;
        const font = await loadFont({
          family: t.fontFamily ?? current?.family ?? "Inter",
          style: t.fontStyle ?? current?.style ?? "Regular",
        });
        if (len) text.setRangeFontName(0, len, font);
        else text.fontName = font;
      }
      if (len) {
        if (t.fontSize !== undefined) text.setRangeFontSize(0, len, t.fontSize);
        if (t.color) {
          const c = parseHex(t.color);
          text.setRangeFills(0, len, [{ type: "SOLID", color: rgb(c), opacity: c.a }]);
        }
        if (t.lineHeight !== undefined) {
          text.setRangeLineHeight(0, len, t.lineHeight === "auto" ? { unit: "AUTO" } : { unit: "PIXELS", value: t.lineHeight });
        }
        if (t.letterSpacing !== undefined) text.setRangeLetterSpacing(0, len, { unit: "PIXELS", value: t.letterSpacing });
        if (t.textCase) text.setRangeTextCase(0, len, CASE[t.textCase]);
        if (t.decoration) text.setRangeTextDecoration(0, len, DECORATION[t.decoration]);
      }

      if (t.align || t.verticalAlign || t.autoResize) {
        if (node.type !== "TEXT") throw new Error("align, verticalAlign and autoResize only apply to TEXT layers");
        if (t.align) node.textAlignHorizontal = ALIGN_H[t.align];
        if (t.verticalAlign) node.textAlignVertical = ALIGN_V[t.verticalAlign];
        if (t.autoResize) node.textAutoResize = t.autoResize.toUpperCase() as TextNode["textAutoResize"];
      }

      const font = text.fontName;
      return {
        characters: text.characters.length > 200 ? `${text.characters.slice(0, 200)}…` : text.characters,
        font: typeof font === "symbol" ? "mixed" : `${font.family} ${font.style}`,
        fontSize: typeof text.fontSize === "symbol" ? "mixed" : text.fontSize,
        width: round(node.width),
        height: round(node.height),
      };
    })
  ),

  apply_style: handler<Ids & { styleId: string; target: "fill" | "stroke" | "text" | "effect" | "grid" }>(
    async ({ nodeIds, styleId, target }) => {
      const style = await figma.getStyleByIdAsync(styleId);
      if (!style) throw new Error(`Style ${styleId} not found (use get_styles for ids)`);
      if (style.type === "TEXT") await loadFont((style as TextStyle).fontName);

      return eachNode(nodeIds, async (node) => {
        switch (target) {
          case "fill":
            need(node, "setFillStyleIdAsync");
            await (node as RectangleNode).setFillStyleIdAsync(styleId);
            break;
          case "stroke":
            need(node, "setStrokeStyleIdAsync");
            await (node as RectangleNode).setStrokeStyleIdAsync(styleId);
            break;
          case "effect":
            need(node, "setEffectStyleIdAsync");
            await (node as RectangleNode).setEffectStyleIdAsync(styleId);
            break;
          case "grid":
            need(node, "setGridStyleIdAsync");
            await (node as FrameNode).setGridStyleIdAsync(styleId);
            break;
          case "text":
            if (node.type !== "TEXT") throw new Error(`${node.name} is not a text layer`);
            await loadFontsOf(node);
            await node.setTextStyleIdAsync(styleId);
            break;
        }
        return { style: style.name, target };
      });
    }
  ),
};
