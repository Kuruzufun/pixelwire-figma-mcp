/**
 * The single catalog of tool names. The server registers one MCP tool per entry,
 * and the plugin must provide a handler for every entry that is not `local`.
 *
 *   read  – runs in the plugin, never changes the document
 *   write – runs in the plugin, changes the document (blocked in Dev Mode)
 *   local – runs entirely in the MCP server process (no plugin handler)
 */
export const TOOL_CATALOG = {
  // ── discovery ───────────────────────────────
  list_files: "local",
  get_metadata: "read",
  get_document: "read",
  get_selection: "read",
  get_node: "read",
  find_nodes: "read",
  get_styles: "read",
  get_variables: "read",
  get_screenshot: "read",
  save_screenshots: "local",

  // ── editing ─────────────────────────────────
  set_properties: "write",
  set_fill: "write",
  set_stroke: "write",
  set_effects: "write",
  set_auto_layout: "write",
  set_text: "write",
  apply_style: "write",

  // ── creating ────────────────────────────────
  create_page: "write",
  create_frame: "write",
  create_shape: "write",
  create_text: "write",
  create_svg: "write",
  create_image: "write",
  create_component: "write",
  combine_variants: "write",

  // ── arranging ───────────────────────────────
  duplicate: "write",
  move_into: "write",
  arrange: "write",
  group: "write",
  ungroup: "write",
  delete_nodes: "write",

  // ── viewport ────────────────────────────────
  select: "read",
  zoom_to: "read",

  // ── escape hatch ────────────────────────────
  run_script: "write",
} as const;

export type ToolName = keyof typeof TOOL_CATALOG;
export type ToolMode = (typeof TOOL_CATALOG)[ToolName];
export type PluginToolName = {
  [K in ToolName]: (typeof TOOL_CATALOG)[K] extends "local" ? never : K;
}[ToolName];

export const isToolName = (value: string): value is ToolName =>
  Object.prototype.hasOwnProperty.call(TOOL_CATALOG, value);

export const isWriteTool = (name: string): boolean =>
  isToolName(name) && TOOL_CATALOG[name] === "write";
