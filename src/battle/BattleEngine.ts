import * as THREE from 'three';
import {
  ACTION_LABELS,
  ALL_COUNTRIES,
  COUNTRY_BY_CODE,
  DEFAULT_CASTLE_HP,
  FACTIONS,
  MAX_UNITS_PER_FACTION,
  UNIT_STATS,
  getRandomCountryForFaction,
} from '../config/battleConfig';
import type {
  BattleActionKind,
  BattleLiveEvent,
  CountryDef,
  FactionId,
  RoundSummary,
  UnitKind,
} from '../types/battle';
import type { BattleAudio } from '../audio/BattleAudio';
import type { MedievalArena } from '../world/MedievalArena';
import { UnitFactory, type UnitVisualRig } from '../units/UnitFactory';

interface BattleUnit {
  id: number;
  kind: UnitKind;
  faction: FactionId;
  country: CountryDef;
  username: string;
  hp: number;
  maxHp: number;
  position: THREE.Vector3;
  knockVel: THREE.Vector3;
  bridgeX: number;
  attackTimer: number;
  animPhase: number;
  rig: UnitVisualRig;
}

interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  faction: FactionId;
  damage: number;
  aoe: number;
  username: string;
  country: CountryDef;
  life: number;
}

interface Shockwave {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxRadius: number;
}

export interface BattleCallbacks {
  onBossBanner: (ev: BattleLiveEvent) => void;
  onShake: (amount: number) => void;
  onEventLogged: (ev: BattleLiveEvent) => void;
  onRoundEnd: (summary: RoundSummary) => void;
}

const BOT_NAMES = [
  'carlos_ve',
  'sofi_col',
  'mateo_arg',
  'diego_mx',
  'valen_pe',
  'juan_cl',
  'camila_es',
  'luis_ec',
  'paula_uy',
  'fer_bo',
  'santi_br',
  'dani_rd',
  'leo_pa',
  'ana_py',
  'kevin_gt',
  'mike_us',
];

export class BattleEngine {
  public maxCastleHp = DEFAULT_CASTLE_HP;
  public northCastleHp = DEFAULT_CASTLE_HP;
  public southCastleHp = DEFAULT_CASTLE_HP;
  public botEnabled = true;
  public roundActive = false;

  private readonly scene: THREE.Scene;
  private readonly arena: MedievalArena;
  private readonly audio: BattleAudio;
  private readonly factory: UnitFactory;
  private readonly callbacks: BattleCallbacks;

  private readonly units: BattleUnit[] = [];
  private readonly projectiles: Projectile[] = [];
  private readonly shockwaves: Shockwave[] = [];

  private readonly damageByUser = new Map<string, { damage: number; flag: string }>();
  private readonly damageByCountry = new Map<string, { damage: number; country: CountryDef }>();
  private nextUnitId = 1;
  private botTimer = 0.6;
  private clashSoundCooldown = 0;

  private readonly arrowGeo = new THREE.ConeGeometry(0.18, 1.35, 6);
  private readonly fireballGeo = new THREE.SphereGeometry(0.45, 8, 8);

  constructor(
    scene: THREE.Scene,
    arena: MedievalArena,
    audio: BattleAudio,
    callbacks: BattleCallbacks
  ) {
    this.scene = scene;
    this.arena = arena;
    this.audio = audio;
    this.callbacks = callbacks;
    this.factory = new UnitFactory();
    this.arrowGeo.rotateX(Math.PI / 2);
  }

  public startNewRound(): void {
    this.clearEntities();
    this.northCastleHp = this.maxCastleHp;
    this.southCastleHp = this.maxCastleHp;
    this.damageByUser.clear();
    this.damageByCountry.clear();
    this.roundActive = true;
    this.botTimer = 0.4;
    this.audio.playWarHorn();

    // Seed initial vanguard (4 knights per side) so battlefield is immediately alive!
    for (let i = 0; i < 4; i++) {
      const cN = FACTIONS.north.countries[i];
      const cS = FACTIONS.south.countries[i];
      this.spawnUnit('soldier', 'north', cN, `${cN.code}_Guard`);
      this.spawnUnit('soldier', 'south', cS, `${cS.code}_Guard`);
    }
  }

  public getUnitCounts(): { north: number; south: number } {
    let north = 0;
    let south = 0;
    for (const u of this.units) {
      if (u.faction === 'north') north++;
      else south++;
    }
    return { north, south };
  }

