import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { TOOL_CATALOG, type PluginToolName, type ToolName } from "../../../shared/tools";
import type { Cluster } from "../cluster/cluster";
import { config } from "../config";
import { arrangeTools, scriptTools, viewTools } from "./arrange";
import { createTools } from "./create";
import { failure, fileKey, json, type ToolContext, type ToolDef, type ToolOutput } from "./define";
import { editTools } from "./edit";
import { readTools } from "./read";

const ALL_TOOLS: ToolDef<z.ZodRawShape>[] = [
  ...readTools,
  ...editTools,
  ...createTools,
  ...arrangeTools,
  ...viewTools,
  ...scriptTools,
] as ToolDef<z.ZodRawShape>[];

type RegisterTool = (
  name: string,
  config: { description: string; inputSchema: z.ZodRawShape; annotations?: ToolDef["annotations"] },
  cb: (args: Record<string, unknown>) => Promise<ToolOutput>
) => unknown;

export function registerTools(server: McpServer, cluster: Cluster): string[] {
  const defined = new Set(ALL_TOOLS.map((t) => t.name));
  const missing = (Object.keys(TOOL_CATALOG) as ToolName[]).filter((n) => !defined.has(n));
  if (missing.length) throw new Error(`Tools in catalog without a definition: ${missing.join(", ")}`);

  // The SDK's generic signature makes TypeScript re-derive every schema's type,
  // which is very slow for ~35 tools; this narrower view keeps checks fast.
  const register = server.registerTool.bind(server) as unknown as RegisterTool;
  const registered: string[] = [];

  for (const def of ALL_TOOLS) {
    if (def.name === "run_script" && !config.allowScripts) continue;
    const schema = z.object(def.input);

    register(
      def.name,
      {
        description: def.description,
        inputSchema: { ...def.input, fileKey },
        annotations: def.annotations,
      },
      async (raw) => {
        const { fileKey: target, ...rest } = raw as { fileKey?: string };
        const ctx: ToolContext = {
          plugin: (tool: PluginToolName, args) => cluster.call(target, tool, args),
          files: () => cluster.files(),
        };
        try {
          const args = schema.parse(rest);
          if (def.run) return await def.run(args, ctx);
          return json(await ctx.plugin(def.name as PluginToolName, args));
        } catch (err) {
          return failure(err);
        }
      }
    );
    registered.push(def.name);
  }
  return registered;
}
