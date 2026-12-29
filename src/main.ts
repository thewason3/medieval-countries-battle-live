import './style.css';
import * as THREE from 'three';
import type { BattleActionKind, FactionId } from './types/battle';
import { BattleAudio } from './audio/BattleAudio';
import { MedievalArena } from './world/MedievalArena';
import { BattleEngine } from './battle/BattleEngine';
import { LiveClient } from './live/LiveClient';
import { HudManager } from './ui/HudManager';
import { SimulatorPanel } from './ui/SimulatorPanel';

const stageWrapper = document.getElementById('stage-wrapper')!;
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48, 9 / 16, 1, 350);

const audio = new BattleAudio();
const arena = new MedievalArena(scene, renderer);
const hud = new HudManager();

let cameraShake = 0;
let camMode: 'siege' | 'iso' = 'siege';
let nextRoundInterval: ReturnType<typeof setInterval> | null = null;

const engine = new BattleEngine(scene, arena, audio, {
  onBossBanner: (ev) => hud.showBossBanner(ev),
  onShake: (amt) => {
    cameraShake = Math.max(cameraShake, amt);
  },
  onEventLogged: (ev) => simPanel.appendLog(ev),
  onRoundEnd: (summary) => {
    hud.showRoundVictory(summary);
    let secs = 7;
    hud.setCountdown(secs);
    if (nextRoundInterval) clearInterval(nextRoundInterval);
    nextRoundInterval = setInterval(() => {
      secs -= 1;
      hud.setCountdown(Math.max(0, secs));
      if (secs <= 0) {
        if (nextRoundInterval) clearInterval(nextRoundInterval);
        startBattleRound();
      }
    }, 1000);
  },
});

const liveClient = new LiveClient({
  onEvent: (ev) => engine.handleLiveEvent(ev),
  onStatus: (status) => simPanel.updateStatus(status),
});

const simPanel = new SimulatorPanel({
  onSpawn: (action, faction) => {
    audio.unlock();
    if (!engine.roundActive) startBattleRound();
    engine.triggerManual(action, faction);
  },
  onBotToggle: (enabled) => {
    engine.botEnabled = enabled;
  },
  onCastleHpChange: (hp) => {
    engine.maxCastleHp = hp;
    startBattleRound();
  },
  onForceRound: () => {
    audio.unlock();
    startBattleRound();
  },
  onConnectOffline: () => liveClient.setOffline(),
  onConnectTikFinity: () => liveClient.connectTikFinityDirect(),
  onConnectBridgeDirect: (username, apiKey) =>
    liveClient.connectBridge('ws://127.0.0.1:8788', { type: 'connect_direct', username, apiKey }),
  onConnectBridgeTikFinity: () =>
    liveClient.connectBridge('ws://127.0.0.1:8788', { type: 'connect_tikfinity' }),
});

function startBattleRound(): void {
  if (nextRoundInterval) {
    clearInterval(nextRoundInterval);
    nextRoundInterval = null;
  }
  hud.hideStart();
  hud.hideVictory();
  engine.startNewRound();
}

document.getElementById('btn-start')?.addEventListener('click', () => {
  audio.unlock();
  startBattleRound();
});

document.getElementById('btn-next-round')?.addEventListener('click', () => {
  audio.unlock();
  startBattleRound();
});

const muteBtn = document.getElementById('btn-mute')!;
muteBtn.addEventListener('click', () => {
  audio.unlock();
  const m = !audio.isMuted();
  audio.setMuted(m);
  muteBtn.textContent = m ? '🔇' : '🔊';
});

const ttsBtn = document.getElementById('btn-tts')!;
ttsBtn.addEventListener('click', () => {
  audio.unlock();
  const next = !audio.isTtsEnabled();
  audio.setTtsEnabled(next);
  ttsBtn.classList.toggle('active', next);
});

document.getElementById('btn-cam')?.addEventListener('click', () => {
  camMode = camMode === 'siege' ? 'iso' : 'siege';
});

// Hotkeys 1-4 (Blue), 5-8 (Red), Tab (Simulator)
const HOTKEYS: Record<string, { action: BattleActionKind; faction: FactionId }> = {
  Digit1: { action: 'squad', faction: 'north' },
  Digit2: { action: 'bear', faction: 'north' },
  Digit3: { action: 'giant', faction: 'north' },
  Digit4: { action: 'trex', faction: 'north' },
  Digit5: { action: 'squad', faction: 'south' },
  Digit6: { action: 'bear', faction: 'south' },
  Digit7: { action: 'giant', faction: 'south' },
  Digit8: { action: 'trex', faction: 'south' },
};

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  if (e.code === 'Tab') {
    e.preventDefault();
    simPanel.toggle();
    return;
  }
  const hk = HOTKEYS[e.code];
  if (hk) {
    audio.unlock();
    if (!engine.roundActive) startBattleRound();
    engine.triggerManual(hk.action, hk.faction, 'TeclaSim');
  }
});

function resizeRenderer(): void {
  const rect = stageWrapper.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resizeRenderer);
resizeRenderer();

const clock = new THREE.Clock();
let camTime = 0;

function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  camTime += dt;

  engine.update(dt);
  arena.update(
    dt,
    engine.northCastleHp / engine.maxCastleHp,
    engine.southCastleHp / engine.maxCastleHp
  );

  // Dynamic elevated 9:16 battlefield camera framing BOTH North Blue & South Red castles + river bridges
  const targetPos =
    camMode === 'siege'
      ? new THREE.Vector3(Math.sin(camTime * 0.25) * 4.0, 82, 68)
      : new THREE.Vector3(42 + Math.sin(camTime * 0.35) * 5, 52, 42);

  camera.position.lerp(targetPos, Math.min(1, dt * 3.5));

  if (cameraShake > 0.01) {
    camera.position.x += (Math.random() - 0.5) * cameraShake * 1.4;
    camera.position.y += (Math.random() - 0.5) * cameraShake * 1.1;
    cameraShake = Math.max(0, cameraShake - dt * 2.4);
  }

  camera.lookAt(0, 1, 5);

  hud.updateBars(engine.northCastleHp, engine.southCastleHp, engine.maxCastleHp, engine.getUnitCounts());
  renderer.render(scene, camera);
}

animate();
