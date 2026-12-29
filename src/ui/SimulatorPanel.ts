import type { BattleActionKind, BattleLiveEvent, BridgeStatus, FactionId } from '../types/battle';

export interface SimPanelCallbacks {
  onSpawn: (action: BattleActionKind, faction: FactionId) => void;
  onBotToggle: (enabled: boolean) => void;
  onCastleHpChange: (hp: number) => void;
  onForceRound: () => void;
  onConnectOffline: () => void;
  onConnectTikFinity: () => void;
  onConnectBridgeDirect: (username: string, apiKey: string) => void;
  onConnectBridgeTikFinity: () => void;
}

export class SimulatorPanel {
  private readonly drawer = document.getElementById('sim-drawer')!;
  private readonly botCheckbox = document.getElementById('sim-bot-toggle') as HTMLInputElement;
  private readonly startBotCheckbox = document.getElementById('start-bot-toggle') as HTMLInputElement;
  private readonly hpSelect = document.getElementById('sim-castle-hp') as HTMLSelectElement;
  private readonly statusPill = document.getElementById('conn-status-pill')!;
  private readonly userInput = document.getElementById('input-tiktok-user') as HTMLInputElement;
  private readonly apiKeyInput = document.getElementById('input-euler-key') as HTMLInputElement;
  private readonly logEl = document.getElementById('event-log')!;

  constructor(callbacks: SimPanelCallbacks) {
    document.getElementById('btn-sim-toggle')?.addEventListener('click', () => this.toggle());
    document.getElementById('btn-sim-close')?.addEventListener('click', () => this.close());

    document.querySelectorAll<HTMLButtonElement>('.sim-btn[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action as BattleActionKind;
        const faction = btn.dataset.faction as FactionId;
        if (action && faction) callbacks.onSpawn(action, faction);
      });
    });

    const syncBot = (checked: boolean) => {
      this.botCheckbox.checked = checked;
      this.startBotCheckbox.checked = checked;
      callbacks.onBotToggle(checked);
    };
    this.botCheckbox.addEventListener('change', () => syncBot(this.botCheckbox.checked));
    this.startBotCheckbox.addEventListener('change', () => syncBot(this.startBotCheckbox.checked));

    this.hpSelect.addEventListener('change', () => callbacks.onCastleHpChange(Number(this.hpSelect.value)));
    document.getElementById('btn-force-round')?.addEventListener('click', () => callbacks.onForceRound());

    document.getElementById('btn-conn-offline')?.addEventListener('click', () => callbacks.onConnectOffline());
    document.getElementById('btn-conn-tikfinity')?.addEventListener('click', () => callbacks.onConnectTikFinity());
    document.getElementById('btn-conn-bridge-direct')?.addEventListener('click', () => {
      callbacks.onConnectBridgeDirect(this.userInput.value.trim(), this.apiKeyInput.value.trim());
    });
    document.getElementById('btn-conn-bridge-tf')?.addEventListener('click', () => callbacks.onConnectBridgeTikFinity());
  }

  public toggle(): void {
    this.drawer.classList.toggle('hidden');
  }

  public close(): void {
    this.drawer.classList.add('hidden');
  }

  public updateStatus(status: BridgeStatus): void {
    this.statusPill.textContent = `${status.connected ? '●' : '○'} ${status.detail}`;
    this.statusPill.className = `conn-pill ${status.connected ? 'connected' : 'offline'}`;
  }

  public appendLog(ev: BattleLiveEvent): void {
    const div = document.createElement('div');
    div.className = `log-item ${ev.faction}`;
    div.textContent = `${ev.countryFlag} @${ev.username}: ${ev.label}`;
    this.logEl.prepend(div);
    while (this.logEl.children.length > 25) {
      this.logEl.lastChild?.remove();
    }
  }
}
