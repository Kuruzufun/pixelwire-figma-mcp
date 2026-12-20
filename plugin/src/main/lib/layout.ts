export interface AutoLayoutArgs {
  direction: "horizontal" | "vertical" | "none";
  gap?: number;
  padding?: number | { top?: number; right?: number; bottom?: number; left?: number };
  alignMain?: "start" | "center" | "end" | "space_between";
  alignCross?: "start" | "center" | "end" | "baseline";
  sizeMain?: "fixed" | "hug";
  sizeCross?: "fixed" | "hug";
  wrap?: boolean;
  wrapGap?: number;
}

const MAIN = { start: "MIN", center: "CENTER", end: "MAX", space_between: "SPACE_BETWEEN" } as const;
const CROSS = { start: "MIN", center: "CENTER", end: "MAX", baseline: "BASELINE" } as const;
const SIZE = { fixed: "FIXED", hug: "AUTO" } as const;

type LayoutTarget = FrameNode | ComponentNode | ComponentSetNode | InstanceNode;

export function isLayoutTarget(node: SceneNode): node is LayoutTarget {
  return "layoutMode" in node;
}

export function applyAutoLayout(node: SceneNode, a: AutoLayoutArgs) {
  if (!isLayoutTarget(node)) {
    throw new Error(`${node.name} is a ${node.type}; auto layout needs a frame, component or instance`);
  }
  node.layoutMode = a.direction === "none" ? "NONE" : a.direction === "horizontal" ? "HORIZONTAL" : "VERTICAL";
  if (node.layoutMode === "NONE") return { layoutMode: "NONE" };

  if (a.gap !== undefined) node.itemSpacing = a.gap;
  if (a.padding !== undefined) {
    const p = typeof a.padding === "number" ? { top: a.padding, right: a.padding, bottom: a.padding, left: a.padding } : a.padding;
    if (p.top !== undefined) node.paddingTop = p.top;
    if (p.right !== undefined) node.paddingRight = p.right;
    if (p.bottom !== undefined) node.paddingBottom = p.bottom;
    if (p.left !== undefined) node.paddingLeft = p.left;
  }
  if (a.alignMain) node.primaryAxisAlignItems = MAIN[a.alignMain];
  if (a.alignCross) node.counterAxisAlignItems = CROSS[a.alignCross];
  if (a.sizeMain) node.primaryAxisSizingMode = SIZE[a.sizeMain];
  if (a.sizeCross) node.counterAxisSizingMode = SIZE[a.sizeCross];
  if (a.wrap !== undefined) {
    if (a.wrap && node.layoutMode !== "HORIZONTAL") throw new Error("wrap only works with horizontal auto layout");
    node.layoutWrap = a.wrap ? "WRAP" : "NO_WRAP";
  }
  if (a.wrapGap !== undefined) node.counterAxisSpacing = a.wrapGap;

  return {
    layoutMode: node.layoutMode,
    gap: node.itemSpacing,
    padding: [node.paddingTop, node.paddingRight, node.paddingBottom, node.paddingLeft],
    alignMain: node.primaryAxisAlignItems,
    alignCross: node.counterAxisAlignItems,
    sizeMain: node.primaryAxisSizingMode,
    sizeCross: node.counterAxisSizingMode,
    wrap: node.layoutWrap,
    width: node.width,
    height: node.height,
  };
}
