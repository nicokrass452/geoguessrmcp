import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { loadServerConfig } from './config.js';
import { AgyRunner } from './agyRunner.js';
import { GameEngine } from './gameEngine.js';
import { createApiRouter } from './routes/api.js';
import { isTrustedOrigin, SessionAuth } from './sessionAuth.js';
import { WsHub } from './wsHub.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function ensureLocalhostNoProxy(): void {
  const existing = (process.env.NO_PROXY || process.env.no_proxy || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const next = Array.from(new Set([...existing, 'localhost', '127.0.0.1']));
  const joined = next.join(',');
  process.env.NO_PROXY = joined;
  process.env.no_proxy = joined;
}

ensureLocalhostNoProxy();

async function main() {
  const config = loadServerConfig();
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const origin = req.header('origin');
    if (origin && !isTrustedOrigin(origin, req.header('host'), config.allowedOrigins)) {
      res.status(403).json({ error: 'Cross-origin request blocked' });
      return;
    }
    next();
  });
  app.use(
    cors({
      origin: (origin, callback) => {
        if (isTrustedOrigin(origin, undefined, config.allowedOrigins)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Player-Id',
        'X-Room-Code',
        'X-Session-Token',
        'X-Session-Auto',
        'X-Agent-Token',
      ],
      exposedHeaders: ['X-Session-Token'],
    })
  );
  app.use(express.json({ limit: '512kb' }));

  const wsHub = new WsHub();
  const engine = new GameEngine(config, wsHub);
  const agyRunner = new AgyRunner(config, engine);
  const sessionAuth = new SessionAuth(config.cacheDir);
  engine.setLifecycleHooks({
    onRoomConfigured: (roomCode, opts) =>
      agyRunner.onRoomConfigured(roomCode, opts),
    onRoundStarted: (roundNum, roomCode) =>
      agyRunner.onRoundStarted(roundNum, roomCode),
    onRoundEnded: (roundNum, roomCode) =>
      agyRunner.onRoundEnded(roundNum, roomCode),
    onMatchReset: (roomCode) => agyRunner.onMatchReset(roomCode),
    onRoomPruned: (roomCode) => agyRunner.onRoomPruned(roomCode),
    getAgyStatus: (roomCode) => agyRunner.getStatus(roomCode),
  });
  await Promise.all([engine.init(), agyRunner.refreshDiscoveredModels()]);

  app.use('/api', createApiRouter(engine, agyRunner, sessionAuth));

  // Serve production frontend if built (`web/dist`)
  const distDir = path.resolve(__dirname, '..', 'dist');
  const distDirAlt = path.resolve(__dirname, '..', '..', 'dist');
  const staticDir = fs.existsSync(distDir)
    ? distDir
    : fs.existsSync(distDirAlt)
      ? distDirAlt
      : null;

  if (staticDir) {
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 256 * 1024,
    handleProtocols: (protocols) =>
      protocols.has('geoarena-v1') ? 'geoarena-v1' : false,
  });
  wsHub.attach(
    wss,
    (socket, meta) => {
      try {
        wsHub.sendTo(socket, {
          type: 'state_sync',
          state: engine.getPublicState(
            meta.roomCode !== 'DEFAULT' ? meta.roomCode : undefined,
            meta.playerId
          ),
        });
      } catch {
        try {
          wsHub.sendTo(socket, {
            type: 'state_sync',
            state: engine.getPublicState(undefined, meta.playerId),
          });
        } catch {
          // Ignore if no room is initialized yet
        }
      }
    },
    (tok) => sessionAuth.verifyToken(tok)?.playerId ?? null,
    (roomCode, playerId) => engine.isTokenBoundPlayer(roomCode, playerId),
    {
      allowedOrigins: config.allowedOrigins,
      extractProtocolToken: (hdr) => sessionAuth.extractTokenFromWsProtocols(hdr),
      verifyAgentToken: (agentId, tok) =>
        engine.verifyAgentTokenOrAllowUnregistered(agentId, tok),
    }
  );

  server.listen(config.port, config.host, () => {
    console.log(
      `[GeoGuessr-MCP Backend] Listening on http://${config.host}:${config.port} (WebSocket at ws://${config.host}:${config.port}/ws)`
    );
    console.log(
      `[GeoGuessr-MCP Backend] Provider mode: ${config.defaultProvider} | Mapillary: ${
        config.mapillaryAccessToken ? 'configured' : 'off'
      } | Google SV: ${config.googleMapsApiKey ? 'configured' : 'off'}`
    );
  });

  const shutdown = () => {
    agyRunner.shutdown();
    wss.close();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
