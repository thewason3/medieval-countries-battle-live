import rawFactions from '../../config/factions.json';
import type { BattleActionKind, CountryDef, FactionDef, FactionId, UnitKind, UnitStats } from '../types/battle';

export const DEFAULT_CASTLE_HP = 5000;
export const MAX_UNITS_PER_FACTION = 55;

export const FACTIONS: Record<FactionId, FactionDef> = {
  north: {
    id: 'north',
    name: rawFactions.factions.north.name,
    colorHex: rawFactions.factions.north.colorHex,
    colorInt: 0x2563eb,
    countries: rawFactions.factions.north.countries.map((c) => ({
      ...c,
      faction: 'north' as FactionId,
    })),
  },
  south: {
    id: 'south',
    name: rawFactions.factions.south.name,
    colorHex: rawFactions.factions.south.colorHex,
    colorInt: 0xdc2626,
    countries: rawFactions.factions.south.countries.map((c) => ({
      ...c,
      faction: 'south' as FactionId,
    })),
  },
};

export const ALL_COUNTRIES: CountryDef[] = [
  ...FACTIONS.north.countries,
  ...FACTIONS.south.countries,
];

export const COUNTRY_BY_CODE = new Map<string, CountryDef>(
  ALL_COUNTRIES.map((c) => [c.code, c])
);

export function getRandomCountryForFaction(faction: FactionId): CountryDef {
  const list = FACTIONS[faction].countries;
  return list[Math.floor(Math.random() * list.length)];
}

export function matchCountryFromText(text: string): CountryDef | null {
  const clean = text.trim().toLowerCase();
  if (!clean) return null;
  const tokens = clean.split(/[\s,.;:!?]+/).filter(Boolean);

  for (const country of ALL_COUNTRIES) {
    for (const kw of country.keywords) {
      if (kw.length <= 2) {
        if (tokens.includes(kw) || clean.includes(kw)) {
          if (kw.length === 2 && /^[a-z]+$/.test(kw)) {
            if (tokens.includes(kw)) return country;
          } else {
            return country;
          }
        }
      } else if (clean.includes(kw)) {
        return country;
      }
    }
  }
  return null;
}

export const UNIT_STATS: Record<UnitKind, UnitStats> = {
  soldier: {
    kind: 'soldier',
    label: 'Soldado Medieval',
    icon: '⚔️',
    hp: 130,
    damage: 22,
    speed: 6.4,
    range: 2.3,
    attackCooldown: 0.9,
    aoeRadius: 0,
    knockback: 2.5,
    radius: 0.85,
    isBoss: false,
  },
  elite: {
    kind: 'elite',
    label: 'Caballero Élite x3',
    icon: '👑',
    hp: 360,
    damage: 54,
    speed: 7.0,
    range: 2.7,
    attackCooldown: 0.82,
    aoeRadius: 2.2,
    knockback: 5.0,
    radius: 1.05,
    isBoss: false,
  },
  archer: {
    kind: 'archer',
    label: 'Arquero Real',
    icon: '🏹',
    hp: 95,
    damage: 19,
    speed: 5.8,
    range: 13.5,
    attackCooldown: 1.25,
    aoeRadius: 0,
    knockback: 1.5,
    radius: 0.8,
    isBoss: false,
  },
  bear: {
    kind: 'bear',
    label: 'OSO DE GUERRA',
    icon: '🐻',
    hp: 950,
    damage: 95,
    speed: 8.2,
    range: 3.4,
    attackCooldown: 1.0,
    aoeRadius: 4.5,
    knockback: 12.0,
    radius: 1.7,
    isBoss: true,
  },
  giant: {
    kind: 'giant',
    label: 'GIGANTE MEDIEVAL',
    icon: '👹',
    hp: 1900,
    damage: 165,
    speed: 5.4,
    range: 4.4,
    attackCooldown: 1.35,
    aoeRadius: 6.5,
    knockback: 19.0,
    radius: 2.2,
    isBoss: true,
  },
  trex: {
    kind: 'trex',
    label: 'DINOSAURIO T-REX',
    icon: '🦖',
    hp: 3600,
    damage: 270,
    speed: 7.6,
    range: 5.5,
    attackCooldown: 1.25,
    aoeRadius: 8.8,
    knockback: 26.0,
    radius: 2.8,
    isBoss: true,
  },
};

export const ACTION_LABELS: Record<BattleActionKind, { label: string; icon: string; isBoss: boolean }> = {
  soldier: { label: 'Soldado', icon: '⚔️', isBoss: false },
  archer: { label: 'Arquero', icon: '🏹', isBoss: false },
  squad: { label: 'Escuadrón x5 Caballeros', icon: '🛡️', isBoss: false },
  bear: { label: 'OSO DE GUERRA BLINDADO', icon: '🐻', isBoss: true },
  giant: { label: 'GIGANTE MEDIEVAL', icon: '👹', isBoss: true },
  trex: { label: 'DINOSAURIO T-REX COLOSAL', icon: '🦖', isBoss: true },
  arrow_rain: { label: 'LLUVIA DE FLECHAS DE FUEGO', icon: '🔥', isBoss: true },
};
