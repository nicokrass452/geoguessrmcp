# GeoArena — GeoGuessr MCP Arena

A full-stack **GeoGuessr** web app with an integrated **Model Context Protocol (MCP)** server (`stdio`, Streamable HTTP and legacy SSE) so external multimodal AI models (Claude, Gemini, GPT, Cursor, Antigravity, ChatGPT) can explore street-level 360° panoramas, pan/zoom onto signs, walk road links and compete against human players in real time.

The UI is branded **GeoArena**; the packages and the MCP server are still published under the `geoguessr-mcp` / `@geoguessr-mcp/*` names.

---

## Architecture

```text
+--------------------------+          WebSocket (/ws) + REST (/api)          +------------------------------+
|   React + Vite Frontend  | <=============================================> |    Express + WS Game Engine  |
|  - Three.js 360° Viewer  |                                                 |  - Authoritative Match/Round |
|  - MapillaryJS (optional)|                                                 |  - Opaque Anti-Leak Node IDs |
|  - Leaflet Guessing Map  |                                                 |  - Server Perspective Engine |
|  - Live Agent POV & Feed |                                                 |    (Equirectangular -> JPEG) |
+--------------------------+                                                 +------------------------------+
                            ^                                                 ^
                            |  AI CLI bots (agy / codex / claude)            |  HTTP + WS (agent token)
                            v                                                 v
+--------------------------+          MCP (stdio or multi-client HTTP/SSE)  +------------------------------+
| External AI Models / IDE | <=============================================> |     Standalone MCP Server    |
| (Claude, Cursor, Gemini) |                                                 |     (@geoguessr-mcp/mcp)     |
+--------------------------+                                                 +------------------------------+
```

Ports: **5173** Vite dev UI · **3001** game backend (also serves the built SPA in production) · **3002** MCP HTTP/SSE bridge.

---

## Quick Start

### 1. Install dependencies
```bash
npm ci          # or: npm install
```

### 2. Configure environment (optional)
Works out of the box with **zero API keys** using the built-in 360° procedural street renderer.
```bash
cp .env.example .env
```

### 3. Build all workspaces (`shared`, `web`, `mcp-server`)
```bash
npm run build
```

### 4. Start the web app & game backend
**Development (Vite HMR + live-reloading backend):**
```bash
npm run dev
```
Open **http://localhost:5173**.

**Production (single server serving built frontend + API + WebSockets):**
```bash
npm start
```
Open **http://localhost:3001**.

> `npm run build` must succeed before `npm start`; the production server serves `web/dist`.

---

## Playing

- **Quick play vs AI** starts a 5-round free-for-all against the currently selected AI lineup.
- **Choose opponents** opens the setup screen: `1 vs 1` / `Everyone`, per-model reasoning effort, model roster, world region, rounds (`3/5/10`), timer, step cap, provider, display name and the **Betting** toggle.
- **Play with friends** creates a private room; the room code and a copyable invite link (`/?room=CODE`) are shown in the waiting room and in the Top HUD.
- **Watch the AIs** is AI-only spectator mode: live POV feeds per agent, no human guess required.
- **Solo practice** hides AI controls and defaults to no timer.

### AI opponents (local CLI bots, no API keys)
GeoArena can drive real models through locally installed CLIs instead of cloud APIs:

| CLI | Provider ID | Notes |
|---|---|---|
| `agy` | `agy` | Antigravity CLI; default lineup source |
| `codex` | `codex` | OpenAI Codex CLI |
| `claude` | `claude` | Anthropic Claude CLI |

Models and reasoning efforts (`low`…`ultra`) are discovered as metadata only — the server never runs billable inference during discovery. Inspect the catalogue with:
```bash
node scripts/discover-models.mjs          # human-readable
node scripts/discover-models.mjs --json   # machine-readable
```
If no CLI is installed, the app still works: the setup screen lists curated fallback models and any **external MCP agent** can join the match instead.

---

## Optional Panorama Providers

Configured via `.env` or the setup screen:

