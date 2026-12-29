import 'dotenv/config';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { BattleLiveEvent } from '../src/types/battle.ts';
import { EventNormalizer } from './eventNormalizer.ts';
import { TikFinityAdapter } from './adapters/tikfinity.ts';
import { TikTokDirectAdapter } from './adapters/tiktokDirect.ts';

const BRIDGE_PORT = Number(process.env.BRIDGE_PORT || 8788);
const DEFAULT_TIKFINITY_URL = process.env.TIKFINITY_WS_URL || 'ws://127.0.0.1:21213';
const ENV_TIKTOK_USERNAME = process.env.TIKTOK_USERNAME || '';
const ENV_EULER_API_KEY = process.env.EULER_API_KEY || '';

const normalizer = new EventNormalizer();

let activeAdapter: 'none' | 'tikfinity' | 'tiktok_direct' = 'none';
let adapterConnected = false;
let statusDetail = 'Bridge Medieval listo';

const clients = new Set<WebSocket>();

function broadcast(payload: Record<string, unknown>): void {
  const data = JSON.stringify(payload);
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) client.send(data);
  }
}

function broadcastStatus(): void {
  broadcast({
    type: 'status',
    connected: adapterConnected,
    detail: statusDetail,
    activeAdapter,
    username: directAdapter.getUsername() || undefined,
  });
}

function handleEvent(ev: BattleLiveEvent): void {
  broadcast({ type: 'live_event', event: ev });
}

const tikfinityAdapter = new TikFinityAdapter(DEFAULT_TIKFINITY_URL, normalizer, {
  onEvent: handleEvent,
  onStatus: (connected, detail) => {
    if (activeAdapter !== 'tikfinity') return;
    adapterConnected = connected;
    statusDetail = detail;
    broadcastStatus();
  },
});

const directAdapter = new TikTokDirectAdapter(normalizer, {
  onEvent: handleEvent,
  onStatus: (connected, detail) => {
    if (activeAdapter !== 'tiktok_direct') return;
    adapterConnected = connected;
    statusDetail = detail;
    broadcastStatus();
  },
});

function disconnectAll(): void {
  tikfinityAdapter.disconnect();
  directAdapter.disconnect();
  activeAdapter = 'none';
  adapterConnected = false;
  statusDetail = 'Bridge en espera';
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');

  if (req.url === '/health') {
    res.writeHead(200);
    res.end(JSON.stringify({ ok: true, port: BRIDGE_PORT, activeAdapter, connected: adapterConnected, clients: clients.size }));
    return;
  }
  if (req.url === '/config') {
    res.writeHead(200);
    res.end(JSON.stringify(normalizer.getConfig(), null, 2));
    return;
  }
  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Not found' }));
});

const wss = new WebSocketServer({ server });
wss.on('connection', (ws) => {
  clients.add(ws);
  ws.send(JSON.stringify({ type: 'status', connected: adapterConnected, detail: statusDetail, activeAdapter }));

  ws.on('message', (raw) => {
    try {
      const cmd = JSON.parse(raw.toString()) as { type?: string; username?: string; apiKey?: string; tikfinityUrl?: string };
      if (cmd.type === 'connect_tikfinity') {
        disconnectAll();
        activeAdapter = 'tikfinity';
        tikfinityAdapter.connect(cmd.tikfinityUrl || DEFAULT_TIKFINITY_URL);
      } else if (cmd.type === 'connect_direct') {
        disconnectAll();
        activeAdapter = 'tiktok_direct';
        void directAdapter.connect(cmd.username || ENV_TIKTOK_USERNAME, cmd.apiKey || ENV_EULER_API_KEY);
      } else if (cmd.type === 'disconnect') {
        disconnectAll();
        broadcastStatus();
      }
    } catch {
      // Ignore invalid command
    }
  });

  ws.on('close', () => clients.delete(ws));
});

server.listen(BRIDGE_PORT, '127.0.0.1', () => {
  console.log(`[Medieval TikTok Bridge] Escuchando en http://127.0.0.1:${BRIDGE_PORT} y ws://127.0.0.1:${BRIDGE_PORT}`);
  if (ENV_TIKTOK_USERNAME) {
    activeAdapter = 'tiktok_direct';
    void directAdapter.connect(ENV_TIKTOK_USERNAME, ENV_EULER_API_KEY);
  }
});
