import '@fontsource/baloo-2/500.css';
import '@fontsource/baloo-2/600.css';
import '@fontsource/baloo-2/700.css';
import '@fontsource/baloo-2/800.css';
import './style.css';
import './ui/theme.css';
import './ui/ar.css';
import { GameEngine } from './engine/GameEngine';
import { Hunt3DEngine } from './engine/Hunt3DEngine';
import { Runner3DEngine } from './engine/Runner3DEngine';
import { adManager } from './services/AdManager';
import { audioEngine } from './services/AudioEngine';
import { nativeBridge } from './services/NativeBridge';
import { UIController } from './ui/Screens';

const BOOT_TIPS = [
  'Tip: Blast DJ Singers mid-song for an instant +300 MIC DROP!',
  'Tip: Shoot a diving mosquito just before it bites Dadaji for +50 CLUTCH SAVE!',
  'Tip: Chain 5 hits in a row to ignite FEVER MODE and earn bonus coins!',
  'Tip: Evasive Ninjas dodge red dots—lead your shot slightly ahead!',
];

async function runBootLoader(work: (setProgress: (pct: number, label: string) => void) => Promise<void>): Promise<void> {
  const loader = document.getElementById('app-loader');
  const fill = document.getElementById('loader-bar-fill');
  const pctEl = document.getElementById('loader-percent');
  const statusEl = document.getElementById('loader-status');
  const tipEl = document.getElementById('loader-tip');

  if (tipEl) {
    tipEl.textContent = BOOT_TIPS[Math.floor(Math.random() * BOOT_TIPS.length)];
  }

  const setProgress = (pct: number, label: string): void => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (fill) fill.style.width = `${clamped}%`;
    if (pctEl) pctEl.textContent = `${clamped}%`;
    if (statusEl) statusEl.textContent = label;
  };

  const startedAt = performance.now();
  setProgress(12, 'Preparing midnight room...');
  await work(setProgress);
  setProgress(100, 'Ready to guard Dadaji!');

  // Ensure a crisp, intentional minimum display so launch feels cohesive without sluggishness
  const elapsed = performance.now() - startedAt;
  const minDisplayMs = 450;
  if (elapsed < minDisplayMs) {
    await new Promise((r) => setTimeout(r, minDisplayMs - elapsed));
  }

  if (loader) {
    loader.classList.add('is-hidden');
    window.setTimeout(() => loader.remove(), 340);
  }
}

async function bootstrap(): Promise<void> {
  if (nativeBridge.isNative) {
    document.body.classList.add('is-native');
  }

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const runnerCanvas = document.getElementById('runner-canvas') as HTMLCanvasElement | null;
  const huntCanvas = document.getElementById('hunt-canvas') as HTMLCanvasElement | null;
  const overlay = document.getElementById('ui-overlay');

  if (!canvas || !overlay) {
    throw new Error('Missing #game-canvas or #ui-overlay root elements');
  }

  let ui!: UIController;
  let engine!: GameEngine;
  let runner3d: Runner3DEngine | undefined;
  let hunt3d: Hunt3DEngine | undefined;

  await runBootLoader(async (setProgress) => {
    await audioEngine.preloadAssets((ratio) => {
      setProgress(15 + ratio * 65, ratio < 1 ? 'Loading soundboard & buzzers...' : 'Initializing AdMob...');
    });
    await adManager.init();
    setProgress(92, 'Setting up 2D & 3D bedroom arena...');

    const callbacks = {
      onPhaseChange: (phase: Parameters<UIController['handlePhaseChange']>[0], summary?: Parameters<UIController['handlePhaseChange']>[1]) =>
        ui.handlePhaseChange(phase, summary),
      onHudUpdate: (hud: Parameters<UIController['updateHud']>[0]) => ui.updateHud(hud),
      onAchievementUnlock: (badge: Parameters<UIController['showAchievementToast']>[0]) =>
        ui.showAchievementToast(badge),
      onReticleUpdate: (reticle: Parameters<UIController['updateRunnerReticle']>[0]) =>
        ui.updateRunnerReticle(reticle),
    };

    engine = new GameEngine(canvas, callbacks);
    if (runnerCanvas) {
      runner3d = new Runner3DEngine(runnerCanvas, callbacks);
    }
    if (huntCanvas) {
      hunt3d = new Hunt3DEngine(huntCanvas, callbacks);
    }

    ui = new UIController(overlay, engine, runner3d, hunt3d);
    // Screenshot builds only (VITE_SHOT_HOOKS=1); stripped from normal builds.
    if (import.meta.env.VITE_SHOT_HOOKS) (window as unknown as { __ui: UIController }).__ui = ui;

    const stage = document.getElementById('stage-frame');
    if (stage && typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        engine.resize();
        runner3d?.resize();
        hunt3d?.resize();
      }).observe(stage);
    }
  });

  // Pause safely and suspend background loops/audio if user switches tabs or minimizes app
  document.addEventListener('visibilitychange', () => {
    audioEngine.handleVisibility(document.hidden);
    if (document.hidden) {
      if (engine.getPhase() === 'playing') {
        engine.pause();
      }
      if (runner3d && runner3d.getPhase() === 'playing') {
        runner3d.pause();
      }
      if (hunt3d && hunt3d.getPhase() === 'playing') {
        hunt3d.pause();
      }
      engine.setSuspended(true);
      runner3d?.setSuspended(true);
      hunt3d?.setSuspended(true);
    } else {
      const isHunt = document.body.classList.contains('mode-hunt');
      const is3d =
        !isHunt &&
        (document.body.classList.contains('mode-3d') || document.body.classList.contains('showcase-3d'));
      engine.setSuspended(isHunt || is3d);
      runner3d?.setSuspended(!is3d);
      hunt3d?.setSuspended(!isHunt);
    }
  });
}

void bootstrap();
