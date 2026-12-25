/** WebSocket endpoint (/ws?token=...): auth, frame limits, rate limiting, heartbeat. */
import type { Server } from 'node:http';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import { CloseCode, DEFLATE_OVER } from '../../shared/index';
import type { Accounts } from './auth';
import type { Game } from './game';
import { logError } from './log';

const MAX_FRAME_BYTES = 4096;
const MAX_MSGS_PER_SEC = 60;
const HEARTBEAT_MS = 30_000;

function rawSize(data: RawData): number {
  if (Array.isArray(data)) return data.reduce((n, b) => n + b.length, 0);
  return data.byteLength;
}

function rawText(data: RawData): string {
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
}

/** getGame: the game running now (a world reset swaps it; each socket stays with the game it joined). */
export function attachWebSocket(server: Server, getGame: () => Game, accounts: Accounts): WebSocketServer {
  // maxPayload is generous so oversized frames are dropped by us (ignored), not fatal to the socket.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024, perMessageDeflate: { threshold: DEFLATE_OVER, serverNoContextTakeover: true, clientNoContextTakeover: true, zlibDeflateOptions: { level: 4 } } });
  const alive = new WeakMap<WebSocket, boolean>();

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => undefined);
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    const token = url.searchParams.get('token');
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, token, url.searchParams.get('lean') === '1'));
  });

  function onConnection(ws: WebSocket, token: string | null, lean: boolean): void {
    ws.on('error', () => undefined);
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));

    const account = accounts.resolveToken(token);
    if (!account) {
      ws.close(CloseCode.InvalidToken, 'invalid token');
      return;
    }
    const game = getGame();
    const session = game.connect(ws, account, lean);

    ws.on('message', (data, isBinary) => {
      if (isBinary || game.sessions.get(session.key) !== session) return;
      if (rawSize(data) > MAX_FRAME_BYTES) return;
      const now = Date.now();
      if (now - session.msgWindowStart >= 1000) {
        session.msgWindowStart = now;
        session.msgCount = 0;
      }
      if (++session.msgCount > MAX_MSGS_PER_SEC) return;
      let msg: unknown;
      try {
        msg = JSON.parse(rawText(data));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof (msg as { t?: unknown }).t !== 'string') return;
      try {
        game.handleMessage(session, msg as Record<string, unknown>);
      } catch (err) {
        logError(`Error handling '${(msg as { t: string }).t}' from ${session.name}:`, err);
      }
    });

    ws.on('close', () => {
      try {
        game.disconnect(session);
      } catch (err) {
        logError('Error on disconnect:', err);
      }
    });
  }

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (alive.get(ws) === false) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      try {
        ws.ping();
      } catch {
        /* ignore */
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();
  wss.on('close', () => clearInterval(heartbeat));

  return wss;
}