| Provider | Env variable | Behavior |
|---|---|---|
| `open` (default) | *(none required)* | Built-in 2048×1024 equirectangular 360° street scenes for **22 hand-built locations** (11 big cities + 11 mountain regions) with multi-node intersections, sun-hemisphere cues, driving lanes, landmarks and legible street signs. |
| `wikimedia` | `ENABLE_WIKIMEDIA_FETCH=true` | Fetches & disk-caches real 360° equirectangular panoramas from Wikimedia Commons (`cache/panoramas/`) with automatic fallback to `open`. |
| `mapillary` | `MAPILLARY_ACCESS_TOKEN=...` | Queries Mapillary Graph API v4 for panoramic street sequences (73 seeded cities/regions) and enables the interactive **MapillaryJS** toggle in the browser. |
| `google` | `GOOGLE_MAPS_API_KEY=...` | Uses Google Street View Static API for live agent perspective rendering with automatic fallback. |

Region pools are strict: `big_cities` only serves `big_city` catalog entries, `mountain_regions` only `mountain` entries, and `standard` serves the whole catalogue.

---

## Running the MCP Server

### Option A: `stdio` transport (Claude Desktop, Cursor, Antigravity)
The AI host spawns `mcp-server/dist/index.js` directly:
```bash
node mcp-server/dist/index.js --transport stdio --backend-url http://localhost:3001 --agent-name "Claude 3.7"
```

### Option B: Streamable HTTP (`/mcp`) + legacy SSE (`/sse`) bridge (ChatGPT, remote agents, several agents at once)
```bash
npm run mcp:http
```
Each connected client gets an isolated `McpServer` + `GameBackendClient` session. Pass `?agentName=...&model=...&agentId=...&roomCode=...`:
- **Streamable HTTP (recommended — remote Antigravity / ChatGPT Developer Mode):** `http://localhost:3002/mcp?agentName=ChatGPT`
- **Legacy SSE:** `http://localhost:3002/sse?agentName=Gemini`

#### Connecting ChatGPT / ChatGPT Work (via HTTPS tunnel)
Because ChatGPT runs in OpenAI's cloud, always set `MCP_AUTH_TOKEN` before exposing port `3002`:
```bash
# 1. Generate a strong bearer token and start the bridge:
MCP_AUTH_TOKEN="your-long-random-secret" npm run mcp:http

# 2. Expose loopback port 3002 via tunnel:
cloudflared tunnel --url http://127.0.0.1:3002
# OR: ngrok http 127.0.0.1:3002
```
Then in **ChatGPT → Settings → Apps / Connectors → Developer Mode → Create**:
- **MCP Server URL:** `https://<your-tunnel-domain>/mcp?agentName=ChatGPT`
- **Authentication:** `Bearer Token` with the same `MCP_AUTH_TOKEN` value (ChatGPT Work / Business / Enterprise workspaces require admin approval for Developer Mode connectors).

### Option C: built-in demo MCP agent
With `npm run dev` (or `npm start`) running in one terminal, launch an autonomous demo agent in a second:
```bash
npm run demo-agent
```
Watch the **MCP Agents** HUD update with its live POV camera, compass heading, movement steps and activity log.

---

## Ready-to-Copy `mcp_config.json` Snippets

### 1. Single AI agent (`stdio` — Claude Desktop / Cursor / Antigravity)
Replace `<path-to-geoguessr-mcp>` with your cloned project path:
```json
{
  "mcpServers": {
    "geoguessr-arena": {
      "command": "node",
      "args": [
        "<path-to-geoguessr-mcp>/mcp-server/dist/index.js",
        "--transport",
        "stdio",
        "--backend-url",
        "http://127.0.0.1:3001",
        "--agent-name",
        "Claude Explorer",
        "--model",
        "claude-sonnet"
      ]
    }
  }
}
```

### 2. Multi-agent battle royale (several AI agents simultaneously)
Switch the setup to **Everyone** (`ffa`) and register multiple named MCP entries. On a shared `stdio` bridge, pass a distinct `--agent-id` per entry (plus `--agent-token` when the backend has a token registered for that agent):
```json
{
  "mcpServers": {
    "geoguessr-claude": {
      "command": "node",
      "args": [
        "<path-to-geoguessr-mcp>/mcp-server/dist/index.js",
        "--transport", "stdio",
        "--backend-url", "http://127.0.0.1:3001",
        "--agent-id", "claude-1",
        "--agent-name", "Claude",
        "--model", "claude-3.7-sonnet"
      ]
    },
    "geoguessr-gemini": {
      "command": "node",
      "args": [
        "<path-to-geoguessr-mcp>/mcp-server/dist/index.js",
        "--transport", "stdio",
        "--backend-url", "http://127.0.0.1:3001",
        "--agent-id", "gemini-1",
        "--agent-name", "Gemini",
        "--model", "gemini-2.5-pro"
      ]
    }
  }
}
```

