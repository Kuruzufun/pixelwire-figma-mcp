import {
  absoluteOf,
  brief,
  eachNode,
  getNodes,
  getParent,
  hasAutoLayout,
  invert,
  multiply,
  pageOf,
  round,
} from "../lib/nodes";
import { handler, type HandlerMap } from "./types";

type Ids = { nodeIds: string[] };

/** Nodes must be on the current page for selection and viewport changes. */
async function bringToPage(nodes: SceneNode[]): Promise<SceneNode[]> {
  const page = pageOf(nodes[0]);
  if (page && page !== figma.currentPage) await figma.setCurrentPageAsync(page);
  return nodes.filter((n) => pageOf(n) === figma.currentPage);
}

export const arrangeHandlers: HandlerMap = {
  duplicate: handler<Ids & { offset?: { x: number; y: number }; count?: number }>(
    async ({ nodeIds, offset, count = 1 }) =>
      eachNode(nodeIds, (node) => {
        const parent = node.parent as (BaseNode & ChildrenMixin) | null;
        if (!parent) throw new Error(`${node.name} has no parent`);
        let index = parent.children.indexOf(node);
        const copies = [];
        for (let i = 1; i <= count; i++) {
          const copy = node.clone();
          parent.insertChild(++index, copy);
          if (offset && !hasAutoLayout(parent)) {
            copy.x = node.x + offset.x * i;
            copy.y = node.y + offset.y * i;
          }
          copies.push(brief(copy));
        }
        return { copies };
      })
  ),

  move_into: handler<Ids & { parentId: string; index?: number; keepPosition?: boolean }>(
    async ({ nodeIds, parentId, index, keepPosition = true }) => {
      const parent = await getParent(parentId);
      return eachNode(nodeIds, (node) => {
        if (node.id === parent.id) throw new Error("A node cannot be moved into itself");
        const absolute = node.absoluteTransform;
        if (index === undefined) parent.appendChild(node);
        else parent.insertChild(Math.min(index, parent.children.length), node);

        if (keepPosition && !hasAutoLayout(parent)) {
          node.relativeTransform = multiply(invert(absoluteOf(parent)), absolute);
        }
        return { parentId: parent.id, x: round(node.x), y: round(node.y) };
      });
    }
  ),

  arrange: handler<
    Ids & {
      layout: "row" | "column" | "grid";
      gap?: number;
      columns?: number;
      align?: "start" | "center" | "end";
      x?: number;
      y?: number;
    }
  >(async (a) => {
    const nodes = await getNodes(a.nodeIds);
    const gap = a.gap ?? 24;
    const columns =
      a.layout === "row" ? nodes.length : a.layout === "column" ? 1 : (a.columns ?? Math.ceil(Math.sqrt(nodes.length)));
    const originX = a.x ?? nodes[0].x;
    const originY = a.y ?? nodes[0].y;

    // Cell size per column and per row, so mixed sizes still line up.
    const colWidth: number[] = [];
    const rowHeight: number[] = [];
    nodes.forEach((n, i) => {
      const c = i % columns;
      const r = Math.floor(i / columns);
      colWidth[c] = Math.max(colWidth[c] ?? 0, n.width);
      rowHeight[r] = Math.max(rowHeight[r] ?? 0, n.height);
    });
    const offset = (sizes: number[], upTo: number) => sizes.slice(0, upTo).reduce((s, v) => s + v + gap, 0);
    const shift = (space: number, size: number) =>
      a.align === "center" ? (space - size) / 2 : a.align === "end" ? space - size : 0;

    const placed = nodes.map((n, i) => {
      const c = i % columns;
      const r = Math.floor(i / columns);
      n.x = round(originX + offset(colWidth, c) + (a.layout === "column" || a.layout === "grid" ? shift(colWidth[c], n.width) : 0));
      n.y = round(originY + offset(rowHeight, r) + (a.layout === "row" || a.layout === "grid" ? shift(rowHeight[r], n.height) : 0));
      return { id: n.id, x: n.x, y: n.y };
    });
    return { layout: a.layout, columns, gap, placed };
  }),

  group: handler<Ids & { name?: string }>(async ({ nodeIds, name }) => {
    const nodes = await getNodes(nodeIds);
    const parent = nodes[0].parent as (BaseNode & ChildrenMixin) | null;
    if (!parent) throw new Error("Nodes need a parent to be grouped");
    if (nodes.some((n) => n.parent !== parent)) throw new Error("All nodes must share the same parent");
    const index = Math.max(...nodes.map((n) => parent.children.indexOf(n)));
    const group = figma.group(nodes, parent, index + 1 - nodes.length);
    if (name) group.name = name;
    return brief(group);
  }),

  ungroup: handler<Ids>(async ({ nodeIds }) =>
    eachNode(nodeIds, (node) => {
      if (node.type !== "GROUP") throw new Error(`${node.name} is a ${node.type}, not a group`);
      const children = figma.ungroup(node);
      return { children: children.map((c) => ({ id: c.id, name: c.name })) };
    })
  ),

  delete_nodes: handler<Ids & { confirm: boolean }>(async ({ nodeIds, confirm }) => {
    if (confirm !== true) throw new Error("delete_nodes needs confirm: true");
    return eachNode(nodeIds, (node) => {
      const info = { name: node.name, type: node.type };
      node.remove();
      return { deleted: info };
    });
  }),

  select: handler<Ids>(async ({ nodeIds }) => {
    const nodes = await bringToPage(await getNodes(nodeIds));
    figma.currentPage.selection = nodes;
    return { page: figma.currentPage.name, selected: nodes.map((n) => n.id), skipped: nodeIds.length - nodes.length };
  }),

  zoom_to: handler<Ids>(async ({ nodeIds }) => {
    const nodes = await bringToPage(await getNodes(nodeIds));
    figma.viewport.scrollAndZoomIntoView(nodes);
    return { page: figma.currentPage.name, zoom: round(figma.viewport.zoom), center: figma.viewport.center };
  }),
};
