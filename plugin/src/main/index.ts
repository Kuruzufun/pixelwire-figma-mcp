import {
  PROTOCOL_VERSION,
  type CallMessage,
  type ReplyMessage,
  type SandboxToUi,
  type UiToSandbox,
} from "../../../shared/protocol";
import { TOOL_CATALOG, isWriteTool, type PluginToolName } from "../../../shared/tools";
import { HANDLERS } from "./handlers";

for (const [name, mode] of Object.entries(TOOL_CATALOG)) {
  if (mode !== "local" && !(name in HANDLERS)) console.error(`[pixelwire] no handler for ${name}`);
}

const FILE_KEY_DATA = "pixelwire.fileKey";
let sessionKey: string | null = null;

/**
 * figma.fileKey is not always exposed to plugins. Fall back to a key stored in
 * the file itself (stable across sessions), or a per-session key where the
 * document cannot be written (Dev Mode).
 */
function fileKey(): string {
  if (figma.fileKey) return figma.fileKey;
  try {
    let key = figma.root.getPluginData(FILE_KEY_DATA);
    if (!key) {
      key = `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      figma.root.setPluginData(FILE_KEY_DATA, key);
    }
    return key;
  } catch {
    sessionKey ??= `session-${Math.random().toString(36).slice(2, 10)}`;
    return sessionKey;
  }
}

const post = (msg: SandboxToUi) => figma.ui.postMessage(msg);

const sendHello = () =>
  post({
    kind: "hello",
    hello: {
      kind: "hello",
      protocol: PROTOCOL_VERSION,
      fileKey: fileKey(),
      fileName: figma.root.name,
      editor: figma.editorType,
      pageName: figma.currentPage.name,
    },
  });

const sendStatus = () =>
  post({ kind: "status", pageName: figma.currentPage.name, selectionCount: figma.currentPage.selection.length });

async function run(call: CallMessage): Promise<ReplyMessage> {
  try {
    const fn = HANDLERS[call.tool as PluginToolName];
    if (!fn) throw new Error(`This plugin version does not know the tool "${call.tool}". Update the Pixelwire plugin.`);
    const writes = isWriteTool(call.tool);
    if (writes && figma.editorType === "dev") {
      throw new Error(`${call.tool} changes the file, but Dev Mode is read-only. Switch to the design editor.`);
    }
    const result = await fn(call.args ?? {});
    if (writes) figma.commitUndo(); // one Ctrl+Z per tool call
    return { kind: "reply", id: call.id, ok: true, result };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { kind: "reply", id: call.id, ok: false, error: `${call.tool}: ${message}` };
  }
}

figma.showUI(__html__, { width: 300, height: 272, themeColors: true, title: "Pixelwire" });

figma.ui.onmessage = async (msg: UiToSandbox) => {
  if (msg.kind === "ui-ready") {
    sendHello();
    sendStatus();
  } else if (msg.kind === "call") {
    post(await run(msg));
  }
};

figma.on("selectionchange", sendStatus);
figma.on("currentpagechange", sendStatus);
