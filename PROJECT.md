# GeoArena (GeoGuessr-MCP) — Architecture, Status & Roadmap

> **Status verified:** 2026-12-01 against commit `2f656ff` (*Add AGENTS.md to enforce documentation updates on every commit*), 12 commits, clean clone.
> **Status labels:** `DONE` = implemented and covered by a passing automated check · `PARTIAL` = code exists but a documented piece is missing · `NOT DONE` = no implementation in the repository.
> Every claim in §4, §6 and §7 was reproduced by running the commands in §9. Nothing in this file is aspirational; the old roadmap items that turned out to be already implemented were moved into the done column, and the old "full E2E pass" claim was corrected.

## 1. Current State at a Glance

- **Product:** the UI is branded **GeoArena** (`web/index.html` title: *GeoArena · 360° street view vs AI*). The repository, npm workspaces and MCP server are still named `geoguessr-mcp` / `@geoguessr-mcp/*`; the MCP server announces itself as `geoguessr-mcp` v1.0.0.
- **Code:** 3-workspace TypeScript monorepo, ~28.4k lines of hand-written `ts`/`tsx`/`mjs` (excluding `package-lock.json`), plus `design-draft/` HTML mock-ups.
- **Build & types:** `npm ci`, `npm run build` and `npm run typecheck` all pass (see §9).
- **Automated tests:** `node scripts/verify-e2e.mjs --with-browser` runs **68 cases: 47 pass, 21 fail, 0 skipped**. All 21 failures are browser cases and all share one root cause — the suite still targets the hub UI that existed before commit `3195a54` (see §7.1). The non-browser surface (REST, WebSocket, MCP `stdio` / `/mcp` / `/sse`) is **47/47 green**.
- **Manual browser check:** home screen renders with zero page errors; **Quick play vs AI** starts a 5-round FFA match and mounts the arena (minimap, Top HUD, movement controls); **Choose opponents** opens the two-step setup screen (1 vs 1 / Everyone, effort levels, model roster). Details in §9.
- **Not done:** cloud deployment, persistent room state, the browser E2E refresh, Tier 5 adversarial hardening, client-side WebSocket token out of the URL, CI.

## 2. Architecture

GeoArena is a 3-workspace TypeScript monorepo (`shared`, `web`, `mcp-server`):

- **`shared` (`shared/src/`)** — single source of truth for game modes, location/region modes, betting/chip types, multi-human room state, MCP telemetry types, WebSocket message unions, geo math, and `GAME_RULES_MARKDOWN`. Built to `shared/dist/` before `web` and `mcp-server` resolve `@geoguessr-mcp/shared`.
- **`mcp-server` (`mcp-server/src/`)** — standalone MCP server supporting `stdio`, `streamable-http` (`POST/GET/DELETE /mcp`) and legacy `sse` (`/sse` + `/messages`) on port `3002`. Bridges AI clients to the game backend (`http://localhost:3001`) via `GameBackendClient`. Exposes **6 tools** (`get_game_state`, `look_around`, `pan_and_zoom`, `move`, `return_to_start`, `submit_guess` with optional `wager`) and **2 resources** (`game://rules`, `game://leaderboard`), and emits lightweight heartbeats so the backend observes live MCP connectivity per transport. Optional bearer auth via `MCP_AUTH_TOKEN`.
- **`web/server` (`web/server/`)** — Express + `ws` game server on port `3001` (`tsx watch` in dev, `web/dist-server/` in prod):
  - `panorama/`: `LOCATION_CATALOG` (22 hand-built locations), `MAPILLARY_WORLD_SEEDS` (73 seeds), `PanoramaProviderManager` (open / wikimedia / mapillary / google with fallback), `proceduralRenderer` + `equirectangular.ts` + `bitmapFont.ts` for the built-in 2048×1024 360° scenes, and `matchesLocationMode()` strict region filtering (`standard`, `big_cities`, `mountain_regions`).
  - `gameEngine.ts` + `wsHub.ts` + `routes/api.ts` + `agyRunner.ts`: room-scoped multi-human + AI match engine keyed by `roomCode`, all 5 matchup modes (`1v1`/`ffa`/`pvp_ai`/`pvp`/`solo` plus `spectator`), confidence chip betting and settlement, AI-only spectator rounds, atomic pre-match setup, live MCP status telemetry, agent exploration budgets, and room TTL pruning.
  - `sessionAuth.ts`: HMAC-SHA256 player session tokens (`gs.<playerId>.<issuedAt>.<sig>`, 7-day TTL, secret from `SESSION_SECRET` or `.session-secret`).
  - `modelDiscovery.ts`: discovers locally installed AI CLIs (`agy`, `codex`, `claude`) and their model/effort catalogues as metadata only.
