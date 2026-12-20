# Pixelwire

**Let AI tools read and edit live Figma files.** Pixelwire is a Figma plugin plus a local MCP server. It connects
Claude Code, Claude Desktop, Cursor and any other MCP client to the file you have open, so you can ask for things
like *"build a pricing card from my design tokens"* and watch it happen on the canvas.

- [Why Pixelwire](#why-pixelwire)
- [Quick Start](#quick-start)
- [Available Tools](#available-tools)
- [Usage Notes](#usage-notes)
- [Enabling `run_script`](#enabling-run_script)
- [Configuration](#configuration)
- [What You Can Build](#what-you-can-build)
- [Local Development](#local-development)
- [Structure](#structure)
- [How It Works](#how-it-works)
- [Troubleshooting](#troubleshooting)
- [Roadmap](#roadmap)
- [License](#license)

> [!NOTE]
> Pixelwire needs the **Figma desktop app** (Windows or macOS). The browser version of Figma can't import
> development plugins.

## Why Pixelwire

Most Figma integrations for AI go through the Figma REST API. That means a personal access token, rate limits
(free accounts get very few requests), and a copy of the file that can be out of date.

Pixelwire talks to the **Plugin API inside the open file** instead:

- **No token, no rate limits.** Everything stays between your AI tool, a local server and Figma on your machine.
- **Live.** The AI sees exactly what is on the canvas right now, including unsaved changes and your current selection.
- **Read and write.** Beyond reading designs, it can create frames, text, shapes, SVGs, images and components,
  restyle layers, and set up auto layout.
- **It can see its own work.** `get_screenshot` returns real images, so the AI can check the result of its edits.
- **Several files and several AI tools at once.** Open the plugin in several files, or run several AI clients
  side by side; they share one connection.

## Quick Start

### Requirements

- [Node.js](https://nodejs.org) 20 or newer
- Figma desktop app

### 1. Add the MCP server to your AI tool

The server is on npm as [`pixelwire-mcp`](https://www.npmjs.com/package/pixelwire-mcp), so there's nothing to
download or build: your AI tool starts it with `npx`.

**Claude Code**

```bash
claude mcp add --scope user pixelwire -- npx -y pixelwire-mcp
```

**Claude Desktop, Cursor, Windsurf and other clients** (JSON config):

```json
{
  "mcpServers": {
    "pixelwire": {
      "command": "npx",
      "args": ["-y", "pixelwire-mcp"]
    }
  }
}
```

> [!TIP]
> On Windows, if your client can't start `npx` directly, use `"command": "cmd"` with
> `"args": ["/c", "npx", "-y", "pixelwire-mcp"]`.

### 2. Get the Figma plugin

Figma loads development plugins from a folder on your computer, so download this repo and build the plugin once:

```bash
git clone https://github.com/Kuruzufun/pixelwire-figma-mcp.git pixelwire
cd pixelwire
npm install
npm run build
```

This creates `plugin/dist/`, which `plugin/manifest.json` points to.

<details>
<summary>Prefer running the server from this folder instead of npm?</summary>

The build above also creates `server/dist/index.js`. Point your AI tool at it with `node`:

```json
{
  "mcpServers": {
    "pixelwire": {
      "command": "node",
      "args": ["/path/to/pixelwire/server/dist/index.js"]
    }
  }
}
```

On Windows, write the path with forward slashes (`C:/Users/you/pixelwire/server/dist/index.js`) or with escaped
backslashes (`C:\\Users\\you\\...`).

</details>

### 3. Load the plugin in Figma

In the Figma desktop app, go to **Plugins → Development → Import plugin from manifest…** and pick
`plugin/manifest.json` from the cloned folder. Then open a file and run **Pixelwire**.

The plugin panel shows the connection state:

| Status | Meaning |
|---|---|
| **Live** (green) | Connected to the MCP server, ready |
| **Connecting** (amber) | Looking for the server; it retries on its own |
| **Offline** (red) | No server running. Start your AI tool (it launches the server). |

The panel also shows the file, page and selection size, and a log of the latest tool calls with their timing.

### 4. Start prompting

Try things like:

- *"What's on the current page in Figma?"*
- *"Take a screenshot of the selected frame and describe it."*
- *"Find every text layer that says 'Sign up' and change it to 'Get started'."*
- *"Create a 360×640 mobile login screen with auto layout, using the colors from my styles."*
- *"Lay out the selected cards in a 3-column grid with 32px gaps."*

## Available Tools

All tools accept an optional `fileKey` to pick a file when several are connected (see `list_files`).

### Reading

| Tool | Description |
|---|---|
| `list_files` | List the files that have the plugin running: fileKey, name, editor, page and selection size |
| `get_metadata` | File name, editor type, pages, current page and selected layer ids |
| `get_document` | Layer tree of the current page (or another page by id), depth-limited |
| `get_selection` | Layer tree of whatever is selected in Figma right now |
| `get_node` | Layer tree of specific nodes by id |
| `find_nodes` | Search layers by name, type and/or text content, on one page, inside a node, or across all pages |
| `get_styles` | Local paint, text, effect and grid styles with their ids |
| `get_variables` | Local variable collections, modes and values (design tokens), with aliases resolved to names |
| `get_screenshot` | Render nodes or the selection and return the images (PNG/JPG) or markup (SVG) |
| `save_screenshots` | Render nodes to PNG, JPG, SVG or PDF files inside the workspace |

### Editing

| Tool | Description |
|---|---|
| `set_properties` | Name, position, size, rotation, opacity, visibility, lock, corner radius, clipping, constraints, auto-layout child sizing |
| `set_fill` | Replace fill or stroke paints with solid colors and/or gradients (`[]` clears) |
| `set_stroke` | Stroke color, weight, alignment, dash pattern, caps and joins |
| `set_effects` | Drop/inner shadows and layer/background blurs (`[]` clears) |
| `set_auto_layout` | Turn auto layout on/off; direction, gap, padding, alignment, sizing, wrap |
| `set_text` | Text content, font, size, color, alignment, auto-resize, line height, letter spacing, case, decoration |
| `apply_style` | Link a local fill, stroke, text, effect or grid style to layers |

### Creating

| Tool | Description |
|---|---|
| `create_page` | Add a page, optionally switching to it |
| `create_frame` | Create a frame, optionally with fills, corner radius and auto layout |
| `create_shape` | Create a rectangle, ellipse, line, polygon or star |
| `create_text` | Create a text layer (Inter Regular 16 by default); give a width to make it wrap |
| `create_svg` | Import SVG markup, or an `.svg` file from the workspace, as editable vectors |
| `create_image` | Create an image-filled rectangle from a workspace file, a public URL or a data URI |
| `create_component` | Turn frames or groups into main components in place |
| `combine_variants` | Combine components into a component set, laid out with auto layout |

### Arranging

| Tool | Description |
|---|---|
| `duplicate` | Duplicate layers next to the originals, optionally several copies with an offset |
| `move_into` | Move layers into another frame, group, section or page, keeping their position on the canvas |
| `arrange` | Lay out layers as a row, column or grid with a fixed gap and alignment |
| `group` | Group layers that share a parent |
| `ungroup` | Ungroup groups |
| `delete_nodes` | Delete layers (requires `confirm: true`) |

### Viewport

| Tool | Description |
|---|---|
| `select` | Select layers in Figma, switching page if needed |
| `zoom_to` | Scroll and zoom the viewport to fit layers |

### Escape hatch

| Tool | Description |
|---|---|
| `run_script` | Run Figma Plugin API JavaScript in the file. Off by default; see [Enabling `run_script`](#enabling-run_script) |

## Usage Notes

### Ids, colors and units

- Node ids use a colon: `12:34`. Layers inside instances look like `I12:34;56:78`. Hyphenated ids from Figma URLs
  (`12-34`) are rejected with a hint.
- Colors are hex: `#RGB`, `#RGBA`, `#RRGGBB` or `#RRGGBBAA` (the last two digits are opacity).
- Gradient angles follow CSS: `90` = left→right, `180` = top→bottom (default), `135` = top-left→bottom-right.
- Positions are relative to the parent. Sizes, gaps and spacing are in pixels.

### Reading

- Layer trees are compact JSON. Default values are left out, paints are hex strings, text shows its font and
  size, and auto layout is summarised in one `layout` object.
- `get_document`, `get_selection` and `get_node` take a `depth` (default 3). Deeper children appear only as
  `childCount`, so drill in with `get_node`. One call reads at most about 3,000 layers and marks the result
  `truncated` when it stops early.
- Hidden layers are skipped unless `includeHidden: true`.
- `find_nodes` returns up to 100 matches by default (`limit` up to 1,000). `allPages: true` loads every page first,
  which can be slow in big files.

### Editing

- Every targeting tool takes `nodeIds`, an array even for a single layer. The same change applies to each one.
- Batch results are reported per layer, so one bad id doesn't hide the others:
  `{ changed, failed, results: [{ nodeId, ok, before, after } | { nodeId, ok: false, error }] }`.
- Write tools return before and after values, so the AI can confirm what changed.
- **Each tool call is one undo step.** Press Ctrl+Z / ⌘Z in Figma to roll back the AI's last action.
- Text edits load every font used by the layer first. If a font or style is missing, the error lists the
  styles that are available for that family.
- `set_text` also edits the label of FigJam stickies and shapes with text. Alignment and auto-resize apply to
  regular text layers only.

### Creating

- Without `x`/`y`, new top-level layers are placed in the centre of your current view, so you can see them.
- `parentId` can be a page, frame, group or section. `create_page` returns an id you can use as `parentId`
  without switching pages.
- `create_component` replaces the original layer, so the old id stops existing and the new id is returned.
  Name components like `State=Hover, Size=Large` before `combine_variants` to get proper variant properties.

### Files on disk

- `save_screenshots`, `create_svg` (`path`) and `create_image` read and write files **inside the MCP server's
  working directory** only (normally the project your AI tool has open). Paths that escape it, including
  through symlinks, are refused.
- `create_image` downloads only from public `http(s)` URLs. Local and private network addresses are refused.
  Limits: 20 MB per image, 2 MB per SVG.

### Editors

| Editor | Reading | Editing |
|---|---|---|
| Figma Design | ✓ | ✓ |
| Dev Mode | ✓ (also `select`, `zoom_to`) | Refused: Dev Mode is read-only |
| FigJam | ✓ | Most tools; pages and components are not available |

### Safety

- `delete_nodes` needs an explicit `confirm: true`.
- `run_script` is off unless you turn it on (below).
- The server listens on `127.0.0.1` only and has no remote access.

## Enabling `run_script`

`run_script` runs arbitrary Plugin API code in your file, so it is hidden unless the server is started with
`PIXELWIRE_ALLOW_SCRIPTS=1`:

```json
{
  "mcpServers": {
    "pixelwire": {
      "command": "npx",
      "args": ["-y", "pixelwire-mcp"],
      "env": { "PIXELWIRE_ALLOW_SCRIPTS": "1" }
    }
  }
}
```

The code is the body of an `async` function with `figma` in scope, and its `return` value must be
JSON-serializable. Code that calls `.remove()` is rejected unless you pass `allowRemove: true`. That check guards
against accidents; it is not a security boundary.

If several AI tools run Pixelwire at once, set the variable in each of their configs. The process that holds the
Figma connection refuses scripts unless it was started with the variable too.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PIXELWIRE_PORT` | `4777` | Port the plugin connects to. If you change it, rebuild the plugin with the same `PIXELWIRE_PORT` (for example `PIXELWIRE_PORT=5000 npm run build`) and update `allowedDomains` in `plugin/manifest.json`. |
| `PIXELWIRE_HOST` | `127.0.0.1` | Set `0.0.0.0` only if Figma runs on another machine (a VM or container) on a network you trust. |
| `PIXELWIRE_ALLOW_SCRIPTS` | unset | `1` enables `run_script`. |

## What You Can Build

With the current tools, an AI agent can:

- **Turn a description into a screen.** It can build frames with auto layout, text, shapes, icons (SVG) and images,
  then screenshot the result and refine it.
- **Apply a design system.** It can read your styles and variables, link styles to layers, and build components
  and variant sets.
- **Make bulk edits.** It can rename layers, replace copy, recolor, resize or re-space many layers in one call.
- **Tidy up layouts.** It can arrange layers in grids, move them into frames, group them, and convert loose
  layouts to auto layout.
- **Document designs.** It can export screenshots of frames into your repo and describe what's on the page.
- **Make FigJam edits.** It can read boards, update sticky notes, and add shapes and text.

## Local Development

```bash
npm install
npm run build        # build server and plugin
npm run typecheck    # strict TypeScript for server, plugin sandbox and plugin UI
npm run dev:plugin   # rebuild the plugin on every change
```

After a plugin rebuild, close and re-run the plugin in Figma to load the new code. After a server rebuild,
restart your AI tool, or start a new session, so it launches the new server.

To try the server without an AI tool, run it directly and watch its log:

```bash
node server/dist/index.js
```

### Adding a tool

1. Add the name to `shared/tools.ts` with its mode: `read`, `write` (blocked in Dev Mode) or `local` (server only).
2. Define its input schema (zod) and description in `server/src/tools/<area>.ts`. The description is what the AI
   reads, so say what it does, what it accepts and where it doesn't work.
3. Add the handler to `plugin/src/main/handlers/<area>.ts` (not needed for `local` tools).
4. Run `npm run typecheck && npm run build`, then try it in Figma.

Conventions:

- Target layers with `nodeIds` and report results per layer with `eachNode()`.
- Return before/after values from write tools.
- Throw errors that tell the AI what to do next (`"Several files are open, pass fileKey…"`).
- Destructive actions need an explicit opt-in.

## Structure

```
pixelwire/
├── shared/                      Used by both server and plugin
│   ├── protocol.ts              Message types, port, protocol version
│   └── tools.ts                 Tool list: name → read | write | local
├── server/                      MCP server (Node.js)
│   ├── build.mjs                esbuild → dist/index.js
│   └── src/
│       ├── index.ts             Entry point: stdio transport, startup, shutdown
│       ├── config.ts            Environment settings
│       ├── workspace.ts         Safe file access, public-only image downloads
│       ├── cluster/
│       │   ├── hub.ts           Plugin WebSocket sessions and request/reply matching
│       │   ├── leader.ts        HTTP + WebSocket server owned by the leader process
│       │   └── cluster.ts       Leader election and call routing
│       └── tools/
│           ├── define.ts        Tool definition helper and shared schemas
│           ├── index.ts         Registers every tool with the MCP server
│           ├── read.ts          Reading and screenshots
│           ├── edit.ts          Property, paint, effect, layout and text edits
│           ├── create.ts        Pages, frames, shapes, text, SVG, images, components
│           └── arrange.ts       Arranging, viewport and run_script
└── plugin/                      Figma plugin
    ├── manifest.json
    ├── build.mjs                esbuild → dist/code.js + single-file dist/ui.html
    └── src/
        ├── main/                Plugin sandbox (has the figma API)
        │   ├── index.ts         Dispatch, Dev Mode guard, undo steps, file identity
        │   ├── handlers/        One file per area, mirroring server/src/tools
        │   └── lib/             serialize, paint, color, fonts, layout, nodes
        └── ui/                  Plugin window (has the network)
            ├── ui.html          Status panel markup and styles
            └── ui.ts            WebSocket relay and activity log
```

## How It Works

Pixelwire has three parts that talk in a chain:

1. **The MCP server.** Your AI tool starts it and talks to it over stdio.
2. **The plugin window (UI).** It holds a WebSocket connection to the server.
3. **The plugin sandbox.** The only part that can use the `figma` API.

Figma splits plugins this way on purpose: the sandbox can touch the document but has no network, and the window
has network but can't touch the document. So the window passes messages between the server and the sandbox, and
the sandbox does the actual work.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         FIGMA DESKTOP APP                               │
│                                                                         │
│   ┌───────────────────────┐   postMessage   ┌───────────────────────┐   │
│   │   Plugin sandbox      │ ◀─────────────▶ │   Plugin window (UI)  │   │
│   │   figma.* API         │                 │   status + relay      │   │
│   │   handlers/*          │                 │                       │   │
│   └───────────────────────┘                 └───────────┬───────────┘   │
└─────────────────────────────────────────────────────────┼───────────────┘
                                                          │ WebSocket
                                                          │ ws://localhost:4777/plugin
                                                          ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     PIXELWIRE LEADER  (owns port 4777)                  │
│                                                                         │
│   Hub: one session per open file        Endpoints:                      │
│   • routes calls by fileKey              • /plugin  WebSocket (plugin)  │
│   • matches replies by id                • /health  identity check      │
│   • heartbeat every 20s                  • /relay   calls from followers│
│                                          • /files   connected files     │
└─────────────────────────────────────────────────────────────────────────┘
          ▲  MCP (stdio)                    ▲  HTTP /relay            ▲  HTTP /relay
          │                                 │                         │
┌─────────┴─────────┐             ┌─────────┴─────────┐     ┌─────────┴─────────┐
│   AI tool #1      │             │ PIXELWIRE FOLLOWER│     │ PIXELWIRE FOLLOWER│
│   (Claude Code)   │             │  • relays calls   │     │  • relays calls   │
└───────────────────┘             │  • watches leader │     │  • watches leader │
                                  └─────────▲─────────┘     └─────────▲─────────┘
                                            │ MCP (stdio)             │ MCP (stdio)
                                  ┌─────────┴─────────┐     ┌─────────┴─────────┐
                                  │   AI tool #2      │     │   AI tool #3      │
                                  │   (Cursor)        │     │   (Claude Desktop)│
                                  └───────────────────┘     └───────────────────┘
```

### The protocol

The messages are small JSON objects, defined in `shared/protocol.ts`:

```
plugin ─ hello   { fileKey, fileName, editor, pageName, protocol } ─▶ server
server ─ welcome { serverVersion, protocol }                       ─▶ plugin
server ─ call    { id, tool, args }                                ─▶ plugin
plugin ─ reply   { id, ok: true, result } | { id, ok: false, error } ─▶ server
plugin ─ status  { pageName, selectionCount }                      ─▶ server
```

A tool call goes through these steps:

1. The AI calls a tool.
2. The server checks the arguments with zod and picks the file (by `fileKey`, or the only open file).
3. The server sends a `call` message.
4. The window passes it to the sandbox, which runs the handler with the same name.
5. The `reply` travels back the same way.
6. Calls time out after 2 minutes. If a file closes, its pending calls fail right away with a clear error.

Some tools run entirely in the server process (`local` in `shared/tools.ts`):

- `list_files` reads the server's own list of connected files.
- `save_screenshots` writes the images the plugin sends back to disk.
- `create_svg` and `create_image` load files or URLs in the server first, then send the content to the plugin.

### Several AI tools at once: leader and follower

Each AI client starts its own Pixelwire process, but only one process can own port 4777:

- **At startup**, a process checks `/health`. If another Pixelwire answers, this one becomes a **follower**.
  Otherwise it binds the port and becomes the **leader**.
- **Followers** send their tool calls to the leader over `POST /relay`, so every AI tool shares the same open files.
- **Every 3–5 seconds**, followers check the leader. If it is gone (for example, you closed that AI tool), the
  first follower to notice takes over the port. The plugin reconnects on its own, retrying every 1–5 seconds.

### File identity

Each open file is identified by its `fileKey`. Figma does not always give plugins the real key, so Pixelwire
falls back to a key it stores inside the file. That key stays the same across sessions. In Dev Mode, where the
file can't be written to, it uses a key that lasts only for the session.

### Security

- The server listens on `127.0.0.1` by default.
- The plugin socket accepts only Figma plugin windows. Connections from websites are refused, so a web page
  can't pretend to be the plugin.
- `/relay` and `/files` answer only processes on the same machine that don't send a browser `Origin` header.
  Your browser can't call them.
- File access is limited to the workspace folder, and image downloads to public addresses.

## Troubleshooting

| Problem | Fix |
|---|---|
| Panel stays **Connecting** or **Offline** | The server isn't running. Start your AI tool, or run `npx -y pixelwire-mcp` in a terminal to test. |
| Server log shows `refused socket … origin=…` | The plugin connected with an origin the server doesn't allow. Please open an issue with that line. |
| `No Figma file is connected` | Run the Pixelwire plugin in the file you want to use. |
| `Several files are open, pass fileKey` | Call `list_files` and pass the `fileKey` of the file you mean. |
| `… Dev Mode is read-only` | Switch to the design editor to make edits. |
| `Font style "X" not found` | The error lists the styles that exist; use one of those, or install the font. |
| Port 4777 is taken by another app | Set `PIXELWIRE_PORT` and rebuild the plugin (see [Configuration](#configuration)). |
| Plugin changes don't show up | Close and re-run the plugin in Figma after `npm run build`. |

## Roadmap

- FigJam: stickies, connectors and shapes with text
- Prototyping: reading and editing interactions and flows
- Component instances: swapping and setting component properties
- Variables: creating and binding variables
- Plugin release downloads, so the plugin doesn't need a build step

## License

[MIT](LICENSE) © 2026 Kuruzufun
