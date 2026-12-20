import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Cluster } from "./cluster/cluster";
import { config, VERSION } from "./config";
import { registerTools } from "./tools";

const INSTRUCTIONS = `Pixelwire connects you to Figma files that have the Pixelwire plugin running.
Start with list_files or get_metadata. Read with small depth first (get_document / get_selection / get_node), use find_nodes to locate layers, and get_screenshot to look at the result of your edits.
Node ids use a colon ("12:34"). Colors are hex ("#RRGGBB" or "#RRGGBBAA"). Every write tool returns enough data to confirm the change.`;

async function main(): Promise<void> {
  const cluster = new Cluster();
  await cluster.start();

  const server = new McpServer({ name: "pixelwire", version: VERSION }, { instructions: INSTRUCTIONS });
  const tools = registerTools(server, cluster);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(
    `[pixelwire] v${VERSION} ready: ${tools.length} tools, port ${config.port}, role ${cluster.roleName}` +
      (config.allowScripts ? ", run_script enabled" : "")
  );

  let closing = false;
  const shutdown = (why: string) => {
    if (closing) return;
    closing = true;
    console.error(`[pixelwire] shutting down (${why})`);
    setTimeout(() => process.exit(0), 3_000).unref();
    cluster.stop();
    void transport.close().finally(() => process.exit(0));
  };

  process.stdin.on("end", () => shutdown("stdin closed"));
  process.stdin.on("close", () => shutdown("stdin closed"));
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(sig, () => shutdown(sig));
  process.on("uncaughtException", (err) => {
    console.error("[pixelwire] uncaught:", err);
    shutdown("uncaught exception");
  });
  process.on("unhandledRejection", (reason) => console.error("[pixelwire] unhandled rejection:", reason));
}

main().catch((err) => {
  console.error("[pixelwire] fatal:", err);
  process.exit(1);
});
