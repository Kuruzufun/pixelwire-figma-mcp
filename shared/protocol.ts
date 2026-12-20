/**
 * Pixelwire wire protocol. Shared by the MCP server and the Figma plugin.
 *
 *   plugin ──hello──▶ server        (once, right after the socket opens)
 *   server ──call───▶ plugin        (one per tool invocation)
 *   plugin ──reply──▶ server        (matches call.id)
 *   plugin ──status─▶ server        (selection / page changes, informational)
 */

export const APP_ID = "pixelwire";
export const DEFAULT_PORT = 4777;
export const PROTOCOL_VERSION = 1;
export const PLUGIN_SOCKET_PATH = "/plugin";

export type EditorKind = "figma" | "figjam" | "dev" | "slides" | "buzz" | string;

export interface HelloMessage {
  kind: "hello";
  protocol: number;
  fileKey: string;
  fileName: string;
  editor: EditorKind;
  pageName: string;
}

export interface StatusMessage {
  kind: "status";
  pageName: string;
  selectionCount: number;
}

export interface CallMessage {
  kind: "call";
  id: string;
  tool: string;
  args: Record<string, unknown>;
}

export type ReplyMessage =
  | { kind: "reply"; id: string; ok: true; result: unknown }
  | { kind: "reply"; id: string; ok: false; error: string };

export interface WelcomeMessage {
  kind: "welcome";
  serverVersion: string;
  protocol: number;
}

export type PluginToServer = HelloMessage | StatusMessage | ReplyMessage;
export type ServerToPlugin = WelcomeMessage | CallMessage;

/** Connected file as reported by `list_files`. */
export interface FileInfo {
  fileKey: string;
  fileName: string;
  editor: EditorKind;
  pageName: string;
  selectionCount: number;
  connectedAt: string;
}

// ── inside the plugin: sandbox (has `figma`) ⇄ UI iframe (has the socket) ──

export type SandboxToUi =
  | { kind: "hello"; hello: HelloMessage }
  | { kind: "status"; pageName: string; selectionCount: number }
  | ReplyMessage;

export type UiToSandbox = { kind: "ui-ready" } | CallMessage;
