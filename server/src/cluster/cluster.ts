import { APP_ID, type FileInfo } from "../../../shared/protocol";
import { config } from "../config";
import { Leader, type RelayRequest, type RelayResponse } from "./leader";

type Role = "starting" | "leader" | "follower";

/**
 * Every MCP client (Claude Code, Cursor, …) launches its own Pixelwire process,
 * but only one process can own the port the plugin connects to. The Cluster
 * settles which process that is and hides the difference from the tools:
 *
 *   - leader:   calls go straight into the local Hub
 *   - follower: calls are relayed to the leader over HTTP
 *
 * Followers keep watching the leader and take over the port if it goes away.
 */
export class Cluster {
  private role: Role = "starting";
  private leader: Leader | null = null;
  private watcher: NodeJS.Timeout | null = null;
  private readonly base = `http://localhost:${config.port}`;

  get roleName(): Role {
    return this.role;
  }

  async start(): Promise<void> {
    await this.settle();
    const tick = () => {
      this.watcher = setTimeout(async () => {
        if (this.role !== "leader") await this.settle().catch(() => undefined);
        tick();
      }, 3_000 + Math.random() * 2_000);
    };
    tick();
  }

  stop(): void {
    if (this.watcher) clearTimeout(this.watcher);
    this.leader?.stop();
    this.leader = null;
  }

  async call(fileKey: string | undefined, tool: string, args: Record<string, unknown>) {
    if (this.leader) return this.leader.hub.call(fileKey, tool, args, config.callTimeoutMs);
    if (this.role === "starting") await this.settle();
    if (this.leader) return (this.leader as Leader).hub.call(fileKey, tool, args, config.callTimeoutMs);

    const body: RelayRequest = { fileKey, tool, args };
    const res = await fetch(`${this.base}/relay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.callTimeoutMs + 10_000),
    }).catch((err: Error) => {
      throw new Error(`Cannot reach the Pixelwire leader on port ${config.port}: ${err.message}`);
    });
    const reply = (await res.json()) as RelayResponse;
    if (!reply.ok) throw new Error(reply.error);
    return reply.result;
  }

  async files(): Promise<FileInfo[]> {
    if (this.leader) return this.leader.hub.files();
    const res = await fetch(`${this.base}/files`, { signal: AbortSignal.timeout(5_000) });
    const reply = (await res.json()) as RelayResponse;
    if (!reply.ok) throw new Error(reply.error);
    return reply.result as FileInfo[];
  }

  private async settle(): Promise<void> {
    if (await this.leaderAlive()) {
      this.become("follower");
      return;
    }
    const leader = new Leader();
    try {
      await leader.start();
      this.leader = leader;
      this.become("leader");
    } catch (err) {
      leader.stop();
      if (await this.leaderAlive()) {
        this.become("follower");
      } else {
        // Port taken by something that is not Pixelwire, or a race. Retry on next tick.
        console.error(`[pixelwire] port ${config.port} unavailable: ${(err as Error).message}`);
      }
    }
  }

  private become(role: Role): void {
    if (this.role === role) return;
    this.role = role;
    console.error(`[pixelwire] role: ${role}`);
  }

  private async leaderAlive(): Promise<boolean> {
    try {
      const res = await fetch(`${this.base}/health`, { signal: AbortSignal.timeout(1_500) });
      if (!res.ok) return false;
      const body = (await res.json()) as { app?: string };
      return body.app === APP_ID;
    } catch {
      return false;
    }
  }
}
