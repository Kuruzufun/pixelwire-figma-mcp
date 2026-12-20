import { toHex } from "./color";
import { round } from "./nodes";
import { describePaints } from "./paint";

/**
 * Compact layer snapshots for LLM consumption. Defaults are omitted, colors are
 * hex, and anything deeper than `depth` is summarised as `childCount`.
 */
export interface SnapshotOptions {
  depth: number;
  includeHidden: boolean;
  /** Remaining node budget, shared across the whole call. */
  budget: { left: number; truncated: boolean };
}

type Out = Record<string, unknown>;
const MIXED = "mixed";
const val = <T>(v: T | PluginAPI["mixed"]) => (typeof v === "symbol" ? MIXED : v);

export const newBudget = (max = 3000) => ({ left: max, truncated: false });

export async function snapshot(node: SceneNode | PageNode, opts: SnapshotOptions, level = 0): Promise<Out> {
  opts.budget.left--;
  const out: Out = { id: node.id, name: node.name, type: node.type };

  if (node.type !== "PAGE") {
    describeGeometry(node, out);
    describeLook(node, out);
    describeLayout(node, out);
    if (node.type === "TEXT") out.text = describeText(node);
    if (node.type === "STICKY" || node.type === "SHAPE_WITH_TEXT") out.text = { chars: node.text.characters };
    await describeComponent(node, out);
  }

  if ("children" in node && node.children.length) {
    const kids = opts.includeHidden ? node.children : node.children.filter((c) => c.visible);
    if (level >= opts.depth || opts.budget.left <= 0) {
      if (opts.budget.left <= 0) opts.budget.truncated = true;
      out.childCount = kids.length;
    } else {
      const children: Out[] = [];
      for (const child of kids) {
        if (opts.budget.left <= 0) {
          opts.budget.truncated = true;
          out.childrenOmitted = kids.length - children.length;
          break;
        }
        children.push(await snapshot(child, opts, level + 1));
      }
      out.children = children;
    }
  }
  return out;
}

function describeGeometry(node: SceneNode, out: Out): void {
  out.x = round(node.x);
  out.y = round(node.y);
  out.w = round(node.width);
  out.h = round(node.height);
  if ("rotation" in node && Math.abs(node.rotation) > 0.01) out.rotation = round(node.rotation);
  if (!node.visible) out.hidden = true;
  if (node.locked) out.locked = true;
}

function describeLook(node: SceneNode, out: Out): void {
  if ("opacity" in node && node.opacity < 1) out.opacity = round(node.opacity);
  if ("blendMode" in node && node.blendMode !== "PASS_THROUGH" && node.blendMode !== "NORMAL") {
    out.blend = node.blendMode;
  }

  if ("fills" in node && node.type !== "TEXT") {
    const fills = describePaints(node.fills);
    if (fills === MIXED || (fills as unknown[]).length) out.fills = fills;
  }
  if ("strokes" in node && node.strokes.length) {
    out.strokes = describePaints(node.strokes);
    out.stroke = {
      weight: "strokeWeight" in node ? val(node.strokeWeight) : undefined,
      align: "strokeAlign" in node ? node.strokeAlign : undefined,
      ...("dashPattern" in node && node.dashPattern.length ? { dash: [...node.dashPattern] } : {}),
    };
  }

  if ("cornerRadius" in node) {
    if (typeof node.cornerRadius === "symbol" && "topLeftRadius" in node) {
      out.radius = [node.topLeftRadius, node.topRightRadius, node.bottomRightRadius, node.bottomLeftRadius];
    } else if (node.cornerRadius) {
      out.radius = node.cornerRadius;
    }
  }

  if ("effects" in node) {
    const effects = node.effects.filter((e) => e.visible).map(describeEffect);
    if (effects.length) out.effects = effects;
  }

  const styles: Out = {};
  if ("fillStyleId" in node && node.fillStyleId) styles.fill = val(node.fillStyleId);
  if ("strokeStyleId" in node && node.strokeStyleId) styles.stroke = node.strokeStyleId;
  if ("effectStyleId" in node && node.effectStyleId) styles.effect = node.effectStyleId;
  if (node.type === "TEXT" && node.textStyleId) styles.text = val(node.textStyleId);
  if (Object.keys(styles).length) out.styles = styles;

  if ("boundVariables" in node && node.boundVariables && Object.keys(node.boundVariables).length) {
    out.variables = Object.keys(node.boundVariables);
  }
}

