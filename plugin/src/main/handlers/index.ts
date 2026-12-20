import type { PluginToolName } from "../../../../shared/tools";
import { arrangeHandlers } from "./arrange";
import { createHandlers } from "./create";
import { editHandlers } from "./edit";
import { readHandlers } from "./read";
import { handler, type Handler } from "./types";

const scriptHandlers = {
  run_script: handler<{ code: string; allowRemove?: boolean }>(async ({ code, allowRemove }) => {
    // A speed bump against accidental deletes, not a sandbox.
    if (/\.remove\s*(\?\.)?\s*\(/.test(code) && !allowRemove) {
      throw new Error("run_script: the code calls .remove(); pass allowRemove: true if that is intended");
    }
    const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor as new (
      ...params: string[]
    ) => (api: PluginAPI) => Promise<unknown>;
    const result = await new AsyncFunction("figma", code)(figma);
    let json: string | undefined;
    try {
      json = JSON.stringify(result, (_k, v: unknown) => {
        if (typeof v === "symbol") throw new TypeError("symbol");
        return v;
      });
    } catch {
      throw new Error("run_script: the return value must be JSON-serializable (figma.mixed and nodes are not)");
    }
    return { result: json === undefined ? null : JSON.parse(json) };
  }),
};

/** Every plugin-side tool in the shared catalog must appear here (enforced by the type). */
export const HANDLERS: Record<PluginToolName, Handler> = {
  ...readHandlers,
  ...editHandlers,
  ...createHandlers,
  ...arrangeHandlers,
  ...scriptHandlers,
} as Record<PluginToolName, Handler>;
