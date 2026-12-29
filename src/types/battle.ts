export type FactionId = 'north' | 'south';

export type UnitKind = 'soldier' | 'elite' | 'archer' | 'bear' | 'giant' | 'trex';

export type BattleActionKind =
  | 'soldier'
  | 'archer'
  | 'squad'
  | 'bear'
  | 'giant'
  | 'trex'
  | 'arrow_rain';

export interface CountryDef {
  code: string;
  name: string;
  flag: string;
  color: string;
  faction: FactionId;
  keywords: string[];
}

export interface FactionDef {
  id: FactionId;
  name: string;
  colorHex: string;
  colorInt: number;
  countries: CountryDef[];
}

export interface UnitStats {
  kind: UnitKind;
  label: string;
  icon: string;
  hp: number;
  damage: number;
  speed: number;
  range: number;
  attackCooldown: number;
  aoeRadius: number;
  knockback: number;
  radius: number;
  isBoss: boolean;
}

export interface BattleLiveEvent {
  id: string;
  timestamp: number;
  source: 'comment' | 'gift' | 'like' | 'simulator' | 'bot';
  username: string;
  faction: FactionId;
  countryCode: string;
  countryFlag: string;
  countryName: string;
  action: BattleActionKind;
  label: string;
  coinValue?: number;
  giftName?: string;
}

export interface RoundSummary {
  winner: FactionId;
  mvpUsername: string;
  mvpFlag: string;
  mvpDamage: number;
  topCountryFlag: string;
  topCountryName: string;
}

export type ConnectionMode = 'offline' | 'tikfinity_direct' | 'bridge_ws';

export interface BridgeStatus {
  mode: ConnectionMode;
  connected: boolean;
  detail: string;
  activeAdapter?: 'none' | 'tikfinity' | 'tiktok_direct';
  username?: string;
}

export interface GlobalScore {
  northWins: number;
  southWins: number;
  round: number;
}
