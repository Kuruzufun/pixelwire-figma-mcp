import { lookup } from "node:dns/promises";
import { mkdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { BlockList, isIP } from "node:net";
import path from "node:path";
import { config } from "./config";

/**
 * Every file Pixelwire reads or writes must live inside the MCP server's
 * working directory (the project the AI client opened). Paths that escape it,
 * directly or through a symlink, are refused.
 */
export async function resolveInWorkspace(p: string, forWrite = false): Promise<string> {
  const root = await realpath(config.workspace);
  const target = path.resolve(root, p);
  const anchor = forWrite ? path.dirname(target) : target;
  const inside = (candidate: string) => {
    const rel = path.relative(root, candidate);
    return !rel.startsWith("..") && !path.isAbsolute(rel);
  };
  const outside = () => new Error(`Path "${p}" is outside the workspace (${root})`);

  if (!inside(target)) throw outside();
  if (forWrite) await mkdir(anchor, { recursive: true });
  const real = await realpath(anchor);
  if (!inside(real)) throw outside();
  return forWrite ? path.join(real, path.basename(target)) : real;
}

export async function readWorkspaceFile(p: string, maxBytes: number): Promise<Buffer> {
  const file = await resolveInWorkspace(p);
  const info = await stat(file);
  if (!info.isFile()) throw new Error(`"${p}" is not a file`);
  if (info.size > maxBytes) throw new Error(`"${p}" is larger than ${maxBytes} bytes`);
  return readFile(file);
}

export async function writeWorkspaceFile(p: string, data: Buffer): Promise<string> {
  const file = await resolveInWorkspace(p, true);
  await writeFile(file, data);
  return file;
}

// ── remote images ────────────────────────────────────────────

const privateRanges = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  privateRanges.addSubnet(net, bits, "ipv4");
}
privateRanges.addAddress("::1", "ipv6");
privateRanges.addSubnet("fc00::", 7, "ipv6");
privateRanges.addSubnet("fe80::", 10, "ipv6");

async function assertPublicHost(hostname: string): Promise<void> {
  const host = hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true });
  for (const { address, family } of addresses) {
    if (privateRanges.check(address, family === 6 ? "ipv6" : "ipv4")) {
      throw new Error(`Refusing to fetch from a private network address (${hostname})`);
    }
  }
}

/** Fetch a public http(s) URL, following a few redirects, with a size cap. */
export async function fetchPublic(url: string, maxBytes: number): Promise<Buffer> {
  let current = new URL(url);
  for (let hop = 0; hop < 5; hop++) {
    if (current.protocol !== "https:" && current.protocol !== "http:") {
      throw new Error(`Only http(s) URLs are supported, got ${current.protocol}`);
    }
    await assertPublicHost(current.hostname);
    const res = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location") as string, current);
      continue;
    }
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > maxBytes) throw new Error(`Image is larger than ${maxBytes} bytes`);
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length > maxBytes) throw new Error(`Image is larger than ${maxBytes} bytes`);
    return data;
  }
  throw new Error("Too many redirects");
}
