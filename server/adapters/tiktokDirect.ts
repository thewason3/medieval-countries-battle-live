import { ControlEvent, SignConfig, TikTokLiveConnection, WebcastEvent } from 'tiktok-live-connector';
import type { EventNormalizer } from '../eventNormalizer.ts';
import type { AdapterCallbacks } from './tikfinity.ts';

export class TikTokDirectAdapter {
  private connection: TikTokLiveConnection | null = null;
  private normalizer: EventNormalizer;
  private callbacks: AdapterCallbacks;
  private currentUsername = '';

  constructor(normalizer: EventNormalizer, callbacks: AdapterCallbacks) {
    this.normalizer = normalizer;
    this.callbacks = callbacks;
  }

  public getUsername(): string {
    return this.currentUsername;
  }

  public async connect(rawUsername: string, apiKey?: string): Promise<void> {
    this.disconnect();
    const username = rawUsername.trim().replace(/^@/, '');
    if (!username) {
      this.callbacks.onStatus(false, 'Ingresa un @usuario de TikTok válido');
      return;
    }
    this.currentUsername = username;
    if (apiKey && apiKey.trim()) SignConfig.apiKey = apiKey.trim();

    this.callbacks.onStatus(false, `Conectando directo a @${username}...`);
    try {
      const conn = new TikTokLiveConnection(username, {
        processInitialData: false,
        enableExtendedGiftInfo: true,
      });
      this.connection = conn;

      conn.on(ControlEvent.CONNECTED, () => {
        this.callbacks.onStatus(true, `Conectado directo a @${username}`);
      });
      conn.on(ControlEvent.DISCONNECTED, () => {
        this.callbacks.onStatus(false, `Desconectado de @${username}`);
      });
      conn.on(ControlEvent.ERROR, (err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.callbacks.onStatus(false, `Error @${username}: ${msg.slice(0, 120)}`);
      });

      conn.on(WebcastEvent.CHAT, (data: unknown) => {
        const d = (data || {}) as Record<string, unknown>;
        const user = (d.user || {}) as Record<string, unknown>;
        const usernameVal = String(user.uniqueId || user.nickname || d.uniqueId || 'Viewer');
        const ev = this.normalizer.normalizeComment(usernameVal, String(d.comment || ''));
        if (ev) this.callbacks.onEvent(ev);
      });

      conn.on(WebcastEvent.GIFT, (data: unknown) => {
        const d = (data || {}) as Record<string, unknown>;
        const user = (d.user || {}) as Record<string, unknown>;
        const giftDetails = (d.giftDetails || d.extendedGiftInfo || {}) as Record<string, unknown>;
        const usernameVal = String(user.uniqueId || user.nickname || d.uniqueId || 'Viewer');
        const ev = this.normalizer.normalizeGift({
          username: usernameVal,
          giftName: String(giftDetails.giftName || d.giftName || 'Gift'),
          coinValue: Number(giftDetails.diamondCount ?? d.diamondCount ?? 1),
          repeatCount: Number(d.repeatCount ?? 1),
          repeatEnd: d.repeatEnd === undefined ? true : Boolean(d.repeatEnd),
          giftType: Number(giftDetails.giftType ?? d.giftType ?? 0),
        });
        if (ev) this.callbacks.onEvent(ev);
      });

      conn.on(WebcastEvent.LIKE, (data: unknown) => {
        const d = (data || {}) as Record<string, unknown>;
        const user = (d.user || {}) as Record<string, unknown>;
        const usernameVal = String(user.uniqueId || user.nickname || d.uniqueId || 'Viewer');
        const ev = this.normalizer.normalizeLike(usernameVal, Number(d.likeCount ?? 1));
        if (ev) this.callbacks.onEvent(ev);
      });

      await conn.connect();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.callbacks.onStatus(false, `No se pudo conectar a @${username}: ${msg.slice(0, 120)}`);
    }
  }

  public disconnect(): void {
    if (this.connection) {
      try {
        this.connection.disconnect();
      } catch {
        // Ignore
      }
      this.connection = null;
    }
    this.currentUsername = '';
  }
}
