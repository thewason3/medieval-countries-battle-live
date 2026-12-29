import fs from 'node:fs';
import path from 'node:path';
import type { BattleActionKind, BattleLiveEvent, FactionId } from '../src/types/battle.ts';

interface CountryCfg {
  code: string;
  name: string;
  flag: string;
  color: string;
  keywords: string[];
}

interface FactionsJson {
  likesThreshold: number;
  factions: {
    north: { id: 'north'; name: string; colorHex: string; countries: CountryCfg[] };
    south: { id: 'south'; name: string; colorHex: string; countries: CountryCfg[] };
  };
  giftTiers: Array<{
    minCoins: number;
    maxCoins: number;
    action: BattleActionKind;
    label: string;
  }>;
}

export class EventNormalizer {
  private readonly cfg: FactionsJson;
  private readonly allCountries: Array<CountryCfg & { faction: FactionId }> = [];
  private readonly viewerCountry = new Map<string, CountryCfg & { faction: FactionId }>();
  private likeAcc = 0;
  private giftStreakSeen = new Map<string, number>();

  constructor(configPath?: string) {
    const resolved = configPath || path.resolve(process.cwd(), 'config/factions.json');
    this.cfg = JSON.parse(fs.readFileSync(resolved, 'utf8')) as FactionsJson;
    for (const c of this.cfg.factions.north.countries) {
      this.allCountries.push({ ...c, faction: 'north' });
    }
    for (const c of this.cfg.factions.south.countries) {
      this.allCountries.push({ ...c, faction: 'south' });
    }
  }

  public getConfig(): FactionsJson {
    return this.cfg;
  }

  public normalizeComment(username: string, comment: string): BattleLiveEvent | null {
    const matched = this.matchCountry(comment);
    if (!matched) return null;
    this.viewerCountry.set(username, matched);

    return {
      id: `live_c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      source: 'comment',
      username,
      faction: matched.faction,
      countryCode: matched.code,
      countryFlag: matched.flag,
      countryName: matched.name,
      action: 'soldier',
      label: `Comentó ${matched.flag} ${matched.name}`,
    };
  }

  public normalizeLike(username: string, likeCount = 1): BattleLiveEvent | null {
    this.likeAcc += Math.max(1, likeCount);
    if (this.likeAcc < this.cfg.likesThreshold) return null;
    this.likeAcc %= this.cfg.likesThreshold;

    const country = this.resolveViewerCountry(username);
    return {
      id: `live_l_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      source: 'like',
      username,
      faction: country.faction,
      countryCode: country.code,
      countryFlag: country.flag,
      countryName: country.name,
      action: 'arrow_rain',
      label: `❤️ ${this.cfg.likesThreshold} Likes → Lluvia de Flechas`,
    };
  }

  public normalizeGift(params: {
    username: string;
    giftName: string;
    coinValue: number;
    repeatCount?: number;
    repeatEnd?: boolean;
    giftType?: number;
  }): BattleLiveEvent | null {
    if (params.giftType === 1 && params.repeatEnd === false) return null;
    const repeat = Math.max(1, params.repeatCount ?? 1);
    const totalCoins = Math.max(1, params.coinValue) * repeat;

    const streakKey = `${params.username}_${params.giftName}`;
    const prev = this.giftStreakSeen.get(streakKey) ?? 0;
    if (repeat <= prev && params.giftType === 1) return null;
    this.giftStreakSeen.set(streakKey, repeat);
    if (this.giftStreakSeen.size > 300) this.giftStreakSeen.clear();

    const country = this.resolveViewerCountry(params.username);
    let action: BattleActionKind = 'squad';
    let tierLabel = 'Escuadrón x5';

    for (const tier of this.cfg.giftTiers) {
      if (totalCoins >= tier.minCoins && totalCoins <= tier.maxCoins) {
        action = tier.action;
        tierLabel = tier.label;
        break;
      }
    }

    return {
      id: `live_g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      source: 'gift',
      username: params.username,
      faction: country.faction,
      countryCode: country.code,
      countryFlag: country.flag,
      countryName: country.name,
      action,
      label: `${params.giftName} (${totalCoins}🪙) → ${tierLabel}`,
      coinValue: totalCoins,
      giftName: params.giftName,
    };
  }

  private resolveViewerCountry(username: string): CountryCfg & { faction: FactionId } {
    const remembered = this.viewerCountry.get(username);
    if (remembered) return remembered;
    return this.allCountries[Math.floor(Math.random() * this.allCountries.length)];
  }

  private matchCountry(text: string): (CountryCfg & { faction: FactionId }) | null {
    const clean = text.trim().toLowerCase();
    if (!clean) return null;
    const tokens = clean.split(/[\s,.;:!?]+/).filter(Boolean);

    for (const c of this.allCountries) {
      for (const kw of c.keywords) {
        if (kw.length === 2 && /^[a-z]+$/.test(kw)) {
          if (tokens.includes(kw)) return c;
        } else if (clean.includes(kw)) {
          return c;
        }
      }
    }
    return null;
  }
}