function describeEffect(e: Effect): unknown {
  if (e.type === "DROP_SHADOW" || e.type === "INNER_SHADOW") {
    return {
      shadow: e.type === "DROP_SHADOW" ? "drop" : "inner",
      color: toHex(e.color),
      x: e.offset.x,
      y: e.offset.y,
      blur: e.radius,
      ...(e.spread ? { spread: e.spread } : {}),
    };
  }
  if (e.type === "LAYER_BLUR" || e.type === "BACKGROUND_BLUR") {
    return { blur: e.type === "LAYER_BLUR" ? "layer" : "background", radius: e.radius };
  }
  return { type: e.type };
}

const ALIGN: Record<string, string> = {
  MIN: "start",
  CENTER: "center",
  MAX: "end",
  SPACE_BETWEEN: "space_between",
  BASELINE: "baseline",
};

function describeLayout(node: SceneNode, out: Out): void {
  if ("layoutMode" in node && node.layoutMode !== "NONE") {
    const f = node as FrameNode;
    out.layout = {
      dir: f.layoutMode.toLowerCase(),
      gap: f.itemSpacing,
      pad: [f.paddingTop, f.paddingRight, f.paddingBottom, f.paddingLeft],
      alignMain: ALIGN[f.primaryAxisAlignItems],
      alignCross: ALIGN[f.counterAxisAlignItems],
      sizeMain: f.primaryAxisSizingMode === "AUTO" ? "hug" : "fixed",
      sizeCross: f.counterAxisSizingMode === "AUTO" ? "hug" : "fixed",
      ...(f.layoutWrap === "WRAP" ? { wrap: true, wrapGap: f.counterAxisSpacing } : {}),
    };
  }
  if ("clipsContent" in node && node.clipsContent) out.clips = true;

  if ("layoutSizingHorizontal" in node) {
    const parent = node.parent;
    const inAutoLayout = !!parent && "layoutMode" in parent && parent.layoutMode !== "NONE";
    if (inAutoLayout) {
      if ("layoutPositioning" in node && node.layoutPositioning === "ABSOLUTE") out.absolute = true;
      const h = node.layoutSizingHorizontal;
      const v = node.layoutSizingVertical;
      if (h !== "FIXED" || v !== "FIXED") out.sizing = { h: h.toLowerCase(), v: v.toLowerCase() };
    }
  }
  if ("constraints" in node && node.parent && node.parent.type !== "PAGE" && !out.sizing) {
    const { horizontal, vertical } = node.constraints;
    if (horizontal !== "MIN" || vertical !== "MIN") out.constraints = { h: horizontal, v: vertical };
  }
}

function describeText(node: TextNode): Out {
  const font = node.fontName;
  const out: Out = {
    chars: node.characters,
    font: typeof font === "symbol" ? MIXED : `${font.family} ${font.style}`,
    size: val(node.fontSize),
  };
  const fills = describePaints(node.fills);
  if (fills === MIXED || (fills as unknown[]).length) out.color = Array.isArray(fills) && fills.length === 1 ? fills[0] : fills;
  if (node.textAlignHorizontal !== "LEFT") out.align = node.textAlignHorizontal.toLowerCase();
  if (node.textAlignVertical !== "TOP") out.valign = node.textAlignVertical.toLowerCase();
  if (node.textAutoResize !== "WIDTH_AND_HEIGHT") out.resize = node.textAutoResize.toLowerCase();

  const lh = node.lineHeight;
  if (typeof lh === "symbol") out.lineHeight = MIXED;
  else if (lh.unit === "PIXELS") out.lineHeight = lh.value;
  else if (lh.unit === "PERCENT") out.lineHeight = `${round(lh.value)}%`;

  const ls = node.letterSpacing;
  if (typeof ls === "symbol") out.letterSpacing = MIXED;
  else if (ls.value) out.letterSpacing = ls.unit === "PIXELS" ? ls.value : `${round(ls.value)}%`;

  const tc = val(node.textCase);
  if (tc !== "ORIGINAL") out.case = typeof tc === "string" ? tc.toLowerCase() : tc;
  const td = val(node.textDecoration);
  if (td !== "NONE") out.decoration = typeof td === "string" ? td.toLowerCase() : td;
  return out;
}

async function describeComponent(node: SceneNode, out: Out): Promise<void> {
  if (node.type === "INSTANCE") {
    const main = await node.getMainComponentAsync();
    if (main) {
      const set = main.parent?.type === "COMPONENT_SET" ? main.parent : null;
      out.component = { id: main.id, name: set ? `${set.name} / ${main.name}` : main.name };
    }
    const props = Object.entries(node.componentProperties);
    if (props.length) out.props = Object.fromEntries(props.map(([k, p]) => [k.split("#")[0], p.value]));
  } else if (node.type === "COMPONENT_SET") {
    out.variantProps = Object.fromEntries(
      Object.entries(node.componentPropertyDefinitions).map(([k, d]) => [k.split("#")[0], d.variantOptions ?? d.type])
    );
  }
}
