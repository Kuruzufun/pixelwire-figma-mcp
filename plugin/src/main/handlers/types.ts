import type { PluginToolName } from "../../../../shared/tools";

/** Args arrive already validated by the server's zod schemas. */
export type Handler = (args: Record<string, unknown>) => Promise<unknown>;

export type HandlerMap = Partial<Record<PluginToolName, Handler>>;

/** Declare a handler with a typed view of its (server-validated) args. */
export const handler =
  <A>(fn: (args: A) => Promise<unknown>): Handler =>
  (args) =>
    fn(args as A);