- **`web/src` (`web/src/`)** — React 19 + Vite + Tailwind v4 SPA on port `5173` (proxying `/api` and `/ws` to `3001`). Boots into the **GeoArena home hub** (`view: 'home' | 'arena'`, persisted in `sessionStorage`), supports multi-tab room creation/joining via `sessionStorage`-scoped `playerId` + signed `sessionToken`, renders the Top HUD (round/time/score/chips, room-code pill with invite link, menu with **Leave game**), the **SpectatorStage** in AI-only spectator mode, and chip-betting UI across `GuessingMiniMap`, `RoundSummaryOverlay` and `FinalLeaderboardModal`.

## 3. Code Layout (complete)

| Path | Purpose |
|---|---|
| `shared/src/types.ts` | All shared contracts: `GameMode`, `LocationMode`, `McpStatusInfo`, `PublicGameState`, `AgentGameState`, `LeaderboardEntry`, `WsServerMessage`, … |
| `shared/src/geo.ts`, `panorama.ts`, `index.ts` | Haversine + scoring, shared panorama helpers, barrel export |
| `mcp-server/src/index.ts` | CLI entrypoint (`--transport stdio\|http\|sse`, `--backend-url`, `--agent-id/-token`, `--room-code`, `--auth-token`) |
| `mcp-server/src/mcpFactory.ts` | The 6 MCP tools + 2 resources (Zod schemas incl. `wager`, `agent_id`, `agent_token`, `include_compass_overlay`) |
| `mcp-server/src/backendClient.ts` | `GameBackendClient`: REST + agent WS to the backend, heartbeat loop, `sendMcpHeartbeat` |
| `mcp-server/src/sseServer.ts` | Unified HTTP bridge: `/mcp`, `/sse`, `/messages`, `/health`, bearer auth, origin allowlist, session caps & reaper |
| `mcp-server/src/demo-agent.ts` | Built-in autonomous demo agent (`npm run demo-agent`) |
| `web/server/index.ts` | Express bootstrap, `/ws` upgrade, static `dist/` serving, session-auth wiring |
| `web/server/config.ts` | Env loading (`.env`), provider parse, CORS origins, cache dir |
| `web/server/sessionAuth.ts` | HMAC session issue/verify, `X-Session-Token` / `Authorization: Bearer` / `auth.<token>` WS subprotocol extraction, `isTrustedOrigin` |
| `web/server/gameEngine.ts` | Room registry, match/round lifecycle, betting settlement, MCP telemetry, agent budgets, pruning (2,950 lines) |
| `web/server/wsHub.ts` | Room-scoped broadcast, personalised `state_sync`, agent socket accounting, origin/token gates |
| `web/server/routes/api.ts` | All REST endpoints (see §8), Zod schemas, session-token context extraction |
| `web/server/agyRunner.ts` | Room-scoped AI bot runner spawning `agy` / `codex` / `claude` CLIs with per-model MCP config |
| `web/server/modelDiscovery.ts` | CLI binary discovery, model family/badge derivation, curated fallbacks, `discoverCliModels()` |
| `web/server/panorama/catalog.ts` | `LOCATION_CATALOG`: 11 `big_city` + 11 `mountain` locations (2,203 lines) |
| `web/server/panorama/mapillarySeeds.ts` | 73 Mapillary seeds: 56 `big_city` + 17 `mountain` |
| `web/server/panorama/providers.ts` | Provider manager, `matchesLocationMode()`, fallback chain, round-scene build |
| `web/server/panorama/proceduralRenderer.ts` | Procedural 360° street scenes (sky, sun cues, lanes, landmarks, signs) |
| `web/server/panorama/equirectangular.ts` | Equirectangular → perspective frame + JPEG encode |
| `web/server/panorama/bitmapFont.ts` | In-memory bitmap font for legible street signs |
| `web/src/App.tsx` | `home` ↔ `arena` flow, room join-from-URL, reconnect, overlay mounting |
| `web/src/components/WelcomeHub.tsx` | GeoArena home hub + setup sub-view (mode cards, AI lineup, effort, regions, rounds, betting) |
| `web/src/components/WaitingRoomLobby.tsx` | Multi-human waiting room (host start, invite link, roster) |
| `web/src/components/LobbyModal.tsx` | Legacy in-arena setup modal (still mounted from the arena menu) |
| `web/src/components/SettingsModal.tsx` | General settings + **Developer & MCP** tab with copyable stdio/HTTP snippets |
| `web/src/components/TopHud.tsx` | Round/time/score/chips bar, room-code pill + invite copy, menu (settings / developer / leave) |
| `web/src/components/SpectatorStage.tsx` | Multi-POV spectator grid with live `/api/agents/:id/viewport.jpg` feeds |
| `web/src/components/AgentHud.tsx` | AI roster, live status, exploration counters |
| `web/src/components/GuessingMiniMap.tsx` | Leaflet pin map + wager selector/presets |
| `web/src/components/RoundSummaryOverlay.tsx` | Per-round results with `wager` / `chipDelta` / `chipsAfter` |
| `web/src/components/FinalLeaderboardModal.tsx` | Final standings + chip results + Return Home |
| `web/src/components/PanoramaViewer.tsx` | Three.js 360° viewer + optional MapillaryJS |
| `web/src/components/WorldMap.tsx`, `Logo.tsx` | Home hero map projection and brand mark |
| `web/src/lib/playerSession.ts` | `sessionStorage` identity, session token, room invite URLs (`buildRoomInviteUrl`, `getUrlRoomCode`) |
| `web/src/lib/api.ts`, `useGameSocket.ts`, `uiHelpers.ts` | REST client (session header), WS hook, UI metadata/labels |
| `scripts/verify-e2e.mjs` + `scripts/e2e/*` | Opaque-box E2E runner and 4 tiers (68 cases) |
| `scripts/discover-models.mjs` | Standalone CLI model/effort discovery (`--json`) |
| `design-draft/` | Static HTML mock-ups + screenshots of the current UI direction |

