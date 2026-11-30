import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { HealthInfo } from '@geoguessr-mcp/shared';
import type { AgyRunner } from '../agyRunner.js';
import type { GameEngine } from '../gameEngine.js';
import type { SessionAuth } from '../sessionAuth.js';

const EffortSchema = z.enum(['low', 'medium', 'high', 'xhigh', 'max', 'ultra']);

const NewMatchSchema = z.object({
  mode: z
    .enum(['1v1', 'ffa', 'pvp_ai', 'pvp', 'solo', 'spectator'])
    .optional(),
  locationMode: z
    .enum(['standard', 'big_cities', 'mountain_regions'])
    .optional(),
  bettingEnabled: z.boolean().optional(),
  startingChips: z.number().int().min(100).max(1_000_000).optional(),
  totalRounds: z.number().int().min(1).max(10).optional(),
  roundDurationSec: z.number().int().min(10).max(900).nullable().optional(),
  provider: z
    .enum(['auto', 'open', 'wikimedia', 'mapillary', 'google'])
    .optional(),
  humanName: z.string().trim().min(1).max(40).optional(),
  playerId: z.string().trim().min(1).max(80).optional(),
  roomCode: z.string().trim().min(1).max(24).optional(),
  selectedModels: z.array(z.string().min(1).max(120)).max(32).optional(),
  defaultEffort: EffortSchema.optional(),
  modelEfforts: z
    .record(z.string().min(1).max(120), EffortSchema)
    .refine((r) => Object.keys(r).length <= 64, 'Too many model effort entries')
    .optional(),
  maxStepsPerRound: z.number().int().min(2).max(20).optional(),
  timeoutSec: z.number().int().min(30).max(300).optional(),
  autoPlayEnabled: z.boolean().optional(),
  autoStart: z.boolean().optional(),
});

const HumanProfileSchema = z.object({
  name: z.string().trim().min(1).max(40),
  roomCode: z.string().trim().min(1).max(24).optional(),
  playerId: z.string().trim().min(1).max(80).optional(),
});

const JoinRoomSchema = z.object({
  playerId: z.string().trim().min(1).max(80).optional(),
  playerName: z.string().trim().min(1).max(40).optional(),
  preserveExistingName: z.boolean().optional(),
});

const SessionSchema = z.object({
  playerId: z.string().trim().min(1).max(80).optional(),
  displayName: z.string().trim().min(1).max(40).optional(),
});

const RoomActionSchema = z.object({
  playerId: z.string().trim().min(1).max(80).optional(),
  roomCode: z.string().trim().min(1).max(24).optional(),
});

const CameraSchema = z.object({
  heading: z.number(),
  pitch: z.number().min(-90).max(90),
  zoom: z.number().min(0).max(3),
  roomCode: z.string().trim().min(1).max(24).optional(),
  playerId: z.string().trim().min(1).max(80).optional(),
});

const MoveSchema = z.object({
  direction: z.enum(['forward', 'backward', 'left', 'right']).optional(),
  nodeId: z.string().min(1).optional(),
  node_id: z.string().min(1).optional(),
  roomCode: z.string().trim().min(1).max(24).optional(),
  playerId: z.string().trim().min(1).max(80).optional(),
});

const GuessSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  reasoning: z.string().max(2000).optional(),
  wager: z.number().int().min(0).optional(),
  roomCode: z.string().trim().min(1).max(24).optional(),
  playerId: z.string().trim().min(1).max(80).optional(),
});

const RegisterAgentSchema = z.object({
  agentId: z.string().min(1).max(80).optional(),
  agentToken: z.string().min(1).max(160).optional(),
  name: z.string().min(1).max(60),
  model: z.string().max(80).optional(),
  transport: z.string().max(40).optional(),
  roomCode: z.string().trim().min(1).max(24).optional(),
});

const AgyConfigSchema = z.object({
  autoPlayEnabled: z.boolean().optional(),
  selectedModels: z.array(z.string().min(1).max(120)).max(32).optional(),
  defaultEffort: EffortSchema.optional(),
  modelEfforts: z
    .record(z.string().min(1).max(120), EffortSchema)
    .refine((r) => Object.keys(r).length <= 64, 'Too many model effort entries')
    .optional(),
  maxStepsPerRound: z.number().int().min(2).max(20).optional(),
  timeoutSec: z.number().int().min(30).max(300).optional(),
  roomCode: z.string().trim().min(1).max(24).optional(),
  playerId: z.string().trim().min(1).max(80).optional(),
});

const AgyTriggerSchema = z.object({
  models: z.array(z.string().min(1).max(120)).max(32).optional(),
  roomCode: z.string().trim().min(1).max(24).optional(),
  playerId: z.string().trim().min(1).max(80).optional(),
});

