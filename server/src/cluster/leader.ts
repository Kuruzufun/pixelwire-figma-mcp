import http from "node:http";
import { BlockList } from "node:net";
import { APP_ID, PLUGIN_SOCKET_PATH } from "../../../shared/protocol";
import { config, VERSION } from "../config";
import { Hub } from "./hub";

export interface RelayRequest {
  fileKey?: string;
  tool: string;
  args?: Record<string, unknown>;
}

export type RelayResponse = { ok: true; result: unknown } | { ok: false; error: string };

const loopback = new BlockList();
loopback.addSubnet("127.0.0.0", 8, "ipv4");
loopback.addAddress("::1", "ipv6");
loopback.addSubnet("::ffff:127.0.0.0", 104, "ipv6");

const fromLoopback = (req: http.IncomingMessage) => {
  const { remoteAddress, remoteFamily } = req.socket;
  return !!remoteAddress && loopback.check(remoteAddress, remoteFamily === "IPv6" ? "ipv6" : "ipv4");
};

/**
 * Plugin iframes connect with Origin "null" (or none). Any real website origin
 * means a browser tab is trying to talk to us, which we refuse.
 */
const pluginOriginAllowed = (origin: string | undefined) =>
  origin === undefined ||
  origin === "null" ||
  /^https:\/\/([a-z0-9-]+\.)*figma\.com$/i.test(origin);

const MAX_BODY = 64 * 1024 * 1024;

/**
 * The leader is the one process that binds the port. It owns the Hub (all
 * plugin sockets) and relays calls for follower processes over HTTP.
 *
 *   GET  /health   – identity + version, used by election
 *   GET  /files    – connected files
 *   POST /relay    – run a plugin tool on behalf of a follower
 *   WS   /plugin   – Figma plugin connections
 */
export class Leader {
  readonly hub = new Hub();
  private server: http.Server | null = null;

  start(): Promise<void> {
    const server = http.createServer((req, res) => void this.route(req, res));

    server.on("upgrade", (req, socket, head) => {
      const path = new URL(req.url ?? "/", "http://x").pathname;
      if (path !== PLUGIN_SOCKET_PATH || !pluginOriginAllowed(req.headers.origin)) {
        console.error(`[pixelwire] refused socket: path=${path} origin=${req.headers.origin}`);
        socket.destroy();
        return;
      }
      this.hub.handleUpgrade(req, socket, head);
    });

    return new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(config.port, config.host, () => {
        server.off("error", reject);
        server.on("error", (err) => console.error("[pixelwire] http error:", err));
        this.server = server;
        resolve();
      });
    });
  }

  stop(): void {
    this.hub.close();
    this.server?.close();
    this.server = null;
  }

  private async route(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const path = new URL(req.url ?? "/", "http://x").pathname;

    if (req.method === "GET" && path === "/health") {
      return send(res, 200, { app: APP_ID, version: VERSION, files: this.hub.files().length });
    }

    // Everything below is for sibling processes on this machine only. Browsers
    // always attach an Origin header to cross-site requests; Node's fetch does not.
    if (!fromLoopback(req) || req.headers.origin !== undefined) {
      return send(res, 403, { ok: false, error: "forbidden" });
    }

    if (req.method === "GET" && path === "/files") {
      return send(res, 200, { ok: true, result: this.hub.files() });
    }

    if (req.method === "POST" && path === "/relay") {
      let body: RelayRequest;
      try {
        body = JSON.parse(await readBody(req)) as RelayRequest;
      } catch (err) {
        return send(res, 400, { ok: false, error: `bad request: ${(err as Error).message}` });
      }
      if (typeof body.tool !== "string") {
        return send(res, 400, { ok: false, error: "tool is required" });
      }
      if (body.tool === "run_script" && !config.allowScripts) {
        return send(res, 200, {
          ok: false,
          error:
            "run_script is disabled in the Pixelwire process that owns the Figma connection. " +
            "Set PIXELWIRE_ALLOW_SCRIPTS=1 in every MCP client config that starts Pixelwire, then restart them.",
        });
      }
      try {
        const result = await this.hub.call(
          body.fileKey,
          body.tool,
          body.args ?? {},
          config.callTimeoutMs
        );
        return send(res, 200, { ok: true, result });
      } catch (err) {
        return send(res, 200, { ok: false, error: (err as Error).message });
      }
    }

    send(res, 404, { ok: false, error: "not found" });
  }
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