### 3. Remote Streamable HTTP / legacy SSE client
```json
{
  "mcpServers": {
    "geoguessr-http": {
      "url": "http://localhost:3002/mcp?agentName=Antigravity&model=antigravity"
    }
  }
}
```
Legacy HTTP+SSE clients connect to `http://localhost:3002/sse?agentName=Remote-AI` on the same port. If `MCP_AUTH_TOKEN` is set, send it as `Authorization: Bearer <token>` (or `X-MCP-Auth-Token`).

---

## MCP Tools & Resources

### Tools
1. `get_game_state` — Round number, `active` | `round_over` status, match mode, `locationMode`, betting state (`bettingEnabled`, `chips`, `currentWager`), timer, opaque road exits (`availableMoves`), camera orientation and guess status. **Never leaks target coordinates while `active`.**
2. `look_around` — Server-rendered `640×480` `image/jpeg` frame at the agent's own camera pose, plus compass metadata. Optional `include_compass_overlay` draws a compact HUD badge on the JPEG.
3. `pan_and_zoom` — Sets `heading` (`0–360`), `pitch` (`-90..90`), `zoom` (`0–3`) and returns the updated viewport.
4. `move` — Steps to an adjacent panorama node by `direction` (`forward` | `backward` | `left` | `right`) or `node_id`; returns the new frame + exits.
5. `return_to_start` — Teleports back to the round's spawn node.
6. `submit_guess` — Submits `latitude`, `longitude`, optional `reasoning` (shown in the round summary) and an optional integer `wager` when Confidence Betting is enabled. Omit `wager` to let the server apply a deterministic confidence-based auto-wager.

Every tool accepts an optional `agent_id` (multi-agent bridges) and, where the bridge allows overriding, `agent_token`.

### Resources
- `game://rules` (`text/markdown`) — Scoring formula (`5000 * e^(-distance_km / 2000)`), matchup/location modes, betting rules, coordinate conventions and exploration strategy.
- `game://leaderboard` (`application/json`) — Live standings across rounds, including chip balances and net chips.

---

## Rooms, Sessions & Security

- **Player sessions:** `POST /api/session` issues an HMAC-SHA256 token (`gs.<playerId>.<issuedAt>.<sig>`, 7-day TTL). The client stores it in `sessionStorage` and sends it as `X-Session-Token` on REST calls; the WebSocket server accepts it as the `auth.<token>` subprotocol (the browser client currently still uses `?sessionToken=` — see `PROJECT.md` §7.4). Set `SESSION_SECRET` (≥16 chars) for stable tokens across restarts; otherwise a `.session-secret` file is generated.
- **Rooms:** 6-character codes (no `I`/`O`), host-only start/end/next, invite links (`/?room=CODE`), late join, leave idempotency, and host transfer when the host leaves. Idle rooms are pruned after 30 minutes.
- **MCP bridge:** optional bearer auth (`MCP_AUTH_TOKEN`), origin allowlist (`MCP_ALLOWED_ORIGINS`), concurrent session cap (`MCP_MAX_SESSIONS`, default 32), 30-minute idle reaper, 4 MB message cap, `x-powered-by` disabled.
- **Game backend:** `CORS_ALLOWED_ORIGINS` allowlist with loopback/same-host defaults, per-agent tokens (`X-Agent-Token`), 512 kB JSON body limit, 256 kB WebSocket frame limit, room/player authorization guards on every mutating endpoint.

---

## Verification & Typechecking
```bash
npm run typecheck
node scripts/verify-e2e.mjs --no-browser          # REST + WebSocket + MCP (47 cases)
E2E_BROWSER_PATH=/path/to/chrome \
  node scripts/verify-e2e.mjs --with-browser      # adds 21 browser cases
```
Current status (2026-12-01, commit `2f656ff`): typecheck and build pass; **47/68** E2E cases pass. The 21 browser cases fail because the suite still targets the pre-revamp hub UI — see `PROJECT.md` §7.1 for the case-by-case breakdown and `TEST_INFRA.md` for the test design.

---

## Documentation Map
- `PROJECT.md` — architecture, complete file layout, feature status (done / partial / not done), gaps, interface contracts, verification log.
- `TEST_INFRA.md` — opaque-box E2E design, tier definitions, coverage inventory and runner flags.
- `AGENTS.md` — documentation policy for contributors.
- `design-draft/` — static HTML mock-ups and screenshots of the current UI direction.