const McpHeartbeatSchema = z.object({
  transport: z.string().trim().min(1).max(40),
  activeSessions: z.number().int().min(0).optional(),
  agentId: z.string().trim().min(1).max(80).optional(),
});

interface ExtractedContext {
  roomCode?: string;
  playerId?: string;
  tokenVerified: boolean;
  hasRawToken: boolean;
  sessionToken?: string;
  autoIssue: boolean;
}

function extractContext(
  req: Request,
  body?: { roomCode?: string; playerId?: string },
  sessionAuth?: SessionAuth
): ExtractedContext {
  const roomCode =
    body?.roomCode ||
    (typeof req.query.roomCode === 'string' ? req.query.roomCode : undefined) ||
    req.header('x-room-code') ||
    undefined;

  const rawToken = sessionAuth?.extractTokenFromRequest(req);
  const verified = rawToken ? sessionAuth?.verifyToken(rawToken) : null;
  if (verified) {
    return {
      roomCode: roomCode?.trim() || undefined,
      playerId: verified.playerId,
      tokenVerified: true,
      hasRawToken: true,
      sessionToken: rawToken,
      autoIssue: req.header('x-session-auto') === '1',
    };
  }

  const playerId =
    body?.playerId ||
    (typeof req.query.playerId === 'string' ? req.query.playerId : undefined) ||
    req.header('x-player-id') ||
    undefined;
  return {
    roomCode: roomCode?.trim() || undefined,
    playerId: playerId?.trim() || undefined,
    tokenVerified: false,
    hasRawToken: Boolean(rawToken),
    autoIssue: req.header('x-session-auto') === '1',
  };
}

function extractAgentToken(req: Request): string | undefined {
  const headerToken = req.header('x-agent-token')?.trim();
  if (headerToken) return headerToken;
  const auth = req.header('authorization')?.trim();
  if (auth && /^bearer\s+/i.test(auth)) {
    const bearer = auth.replace(/^bearer\s+/i, '').trim();
    if (bearer && !bearer.startsWith('gs1.')) {
      return bearer;
    }
  }
  return undefined;
}

function handleError(res: Response, err: unknown): void {
  const message =
    err instanceof Error ? err.message : 'Unexpected server error';
  const status =
    message.includes('Unknown agentId') ||
    message.includes('Unknown roomCode') ||
    message.includes('Unknown panorama node')
      ? 404
      : message.includes('Only the room host') ||
          message.includes('Valid session token required') ||
          message.includes('Valid agent token required') ||
          message.includes('Live AI POV is only available')
        ? 403
        : message.includes('1v1 mode') ||
            message.includes('AI agents cannot join') ||
            message.includes('Spectator mode is AI-only')
          ? 409
          : message.includes('Too many active rooms')
            ? 429
            : 400;
  res.status(status).json({ error: message });
}