## 4. Feature Inventory & Status

| # | Feature | Status | Evidence / notes |
|---|---|---|---|
| 1 | Shared Types & Contracts | **DONE** | `shared/src/types.ts` (360 lines) carries all mode, betting, room, telemetry and WS contracts. `T1-CON-01` passes. |
| 2 | MCP `submit_guess` Wager & Rules | **DONE** | `wager` in `mcpFactory.ts` + `backendClient.submitGuess(..., wager)`; `GAME_RULES_MARKDOWN` documents it. `T1-MCP-01`, `T1-MCP-03` pass. |
| 3 | MCP Bridge Heartbeat & Transport Tracking | **DONE** | `sseServer.ts` sends per-transport heartbeats; `index.ts` starts a 12 s heartbeat for stdio. `T1-MCP-02`, `T1-MCP-04`, `T2-BND-06`, `T2-BND-06B` pass. |
| 4 | Region-Tagged Location Catalog & Mountain Expansion | **DONE** | `catalog.ts`: 11 `big_city` + 11 `mountain` = 22 locations, enough for 10 mountain rounds without repeats. `T1-LOC-01..04`, `T2-BND-08` pass. |
| 5 | Mountain Mapillary Seeds & Strict Pool Filtering | **DONE** | `mapillarySeeds.ts`: 56 city + 17 mountain seeds; `providers.ts:130 matchesLocationMode()` filters all providers. `T1-LOC-02`, `T2-BND-08` pass. |
| 6 | Multi-Room & Multi-Human WS Sync | **DONE** | `GameEngine.rooms` registry, `/api/rooms*`, personalised `state_sync`. `T1-ROOM-01..03`, `T2-BND-14`, `T3-PW-07..12` pass. |
| 7 | 5 Matchup Modes Enforcement | **DONE** | `1v1`, `ffa`, `pvp_ai`, `pvp`, `solo`, `spectator`. `T2-BND-04` (1v1 cap, AI blocked in solo/pvp) and all 18 `T3-PW-*` mode combinations pass. |
| 8 | Confidence Chip Betting & Settlement | **DONE** | Starting chips 1000, validated wagers, deterministic auto-wager, settlement in round summary/leaderboard. `T1-BET-01`, `T2-BND-01`, `T2-BND-05` pass. |
| 9 | Atomic Pre-Match Setup & Return Home Reset | **DONE** | `POST /api/match/new` + `/api/rooms` apply name, lineup, rounds, timer, step cap, provider, region and betting atomically; leaving a room stops its `AgyRunner` runs. `T1-CON-02`, `T2-BND-13` pass. |
| 10 | Backend Live MCP Telemetry | **DONE** | `getMcpStatusSync()` combines agent sockets, heartbeat recency and `/health` probe; exposed via `PublicGameState.mcpStatus` and `GET /api/mcp/status`. `T1-MCP-01/02/04` pass. |
| 11 | Tab-Scoped Client Session & Room API/WS Hooks | **DONE** | `playerSession.ts` (494 lines), `api.ts` session header, room-scoped `useGameSocket`. `T2-BND-14`, `T2-BND-16` pass. |
| 12 | Two-Step Welcome Hub & Pre-Match Setup UI | **DONE (redesigned)** | `WelcomeHub` uses `subView: 'home' \| 'setup'`: home shows Quick play + 4 mode cards + join-by-code; setup shows AI lineup/effort, regions, rounds, timer, step cap, betting, name. Verified manually (§9). |
| 13 | Betting UI & Settlement Overlays | **DONE** | Wager presets in `GuessingMiniMap`, `wager/chipDelta/chipsAfter` in `RoundSummaryOverlay`, chip standings in `FinalLeaderboardModal`. |
| 14 | Top HUD Quick Return Home & Live MCP Badge | **PARTIAL** | Quick Return exists but is a menu item labelled **Leave game** (`data-testid="quick-return-home"`), not a visible button. The live MCP badge moved to the hub (`welcome-mcp-badge`); `TopHud` has no MCP badge. The suite still expects `live-mcp-badge` in the HUD (`T1-SPEC-01`). |
| 15 | AI-Only Spectator Mode Multi-POV Stage | **DONE** | `SpectatorStage.tsx` replaces viewer + minimap, renders per-agent POV JPEGs, headings, step budgets, wagers; rounds complete without a human guess. `T1-SPEC-03` passes. |
| 16 | `App.tsx` Welcome Hub ↔ Arena Flow & `AgentHud` | **DONE** | `view: 'home' \| 'arena'` persisted; mode-aware HUD (`solo`/`pvp` hide AI summon controls; `spectator` mounts `SpectatorStage`); clean Return Home. |
| 17 | Opaque-Box E2E Test Suite & `verify-e2e.mjs` | **PARTIAL** | Runner, harness, 4 tiers and 68 cases exist and work; 47 pass. The 21 browser cases are stale (§7.1), so the suite is not a reliable gate yet. |
| 18 | Full E2E Pass (Tiers 1–4), Browser Verification & Tier 5 Hardening | **NOT DONE** | 21 browser failures; no Tier 5 adversarial suite exists. This is the only milestone-blocking gap besides deployment. |

