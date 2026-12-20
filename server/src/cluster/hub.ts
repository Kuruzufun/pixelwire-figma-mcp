import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import {
  PROTOCOL_VERSION,
  type CallMessage,
  type FileInfo,
  type HelloMessage,
  type PluginToServer,
  type ServerToPlugin,
} from "../../../shared/protocol";
import { VERSION } from "../config";

interface Session {
  ws: WebSocket;
  info: FileInfo;
  alive: boolean;
}

interface Pending {
  session: Session;
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

/** How long a fresh socket may stay silent before it must say hello. */
const HELLO_TIMEOUT_MS = 5_000;
const HEARTBEAT_MS = 20_000;

/**
 * The Hub owns every plugin WebSocket. Each open Figma file is one session,
 * keyed by its fileKey. Tool calls go out as `call` messages and come back
 * as `reply` messages correlated by id.
 */
export class Hub {
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 * 1024 });
  private readonly sessions = new Map<string, Session>();
  private readonly pending = new Map<string, Pending>();
  private readonly heartbeat: NodeJS.Timeout;

  constructor() {
    this.wss.on("error", (err) => console.error("[pixelwire] socket server error:", err));
    this.heartbeat = setInterval(() => this.sweep(), HEARTBEAT_MS);
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    this.wss.handleUpgrade(req, socket, head, (ws) => this.adopt(ws));
  }

  files(): FileInfo[] {
    return [...this.sessions.values()].map((s) => ({ ...s.info }));
  }

  call(fileKey: string | undefined, tool: string, args: Record<string, unknown>, timeoutMs: number) {
    const session = this.pick(fileKey);
    const id = randomUUID();
    const message: CallMessage = { kind: "call", id, tool, args };

    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${tool} timed out after ${Math.round(timeoutMs / 1000)}s`));
      }, timeoutMs);
      this.pending.set(id, { session, resolve, reject, timer });
      session.ws.send(JSON.stringify(message), (err) => {
        if (!err) return;
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      });
    });
  }

  close(): void {
    clearInterval(this.heartbeat);
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error("Pixelwire server shutting down"));
      this.pending.delete(id);
    }
    for (const s of this.sessions.values()) s.ws.close();
    this.sessions.clear();
    this.wss.close();
  }

  // ── internals ──────────────────────────────────────────────

  private adopt(ws: WebSocket): void {
    let session: Session | null = null;
    const helloTimer = setTimeout(() => ws.close(4000, "hello expected"), HELLO_TIMEOUT_MS);

    ws.on("message", (raw) => {
      let msg: PluginToServer;
      try {
        msg = JSON.parse(raw.toString()) as PluginToServer;
      } catch {
        console.error("[pixelwire] dropped non-JSON message from plugin");
        return;
      }

      if (msg.kind === "hello") {
        clearTimeout(helloTimer);
        session = this.register(ws, msg);
        return;
      }
      if (!session) return;

      if (msg.kind === "status") {
        session.info.pageName = msg.pageName;
        session.info.selectionCount = msg.selectionCount;
      } else if (msg.kind === "reply") {
        const p = this.pending.get(msg.id);
        if (!p) return;
        clearTimeout(p.timer);
        this.pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new Error(msg.error));
      }
    });

    ws.on("pong", () => {
      if (session) session.alive = true;
    });

    const drop = (reason: string) => {
      clearTimeout(helloTimer);
      if (!session) return;
      if (this.sessions.get(session.info.fileKey) === session) {
        this.sessions.delete(session.info.fileKey);
        console.error(`[pixelwire] file left: ${session.info.fileName} (${reason})`);
      }
      this.failPending(session, `Figma file "${session.info.fileName}" disconnected`);
    };
    ws.on("close", () => drop("closed"));
    ws.on("error", (err) => drop(err.message));
  }

  private register(ws: WebSocket, hello: HelloMessage): Session {
    if (hello.protocol !== PROTOCOL_VERSION) {
      console.error(
        `[pixelwire] plugin speaks protocol ${hello.protocol}, server speaks ${PROTOCOL_VERSION}`
      );
    }
    const previous = this.sessions.get(hello.fileKey);
    if (previous && previous.ws !== ws) previous.ws.close(4001, "replaced by newer connection");

    const session: Session = {
      ws,
      alive: true,
      info: {
        fileKey: hello.fileKey,
        fileName: hello.fileName,
        editor: hello.editor,
        pageName: hello.pageName,
        selectionCount: 0,
        connectedAt: new Date().toISOString(),
      },
    };
    this.sessions.set(hello.fileKey, session);

    const welcome: ServerToPlugin = {
      kind: "welcome",
      serverVersion: VERSION,
      protocol: PROTOCOL_VERSION,
    };
    ws.send(JSON.stringify(welcome));
    console.error(`[pixelwire] file joined: ${hello.fileName} [${hello.editor}]`);
    return session;
  }

  private pick(fileKey: string | undefined): Session {
    const describe = () =>
      this.files()
        .map((f) => `"${f.fileName}" (fileKey ${f.fileKey})`)
        .join(", ");

    if (fileKey) {
      const s = this.sessions.get(fileKey);
      if (s) return s;
      throw new Error(
        this.sessions.size
          ? `No open file with fileKey "${fileKey}". Open files: ${describe()}`
          : "No Figma file is connected. Run the Pixelwire plugin in Figma first."
      );
    }
    if (this.sessions.size === 1) return this.sessions.values().next().value as Session;
    if (this.sessions.size === 0) {
      throw new Error("No Figma file is connected. Run the Pixelwire plugin in Figma first.");
    }
    throw new Error(`Several files are open, pass fileKey to pick one: ${describe()}`);
  }

  private failPending(session: Session, reason: string): void {
    for (const [id, p] of this.pending) {
      if (p.session !== session) continue;
      clearTimeout(p.timer);
      this.pending.delete(id);
      p.reject(new Error(reason));
    }
  }

  private sweep(): void {
    for (const s of this.sessions.values()) {
      if (!s.alive) {
        s.ws.terminate();
        continue;
      }
      s.alive = false;
      s.ws.ping();
    }
  }
}
