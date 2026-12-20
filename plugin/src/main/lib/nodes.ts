export const isFigJam = () => figma.editorType === "figjam";

export const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

export async function getNode(id: string): Promise<SceneNode> {
  const node = await figma.getNodeByIdAsync(id);
  if (!node) throw new Error(`Node ${id} not found`);
  if (node.type === "DOCUMENT" || node.type === "PAGE") {
    throw new Error(`Node ${id} is a ${node.type.toLowerCase()}, not a layer`);
  }
  return node as SceneNode;
}

export const getNodes = (ids: string[]) => Promise.all(ids.map(getNode));

export type Parent = BaseNode & ChildrenMixin;

/** Resolve a parentId to something that can hold children (default: current page). */
export async function getParent(id: string | undefined): Promise<Parent> {
  if (!id) return figma.currentPage;
  const node = await figma.getNodeByIdAsync(id);
  if (!node) throw new Error(`Parent ${id} not found`);
  if (!("appendChild" in node)) throw new Error(`${node.name} (${node.type}) cannot contain layers`);
  return node as Parent;
}

export function pageOf(node: BaseNode): PageNode | null {
  let current: BaseNode | null = node;
  while (current && current.type !== "PAGE") current = current.parent;
  return current as PageNode | null;
}

export const hasAutoLayout = (node: BaseNode | null): boolean =>
  !!node && "layoutMode" in node && node.layoutMode !== "NONE";

/** Short description of a node for tool results. */
export const brief = (node: SceneNode) => ({
  id: node.id,
  name: node.name,
  type: node.type,
  x: round(node.x),
  y: round(node.y),
  width: round(node.width),
  height: round(node.height),
  parentId: node.parent?.id,
});

/**
 * Run `fn` for every node id, collecting per-node success or failure so one bad
 * id does not hide the result for the rest of the batch.
 */
export async function eachNode<T>(ids: string[], fn: (node: SceneNode) => Promise<T> | T) {
  const results: Array<({ nodeId: string; ok: true } & T) | { nodeId: string; ok: false; error: string }> = [];
  for (const id of ids) {
    try {
      const node = await getNode(id);
      results.push({ nodeId: id, ok: true, ...(await fn(node)) });
    } catch (err) {
      results.push({ nodeId: id, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  const failed = results.filter((r) => !r.ok).length;
  return { changed: results.length - failed, failed, results };
}

/**
 * Put a freshly created node into its parent. Without explicit coordinates,
 * top-level nodes land centred in the user's viewport so they are visible.
 */
export function place(
  node: SceneNode,
  parent: Parent,
  opts: { x?: number; y?: number; name?: string }
): void {
  parent.appendChild(node);
  if (opts.name) node.name = opts.name;
  if (opts.x !== undefined || opts.y !== undefined) {
    node.x = opts.x ?? node.x;
    node.y = opts.y ?? node.y;
  } else if (parent.type === "PAGE" && parent === figma.currentPage) {
    const c = figma.viewport.center;
    node.x = Math.round(c.x - node.width / 2);
    node.y = Math.round(c.y - node.height / 2);
  }
}

// ── affine helpers (2×3 matrices) ────────────────────────────

export function multiply(a: Transform, b: Transform): Transform {
  return [
    [
      a[0][0] * b[0][0] + a[0][1] * b[1][0],
      a[0][0] * b[0][1] + a[0][1] * b[1][1],
      a[0][0] * b[0][2] + a[0][1] * b[1][2] + a[0][2],
    ],
    [
      a[1][0] * b[0][0] + a[1][1] * b[1][0],
      a[1][0] * b[0][1] + a[1][1] * b[1][1],
      a[1][0] * b[0][2] + a[1][1] * b[1][2] + a[1][2],
    ],
  ];
}

export function invert(m: Transform): Transform {
  const [[a, b, c], [d, e, f]] = m;
  const det = a * e - b * d;
  if (Math.abs(det) < 1e-12) throw new Error("Transform is not invertible");
  return [
    [e / det, -b / det, (b * f - c * e) / det],
    [-d / det, a / det, (c * d - a * f) / det],
  ];
}

export const IDENTITY: Transform = [
  [1, 0, 0],
  [0, 1, 0],
];

export const absoluteOf = (node: BaseNode): Transform =>
  "absoluteTransform" in node ? (node as SceneNode).absoluteTransform : IDENTITY;