## 5. Shipped After the Original Plan (not in the old inventory)

| Capability | Status | Where |
|---|---|---|
| Signed player sessions (HMAC, 7-day TTL, `POST /api/session`, `X-Session-Token`) | **DONE** | `web/server/sessionAuth.ts`, `routes/api.ts`, `web/src/lib/api.ts` |
| Room invite URLs + room-code pill with copy link | **DONE** | `playerSession.buildRoomInviteUrl/getUrlRoomCode/syncUrlRoomCode`, `TopHud` |
| Multi-CLI AI opponents (`agy`, `codex`, `claude`) with per-model reasoning effort | **DONE** | `agyRunner.ts`, `modelDiscovery.ts`, `scripts/discover-models.mjs` |
| Settings modal with **Developer & MCP** tab and copyable snippets | **DONE** | `SettingsModal.tsx`, `uiHelpers.MCP_SNIPPET_*` |
| Waiting-room lobby for multi-human rooms (host start, roster, invite) | **DONE** | `WaitingRoomLobby.tsx` |
| Procedural 360° engine (equirectangular perspective, bitmap font, JPEG viewport cache) | **DONE** | `panorama/proceduralRenderer.ts`, `equirectangular.ts`, `bitmapFont.ts` |
| Agent exploration budget surfaced to agents (`explorationCalls`, `maxStepsPerRound`) | **DONE** | `gameEngine.consumeExplorationStep`, `AgentGameState.agentBudget` |
| Security hardening: origin allowlist, per-agent tokens, MCP bearer auth, session/payload caps, idle reaping, room TTL pruning | **DONE** | `sseServer.ts`, `wsHub.ts`, `sessionAuth.ts`, `gameEngine.pruneIdleRooms` |
| GeoArena visual identity + world-map hero | **DONE** | `design-draft/`, `WorldMap.tsx`, `Logo.tsx`, `index.css` |