export function createApiRouter(
  engine: GameEngine,
  agyRunner?: AgyRunner,
  sessionAuth?: SessionAuth
): Router {
  const router = Router();
  const getCtx = (
    req: Request,
    body?: { roomCode?: string; playerId?: string }
  ) => extractContext(req, body, sessionAuth);

  router.post('/session', (req: Request, res: Response) => {
    try {
      const parsed = SessionSchema.parse(req.body ?? {});
      const ctx = getCtx(req, { playerId: parsed.playerId });
      if (ctx.tokenVerified && ctx.playerId && ctx.sessionToken) {
        res.json({
          playerId: ctx.playerId,
          sessionToken: ctx.sessionToken,
        });
        return;
      }
      if (!sessionAuth) {
        res.status(503).json({ error: 'Session auth unavailable' });
        return;
      }
      const preferredPlayerId =
        parsed.playerId && !engine.isRegisteredPlayerId(parsed.playerId)
          ? parsed.playerId
          : undefined;
      const issued = sessionAuth.issueSession({
        preferredPlayerId,
      });
      res.json(issued);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/health', (_req: Request, res: Response) => {
    const info: HealthInfo = {
      status: 'ok',
      configuredProviders: {
        open: true,
        wikimedia: engine.config.enableWikimediaFetch,
        mapillary: Boolean(engine.config.mapillaryAccessToken),
        google: Boolean(engine.config.googleMapsApiKey),
      },
      mapillaryAccessToken: null,
      defaultProvider: engine.config.defaultProvider,
      mcpStatus: engine.getMcpStatusSync(),
    };
    res.json(info);
  });

  // Live MCP Status & Heartbeat endpoints
  router.get('/mcp/status', async (_req: Request, res: Response) => {
    try {
      const status = await engine.getMcpStatus();
      res.json(status);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/mcp/heartbeat', (req: Request, res: Response) => {
    try {
      const parsed = McpHeartbeatSchema.parse(req.body ?? {});
      const status = engine.recordMcpHeartbeat(parsed);
      res.json(status);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Match & Public UI endpoints
  router.get('/match', (req: Request, res: Response) => {
    try {
      const ctx = getCtx(req);
      if (
        !ctx.tokenVerified &&
        (ctx.hasRawToken ||
          engine.isTokenBoundPlayer(ctx.roomCode, ctx.playerId))
      ) {
        throw new Error(
          'Valid session token required to access this player state.'
        );
      }
      res.json(engine.getPublicState(ctx.roomCode, ctx.playerId));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/match/new', async (req: Request, res: Response) => {
    try {
      const parsed = NewMatchSchema.parse(req.body ?? {});
      let ctx = getCtx(req, parsed);
      if (!ctx.tokenVerified && ctx.autoIssue && sessionAuth) {
        const preferredPlayerId =
          ctx.playerId && !engine.isRegisteredPlayerId(ctx.playerId)
            ? ctx.playerId
            : undefined;
        const issued = sessionAuth.issueSession({
          preferredPlayerId,
        });
        res.setHeader('X-Session-Token', issued.sessionToken);
        ctx = {
          ...ctx,
          playerId: issued.playerId,
          tokenVerified: true,
          sessionToken: issued.sessionToken,
        };
      }
      const state = await engine.startNewMatch({
        ...parsed,
        roomCode: ctx.roomCode,
        playerId: ctx.playerId,
        tokenVerified: ctx.tokenVerified,
        autoStart: parsed.autoStart ?? true,
      });

      res.json(engine.getPublicState(state.roomCode, ctx.playerId));
    } catch (err) {
      handleError(res, err);
    }
  });

  // Multi-human Room endpoints
  router.post('/rooms', async (req: Request, res: Response) => {
    try {
      const parsed = NewMatchSchema.parse(req.body ?? {});
      let ctx = getCtx(req, parsed);
      if (!ctx.tokenVerified && ctx.autoIssue && sessionAuth) {
        const preferredPlayerId =
          ctx.playerId && !engine.isRegisteredPlayerId(ctx.playerId)
            ? ctx.playerId
            : undefined;
        const issued = sessionAuth.issueSession({
          preferredPlayerId,
        });
        ctx = {
          ...ctx,
          playerId: issued.playerId,
          tokenVerified: true,
          sessionToken: issued.sessionToken,
        };
      }

      const created = await engine.createRoom({
        ...parsed,
        roomCode: parsed.roomCode,
        playerId: ctx.playerId,
        tokenVerified: ctx.tokenVerified,
        autoStart: parsed.autoStart ?? false,
      });

      res.json({
        roomCode: created.roomCode,
        hostPlayerId: created.hostPlayerId,
        ...(ctx.sessionToken ? { sessionToken: ctx.sessionToken } : {}),
        state: engine.getPublicState(created.roomCode, created.hostPlayerId),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/rooms/:code/join', (req: Request, res: Response) => {
    try {
      const parsed = JoinRoomSchema.parse(req.body ?? {});
      const targetRoomCode = String(req.params.code);
      let ctx = getCtx(req, { playerId: parsed.playerId });
      if (ctx.hasRawToken && !ctx.tokenVerified) {
        throw new Error(
          'Valid session token required to join with a session token.'
        );
      }
      if (
        !ctx.tokenVerified &&
        ctx.autoIssue &&
        sessionAuth &&
        !engine.isTokenBoundPlayer(targetRoomCode, ctx.playerId)
      ) {
        const preferredPlayerId =
          ctx.playerId && !engine.isRegisteredPlayerId(ctx.playerId)
            ? ctx.playerId
            : undefined;
        const issued = sessionAuth.issueSession({
          preferredPlayerId,
        });
        ctx = {
          ...ctx,
          playerId: issued.playerId,
          tokenVerified: true,
          sessionToken: issued.sessionToken,
        };
      }

      const joined = engine.joinRoom(targetRoomCode, {
        playerId: ctx.playerId,
        playerName: parsed.playerName || 'Player',
        tokenVerified: ctx.tokenVerified,
        preserveExistingName: parsed.preserveExistingName,
      });
      res.json({
        ...joined,
        ...(ctx.sessionToken ? { sessionToken: ctx.sessionToken } : {}),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/rooms/:code/start', async (req: Request, res: Response) => {
    try {
      const parsed = RoomActionSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      const started = await engine.startRoom(String(req.params.code), {
        playerId: ctx.playerId,
        tokenVerified: ctx.tokenVerified,
      });
      res.json(started);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/rooms/:code/leave', (req: Request, res: Response) => {
    try {
      const parsed = RoomActionSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      const left = engine.leaveRoom(String(req.params.code), {
        playerId: ctx.playerId,
        tokenVerified: ctx.tokenVerified,
      });
      res.json(left);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/match/end-round', (req: Request, res: Response) => {
    try {
      const parsed = RoomActionSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      const state = engine.endCurrentRound(
        'manual',
        ctx.roomCode,
        ctx.playerId,
        ctx.tokenVerified
      );
      res.json(state);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/match/next-round', async (req: Request, res: Response) => {
    try {
      const parsed = RoomActionSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      const state = await engine.advanceToNextRound({
        roomCode: ctx.roomCode,
        playerId: ctx.playerId,
        tokenVerified: ctx.tokenVerified,
      });
      res.json(state);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/leaderboard', (req: Request, res: Response) => {
    try {
      const ctx = getCtx(req);
      res.json(engine.getLeaderboardPayload(ctx.roomCode));
    } catch (err) {
      handleError(res, err);
    }
  });

  // Human player endpoints
  router.post('/human/camera', (req: Request, res: Response) => {
    try {
      const parsed = CameraSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      res.json(
        engine.updateHumanCamera(
          parsed.heading,
          parsed.pitch,
          parsed.zoom,
          ctx
        )
      );
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/human/move', (req: Request, res: Response) => {
    try {
      const parsed = MoveSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      res.json(
        engine.moveHuman({
          direction: parsed.direction,
          nodeId: parsed.nodeId ?? parsed.node_id,
          roomCode: ctx.roomCode,
          playerId: ctx.playerId,
          tokenVerified: ctx.tokenVerified,
        })
      );
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/human/return-to-start', (req: Request, res: Response) => {
    try {
      const parsed = RoomActionSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      res.json(engine.returnHumanToStart(ctx));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/human/profile', (req: Request, res: Response) => {
    try {
      const parsed = HumanProfileSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      res.json(engine.updateHumanProfile(parsed.name, ctx));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/human/guess', (req: Request, res: Response) => {
    try {
      const parsed = GuessSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      res.json(
        engine.submitHumanGuess(parsed.latitude, parsed.longitude, {
          roomCode: ctx.roomCode,
          playerId: ctx.playerId,
          tokenVerified: ctx.tokenVerified,
          wager: parsed.wager,
        })
      );
    } catch (err) {
      handleError(res, err);
    }
  });

  // Equirectangular texture for Human 360° viewer
  router.get(
    '/panoramas/:roundId/:nodeId/equirectangular.jpg',
    async (req: Request, res: Response) => {
      try {
        const { jpeg: jpg, isFallback } =
          await engine.getRoundNodeEquirectangularJpegWithMeta(
            String(req.params.roundId),
            String(req.params.nodeId)
          );
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader(
          'Cache-Control',
          isFallback ? 'no-store' : 'public, max-age=3600'
        );
        res.send(jpg);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  // MCP Agent endpoints
  router.post('/agents/register', (req: Request, res: Response) => {
    try {
      const parsed = RegisterAgentSchema.parse(req.body ?? {});
      const ctx = getCtx(req, { roomCode: parsed.roomCode });
      const agent = engine.registerAgent({
        ...parsed,
        agentToken: parsed.agentToken || extractAgentToken(req),
        roomCode: ctx.roomCode,
      });
      res.json(agent);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.delete('/agents/:agentId', (req: Request, res: Response) => {
    try {
      const agentId = String(req.params.agentId);
      if (engine.getAgentInfo(agentId)) {
        engine.assertAgentAuthorized(agentId, extractAgentToken(req));
        engine.disconnectAgent(agentId);
      }
      res.json({ disconnected: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/agents/:agentId/state', (req: Request, res: Response) => {
    try {
      const agentId = String(req.params.agentId);
      engine.assertAgentAuthorized(agentId, extractAgentToken(req));
      res.json(engine.getAgentState(agentId));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/agents/:agentId/look', async (req: Request, res: Response) => {
    try {
      const agentId = String(req.params.agentId);
      engine.assertAgentAuthorized(agentId, extractAgentToken(req));
      const includeCompassOverlay = Boolean(req.body?.includeCompassOverlay);
      const frame = await engine.getAgentFrame(agentId, {
        includeCompassOverlay,
        recordActivity: true,
      });
      res.json(frame);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post(
    '/agents/:agentId/pan-zoom',
    async (req: Request, res: Response) => {
      try {
        const agentId = String(req.params.agentId);
        engine.assertAgentAuthorized(agentId, extractAgentToken(req));
        const { heading, pitch, zoom } = CameraSchema.parse(req.body ?? {});
        const frame = await engine.panAndZoomAgent(
          agentId,
          heading,
          pitch,
          zoom
        );
        res.json(frame);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  router.post('/agents/:agentId/move', async (req: Request, res: Response) => {
    try {
      const agentId = String(req.params.agentId);
      engine.assertAgentAuthorized(agentId, extractAgentToken(req));
      const parsed = MoveSchema.parse(req.body ?? {});
      const frame = await engine.moveAgent(agentId, {
        direction: parsed.direction,
        nodeId: parsed.nodeId ?? parsed.node_id,
      });
      res.json(frame);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post(
    '/agents/:agentId/return-to-start',
    async (req: Request, res: Response) => {
      try {
        const agentId = String(req.params.agentId);
        engine.assertAgentAuthorized(agentId, extractAgentToken(req));
        const frame = await engine.returnAgentToStart(agentId);
        res.json(frame);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  router.post('/agents/:agentId/guess', (req: Request, res: Response) => {
    try {
      const agentId = String(req.params.agentId);
      engine.assertAgentAuthorized(agentId, extractAgentToken(req));
      const { latitude, longitude, reasoning, wager } = GuessSchema.parse(
        req.body ?? {}
      );
      const result = engine.submitAgentGuess(
        agentId,
        latitude,
        longitude,
        reasoning,
        wager
      );
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get(
    '/agents/:agentId/viewport.jpg',
    async (req: Request, res: Response) => {
      try {
        const jpg = await engine.renderAgentViewportJpeg(
          String(req.params.agentId)
        );
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'no-store');
        res.send(jpg);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  // Autonomous Antigravity CLI (agy) Runner endpoints
  router.get('/agy/status', (req: Request, res: Response) => {
    if (!agyRunner) {
      res.status(501).json({ error: 'AgyRunner is not initialized' });
      return;
    }
    const ctx = getCtx(req);
    res.json(agyRunner.getStatus(ctx.roomCode));
  });

  router.post('/agy/refresh-models', async (req: Request, res: Response) => {
    try {
      if (!agyRunner) {
        res.status(501).json({ error: 'AgyRunner is not initialized' });
        return;
      }
      const ctx = getCtx(req);
      if (sessionAuth && !ctx.tokenVerified) {
        throw new Error('Valid session token required to refresh AI models.');
      }
      const status = await agyRunner.refreshDiscoveredModels(ctx.roomCode);
      engine.notifyStateChanged(ctx.roomCode);
      res.json(status);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/agy/config', (req: Request, res: Response) => {
    try {
      if (!agyRunner) {
        res.status(501).json({ error: 'AgyRunner is not initialized' });
        return;
      }
      const parsed = AgyConfigSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      engine.assertAgyAuthorized(
        ctx.roomCode,
        ctx.playerId,
        ctx.tokenVerified,
        'configure AI opponents',
        Boolean(sessionAuth)
      );
      if (parsed.selectedModels && parsed.selectedModels.length > 0) {
        engine.enableAiInLobbyRoom(ctx.roomCode);
      }
      res.json(
        agyRunner.updateConfig({
          ...parsed,
          roomCode: ctx.roomCode,
        })
      );
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/agy/trigger', (req: Request, res: Response) => {
    try {
      if (!agyRunner) {
        res.status(501).json({ error: 'AgyRunner is not initialized' });
        return;
      }
      const parsed = AgyTriggerSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      engine.assertAgyAuthorized(
        ctx.roomCode,
        ctx.playerId,
        ctx.tokenVerified,
        'summon AI opponents',
        Boolean(sessionAuth)
      );
      res.json(agyRunner.triggerCurrentRound(parsed.models, ctx.roomCode));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/agy/stop', (req: Request, res: Response) => {
    try {
      if (!agyRunner) {
        res.status(501).json({ error: 'AgyRunner is not initialized' });
        return;
      }
      const parsed = RoomActionSchema.parse(req.body ?? {});
      const ctx = getCtx(req, parsed);
      engine.assertAgyAuthorized(
        ctx.roomCode,
        ctx.playerId,
        ctx.tokenVerified,
        'stop AI opponents',
        Boolean(sessionAuth)
      );
      res.json(
        agyRunner.stopAllActiveRuns('Stopped by player', true, ctx.roomCode)
      );
    } catch (err) {
      handleError(res, err);
    }
  });

  return router;
}
