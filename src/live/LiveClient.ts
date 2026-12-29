import { ACTION_LABELS, ALL_COUNTRIES, matchCountryFromText } from '../config/battleConfig';
import type { BattleActionKind, BattleLiveEvent, BridgeStatus, ConnectionMode, CountryDef } from '../types/battle';

export interface LiveClientCallbacks {
  onEvent: (ev: BattleLiveEvent) => void;
  onStatus: (status: BridgeStatus) => void;
}

export class LiveClient {
  private ws: WebSocket | null = null;
  private mode: ConnectionMode = 'offline';
  private callbacks: LiveClientCallbacks;
  private viewerCountry = new Map<string, CountryDef>();
  private likeAcc = 0;

  constructor(callbacks: LiveClientCallbacks) {
    this.callbacks = callbacks;
  }

  public setOffline(): void {
    this.closeSocket();
    this.mode = 'offline';
    this.callbacks.onStatus({
      mode: 'offline',
      connected: false,
      detail: 'Modo Offline / Simulador activo',
      activeAdapter: 'none',
    });
  }

  public connectTikFinityDirect(url = 'ws://127.0.0.1:21213'): void {
    this.closeSocket();
    this.mode = 'tikfinity_direct';
    this.callbacks.onStatus({
      mode: 'tikfinity_direct',
      connected: false,
      detail: `Conectando a TikFinity (${url})...`,
    });

    try {
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.onopen = () => {
        this.callbacks.onStatus({
          mode: 'tikfinity_direct',
          connected: true,
          detail: `TikFinity conectado (${url})`,
          activeAdapter: 'tikfinity',
        });
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as { event?: string; data?: Record<string, unknown> };
          if (msg.event && msg.data) this.parseRawTikFinity(msg.event, msg.data);
        } catch {
          // Ignore malformed packet
        }
      };
      ws.onerror = () => {
        this.callbacks.onStatus({
          mode: 'tikfinity_direct',
          connected: false,
          detail: 'No se detectó TikFinity Desktop en ws://127.0.0.1:21213',
        });
      };
      ws.onclose = () => {
        if (this.mode === 'tikfinity_direct') {
          this.callbacks.onStatus({
            mode: 'tikfinity_direct',
            connected: false,
            detail: 'TikFinity desconectado',
          });
        }
      };
    } catch {
      this.callbacks.onStatus({ mode: 'tikfinity_direct', connected: false, detail: 'Error de WebSocket' });
    }
  }

  public connectBridge(
    bridgeUrl = 'ws://127.0.0.1:8788',
    cmd?: { type: 'connect_tikfinity' | 'connect_direct'; username?: string; apiKey?: string }
  ): void {
    this.closeSocket();
    this.mode = 'bridge_ws';
    this.callbacks.onStatus({
      mode: 'bridge_ws',
      connected: false,
      detail: `Conectando al Bridge Node (${bridgeUrl})...`,
    });

    try {
      const ws = new WebSocket(bridgeUrl);
      this.ws = ws;
      ws.onopen = () => {
        this.callbacks.onStatus({ mode: 'bridge_ws', connected: true, detail: `Bridge conectado (${bridgeUrl})` });
        if (cmd) ws.send(JSON.stringify(cmd));
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as {
            type?: string;
            event?: BattleLiveEvent;
            connected?: boolean;
            detail?: string;
            activeAdapter?: 'none' | 'tikfinity' | 'tiktok_direct';
            username?: string;
          };
          if (msg.type === 'live_event' && msg.event) this.callbacks.onEvent(msg.event);
          else if (msg.type === 'status') {
            this.callbacks.onStatus({
              mode: 'bridge_ws',
              connected: Boolean(msg.connected),
              detail: msg.detail || 'Bridge activo',
              activeAdapter: msg.activeAdapter,
              username: msg.username,
            });
          }
        } catch {
          // Ignore malformed packet
        }
      };
      ws.onerror = () => {
        this.callbacks.onStatus({
          mode: 'bridge_ws',
          connected: false,
          detail: 'Bridge Node no encontrado. Ejecuta "npm run dev:all" en tu PC.',
        });
      };
      ws.onclose = () => {
        if (this.mode === 'bridge_ws') {
          this.callbacks.onStatus({ mode: 'bridge_ws', connected: false, detail: 'Bridge desconectado' });
        }
      };
    } catch {
      this.callbacks.onStatus({ mode: 'bridge_ws', connected: false, detail: 'Error conectando al Bridge' });
    }
  }

  private parseRawTikFinity(event: string, data: Record<string, unknown>): void {
    const username = String(data.uniqueId || data.nickname || 'Viewer');
    if (event === 'chat') {
      const comment = String(data.comment || '');
      const country = matchCountryFromText(comment);
      if (!country) return;
      this.viewerCountry.set(username, country);
      this.callbacks.onEvent({
        id: `tf_c_${Date.now()}`,
        timestamp: Date.now(),
        source: 'comment',
        username,
        faction: country.faction,
        countryCode: country.code,
        countryFlag: country.flag,
        countryName: country.name,
        action: 'soldier',
        label: `Comentó ${country.flag} ${country.name}`,
      });
    } else if (event === 'gift') {
      if (data.giftType === 1 && data.repeatEnd === false) return;
      const giftName = String(data.giftName || 'Gift');
      const coins = Number(data.diamondCount ?? data.coins ?? 1) * Number(data.repeatCount ?? 1);
      const country =
        this.viewerCountry.get(username) || ALL_COUNTRIES[Math.floor(Math.random() * ALL_COUNTRIES.length)];
      let action: BattleActionKind = 'squad';
      if (coins >= 300) action = 'trex';
      else if (coins >= 50) action = 'giant';
      else if (coins >= 10) action = 'bear';
      const meta = ACTION_LABELS[action];
      this.callbacks.onEvent({
        id: `tf_g_${Date.now()}`,
        timestamp: Date.now(),
        source: 'gift',
        username,
        faction: country.faction,
        countryCode: country.code,
        countryFlag: country.flag,
        countryName: country.name,
        action,
        label: `${giftName} → ${meta.icon} ${meta.label}`,
        coinValue: coins,
        giftName,
      });
    } else if (event === 'like') {
      this.likeAcc += Number(data.likeCount ?? 1);
      if (this.likeAcc >= 40) {
        this.likeAcc %= 40;
        const country =
          this.viewerCountry.get(username) || ALL_COUNTRIES[Math.floor(Math.random() * ALL_COUNTRIES.length)];
        this.callbacks.onEvent({
          id: `tf_l_${Date.now()}`,
          timestamp: Date.now(),
          source: 'like',
          username,
          faction: country.faction,
          countryCode: country.code,
          countryFlag: country.flag,
          countryName: country.name,
          action: 'arrow_rain',
          label: '❤️ 40 Likes → Lluvia de Flechas',
        });
      }
    }
  }

  private closeSocket(): void {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }
}