## 6. Milestones

| # | Name | Scope | Status |
|---|---|---|---|
| M1 | Shared Contracts & MCP Tooling | Features 1–3 | **DONE** |
| M2 | Location & Region Pools | Features 4–5 | **DONE** (was marked `IN_PROGRESS`; 22 catalog locations + 73 seeds + strict filtering verified) |
| M3 | Backend Room Engine, Modes, Betting & MCP Telemetry | Features 6–10 | **DONE** (was `PLANNED`) |
| M4 | Frontend Client Sync & Two-Step Welcome Hub | Features 11–12 | **DONE** (was `PLANNED`; hub redesigned in `3195a54`) |
| M5 | Frontend Betting & Results Overlays | Feature 13 | **DONE** (was `IN_PROGRESS`) |
| M6 | Arena Integration, Top HUD & AI Spectator Stage | Features 14–16 | **DONE except F14** (quick return is menu-only; MCP badge lives on the hub) |
| E2E | Opaque-Box E2E Testing Track | Feature 17 | **PARTIAL** — runner green, 21 browser cases stale |
| M7 | Final Milestone (full E2E pass + Tier 5) | Feature 18 | **NOT DONE** — blocked on E2E refresh; Tier 5 absent |

## 7. Not Done / Known Gaps (ranked by impact)

### 7.1 Browser E2E suite targets a UI that no longer exists — 21/21 browser cases fail
Commit `3195a54` (*Update web frontend components, HUD, and client utilities*) replaced the two-step wizard with the home/setup hub, renamed the mode cards and region labels, moved the MCP badge to the hub and put Quick Return inside the Menu. `scripts/e2e/*` was not updated, so every browser case fails on a removed hook or stale copy:

