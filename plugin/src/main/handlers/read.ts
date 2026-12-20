import { toHex } from "../lib/color";
import { getNodes, isFigJam, pageOf, round } from "../lib/nodes";
import { describePaints } from "../lib/paint";
import { newBudget, snapshot } from "../lib/serialize";
import { handler, type HandlerMap } from "./types";

interface TreeArgs {
  depth?: number;
  includeHidden?: boolean;
}

const opts = (a: TreeArgs, depth: number) => ({
  depth: a.depth ?? depth,
  includeHidden: a.includeHidden ?? false,
  budget: newBudget(),
});

async function forest(nodes: readonly SceneNode[], a: TreeArgs) {
  const o = opts(a, 3);
  const out = [];
  for (const n of nodes) out.push(await snapshot(n, o));
  return { nodes: out, ...(o.budget.truncated ? { truncated: true } : {}) };
}

export const readHandlers: HandlerMap = {
  get_metadata: async () => ({
    fileName: figma.root.name,
    fileKey: figma.fileKey ?? null,
    editor: figma.editorType,
    currentPage: { id: figma.currentPage.id, name: figma.currentPage.name },
    pages: figma.root.children.map((p) => ({ id: p.id, name: p.name })),
    selection: figma.currentPage.selection.map((n) => ({ id: n.id, name: n.name, type: n.type })),
  }),

  get_document: handler<TreeArgs & { pageId?: string }>(async (a) => {
    let page = figma.currentPage;
    if (a.pageId) {
      const found = await figma.getNodeByIdAsync(a.pageId);
      if (!found || found.type !== "PAGE") throw new Error(`${a.pageId} is not a page`);
      page = found;
      await page.loadAsync();
    }
    const o = opts(a, 3);
    const tree = await snapshot(page, o);
    return { ...tree, ...(o.budget.truncated ? { truncated: true } : {}) };
  }),

  get_selection: handler<TreeArgs>(async (a) => {
    const selection = figma.currentPage.selection;
    if (!selection.length) return { nodes: [], note: "Nothing is selected in Figma." };
    return forest(selection, a);
  }),

  get_node: handler<TreeArgs & { nodeIds: string[] }>(async (a) => forest(await getNodes(a.nodeIds), a)),

  find_nodes: handler<{
    name?: string;
    types?: string[];
    text?: string;
    withinId?: string;
    allPages?: boolean;
    limit?: number;
  }>(async (a) => {
    const name = a.name?.toLowerCase();
    const text = a.text?.toLowerCase();
    const types = a.types?.map((t) => t.toUpperCase());
    const limit = a.limit ?? 100;

    const match = (n: SceneNode) =>
      (!types || types.includes(n.type)) &&
      (!name || n.name.toLowerCase().includes(name)) &&
      (!text || (n.type === "TEXT" && n.characters.toLowerCase().includes(text)));

    let roots: Array<PageNode | SceneNode>;
    if (a.withinId) {
      roots = await getNodes([a.withinId]);
    } else if (a.allPages) {
      await figma.loadAllPagesAsync();
      roots = [...figma.root.children];
    } else {
      roots = [figma.currentPage];
    }

    const hits: SceneNode[] = [];
    for (const root of roots) {
      if (!("findAll" in root)) continue;
      for (const n of root.findAll(match)) {
        hits.push(n);
        if (hits.length > limit) break;
      }
      if (hits.length > limit) break;
    }

    return {
      count: Math.min(hits.length, limit),
      ...(hits.length > limit ? { more: true } : {}),
      matches: hits.slice(0, limit).map((n) => ({
        id: n.id,
        name: n.name,
        type: n.type,
        page: pageOf(n)?.name,
        parent: n.parent ? { id: n.parent.id, name: n.parent.name } : null,
        x: round(n.x),
        y: round(n.y),
        w: round(n.width),
        h: round(n.height),
        ...(n.type === "TEXT" ? { chars: n.characters.slice(0, 120) } : {}),
      })),
    };
  }),

  get_styles: async () => {
    const safe = async <T>(fn: () => Promise<T[]>) => fn().catch(() => [] as T[]);
    const [paints, texts, effects, grids] = await Promise.all([
      safe(() => figma.getLocalPaintStylesAsync()),
      safe(() => figma.getLocalTextStylesAsync()),
      safe(() => figma.getLocalEffectStylesAsync()),
      isFigJam() ? Promise.resolve([] as GridStyle[]) : safe(() => figma.getLocalGridStylesAsync()),
    ]);
    return {
      paints: paints.map((s) => ({ id: s.id, name: s.name, paints: describePaints(s.paints) })),
      text: texts.map((s) => ({
        id: s.id,
        name: s.name,
        font: `${s.fontName.family} ${s.fontName.style}`,
        size: s.fontSize,
        lineHeight: s.lineHeight,
        letterSpacing: s.letterSpacing,
      })),
      effects: effects.map((s) => ({ id: s.id, name: s.name, effects: s.effects })),
      grids: grids.map((s) => ({ id: s.id, name: s.name, grids: s.layoutGrids })),
    };
  },

  get_variables: handler<{ collection?: string }>(async (a) => {
    let collections: VariableCollection[];
    let variables: Variable[];
    try {
      [collections, variables] = await Promise.all([
        figma.variables.getLocalVariableCollectionsAsync(),
        figma.variables.getLocalVariablesAsync(),
      ]);
    } catch {
      return { collections: [], note: "Variables are not available in this editor." };
    }
    const byId = new Map(variables.map((v) => [v.id, v]));

    const show = (value: VariableValue): unknown => {
      if (typeof value !== "object" || value === null) return value;
      if ("type" in value && value.type === "VARIABLE_ALIAS") {
        return { alias: byId.get(value.id)?.name ?? value.id };
      }
      if ("r" in value) return toHex(value);
      return value;
    };

    return {
      collections: collections
        .filter((c) => !a.collection || c.name === a.collection)
        .map((c) => {
          const modeName = new Map(c.modes.map((m) => [m.modeId, m.name]));
          return {
            id: c.id,
            name: c.name,
            modes: c.modes.map((m) => m.name),
            variables: c.variableIds
              .map((id) => byId.get(id))
              .filter((v): v is Variable => !!v)
              .map((v) => ({
                id: v.id,
                name: v.name,
                type: v.resolvedType,
                values: Object.fromEntries(
                  Object.entries(v.valuesByMode).map(([mode, value]) => [modeName.get(mode) ?? mode, show(value)])
                ),
              })),
          };
        }),
    };
  }),

  get_screenshot: handler<{ nodeIds?: string[]; format?: "PNG" | "JPG" | "SVG" | "PDF"; scale?: number }>(
    async (a) => {
      const nodes = a.nodeIds ? await getNodes(a.nodeIds) : [...figma.currentPage.selection];
      if (!nodes.length) throw new Error("Nothing to render: select layers in Figma or pass nodeIds");
      const format = a.format ?? "PNG";
      const scale = a.scale ?? 1;

      const images = [];
      for (const node of nodes) {
        const settings: ExportSettings =
          format === "PNG" || format === "JPG"
            ? { format, constraint: { type: "SCALE", value: scale } }
            : { format };
        const bytes = await node.exportAsync(settings);
        images.push({
          nodeId: node.id,
          name: node.name,
          format,
          width: node.width * (format === "PNG" || format === "JPG" ? scale : 1),
          height: node.height * (format === "PNG" || format === "JPG" ? scale : 1),
          base64: figma.base64Encode(bytes),
        });
      }
      return { images };
    }
  ),
};
