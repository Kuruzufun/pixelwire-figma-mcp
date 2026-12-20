import {
  DEFAULT_PORT,
  PLUGIN_SOCKET_PATH,
  type HelloMessage,
  type PluginToServer,
  type SandboxToUi,
  type ServerToPlugin,
  type UiToSandbox,
} from "../../../shared/protocol";

declare const __PIXELWIRE_PORT__: number;
const PORT = typeof __PIXELWIRE_PORT__ === "number" ? __PIXELWIRE_PORT__ : DEFAULT_PORT;
const URL = `ws://localhost:${PORT}${PLUGIN_SOCKET_PATH}`;
const MAX_LOG = 6;

const $ = (id: string) => document.getElementById(id) as HTMLElement;

let socket: WebSocket | null = null;
let hello: HelloMessage | null = null;
let retryDelay = 1000;
const started = new Map<string, { tool: string; at: number; row: HTMLLIElement }>();

const toSandbox = (msg: UiToSandbox) => parent.postMessage({ pluginMessage: msg }, "*");
const toServer = (msg: PluginToServer) => {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
};

function setState(state: "connecting" | "live" | "offline") {
  $("pill").dataset.state = state;
  $("state").textContent = state === "live" ? "Live" : state === "connecting" ? "Connecting" : "Offline";
}

function logStart(id: string, tool: string) {
  const log = $("log");
  log.querySelector(".empty")?.remove();
  const row = document.createElement("li");
  row.innerHTML = `<span></span><span class="run">…</span>`;
  (row.firstChild as HTMLElement).textContent = tool;
  log.prepend(row);
  while (log.children.length > MAX_LOG) log.lastElementChild?.remove();
  started.set(id, { tool, at: Date.now(), row });
}

function logEnd(id: string, ok: boolean) {
  const entry = started.get(id);
  if (!entry) return;
  started.delete(id);
  const status = entry.row.lastElementChild as HTMLElement;
  status.className = ok ? "ok" : "err";
  status.textContent = `${ok ? "✓" : "✗"} ${Date.now() - entry.at}ms`;
}

function connect() {
  setState("connecting");
  const ws = new WebSocket(URL);
  socket = ws;

  ws.onopen = () => {
    retryDelay = 1000;
    if (hello) toServer(hello);
  };
  ws.onmessage = (event) => {
    const msg = JSON.parse(String(event.data)) as ServerToPlugin;
    if (msg.kind === "welcome") {
      setState("live");
    } else if (msg.kind === "call") {
      logStart(msg.id, msg.tool);
      toSandbox(msg);
    }
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    setState("offline");
    for (const id of started.keys()) logEnd(id, false);
    setTimeout(connect, retryDelay);
    retryDelay = Math.min(retryDelay * 1.6, 5000);
  };
}

window.onmessage = (event: MessageEvent) => {
  const msg = event.data?.pluginMessage as SandboxToUi | undefined;
  if (!msg) return;
  if (msg.kind === "hello") {
    hello = msg.hello;
    $("file").textContent = `${hello.fileName}  ·  ${hello.editor}`;
    $("page").textContent = hello.pageName;
    if (!socket) connect();
    else toServer(hello);
  } else if (msg.kind === "status") {
    $("page").textContent = msg.pageName;
    $("selection").textContent = `${msg.selectionCount} layer${msg.selectionCount === 1 ? "" : "s"}`;
    toServer({ kind: "status", pageName: msg.pageName, selectionCount: msg.selectionCount });
  } else if (msg.kind === "reply") {
    logEnd(msg.id, msg.ok);
    toServer(msg);
  }
};

toSandbox({ kind: "ui-ready" });