| Failing cases | Hook the suite waits for | Current reality |
|---|---|---|
| `T1-UI-01`, `T1-SPV-01` | `data-testid="quick-return-home"` visible | Exists only inside the open Menu (**Leave game**) |
| `T1-UI-02` | `data-testid="submode-1v1"` reachable from the old step 1 | Exists in the setup sub-view only (`submode-1v1` / `submode-ffa`) |
| `T1-UI-03` | `data-testid="welcome-next-step"` | Removed — the hub is a single scrollable home with mode cards |
| `T1-SPEC-01` | `data-testid="live-mcp-badge"` | Renamed/moved to `welcome-mcp-badge` on the hub |
| `T1-SPEC-02`, `T2-BND-09/10` | `data-testid="mode-card-pvp"` | PvP is now a sub-mode of **Play with friends** (`friendsWithAi=false`); cards are `mode-card-player_vs_ai/pvp_ai/spectator/solo` |
| `T1-SPV-01`, `T2-BND-12` | `data-testid="location-mountain_regions"` at the old step | Region cards exist in the setup sub-view; labels are **Whole world / Big cities / Mountains** (old copy: "Standard / Big Cities Only / Mountain Regions Only") |
| `T2-BND-11` | assertion on old copy/structure | Assertion mismatch after rebrand |
| `T2-BND-15` | `data-testid="switch-to-join-room"` | Removed — join-by-code is always visible on home |
| All 10 `T4-SCN-*` | `Player vs AI` / `Player vs Player` / `Player vs Player vs AI` / `Spectator` body text | Copy is now **Quick play vs AI / Play with friends / Watch the AIs / Solo practice** |

**Fix:** update the tier 1/2/4 selectors and copy to the new IA (or re-add stable `data-testid`s such as `welcome-next-step`, `live-mcp-badge`, `mode-card-pvp`, `switch-to-join-room`), then re-run `--with-browser`. Until then, do not describe the E2E track as passing. `TEST_INFRA.md` carries the same stale expectations and its coverage table overstates the case counts.

### 7.2 No persistent room state — single process only
`GameEngine` keeps `rooms`, `agentToRoom`, `viewportCache` and heartbeat records in in-memory `Map`s (`gameEngine.ts:218-230`). `pruneIdleRooms()` only deletes stale rooms after 30 min. Consequences: a server restart loses every room, match and chip balance; horizontal scaling requires sticky sessions or `--max-instances=1`; there is no match-history store. A Redis/Firestore layer is still the missing piece.

### 7.3 No cloud deployment artifacts
The repository has no `Dockerfile`, no CI workflow and no `gcloud`/Terraform config; the only runtime health signal is the existing `GET /api/health` endpoint. The server itself is pure Node (`express`, `ws`, `jpeg-js`, `pngjs`) and would containerise easily, but the **AI opponents cannot run in the cloud as written**: `agyRunner.ts` spawns locally installed `agy` / `codex` / `claude` binaries and `modelDiscovery.ts` inspects the local machine. A cloud deployment therefore has no AI lineup unless external MCP clients connect to `/mcp`. The old roadmap's "Part B — cloud-native bots (Vertex AI/Gemini)" remains unimplemented.

### 7.4 Client still sends the session token in the WebSocket query string (partial)
The server already accepts a non-query-string token: `wsHub.ts:66-70` reads `Sec-WebSocket-Protocol: geoarena-v1, auth.<token>` via `sessionAuth.extractTokenFromWsProtocols`. But the browser client (`web/src/lib/useGameSocket.ts:136-138`) still builds `?sessionToken=...` into the URL, so tokens can appear in proxy/CDN access logs. Only `scripts/e2e/harness.mjs` uses the subprotocol path. Fix: pass `['geoarena-v1', 'auth.' + token]` as the WebSocket protocols argument and drop the query parameter.

### 7.5 Referenced documents are missing
`TEST_INFRA.md` cites `ORIGINAL_REQUEST.md` (`R1`–`R3`, Acceptance Criteria) and the previous `PROJECT.md` cited `TEST_READY.md`; neither file exists in the repository. The requirement traceability in `TEST_INFRA.md` therefore cannot be audited from a clean clone.

