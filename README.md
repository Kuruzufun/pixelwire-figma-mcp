# Pixelwire

A Figma plugin plus an MCP server that let AI tools (Claude Code, Claude Desktop, Cursor, …) read and edit
a **live Figma file**. It uses no REST API, no access token and no rate limits: everything goes through the
Plugin API inside the open file.

```
AI tool ──stdio (MCP)──▶ pixelwire-mcp ──ws://localhost:4777/plugin──▶ plugin UI ──postMessage──▶ plugin sandbox ──▶ figma.*
```

## Requirements

- [Node.js](https://nodejs.org) 20 or newer
- The Figma **desktop** app. The browser version of Figma can't import development plugins.

## Setup

### 1. Download and build

```bash
git clone https://github.com/Kuruzufun/pixelwire-figma-mcp.git pixelwire
cd pixelwire
npm install
npm run build
```

This creates `server/dist/index.js` and `plugin/dist/{code.js,ui.html}`.

### 2. Add the MCP server to your AI tool

Replace `/path/to/pixelwire` with the folder you cloned into.

Claude Code:

```bash
claude mcp add --scope user pixelwire -- node /path/to/pixelwire/server/dist/index.js
```

Any MCP client (JSON config, e.g. Claude Desktop or Cursor):

```json
{
  "pixelwire": {
    "command": "node",
    "args": ["/path/to/pixelwire/server/dist/index.js"]
  }
}
```

On Windows, write the path with forward slashes (`C:/Users/you/pixelwire/server/dist/index.js`) or with escaped
backslashes (`C:\\Users\\you\\...`).

### 3. Load the plugin in Figma desktop

In Figma, go to **Plugins → Development → Import plugin from manifest…** and pick `plugin/manifest.json` from the
cloned folder.
Open a file and run **Pixelwire**. The panel shows **Live** once the server is running.

Run the plugin in several files at once, then pick one with `fileKey` (from `list_files`).

## Tools

| Area | Tools |
|---|---|
| Discovery | `list_files`, `get_metadata`, `get_document`, `get_selection`, `get_node`, `find_nodes`, `get_styles`, `get_variables` |
| Seeing | `get_screenshot` (returns real images), `save_screenshots` (writes files into the workspace) |
| Editing | `set_properties`, `set_fill`, `set_stroke`, `set_effects`, `set_auto_layout`, `set_text`, `apply_style` |
| Creating | `create_page`, `create_frame`, `create_shape`, `create_text`, `create_svg`, `create_image`, `create_component`, `combine_variants` |
| Arranging | `duplicate`, `move_into`, `arrange`, `group`, `ungroup`, `delete_nodes` |
| Viewport | `select`, `zoom_to` |
| Escape hatch | `run_script` (off unless `PIXELWIRE_ALLOW_SCRIPTS=1`) |

Conventions:
- Every targeting tool takes `nodeIds` (an array, even for one node) and reports per-node results.
- Node ids use a colon: `12:34`. Colors are hex, with optional alpha: `#RRGGBB` / `#RRGGBBAA`.
- Write tools return before/after values, and each call is one undo step in Figma.
- Write tools are refused in Dev Mode. `delete_nodes` needs `confirm: true`.
- File paths (`save_screenshots`, `create_svg`, `create_image`) must stay inside the server's working directory.

## Settings (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `PIXELWIRE_PORT` | `4777` | Port the plugin connects to. If you change it, rebuild the plugin with the same `PIXELWIRE_PORT` and update `allowedDomains` in `manifest.json`. |
| `PIXELWIRE_HOST` | `127.0.0.1` | Set `0.0.0.0` only if Figma runs on another machine (VM or container) on a trusted network. |
| `PIXELWIRE_ALLOW_SCRIPTS` | unset | `1` enables `run_script`. |

## How it works

- **Several AI tools at once.** Each client starts its own server process. The first to bind the port becomes the
  *leader* and owns the plugin sockets. The others become *followers* and relay calls over `POST /relay`. Followers
  check the leader every 3–5 s and take over the port if it goes away.
- **Protocol** (`shared/protocol.ts`): the plugin sends `hello` (fileKey, name, editor). The server answers
  `welcome`, then sends `call {id, tool, args}`, and the plugin replies `reply {id, ok, result|error}`.
- **One tool list** (`shared/tools.ts`): it is the single list that both server and plugin follow. Each entry is
  marked `read`, `write` (blocked in Dev Mode) or `local` (runs only in the server).
- **Security.** It listens on loopback only. The plugin socket refuses website origins, and `/relay` refuses
  anything from a browser or another machine.

## Layout

```
pixelwire/
├── shared/            protocol + tool list (used by both sides)
├── server/src/
│   ├── index.ts       MCP entry (stdio)
│   ├── config.ts      env settings
│   ├── workspace.ts   safe file access + public-only image fetch
│   ├── cluster/       hub.ts (plugin sockets), leader.ts (HTTP/WS), cluster.ts (election + routing)
│   └── tools/         one file per area: zod schemas + descriptions
└── plugin/
    ├── manifest.json
    ├── build.mjs      esbuild: sandbox → dist/code.js, UI inlined → dist/ui.html
    └── src/
        ├── main/      sandbox: index.ts (dispatch), handlers/*, lib/* (serialize, paint, fonts, layout…)
        └── ui/        relay + status panel (no framework)
```

## Adding a tool

1. Add the name and mode to `shared/tools.ts`.
2. Define its schema and description in `server/src/tools/<area>.ts`.
3. Add the handler in `plugin/src/main/handlers/<area>.ts` (skip this for `local` tools).
4. Run `npm run typecheck && npm run build`.

## Troubleshooting

- **Panel stays "Connecting".** The MCP server isn't running. Start your AI tool, or run
  `node server/dist/index.js` in a terminal to test.
- **The server log says `refused socket … origin=…`.** The plugin connected with an origin the server does not
  allow. Report the origin it shows; the list is in `server/src/cluster/leader.ts`.
- **"Several files are open".** Pass `fileKey`, which `list_files` shows.

## Credits

The architecture (a plugin UI relaying a WebSocket to the sandbox, and leader/follower processes sharing one port)
was studied from [gethopp/figma-mcp-bridge](https://github.com/gethopp/figma-mcp-bridge) (MIT). Pixelwire is a
separate implementation.

## License

[MIT](LICENSE)
