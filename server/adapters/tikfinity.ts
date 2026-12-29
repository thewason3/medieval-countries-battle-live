import WebSocket from 'ws';
import type { BattleLiveEvent } from '../../src/types/battle.ts';
import type { EventNormalizer } from '../eventNormalizer.ts';

export interface AdapterCallbacks {
  onEvent: (ev: BattleLiveEvent) => void;
  onStatus: (connected: boolean, detail: string) => void;
}

export class TikFinityAdapter {
  private ws: WebSocket | null = null;
  private url: string;
  private normalizer: EventNormalizer;
  private callbacks: AdapterCallbacks;
  private stopped = true;
  private reconnectDelay = 1500;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(url: string, normalizer: EventNormalizer, callbacks: AdapterCallbacks) {
    this.url = url;
    this.normalizer = normalizer;
    this.callbacks = callbacks;
  }

  public connect(customUrl?: string): void {
    if (customUrl) this.url = customUrl;
    this.stopped = false;
    this.reconnectDelay = 1500;
    this.openSocket();
  }

  public disconnect(): void {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.removeAllListeners();
      this.ws.close();
      this.ws = null;
    }
    this.callbacks.onStatus(false, 'TikFinity desconectado');
  }

  private openSocket(): void {
    if (this.stopped) return;
    if (this.ws) {
      this.ws.removeAllListeners();
      this.ws.close();
    }
    this.callbacks.onStatus(false, `Conectando a TikFinity (${this.url})...`);
    try {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      ws.on('open', () => {
        this.reconnectDelay = 1500;
        this.callbacks.onStatus(true, `Conectado a TikFinity (${this.url})`);
      });
      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as { event?: string; data?: Record<string, unknown> };
          if (!msg.event || !msg.data) return;
          const username = String(msg.data.uniqueId || msg.data.nickname || 'Viewer');
          if (msg.event === 'chat') {
            const ev = this.normalizer.normalizeComment(username, String(msg.data.comment || ''));
            if (ev) this.callbacks.onEvent(ev);
          } else if (msg.event === 'gift') {
            const ev = this.normalizer.normalizeGift({
              username,
              giftName: String(msg.data.giftName || 'Gift'),
              coinValue: Number(msg.data.diamondCount ?? msg.data.coins ?? 1),
              repeatCount: Number(msg.data.repeatCount ?? 1),
              repeatEnd: msg.data.repeatEnd === undefined ? true : Boolean(msg.data.repeatEnd),
              giftType: Number(msg.data.giftType ?? 0),
            });
            if (ev) this.callbacks.onEvent(ev);
          } else if (msg.event === 'like') {
            const ev = this.normalizer.normalizeLike(username, Number(msg.data.likeCount ?? 1));
            if (ev) this.callbacks.onEvent(ev);
          }
        } catch {
          // Ignore malformed frame
        }
      });
      ws.on('close', () => {
        if (!this.stopped) {
          this.callbacks.onStatus(false, `TikFinity desconectado. Reintentando...`);
          this.reconnectTimer = setTimeout(() => {
            this.reconnectDelay = Math.min(10000, this.reconnectDelay * 1.5);
            this.openSocket();
          }, this.reconnectDelay);
        }
      });
      ws.on('error', () => {});
    } catch (err) {
      this.callbacks.onStatus(false, `Error TikFinity: ${(err as Error).message}`);
    }
  }
}
