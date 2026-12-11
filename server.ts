import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer } from 'ws';
import type { ClientWsMessage } from './src/shared/protocol.ts';
import { RoomCoordinator } from './server/rooms.ts';
import {
  PlayerStore,
  loadOrCreateSessionSecret,
  normalizePlayerId,
  sanitizeAppearance,
  sanitizeNickname,
} from './server/store.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const SESSION_COOKIE = 'aq_session';

const sessionSecret = loadOrCreateSessionSecret();
const store = new PlayerStore();
const coordinator = new RoomCoordinator(store);

function signSession(playerId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ id: playerId, iat: Date.now() }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', sessionSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string | undefined): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', sessionSecret)
    .update(payload)
    .digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as { id?: string };
    const norm = normalizePlayerId(parsed.id);
    if (norm && store.getPlayer(norm)) return norm;
  } catch {
    return null;
  }
  return null;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    const k = part.slice(0, eq).trim();
    const v = decodeURIComponent(part.slice(eq + 1).trim());
    out[k] = v;
  }
  return out;
}

function extractPlayerId(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const id = verifySessionToken(auth.slice(7).trim());
    if (id) return id;
  }
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies[SESSION_COOKIE]);
}

function setSessionCookie(
  req: express.Request,
  res: express.Response,
  token: string,
): void {
  const isHttps =
    req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'aquarium-tycoon-3d' });
  });

  const execFileAsync = promisify(execFile);
  app.post(
    '/api/convert-trailer-mp4',
    express.raw({ type: 'application/octet-stream', limit: '64mb' }),
    async (req, res) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length < 100) {
        res.status(400).json({ error: 'Empty video payload.' });
        return;
      }
      const id = crypto.randomUUID();
      const inPath = path.join(os.tmpdir(), `aq-raw-${id}.webm`);
      const outPath = path.join(os.tmpdir(), `aq-mp4-${id}.mp4`);
      try {
        await fs.writeFile(inPath, body);
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-i',
            inPath,
            '-vf',
            'scale=trunc(iw/2)*2:trunc(ih/2)*2',
            '-c:v',
            'libx264',
            '-preset',
            'fast',
            '-crf',
            '20',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            outPath,
          ],
          { timeout: 60000 },
        );
        const mp4 = await fs.readFile(outPath);
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="aquarium-tycoon-3d-gameplay.mp4"',
        );
        res.send(mp4);
      } catch (err) {
        console.error('FFmpeg trailer conversion failed:', err);
        res.status(500).json({ error: 'Video conversion failed.' });
      } finally {
        await fs.unlink(inPath).catch(() => {});
        await fs.unlink(outPath).catch(() => {});
      }
    },
  );

  app.get('/api/profile/me', (req, res) => {
    const playerId = extractPlayerId(req);
    if (!playerId) {
      res.status(401).json({ error: 'Not signed in' });
      return;
    }
    const token = signSession(playerId);
    res.json({
      profile: coordinator.buildPublicProfile(playerId),
      wsToken: token,
    });
  });

  app.post('/api/profile/create', (req, res) => {
    const nickname = sanitizeNickname(req.body?.nickname);
    if (nickname.length < 2) {
      res.status(400).json({ error: 'Nickname must be at least 2 characters.' });
      return;
    }
    const appearance = sanitizeAppearance(req.body?.appearance);
    const player = store.createPlayer(nickname, appearance);
    const token = signSession(player.id);
    setSessionCookie(req, res, token);
    res.json({
      profile: coordinator.buildPublicProfile(player.id),
      wsToken: token,
    });
  });

  app.post('/api/profile/login', (req, res) => {
    const id = normalizePlayerId(req.body?.playerId);
    const nickname = sanitizeNickname(req.body?.nickname);
    const player = store.getPlayer(id);
    if (!player || player.nickname.toLowerCase() !== nickname.toLowerCase()) {
      res.status(404).json({
        error: 'No player matches that Player ID and Nickname.',
      });
      return;
    }
    const token = signSession(player.id);
    setSessionCookie(req, res, token);
    res.json({
      profile: coordinator.buildPublicProfile(player.id),
      wsToken: token,
    });
  });

  app.post('/api/profile/update', (req, res) => {
    const playerId = extractPlayerId(req);
    if (!playerId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const player = store.getPlayer(playerId);
    if (!player) {
      res.status(404).json({ error: 'Player not found' });
      return;
    }
    if (req.body?.nickname !== undefined) {
      const nick = sanitizeNickname(req.body.nickname);
      if (nick.length >= 2) player.nickname = nick;
    }
    if (req.body?.appearance !== undefined) {
      player.appearance = sanitizeAppearance(req.body.appearance, player.appearance);
    }
    store.scheduleSave();
    const profile = coordinator.buildPublicProfile(playerId);
    coordinator.sendToPlayer(playerId, { type: 'profile:sync', profile });
    coordinator.notifyFriendsStatus(playerId);
    res.json({ profile });
  });

  app.get('/api/players/search', (req, res) => {
    const playerId = extractPlayerId(req);
    if (!playerId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const matches = store.searchByIdOrName(q, playerId).map((p) => {
      const act = coordinator.getActivity(p.id);
      return {
        id: p.id,
        nickname: p.nickname,
        level: p.progress.level,
        online: coordinator.isOnline(p.id),
        activity: act.activity,
        appearance: p.appearance,
      };
    });
    res.json({ results: matches });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const queryToken = url.searchParams.get('token') ?? undefined;
    const cookies = parseCookies(req.headers.cookie);
    const playerId =
      verifySessionToken(queryToken) ??
      verifySessionToken(cookies[SESSION_COOKIE]);

    if (!playerId) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    coordinator.registerSocket(playerId, ws);

    ws.on('message', (data) => {
      try {
        const parsed = JSON.parse(data.toString('utf8')) as ClientWsMessage;
        if (!parsed || typeof parsed.type !== 'string') return;
        coordinator.handleMessage(playerId, parsed);
      } catch {
        // Ignore malformed payloads
      }
    });

    ws.on('close', () => {
      coordinator.unregisterSocket(playerId, ws);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Aquarium Tycoon 3D server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
