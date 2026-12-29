import { ACTION_LABELS, FACTIONS } from '../config/battleConfig';
import type { BattleLiveEvent, GlobalScore, RoundSummary } from '../types/battle';

const SCORE_KEY = 'medieval_countries_battle_score_v1';

export class HudManager {
  public score: GlobalScore;

  private readonly scoreNorth = document.getElementById('score-north')!;
  private readonly scoreSouth = document.getElementById('score-south')!;
  private readonly roundLabel = document.getElementById('round-label')!;
  private readonly northHpText = document.getElementById('north-hp-text')!;
  private readonly southHpText = document.getElementById('south-hp-text')!;
  private readonly northHpBar = document.getElementById('north-hp-bar')!;
  private readonly southHpBar = document.getElementById('south-hp-bar')!;
  private readonly northUnits = document.getElementById('north-units')!;
  private readonly southUnits = document.getElementById('south-units')!;

  private readonly bossBanner = document.getElementById('boss-banner')!;
  private readonly bossIcon = document.getElementById('boss-icon')!;
  private readonly bossUser = document.getElementById('boss-user')!;
  private readonly bossTitle = document.getElementById('boss-title')!;

  private readonly startOverlay = document.getElementById('start-overlay')!;
  private readonly victoryOverlay = document.getElementById('victory-overlay')!;
  private readonly winTitle = document.getElementById('win-title')!;
  private readonly winMvp = document.getElementById('win-mvp')!;
  private readonly winCountry = document.getElementById('win-country')!;
  private readonly winCountdown = document.getElementById('win-countdown')!;

  private bannerTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.score = this.loadScore();
    this.renderScore();
    this.renderCountryStrips();
  }

  private renderCountryStrips(): void {
    const northEl = document.getElementById('north-flags')!;
    const southEl = document.getElementById('south-flags')!;
    northEl.innerHTML = FACTIONS.north.countries
      .map((c) => `<span class="flag-chip">${c.flag} ${c.code}</span>`)
      .join('');
    southEl.innerHTML = FACTIONS.south.countries
      .map((c) => `<span class="flag-chip">${c.flag} ${c.code}</span>`)
      .join('');
  }

  public hideStart(): void {
    this.startOverlay.classList.add('hidden');
  }

  public hideVictory(): void {
    this.victoryOverlay.classList.add('hidden');
  }

  public showBossBanner(ev: BattleLiveEvent): void {
    const meta = ACTION_LABELS[ev.action];
    this.bossIcon.textContent = meta.icon;
    this.bossUser.textContent = `${ev.countryFlag} @${ev.username} (${ev.countryName})`;
    this.bossTitle.textContent = meta.label;
    this.bossBanner.className = `boss-banner ${ev.faction}`;

    this.bossBanner.style.animation = 'none';
    void this.bossBanner.offsetWidth;
    this.bossBanner.style.animation = '';

    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => {
      this.bossBanner.classList.add('hidden');
    }, 3200);
  }

  public showRoundVictory(summary: RoundSummary): void {
    if (summary.winner === 'north') this.score.northWins += 1;
    else this.score.southWins += 1;
    this.score.round += 1;
    this.saveScore();
    this.renderScore();

    this.winTitle.textContent = `¡GANA ${FACTIONS[summary.winner].name}!`;
    this.winTitle.style.color = summary.winner === 'north' ? '#60a5fa' : '#f87171';
    this.winMvp.textContent = `MVP: ${summary.mvpFlag} @${summary.mvpUsername} (${summary.mvpDamage.toLocaleString()} daño)`;
    this.winCountry.textContent = `${summary.topCountryFlag} PAÍS LÍDER: ${summary.topCountryName.toUpperCase()}`;
    this.victoryOverlay.classList.remove('hidden');
  }

  public setCountdown(seconds: number): void {
    this.winCountdown.textContent = `Siguiente ronda en ${seconds}s...`;
  }

  public updateBars(
    northHp: number,
    southHp: number,
    maxHp: number,
    counts: { north: number; south: number }
  ): void {
    this.northHpText.textContent = `${Math.ceil(northHp).toLocaleString()} / ${maxHp.toLocaleString()}`;
    this.southHpText.textContent = `${Math.ceil(southHp).toLocaleString()} / ${maxHp.toLocaleString()}`;
    this.northHpBar.style.width = `${Math.max(0, Math.min(100, (northHp / maxHp) * 100))}%`;
    this.southHpBar.style.width = `${Math.max(0, Math.min(100, (southHp / maxHp) * 100))}%`;
    this.northUnits.textContent = `(${counts.north})`;
    this.southUnits.textContent = `(${counts.south})`;
  }

  private renderScore(): void {
    this.scoreNorth.textContent = String(this.score.northWins);
    this.scoreSouth.textContent = String(this.score.southWins);
    this.roundLabel.textContent = `R${this.score.round}`;
  }

  private loadScore(): GlobalScore {
    try {
      const raw = localStorage.getItem(SCORE_KEY);
      if (raw) {
        const p = JSON.parse(raw) as Partial<GlobalScore>;
        return {
          northWins: Number(p.northWins || 0),
          southWins: Number(p.southWins || 0),
          round: Number(p.round || 1),
        };
      }
    } catch {
      // Ignore storage error
    }
    return { northWins: 0, southWins: 0, round: 1 };
  }

  private saveScore(): void {
    try {
      localStorage.setItem(SCORE_KEY, JSON.stringify(this.score));
    } catch {
      // Ignore storage error
    }
  }
}