### 7.6 Minor UI/spec gaps
- The **Betting** toggle is rendered in the solo flow too, although the design intent was to hide it for solo.
- The live MCP status badge is on the hub, not in the Top HUD; the HUD menu only exposes **Developer & MCP** (opens Settings).
- The arena still mounts the legacy `LobbyModal` alongside the new hub setup; the two setup surfaces can drift.

### 7.7 No CI and no Tier 5
- No `.github/workflows` (or equivalent): build, typecheck and E2E run only on a developer machine.
- M7 phase 2 (Tier 5 white-box adversarial hardening, §6) has no implementation.

### 7.8 Build output warning (not a defect)
Vite reports two chunks >500 kB (`index` ~1.0 MB, `mapillary.module` ~1.06 MB before gzip). Code-splitting MapillaryJS/Three.js is not done; the app still loads and runs.

## 8. Interface Contracts

### `shared/src/types.ts`
- `GameMode = '1v1' | 'ffa' | 'pvp_ai' | 'pvp' | 'solo' | 'spectator'`
- `LocationMode = 'standard' | 'big_cities' | 'mountain_regions'`
- `McpStatusInfo = { connected; status: 'connected' | 'bridge_ready' | 'offline'; httpBridgeReachable; activeAgentSockets; activeMcpAgents; transports: string[]; lastActivityAt; agyAvailable }`
- `HumanPlayerView` carries `chips`, `currentWager`, `hasWagered`, `connected`, `isHost`.
- `PlayerInfo` / `AgentGameState` carry `transport`, `chips`, `currentWager`, `hasWagered`, `explorationCalls`, `maxExplorationCalls`; `AgentGameState` adds `locationMode`, `bettingEnabled`, `startingChips`, `agentBudget`.
- `PlayerGuess = { playerId, latitude, longitude, reasoning?, wager?, submittedAt }`
- `RoundPlayerScore = { playerId, name, isHuman, color, model?, guess, distanceKm, score, wager?, chipDelta?, chipsAfter? }`
- `LeaderboardEntry = { rank, playerId, name, isHuman, color, model?, connected, totalScore, roundsPlayed, averageScore, bestRoundScore, chips?, netChips?, roundScores[] }`
- `PublicGameState` adds `roomCode`, `hostPlayerId`, `humans[]`, `locationMode`, `bettingEnabled`, `startingChips`, `mcpStatus`, `agyRunner?`.

### REST (`web/server/routes/api.ts`, mounted at `/api`)
- `POST /session` → `{ playerId, sessionToken }` (issues or re-uses an HMAC token).
- `GET /health` → `HealthInfo` incl. `mcpStatus`.
- `GET /mcp/status`, `POST /mcp/heartbeat` (`{ transport, activeSessions?, agentId? }`).
- `GET /match?roomCode=&playerId=` (also `X-Room-Code` / `X-Player-Id` / `X-Session-Token`).
- `POST /match/new` → `{ mode, locationMode, bettingEnabled, startingChips, totalRounds, roundDurationSec, provider, humanName, playerId, roomCode, selectedModels, defaultEffort, modelEfforts, maxStepsPerRound, timeoutSec, autoPlayEnabled, autoStart }`; may return `X-Session-Token`.
- `POST /rooms`, `/rooms/:code/join`, `/rooms/:code/start`, `/rooms/:code/leave`.
- `POST /match/end-round`, `/match/next-round`; `GET /leaderboard`.
- `POST /human/camera|move|return-to-start|profile|guess` (`/guess` accepts `wager?`).
- `POST /agents/register`, `DELETE /agents/:agentId`, `GET /agents/:agentId/state`, `POST /agents/:agentId/look|pan-zoom|move|return-to-start|guess`, `GET /agents/:agentId/viewport.jpg`.
- `GET /agy/status`, `POST /agy/refresh-models|config|trigger|stop`.

