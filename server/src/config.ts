import { DEFAULT_PORT } from "../../shared/protocol";

declare const __PIXELWIRE_VERSION__: string;

export const VERSION: string =
  typeof __PIXELWIRE_VERSION__ === "string" ? __PIXELWIRE_VERSION__ : "0.0.0-dev";

const LOOPBACK_AND_ANY = ["127.0.0.1", "::1", "0.0.0.0", "::"];

function fail(message: string): never {
  console.error(`[pixelwire] ${message}`);
  process.exit(1);
}

function readPort(): number {
  const raw = process.env.PIXELWIRE_PORT?.trim();
  if (!raw) return DEFAULT_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    fail(`PIXELWIRE_PORT must be an integer 1-65535, got "${raw}"`);
  }
  return port;
}

function readHost(): string {
  const raw = process.env.PIXELWIRE_HOST?.trim();
  if (!raw) return "127.0.0.1";
  if (!LOOPBACK_AND_ANY.includes(raw)) {
    fail(`PIXELWIRE_HOST must be one of ${LOOPBACK_AND_ANY.join(", ")}, got "${raw}"`);
  }
  return raw;
}

export const config = {
  port: readPort(),
  host: readHost(),
  /** run_script executes arbitrary code inside the user's file, so it is opt-in. */
  allowScripts: process.env.PIXELWIRE_ALLOW_SCRIPTS === "1",
  /** Root for any file the tools read or write. */
  workspace: process.cwd(),
  callTimeoutMs: 120_000,
} as const;