  public handleLiveEvent(ev: BattleLiveEvent): void {
    this.callbacks.onEventLogged(ev);
    if (!this.roundActive) return;

    const country = COUNTRY_BY_CODE.get(ev.countryCode) || getRandomCountryForFaction(ev.faction);
    const meta = ACTION_LABELS[ev.action];

    if (meta.isBoss) {
      this.callbacks.onBossBanner(ev);
    }

    switch (ev.action) {
      case 'soldier':
        this.spawnUnit('soldier', ev.faction, country, ev.username);
        break;
      case 'archer':
        this.spawnUnit('archer', ev.faction, country, ev.username);
        break;
      case 'squad':
        for (let i = 0; i < 5; i++) {
          this.spawnUnit(i === 0 ? 'archer' : 'soldier', ev.faction, country, ev.username);
        }
        break;
      case 'bear':
        this.spawnUnit('bear', ev.faction, country, ev.username);
        this.audio.playBossRoar(false);
        this.callbacks.onShake(0.65);
        this.audio.speak(`¡${ev.username} de ${country.name} invocó un Oso de Guerra!`);
        break;
      case 'giant':
        this.spawnUnit('giant', ev.faction, country, ev.username);
        this.audio.playBossRoar(true);
        this.callbacks.onShake(0.95);
        this.audio.speak(`¡Cuidado! ${ev.username} sacó un Gigante Medieval para ${country.name}!`, true);
        break;
      case 'trex':
        this.spawnUnit('trex', ev.faction, country, ev.username);
        this.audio.playBossRoar(true);
        this.callbacks.onShake(1.45);
        this.audio.speak(`¡Alerta máxima! ${ev.username} invocó un Dinosaurio T-Rex para ${country.name}!`, true);
        break;
      case 'arrow_rain':
        this.spawnArrowRain(ev.faction, country, ev.username);
        this.audio.playImpactSlam();
        this.callbacks.onShake(0.5);
        break;
    }
  }