### WebSocket (`/ws`)
- Query: `role=ui|agent&roomCode=&playerId=&playerName=&agentId=`; UI auth via `Sec-WebSocket-Protocol: geoarena-v1, auth.<token>` (preferred) or `?sessionToken=` (current client); agents via `X-Agent-Token`.
- Server frames: personalised `state_sync`, `mcp_status_updated`, `activity_event`, `agent_camera_updated`, `timer_tick`, `round_ended`, `match_ended`.
- Room-scoped broadcasts use `broadcastToRoom` / `broadcastRoomStateSync`; the default room is `ARENA1`.

### MCP (`mcp-server/src/mcpFactory.ts`)
- Tools: `get_game_state`, `look_around` (`include_compass_overlay?`), `pan_and_zoom` (`heading 0–360`, `pitch -90..90`, `zoom 0–3`), `move` (`direction` | `node_id`), `return_to_start`, `submit_guess` (`latitude -90..90`, `longitude -180..180`, `reasoning? ≤2000`, `wager? int ≥ 0`, `agent_id?`, `agent_token?`).
- Resources: `game://rules` (`text/markdown`), `game://leaderboard` (`application/json`).
- HTTP bridge: `/mcp` (Streamable HTTP), `/sse` + `/messages` (legacy), `/health`; `?agentName=&model=&agentId=&roomCode=`; `MCP_AUTH_TOKEN` optional bearer (also `X-MCP-Auth-Token`), `MCP_ALLOWED_ORIGINS`, `MCP_MAX_SESSIONS` (default 32), 30-min idle reaper, 4 MB message cap.

## 9. Verification Log (2026-12-01, clean clone at `2f656ff`)

| # | Command | Result |
|---|---|---|
| 1 | `npm ci` | 312 packages installed, no errors |
| 2 | `npm run typecheck` | Pass (shared + web client + web server + mcp-server) |
| 3 | `npm run build` | Pass; Vite 1,619 modules, 2 chunks >500 kB (warning only) |
| 4 | `node scripts/verify-e2e.mjs --dry-run --require-build` | Build artifacts READY; tiers T1(21) T2(19) T3(18) T4(10); 68 cases selected |
| 5 | `node scripts/verify-e2e.mjs --no-browser` | **47 passed, 0 failed, 21 skipped** (14.8 s) |
| 6 | `E2E_BROWSER_PATH=<chrome> node scripts/verify-e2e.mjs --with-browser` | **47 passed, 21 failed** (193.7 s). T1 15/21, T2 14/19, T3 18/18, T4 0/10. Failures listed in §7.1 |
| 7 | `node scripts/verify-e2e.mjs --list` | Per-feature counts confirm ≥5 Tier 1 and ≥5 Tier 2 cases for every `F1`–`F16` |
| 8 | `node scripts/discover-models.mjs --json` | Runs; reports CLI availability (0 CLIs in this sandbox → curated fallback) |

**Manual browser check (headless Chromium via CDP, production build on `:3101`)**
- Home renders: `GeoArena`, "AI offline" badge, hero, **Quick play vs AI**, **Choose opponents**, **Play with friends**, **Watch the AIs**, **Solo practice**, join-by-code, invite-link hint. `pageErrors: []`.
- **Quick play vs AI** → arena with `Round 1 / 5`, `Time: No limit`, movement buttons (`Forward`/`Backward`/`SW`/`W`/`NW`), `Click map to place pin`, `guess-minimap` present, and the AI panel placeholder `No AI opponents active yet.`
- **Choose opponents** → setup sub-view: "Play vs AI", "Who do you want to play against?", `1 vs 1` / `Everyone`, effort ladder (Low…XHigh), model roster.
- Only console noise: three `THREE.WebGLRenderer` context warnings — expected in a GPU-less headless browser, not an app defect.

> Documentation policy (see `AGENTS.md`): any change to features, setup, configuration, architecture, APIs, MCP tools or test infrastructure must update `README.md`, `PROJECT.md` and/or `TEST_INFRA.md` in the same commit.