  public triggerManual(action: BattleActionKind, faction: FactionId, username = 'Simulador'): void {
    const country = getRandomCountryForFaction(faction);
    const meta = ACTION_LABELS[action];
    this.handleLiveEvent({
      id: `sim_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      source: 'simulator',
      username,
      faction,
      countryCode: country.code,
      countryFlag: country.flag,
      countryName: country.name,
      action,
      label: `${meta.icon} ${meta.label}`,
    });
  }

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    if (this.clashSoundCooldown > 0) this.clashSoundCooldown -= clampedDt;

    if (this.roundActive && this.botEnabled) {
      this.botTimer -= clampedDt;
      if (this.botTimer <= 0) {
        this.botTimer = 0.55 + Math.random() * 0.85;
        this.spawnBotEvent();
      }
    }

    // Update Units
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      if (u.hp <= 0) {
        this.scene.remove(u.rig.root);
        this.units.splice(i, 1);
        continue;
      }

      const stats = UNIT_STATS[u.kind];
      if (u.attackTimer > 0) u.attackTimer -= clampedDt;

      // Apply knockback & airborne physics (when Giant / T-Rex launches soldiers!)
      if (u.knockVel.lengthSq() > 0.04 || u.position.y > 0.02) {
        u.position.addScaledVector(u.knockVel, clampedDt);
        u.knockVel.y -= 28 * clampedDt;
        u.knockVel.x *= Math.max(0, 1 - clampedDt * 2.5);
        u.knockVel.z *= Math.max(0, 1 - clampedDt * 2.5);
        if (u.position.y <= 0) {
          u.position.y = 0;
          u.knockVel.set(0, 0, 0);
        }
        u.rig.root.position.copy(u.position);
        continue;
      }

      // Find nearest enemy unit
      let target: BattleUnit | null = null;
      let bestDistSq = Infinity;
      for (const other of this.units) {
        if (other.faction === u.faction || other.hp <= 0) continue;
        const dx = other.position.x - u.position.x;
        const dz = other.position.z - u.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          target = other;
        }
      }

      const enemyCastleZ = u.faction === 'north' ? 39.2 : -39.2;
      const distToCastle = Math.abs(enemyCastleZ - u.position.z);
      const targetDist = target ? Math.sqrt(bestDistSq) : Infinity;

      // Determine movement goal or attack
      if (target && targetDist <= stats.range + UNIT_STATS[target.kind].radius) {
        // Attack enemy unit
        const angle = Math.atan2(target.position.x - u.position.x, target.position.z - u.position.z);
        u.rig.root.rotation.y = angle;
        if (u.attackTimer <= 0) {
          u.attackTimer = stats.attackCooldown;
          this.performUnitAttack(u, target);
        }
        u.rig.weaponArm.rotation.x = Math.sin(u.attackTimer * 14) * 0.9;
      } else if (distToCastle <= stats.range + 2.2) {
        // Siege enemy castle!
        u.rig.root.rotation.y = u.faction === 'north' ? 0 : Math.PI;
        if (u.attackTimer <= 0) {
          u.attackTimer = stats.attackCooldown;
          this.damageCastle(u.faction === 'north' ? 'south' : 'north', stats.damage, u.username, u.country);
        }
        u.rig.weaponArm.rotation.x = Math.sin(u.attackTimer * 14) * 0.9;
      } else {
        // March toward enemy (cross nearest bridge when approaching river!)
        let goalX = target && targetDist < 18 ? target.position.x : u.bridgeX;
        let goalZ = target && targetDist < 18 ? target.position.z : enemyCastleZ;

        // Enforce crossing over one of the 3 bridges if on opposite side of river
        const needsBridge =
          (u.faction === 'north' && u.position.z < 5.5 && goalZ > -5.5) ||
          (u.faction === 'south' && u.position.z > -5.5 && goalZ < 5.5);
        if (needsBridge && Math.abs(u.position.z) < 12) {
          goalX = u.bridgeX;
        }

        const dirX = goalX - u.position.x;
        const dirZ = goalZ - u.position.z;
        const len = Math.hypot(dirX, dirZ) || 1;
        u.position.x += (dirX / len) * stats.speed * clampedDt;
        u.position.z += (dirZ / len) * stats.speed * clampedDt;
        u.position.x = THREE.MathUtils.clamp(u.position.x, -22, 22);

        u.rig.root.rotation.y = Math.atan2(dirX, dirZ);
        u.animPhase += clampedDt * stats.speed * 1.9;
        const swing = Math.sin(u.animPhase) * 0.55;
        u.rig.leftLeg.rotation.x = swing;
        u.rig.rightLeg.rotation.x = -swing;
        u.rig.weaponArm.rotation.x = -swing * 0.4;
      }

      u.rig.root.position.copy(u.position);

      if (u.rig.hpBarFill) {
        const ratio = Math.max(0.01, u.hp / u.maxHp);
        u.rig.hpBarFill.scale.x = ratio;
      }
    }

    // Update Projectiles (Archers & Arrow Rain)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life += clampedDt;
      p.vel.y -= 24 * clampedDt;
      p.pos.addScaledVector(p.vel, clampedDt);
      p.mesh.position.copy(p.pos);
      p.mesh.lookAt(p.pos.clone().add(p.vel));

      if (p.pos.y <= 0.3 || p.life > 4) {
        if (p.aoe > 0) {
          this.spawnShockwave(p.pos.x, p.pos.z, p.aoe, 0xf97316);
        }
        const hitRadius = Math.max(2.2, p.aoe);
        for (const u of this.units) {
          if (u.faction === p.faction || u.hp <= 0) continue;
          if (Math.hypot(u.position.x - p.pos.x, u.position.z - p.pos.z) <= hitRadius) {
            u.hp -= p.damage;
            this.recordDamage(p.username, p.country, p.damage);
          }
        }
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Update Shockwave Rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life += clampedDt;
      if (s.life >= s.maxLife) {
        this.scene.remove(s.mesh);
        (s.mesh.material as THREE.MeshBasicMaterial).dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = s.life / s.maxLife;
      const scale = 0.4 + t * s.maxRadius;
      s.mesh.scale.set(scale, scale, 1);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.75;
    }
  }

  private spawnUnit(kind: UnitKind, faction: FactionId, country: CountryDef, username: string): void {
    const counts = this.getUnitCounts();
    let finalKind = kind;

    // Anti-lag cap: fuse extra regular soldiers into glowing Elite x3 champions!
    const sideCount = faction === 'north' ? counts.north : counts.south;
    if (sideCount >= MAX_UNITS_PER_FACTION && (kind === 'soldier' || kind === 'archer')) {
      const existing = this.units.find((u) => u.faction === faction && u.kind === 'soldier');
      if (existing) {
        existing.hp = Math.min(existing.maxHp * 2.2, existing.hp + 180);
        existing.rig.body.scale.setScalar(1.3);
        return;
      }
      finalKind = 'elite';
    }

    const stats = UNIT_STATS[finalKind];
    const rig = this.factory.createUnitRig(finalKind, faction, country, username);

    const bridgeX = this.arena.bridgeXs[Math.floor(Math.random() * this.arena.bridgeXs.length)];
    const startZ = faction === 'north' ? -36.5 + Math.random() * 2.5 : 36.5 - Math.random() * 2.5;
    const startX = bridgeX * 0.35 + (Math.random() - 0.5) * 8;

    const unit: BattleUnit = {
      id: this.nextUnitId++,
      kind: finalKind,
      faction,
      country,
      username,
      hp: stats.hp,
      maxHp: stats.hp,
      position: new THREE.Vector3(startX, 0, startZ),
      knockVel: new THREE.Vector3(),
      bridgeX,
      attackTimer: Math.random() * 0.4,
      animPhase: Math.random() * Math.PI * 2,
      rig,
    };

    rig.root.position.copy(unit.position);
    this.scene.add(rig.root);
    this.units.push(unit);
  }

  private performUnitAttack(attacker: BattleUnit, primaryTarget: BattleUnit): void {
    const stats = UNIT_STATS[attacker.kind];

    if (attacker.kind === 'archer') {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      const mesh = new THREE.Mesh(this.arrowGeo, mat);
      const start = attacker.position.clone().add(new THREE.Vector3(0, 1.8, 0));
      const to = primaryTarget.position.clone().sub(start);
      const vel = new THREE.Vector3(to.x * 1.4, 9.5, to.z * 1.4);
      mesh.position.copy(start);
      this.scene.add(mesh);
      this.projectiles.push({
        mesh,
        pos: start,
        vel,
        faction: attacker.faction,
        damage: stats.damage,
        aoe: 0,
        username: attacker.username,
        country: attacker.country,
        life: 0,
      });
      return;
    }

    if (stats.aoeRadius > 0) {
      // Boss AoE Ground Slam — physically launches enemy soldiers into the air!
      this.spawnShockwave(
        primaryTarget.position.x,
        primaryTarget.position.z,
        stats.aoeRadius,
        attacker.faction === 'north' ? 0x60a5fa : 0xf87171
      );
      this.audio.playImpactSlam();
      if (stats.isBoss) this.callbacks.onShake(attacker.kind === 'trex' ? 0.45 : 0.25);

      for (const other of this.units) {
        if (other.faction === attacker.faction || other.hp <= 0) continue;
        const dx = other.position.x - primaryTarget.position.x;
        const dz = other.position.z - primaryTarget.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= stats.aoeRadius) {
          other.hp -= stats.damage;
          this.recordDamage(attacker.username, attacker.country, stats.damage);
          if (!UNIT_STATS[other.kind].isBoss) {
            const nx = dist > 0.1 ? dx / dist : (Math.random() - 0.5);
            const nz = dist > 0.1 ? dz / dist : (attacker.faction === 'north' ? 1 : -1);
            other.knockVel.set(nx * stats.knockback * 0.55, 8.5 + stats.knockback * 0.22, nz * stats.knockback * 0.55);
          }
        }
      }
    } else {
      primaryTarget.hp -= stats.damage;
      this.recordDamage(attacker.username, attacker.country, stats.damage);
      if (this.clashSoundCooldown <= 0) {
        this.audio.playSwordClash();
        this.clashSoundCooldown = 0.14;
      }
    }
  }

  private spawnArrowRain(faction: FactionId, country: CountryDef, username: string): void {
    const targetZ = faction === 'north' ? 14 : -14;
    const mat = new THREE.MeshBasicMaterial({ color: 0xff7b1c });
    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(this.fireballGeo, mat);
      const tx = (Math.random() - 0.5) * 32;
      const tz = targetZ + (Math.random() - 0.5) * 24;
      const pos = new THREE.Vector3(tx + (Math.random() - 0.5) * 6, 26 + Math.random() * 14, tz - (faction === 'north' ? 10 : -10));
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.projectiles.push({
        mesh,
        pos,
        vel: new THREE.Vector3(0, -18, faction === 'north' ? 6 : -6),
        faction,
        damage: 75,
        aoe: 4.2,
        username,
        country,
        life: 0,
      });
    }
  }

  private spawnShockwave(x: number, z: number, maxRadius: number, color: number): void {
    const geo = new THREE.RingGeometry(0.65, 1.0, 24);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    );
    mesh.position.set(x, 0.25, z);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, life: 0, maxLife: 0.45, maxRadius });
  }

  private damageCastle(targetFaction: FactionId, amount: number, username: string, country: CountryDef): void {
    if (!this.roundActive) return;
    this.arena.triggerCastleHit(targetFaction);
    this.recordDamage(username, country, amount);

    if (targetFaction === 'north') {
      this.northCastleHp = Math.max(0, this.northCastleHp - amount);
      if (this.northCastleHp <= 0) this.finishRound('south');
    } else {
      this.southCastleHp = Math.max(0, this.southCastleHp - amount);
      if (this.southCastleHp <= 0) this.finishRound('north');
    }
  }

  private finishRound(winner: FactionId): void {
    if (!this.roundActive) return;
    this.roundActive = false;
    this.audio.playVictory();
    this.callbacks.onShake(1.3);

    let mvpUsername = 'Ejército Real';
    let mvpFlag = winner === 'north' ? '🇻🇪' : '🇨🇴';
    let mvpDamage = 0;
    for (const [user, info] of this.damageByUser.entries()) {
      if (info.damage > mvpDamage) {
        mvpDamage = info.damage;
        mvpUsername = user;
        mvpFlag = info.flag;
      }
    }

    let topCountry = getRandomCountryForFaction(winner);
    let topCountryDmg = 0;
    for (const entry of this.damageByCountry.values()) {
      if (entry.country.faction === winner && entry.damage > topCountryDmg) {
        topCountryDmg = entry.damage;
        topCountry = entry.country;
      }
    }

    this.audio.speak(
      `¡Victoria para el ${FACTIONS[winner].name}! MVP ${mvpUsername} de ${topCountry.name}!`,
      true
    );

    this.callbacks.onRoundEnd({
      winner,
      mvpUsername,
      mvpFlag,
      mvpDamage: Math.round(mvpDamage),
      topCountryFlag: topCountry.flag,
      topCountryName: topCountry.name,
    });
  }

  private recordDamage(username: string, country: CountryDef, dmg: number): void {
    const prevU = this.damageByUser.get(username);
    if (prevU) prevU.damage += dmg;
    else this.damageByUser.set(username, { damage: dmg, flag: country.flag });

    const prevC = this.damageByCountry.get(country.code);
    if (prevC) prevC.damage += dmg;
    else this.damageByCountry.set(country.code, { damage: dmg, country });
  }

  private spawnBotEvent(): void {
    const country = ALL_COUNTRIES[Math.floor(Math.random() * ALL_COUNTRIES.length)];
    const user = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
    const r = Math.random();

    let action: BattleActionKind = 'soldier';
    let source: BattleLiveEvent['source'] = 'bot';
    let label = `Comentó "${country.name}"`;

    if (r < 0.62) {
      action = Math.random() < 0.25 ? 'archer' : 'soldier';
      source = 'comment';
    } else if (r < 0.78) {
      action = 'squad';
      source = 'gift';
      label = '🌹 Rosa → Escuadrón x5';
    } else if (r < 0.87) {
      action = 'arrow_rain';
      source = 'like';
      label = '❤️ 40 Likes → Lluvia de Flechas';
    } else if (r < 0.94) {
      action = 'bear';
      source = 'gift';
      label = '🍩 Dona → 🐻 OSO DE GUERRA';
    } else if (r < 0.985) {
      action = 'giant';
      source = 'gift';
      label = '🐕 Regalo → 👹 GIGANTE MEDIEVAL';
    } else {
      action = 'trex';
      source = 'gift';
      label = '🦁 León → 🦖 T-REX COLOSAL';
    }

    this.handleLiveEvent({
      id: `bot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      source,
      username: user,
      faction: country.faction,
      countryCode: country.code,
      countryFlag: country.flag,
      countryName: country.name,
      action,
      label,
    });
  }

  private clearEntities(): void {
    for (const u of this.units) this.scene.remove(u.rig.root);
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    for (const s of this.shockwaves) this.scene.remove(s.mesh);
    this.units.length = 0;
    this.projectiles.length = 0;
    this.shockwaves.length = 0;
  }
}
