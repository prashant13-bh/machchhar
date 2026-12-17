import { getHuntWorldPreset } from '../config/huntWorlds';
import { getRunnerWorldPreset } from '../config/runnerWorlds';
import { getStrings } from '../config/i18n';
import {
  BOOSTER_COSTS,
  TOTAL_CAMPAIGN_LEVELS,
  TOTAL_HUNT_LEVELS,
  TOTAL_RUNNER_LEVELS,
  getHuntLevelConfig,
  getLevelConfig,
  getNightTheme,
  getRunnerLevelConfig,
  type PlayStyle,
  type PowerUpKind,
} from '../config/levels';
import {
  AVATAR_ICONS,
  BLASTER_SKINS,
  MOHALLA_CITIES,
  PLAYER_TITLES,
  RUNNER_CHARACTERS,
  getBlasterSkin,
  getRunnerCharacter,
  type BlasterSkinId,
  type GameId,
  type RunnerCharacterId,
} from '../config/profile';
import type { HudSnapshot } from '../engine/Entities';
import type { GameEngine, GamePhase, RunSummary, StartRunOptions } from '../engine/GameEngine';
import type { Hunt3DEngine } from '../engine/Hunt3DEngine';
import type { Runner3DEngine } from '../engine/Runner3DEngine';
import { RANK_META, type RankGrade } from '../engine/GameRules';
import { adManager } from '../services/AdManager';
import { audioEngine } from '../services/AudioEngine';
import { nativeBridge } from '../services/NativeBridge';
import { realCityMapService } from '../services/RealCityMapService';
import {
  buildChallengeUrl,
  generateStatusCardBlob,
  parseIncomingChallenge,
  type ChallengeData,
} from '../services/ShareCard';
import {
  ACHIEVEMENTS,
  HUD_PRESETS,
  STAMINA_REFILL_COST,
  storage,
  type AchievementDef,
  type HudControlId,
  type HudControlPos,
  type HudPresetId,
} from '../services/Storage';
import { telemetry } from '../services/Telemetry';
import { ARHuntScreen } from './ARHuntScreen';

type ScreenName =
  | 'hub'
  | 'menu'
  | 'profile'
  | 'heroes'
  | 'levels'
  | 'mohalla'
  | 'hud_layout'
  | 'badges'
  | 'guide'
  | 'legal'
  | 'no_stamina'
  | 'hud'
  | 'paused'
  | 'level_clear'
  | 'game_over';

const SVG = {
  book: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  soundOn: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  soundOff: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`,
  sun: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  moon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  pause: `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`,
  fire: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>`,
  scope: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/></svg>`,
  jump: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>`,
  bat: `<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  reload: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3.2-6.9"/><polyline points="21 3 21 9 15 9"/></svg>`,
};

export class UIController {
  private root: HTMLElement;
  private engine: GameEngine;
  private runner3dEngine?: Runner3DEngine;
  private hunt3dEngine?: Hunt3DEngine;
  private activeMode: PlayStyle = 'sniper';
  private activeGame: GameId = storage.getActiveGame();
  private isLaunching = false;
  private currentScreen: ScreenName = 'hub';
  private lastSummary?: RunSummary;
  private loadout: StartRunOptions = {};
  private boostersOpen = false;
  private selectedHuntStage = 0;
  private lastHuntBitesShown = 0;
  private modalReturnScreen: 'hub' | 'menu' = 'menu';
  private osmStatusNote = '';
  private isDailyRaidRun = false;
  private pendingChallenge: ChallengeData | null = parseIncomingChallenge();
  private staminaTimerId: number | null = null;
  private toastTimerId: number | null = null;
  private rewardedAdBusy = false;
  private arScreen: ARHuntScreen | null = null;

  constructor(
    root: HTMLElement,
    engine: GameEngine,
    runner3dEngine?: Runner3DEngine,
    hunt3dEngine?: Hunt3DEngine
  ) {
    this.root = root;
    this.engine = engine;
    this.runner3dEngine = runner3dEngine;
    this.hunt3dEngine = hunt3dEngine;
    this.applyTheme();
    this.bindGlobalControls();
    // Brand-new players skip the 3-game hub and go straight to the hook (docs/GROWTH_STRATEGY.md move 1).
    if (!storage.isOnboardingDone() && !this.pendingChallenge) {
      this.renderFirstRunSplash();
    } else {
      this.renderAppHub();
      void adManager.showBanner();
    }
  }

  /** One screen, one button: the game's hook, then straight into Night 1 with coach hints. */
  private renderFirstRunSplash(): void {
    this.stopStaminaTicker();
    this.currentScreen = 'hub';
    this.setActiveMode('sniper');
    telemetry.log('first_open', {});
    this.root.innerHTML = `
      <div class="screen-backdrop first-run">
        <div class="card first-run-card">
          <div class="game-badge">MACHCHHAR</div>
          <h2 class="first-run-title">Dadaji ko mat jagao!</h2>
          <p class="subtitle">Mosquitoes want to bite sleeping Grandpa. You're <strong>Chhotu</strong> with a silent sniper rifle.</p>
          <ul class="first-run-points">
            <li>🎯 One careful shot, one mosquito</li>
            <li>🪙 Shoot coins to earn bullets</li>
            <li>🤫 Too much noise and Dadaji wakes up!</li>
          </ul>
          <button id="first-play-btn" class="btn-primary first-run-play" type="button">▶ PLAY NIGHT 1</button>
        </div>
      </div>
    `;
    this.root.querySelector('#first-play-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.loadout = { tutorial: true };
      this.tryLaunchCampaign(1, 'sleeper');
    });
  }

  private get activeEngine(): GameEngine | Runner3DEngine | Hunt3DEngine {
    if (this.activeMode === 'hunt3d' && this.hunt3dEngine) return this.hunt3dEngine;
    if (this.activeMode === 'runner3d' && this.runner3dEngine) return this.runner3dEngine;
    return this.engine;
  }

  private setActiveMode(mode: PlayStyle, showcaseOnly = false): void {
    const useHunt = mode === 'hunt3d' && Boolean(this.hunt3dEngine);
    const useRunner = !useHunt && mode === 'runner3d' && Boolean(this.runner3dEngine);
    const useAny3d = useHunt || useRunner;
    this.activeMode = useHunt ? 'hunt3d' : useRunner ? 'runner3d' : 'sniper';

    document.body.classList.toggle('mode-3d', useAny3d && !showcaseOnly);
    document.body.classList.toggle('mode-hunt', useHunt && !showcaseOnly);
    document.body.classList.toggle('showcase-3d', useAny3d && showcaseOnly);
    nativeBridge.setOrientationMode('landscape'); // whole app is landscape-first
    adManager.refreshBannerForOrientation();

    // Suspend hidden engines completely so 2D & 3D loops never contend for GPU/CPU!
    this.engine.setSuspended(useAny3d);
    this.runner3dEngine?.setSuspended(!useRunner);
    this.hunt3dEngine?.setSuspended(!useHunt);

    const canvas2d = document.getElementById('game-canvas');
    const canvas3d = document.getElementById('runner-canvas');
    const canvasHunt = document.getElementById('hunt-canvas');
    if (canvas2d) canvas2d.classList.toggle('hidden', useAny3d);
    if (canvas3d) canvas3d.classList.toggle('hidden', !useRunner);
    if (canvasHunt) canvasHunt.classList.toggle('hidden', !useHunt);

    requestAnimationFrame(() => {
      if (useHunt) {
        this.hunt3dEngine?.resize();
      } else if (useRunner) {
        this.runner3dEngine?.resize();
      } else {
        this.engine.resize();
      }
    });
    this.updateDesktopControlsBar();
  }

  private updateDesktopControlsBar(): void {
    const hint = document.querySelector('#desktop-bottombar .shortcut-hint');
    const jumpBtn = document.querySelector('#desktop-bottombar [data-shortcut="jump"]');
    const batBtn = document.querySelector('#desktop-bottombar [data-shortcut="bat"]');
    if (this.activeMode === 'hunt3d') {
      if (hint) hint.innerHTML = `<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Walk · <kbd>Drag</kbd>/<kbd>←</kbd><kbd>→</kbd> Look`;
      if (jumpBtn) jumpBtn.innerHTML = `<kbd>Shift</kbd> ⬆️ Jump`;
      if (batBtn) batBtn.classList.remove('hidden');
    } else if (this.activeMode === 'runner3d') {
      if (hint) hint.innerHTML = `<kbd>A</kbd><kbd>D</kbd> / <kbd>←</kbd><kbd>→</kbd> Steer · <kbd>Mouse</kbd> Aim`;
      if (jumpBtn) jumpBtn.innerHTML = `<kbd>W</kbd> / <kbd>↑</kbd> ⬆️ Jump`;
      if (batBtn) batBtn.classList.remove('hidden');
    } else {
      if (hint) hint.innerHTML = `<kbd>Mouse</kbd> Aim · <kbd>Space</kbd> / <kbd>Click</kbd> Shoot`;
      if (jumpBtn) jumpBtn.innerHTML = `<kbd>W</kbd> / <kbd>↑</kbd> ⬆️ Jump`;
    }
  }

  private applyTheme(): void {
    const theme = storage.getTheme();
    document.documentElement.dataset.theme = theme;
    const themeBtn = document.getElementById('desktop-theme-btn');
    if (themeBtn) {
      themeBtn.textContent = theme === 'light' ? 'Dark' : 'Light';
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'light' ? '#f6f3ea' : '#0b1020');
    }
  }

  private bindGlobalControls(): void {
    document.getElementById('desktop-fullscreen-btn')?.addEventListener('click', () => {
      this.toggleFullscreen();
    });

    document.getElementById('desktop-theme-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      storage.toggleTheme();
      this.applyTheme();
      if (this.currentScreen === 'hub') {
        this.renderAppHub();
      } else if (this.currentScreen === 'menu') {
        this.renderMenu();
      }
    });

    document.getElementById('desktop-lang-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      storage.toggleLang();
      audioEngine.stopBuzz();
      this.updateTopBar();
      if (this.currentScreen === 'hub') {
        this.renderAppHub();
      } else if (this.currentScreen === 'menu') {
        this.renderMenu();
      } else if (this.currentScreen === 'levels') {
        this.renderLevelSelect();
      }
    });

    document.getElementById('desktop-profile-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      if (this.currentScreen === 'hud') this.activeEngine.pause();
      this.renderProfileModal();
    });

    document.getElementById('top-hub-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      if (this.currentScreen === 'hud') {
        this.activeEngine.pause();
        this.activeEngine.returnToMenu();
      }
      this.renderAppHub();
    });

    document.querySelectorAll('#desktop-bottombar .shortcut-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = (btn as HTMLElement).dataset.shortcut;
        if (!action) return;
        audioEngine.unlock();
        if (action === 'mute') {
          audioEngine.toggleMute();
          if (this.currentScreen === 'hud') {
            const muteBtn = this.root.querySelector('#hud-mute-btn');
            if (muteBtn) muteBtn.innerHTML = audioEngine.isMuted() ? SVG.soundOff : SVG.soundOn;
          }
          return;
        }
        if (this.currentScreen !== 'hud') return;
        if (action === 'pause') {
          this.activeEngine.pause();
        } else if (action === 'reload') {
          if (this.activeMode === 'hunt3d') this.hunt3dEngine?.manualReload();
          else if (this.activeMode === 'runner3d') this.runner3dEngine?.manualReload();
          else this.engine.manualReload();
        } else if (this.activeMode === 'hunt3d' && this.hunt3dEngine) {
          if (action === 'shoot') this.hunt3dEngine.shootBlasterAt();
          else if (action === 'jump') this.hunt3dEngine.jump();
          else if (action === 'bat') this.hunt3dEngine.swingElectricBat();
          else if (action === 'aim') this.hunt3dEngine.toggleScopeZoom();
        } else if (this.activeMode === 'runner3d' && this.runner3dEngine) {
          if (action === 'shoot') this.runner3dEngine.shootBlasterAt();
          else if (action === 'jump') this.runner3dEngine.jump();
          else if (action === 'bat') this.runner3dEngine.swingElectricBat();
        }
      });
    });

    document.getElementById('top-nights-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      if (this.currentScreen === 'hud') this.activeEngine.pause();
      this.renderLevelSelect(this.activeGame);
    });

    document.getElementById('top-endless-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      this.launchEndlessForGame(this.activeGame);
    });

    document.getElementById('top-guide-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      if (this.currentScreen === 'hud') this.activeEngine.pause();
      this.modalReturnScreen = this.currentScreen === 'hub' ? 'hub' : 'menu';
      this.renderGuideModal();
    });

    document.getElementById('top-badges-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      if (this.currentScreen === 'hud') this.activeEngine.pause();
      this.modalReturnScreen = this.currentScreen === 'hub' ? 'hub' : 'menu';
      this.renderBadgesModal();
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (this.currentScreen === 'hud') {
          e.preventDefault();
          this.activeEngine.pause();
        } else if (this.currentScreen === 'paused') {
          e.preventDefault();
          this.activeEngine.resume();
        } else if (
          this.currentScreen === 'levels' ||
          this.currentScreen === 'profile' ||
          this.currentScreen === 'heroes' ||
          this.currentScreen === 'badges' ||
          this.currentScreen === 'guide' ||
          this.currentScreen === 'legal' ||
          this.currentScreen === 'no_stamina'
        ) {
          e.preventDefault();
          this.renderMenu();
        }
      } else if (e.code === 'KeyM' && !e.repeat) {
        audioEngine.unlock();
        audioEngine.toggleMute();
        if (this.currentScreen === 'hud') {
          const btn = this.root.querySelector('#hud-mute-btn');
          if (btn) btn.innerHTML = audioEngine.isMuted() ? SVG.soundOff : SVG.soundOn;
        } else if (this.currentScreen === 'hub') {
          this.renderAppHub();
        } else if (this.currentScreen === 'menu') {
          this.renderMenu();
        } else if (this.currentScreen === 'paused') {
          this.renderPauseModal();
        }
      } else if (e.code === 'KeyF' && !e.repeat && !nativeBridge.isNative) {
        this.toggleFullscreen();
      }
    });

    window.addEventListener('machchhar:back', () => {
      if (this.currentScreen === 'hud') {
        this.activeEngine.pause();
      } else if (this.currentScreen === 'paused') {
        this.activeEngine.resume();
      } else if (this.currentScreen === 'menu') {
        this.renderAppHub();
      } else if (this.currentScreen !== 'hub') {
        this.activeEngine.returnToMenu();
      } else {
        nativeBridge.exitApp();
      }
    });
  }

  private toggleFullscreen(): void {
    const target = document.getElementById('stage-frame') ?? document.documentElement;
    if (!document.fullscreenElement) {
      void target.requestFullscreen?.().catch(() => { });
    } else {
      void document.exitFullscreen?.().catch(() => { });
    }
  }

  showAchievementToast(badge: AchievementDef): void {
    this.showToastNote(`Trophy unlocked: ${badge.title} (+10 coins)`);
    this.updateTopBar();
  }

  private showToastNote(text: string): void {
    const toast = document.getElementById('achievement-toast');
    if (!toast) return;
    if (this.toastTimerId !== null) {
      clearTimeout(this.toastTimerId);
    }
    toast.textContent = text;
    toast.classList.remove('hidden');
    this.toastTimerId = window.setTimeout(() => {
      toast.classList.add('hidden');
      this.toastTimerId = null;
    }, 2800);
  }

  private updateTopBar(): void {
    const save = storage.getData();
    const t = getStrings(storage.getLang());
    const coinsEl = document.getElementById('top-coins-pill');
    const bestEl = document.getElementById('top-best-pill');
    const langEl = document.getElementById('desktop-lang-btn');
    const profileEl = document.getElementById('desktop-profile-btn');
    if (coinsEl) coinsEl.textContent = `${save.coins} Coins`;
    if (bestEl) bestEl.textContent = `Best ${save.highScore.toLocaleString()}`;
    if (langEl) langEl.textContent = t.langButtonLabel;
    if (profileEl) profileEl.textContent = `${save.avatar} ${save.nickname}`;
  }

  handlePhaseChange(phase: GamePhase, summary?: RunSummary): void {
    this.stopStaminaTicker();
    this.lastSummary = summary;
    if (phase !== 'playing') {
      this.updateRunnerReticle({ xPct: 50, yPct: 50, locked: false, visible: false });
    }
    if (phase === 'playing') {
      this.currentScreen = 'hud';
      void adManager.hideBanner();
      this.renderHudShell();
    } else if (phase === 'paused') {
      this.currentScreen = 'paused';
      void adManager.showBanner('secondary');
      this.renderPauseModal();
    } else if (phase === 'level_clear') {
      this.currentScreen = 'level_clear';
      void adManager.showBanner('secondary');
      void adManager.preloadInterstitial();
      this.renderLevelClearModal();
    } else if (phase === 'game_over') {
      this.currentScreen = 'game_over';
      void adManager.showBanner('secondary');
      void adManager.preloadInterstitial();
      this.renderGameOverModal();
    } else {
      this.currentScreen = 'menu';
      const useHuntShowcase = this.activeGame === 'hunt' && Boolean(this.hunt3dEngine);
      const useRunnerShowcase = this.activeGame === 'runner' && Boolean(this.runner3dEngine);
      const showcaseMode: PlayStyle = useHuntShowcase ? 'hunt3d' : useRunnerShowcase ? 'runner3d' : 'sniper';
      this.setActiveMode(showcaseMode, useHuntShowcase || useRunnerShowcase);
      void adManager.showBanner('primary');
      void adManager.preloadInterstitial();
      this.renderMenu();
    }
    this.updateTopBar();
  }

  updateRunnerReticle(reticle: { xPct: number; yPct: number; locked: boolean; visible: boolean }): void {
    const el = document.getElementById('runner-crosshair');
    if (!el) return;
    const is3dHud = this.activeMode === 'runner3d' || this.activeMode === 'hunt3d';
    if (!reticle.visible || this.currentScreen !== 'hud' || !is3dHud) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.classList.toggle('is-locked', reticle.locked);
    el.style.left = `${Math.max(4, Math.min(96, reticle.xPct)).toFixed(2)}%`;
    el.style.top = `${Math.max(6, Math.min(92, reticle.yPct)).toFixed(2)}%`;
  }

  updateHud(hud: HudSnapshot): void {
    if (this.currentScreen !== 'hud') return;

    const heartsEl = this.root.querySelector('#hud-hearts');
    const scoreEl = this.root.querySelector('#hud-score');
    const goalEl = this.root.querySelector('#hud-goal');
    const mechEl = this.root.querySelector('#hud-mechanic');
    const comboEl = this.root.querySelector('#hud-combo');
    const bossWrap = this.root.querySelector('#hud-boss-wrap');
    const bossFill = this.root.querySelector('#hud-boss-fill') as HTMLElement | null;
    const tagsEl = this.root.querySelector('#hud-tags');

    const isHunt = hud.playStyle === 'hunt3d' || this.activeMode === 'hunt3d';
    const isAny3d = isHunt || hud.playStyle === 'runner3d' || this.activeMode === 'runner3d';

    const noiseEl = this.root.querySelector('#hud-noise') as HTMLElement | null;
    if (noiseEl && typeof hud.noisePct === 'number') {
      const pct = Math.max(0, Math.min(100, hud.noisePct));
      const fill = this.root.querySelector('#hud-noise-fill') as HTMLElement | null;
      const icon = this.root.querySelector('#hud-noise-icon');
      if (fill) fill.style.width = `${pct}%`;
      if (icon) icon.textContent = pct >= 85 ? '😳' : pct >= 55 ? '😪' : '😴';
      noiseEl.setAttribute('aria-valuenow', String(pct));
      noiseEl.classList.toggle('is-warn', pct >= 55 && pct < 85);
      noiseEl.classList.toggle('is-danger', pct >= 85);
    }

    if (heartsEl) {
      if (isHunt) {
        const bites = hud.bitesCount ?? 0;
        const maxBites = hud.maxBites ?? hud.maxHearts;
        heartsEl.innerHTML = `<span class="hud-bites">Bites ${bites}/${maxBites}</span>${this.heartsHtml(hud.hearts, hud.maxHearts)}`;
        if (bites > this.lastHuntBitesShown) {
          this.lastHuntBitesShown = bites;
          const flash = this.root.querySelector('#hunt-bite-flash');
          if (flash) {
            flash.classList.add('is-flash');
            window.setTimeout(() => flash.classList.remove('is-flash'), 260);
          }
        }
      } else {
        heartsEl.innerHTML = this.heartsHtml(hud.hearts, hud.maxHearts);
      }
    }
    const timerEl = this.root.querySelector('#hud-timer');
    if (timerEl) {
      if (isHunt && hud.timeLeftSec !== undefined) {
        const sec = Math.max(0, Math.ceil(hud.timeLeftSec));
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        timerEl.textContent = `${m}:${String(s).padStart(2, '0')}`;
        timerEl.classList.toggle('is-low', sec <= 18);
        timerEl.classList.remove('hidden');
      } else {
        timerEl.classList.add('hidden');
      }
    }
    if (scoreEl) {
      scoreEl.textContent = `${hud.score.toLocaleString()} pts`;
    }
    const goalTextEl = this.root.querySelector('#hud-goal-text');
    const goalFillEl = this.root.querySelector('#hud-goal-fill') as HTMLElement | null;
    if (goalEl) {
      if (hud.mode === 'endless') {
        if (goalTextEl) {
          goalTextEl.textContent = `Endless: ${hud.kills} mosquitoes`;
        }
        if (goalFillEl) goalFillEl.style.width = '100%';
      } else {
        const pct = Math.min(100, Math.round((hud.kills / Math.max(1, hud.targetKills)) * 100));
        const label = isHunt ? `Stage ${hud.levelId}` : hud.playStyle === 'runner3d' ? `Run ${hud.levelId}` : `Night ${hud.levelId}`;
        if (goalTextEl) {
          goalTextEl.textContent = `${label}: ${Math.min(hud.kills, hud.targetKills)}/${hud.targetKills}`;
        }
        if (goalFillEl) {
          goalFillEl.style.width = `${pct}%`;
        }
      }
    }
    const aimBtn = this.root.querySelector('#hud-aim-btn') as HTMLButtonElement | null;
    const aimLbl = this.root.querySelector('#hud-aim-lbl') as HTMLElement | null;
    const batBtn = this.root.querySelector('#hud-bat-btn') as HTMLButtonElement | null;
    const batLbl = this.root.querySelector('#hud-bat-lbl') as HTMLElement | null;
    const jumpBtn = this.root.querySelector('#hud-jump-btn') as HTMLButtonElement | null;
    const shootBtn = this.root.querySelector('#hud-shoot-btn') as HTMLButtonElement | null;
    const reloadBtn = this.root.querySelector('#hud-reload-btn') as HTMLButtonElement | null;
    const ammoTextEl = this.root.querySelector('#hud-ammo-text') as HTMLElement | null;
    if (isAny3d) {
      const charge = Math.min(100, Math.max(0, Math.round(hud.shockwavePct ?? 0)));
      const clip = hud.blasterAmmo ?? hud.ammo;
      const clipMax = hud.blasterMaxAmmo ?? hud.maxAmmo;
      const reserveTag = hud.mode === 'endless' ? 'unlimited' : `${hud.bulletsRemaining}/${hud.totalBullets}`;
      if (ammoTextEl) {
        const noBullets = hud.mode === 'campaign' && hud.bulletsRemaining <= 0;
        ammoTextEl.textContent = noBullets
          ? `No bullets left. Use the bat`
          : hud.reloadMs > 0
            ? `Reloading · ${reserveTag}`
            : `${clip}/${clipMax} · ${reserveTag}`;
        ammoTextEl.classList.toggle('is-empty', noBullets);
        ammoTextEl.style.color = '';
      }
      if (aimBtn) {
        aimBtn.classList.toggle('hidden', !isHunt);
        aimBtn.classList.toggle('is-active', Boolean(hud.adsZoom));
      }
      if (aimLbl) {
        aimLbl.textContent = hud.adsZoom ? '2x on' : 'Aim';
      }
      if (shootBtn) {
        shootBtn.classList.remove('hidden');
        shootBtn.disabled = hud.mode === 'campaign' && hud.bulletsRemaining <= 0;
      }
      if (jumpBtn) jumpBtn.classList.remove('hidden');
      if (reloadBtn) {
        reloadBtn.classList.remove('hidden');
        reloadBtn.classList.toggle('is-active', hud.reloadMs > 0);
      }
      if (batBtn) {
        batBtn.classList.remove('hidden');
        batBtn.classList.toggle('is-ready', charge >= 100);
        batBtn.classList.toggle('is-bat-hot', Boolean(hud.batInRange) && charge < 100);
      }
      if (batLbl) {
        batLbl.textContent = charge >= 100 ? 'Ready' : hud.batInRange ? `Swing ${charge}%` : `Bat ${charge}%`;
      }
    } else {
      if (aimBtn) aimBtn.classList.add('hidden');
      if (shootBtn) shootBtn.classList.add('hidden');
      if (batBtn) batBtn.classList.add('hidden');
      if (jumpBtn) jumpBtn.classList.add('hidden');
      if (reloadBtn) reloadBtn.classList.add('hidden');
      if (ammoTextEl) {
        ammoTextEl.style.color = '';
        ammoTextEl.classList.toggle('is-empty', hud.mode === 'campaign' && hud.bulletsRemaining <= 4 && hud.racketMs <= 0);
        if (hud.racketMs > 0) {
          ammoTextEl.textContent = 'Free zap active';
        } else if (hud.reloadMs > 0) {
          ammoTextEl.textContent = 'Reloading';
        } else {
          const reserve = hud.mode === 'endless' ? 'unlimited' : `${hud.bulletsRemaining}/${hud.totalBullets}`;
          ammoTextEl.textContent = `${hud.ammo}/${hud.maxAmmo} · ${reserve}`;
        }
      }
    }
    if (mechEl) {
      const hintText = hud.radarText ?? hud.mechanicHint ?? '';
      mechEl.textContent = hintText;
      mechEl.classList.toggle('hidden', !hintText);
      mechEl.classList.toggle('is-alert', Boolean(hud.chaserAlert) || (isHunt && (hud.bitesCount ?? 0) >= (hud.maxBites ?? 3) - 1));
    }
    if (comboEl) {
      if (hud.combo >= 2) {
        const fever = hud.combo >= 5;
        comboEl.textContent = fever ? `x${hud.combo} fever` : `x${hud.combo} combo`;
        comboEl.classList.toggle('combo-fever', fever);
        comboEl.classList.remove('hidden');
      } else {
        comboEl.classList.remove('combo-fever');
        comboEl.classList.add('hidden');
      }
    }
    if (bossWrap && bossFill) {
      if (hud.bossActive) {
        bossWrap.classList.remove('hidden');
        bossFill.style.width = `${Math.max(0, Math.round(hud.bossHpRatio * 100))}%`;
      } else {
        bossWrap.classList.add('hidden');
      }
    }
    if (tagsEl) {
      const tags: string[] = [];
      if (hud.racketMs > 0) {
        tags.push(`<span class="powerup-tag">Zap ${(hud.racketMs / 1000).toFixed(1)}s</span>`);
      }
      if (hud.coilMs > 0) {
        tags.push(`<span class="powerup-tag">Coil ${(hud.coilMs / 1000).toFixed(1)}s</span>`);
      }
      if (hud.scoreMultiplier > 1) {
        tags.push(`<span class="powerup-tag">${hud.scoreMultiplier}x score</span>`);
      }
      tagsEl.innerHTML = tags.join('');
    }
    const compassEl = this.root.querySelector('#hunt-compass') as HTMLElement | null;
    if (compassEl) {
      if (isHunt) {
        const deg = hud.yawDeg ?? 0;
        const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        const cardinal = dirs[Math.round(deg / 45) % 8];
        const floorTag = hud.floorNum === 2 ? 'Roof' : 'Ground floor';
        const zoneTag = hud.zoneOutside
          ? ' · Outside the zone'
          : hud.zoneRadius
            ? ` · Zone ${hud.zoneRadius} m`
            : '';
        compassEl.textContent = `${floorTag} · ${cardinal} ${deg}°${zoneTag}`;
        compassEl.classList.toggle('is-danger', Boolean(hud.zoneOutside));
        compassEl.classList.remove('hidden');
      } else {
        compassEl.classList.add('hidden');
      }
    }
    const killFeedEl = this.root.querySelector('#hunt-killfeed') as HTMLElement | null;
    if (killFeedEl) {
      if (isHunt && hud.killFeed) {
        killFeedEl.textContent = hud.killFeed;
        killFeedEl.classList.remove('hidden');
      } else {
        killFeedEl.classList.add('hidden');
      }
    }
    const miniCanvas = this.root.querySelector('#hunt-minimap') as HTMLCanvasElement | null;
    if (miniCanvas && isHunt && hud.miniMap) {
      this.drawHuntMiniMap(miniCanvas, hud.miniMap);
    }
  }

  private drawHuntMiniMap(
    canvas: HTMLCanvasElement,
    mini: NonNullable<HudSnapshot['miniMap']>
  ): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = 1.65;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(9, 14, 28, 0.86)';
    ctx.fillRect(0, 0, w, h);

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.stroke();

    // Map blocks (centered around player for live rotating/tracking radar)
    for (const b of mini.blocks) {
      const rx = cx + (b.minX - mini.px) * scale;
      const ry = cy + (b.minZ - mini.pz) * scale;
      const rw = (b.maxX - b.minX) * scale;
      const rh = (b.maxZ - b.minZ) * scale;
      ctx.fillStyle =
        b.kind === 'park'
          ? 'rgba(34, 197, 94, 0.35)'
          : b.kind === 'house'
            ? 'rgba(251, 191, 36, 0.38)'
            : 'rgba(148, 163, 184, 0.42)';
      ctx.fillRect(rx, ry, rw, rh);
    }

    // Blue Safe Zone circle (centered at world origin)
    if (mini.zoneR > 0) {
      const zx = cx + (0 - mini.px) * scale;
      const zy = cy + (0 - mini.pz) * scale;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(zx, zy, mini.zoneR * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Supply crates
    for (const c of mini.crates) {
      const mx = cx + (c.x - mini.px) * scale;
      const my = cy + (c.z - mini.pz) * scale;
      ctx.fillStyle = c.kind === 'shotgun' || c.kind === 'carbine' ? '#f97316' : c.kind === 'medkit' ? '#fb7185' : '#4ade80';
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }

    // Mosquito enemy dots
    for (const bg of mini.bugs) {
      const bx = cx + (bg.x - mini.px) * scale;
      const by = cy + (bg.z - mini.pz) * scale;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player heading chevron at center
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-mini.yaw);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private stopStaminaTicker(): void {
    if (this.staminaTimerId !== null) {
      clearInterval(this.staminaTimerId);
      this.staminaTimerId = null;
    }
  }

  private formatStaminaCountdown(ms: number): string {
    const sec = Math.ceil(ms / 1000);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  private tryLaunchCampaign(levelId: number, gameKind: GameId = this.activeGame): void {
    const stam = storage.getStaminaInfo();
    if (stam.stamina <= 0) {
      this.renderNoStaminaModal(levelId, gameKind);
      return;
    }
    const opts = { ...this.loadout };
    this.loadout = {};
    this.activeGame = gameKind;
    storage.setActiveGame(gameKind);
    if (gameKind === 'hunt' && this.hunt3dEngine) {
      this.selectedHuntStage = Math.min(TOTAL_HUNT_LEVELS, Math.max(1, levelId));
      this.setActiveMode('hunt3d');
      this.hunt3dEngine.startCampaignLevel(levelId, opts);
    } else if (gameKind === 'runner' && this.runner3dEngine) {
      this.setActiveMode('runner3d');
      this.runner3dEngine.startCampaignLevel(levelId, opts);
    } else {
      this.setActiveMode('sniper');
      this.engine.startCampaignLevel(levelId, opts);
    }
  }

  private launchEndlessForGame(gameKind: GameId): void {
    const opts = { ...this.loadout };
    this.loadout = {};
    this.activeGame = gameKind;
    storage.setActiveGame(gameKind);
    if (gameKind === 'hunt' && this.hunt3dEngine) {
      this.setActiveMode('hunt3d');
      this.hunt3dEngine.startEndlessMode(opts);
    } else if (gameKind === 'runner' && this.runner3dEngine) {
      this.setActiveMode('runner3d');
      this.runner3dEngine.startEndlessMode(opts);
    } else {
      this.setActiveMode('sniper');
      this.engine.startEndlessMode(opts);
    }
  }

  /**
   * Plays one rewarded ad at a time. The tapped button is locked and reads "Loading ad…" until the ad
   * closes, so a second tap can't start a second ad and pay the reward twice.
   * Returns null when another rewarded ad is already running (the tap is ignored).
   */
  private async watchRewardedAd(rewardLabel: string, btn: HTMLButtonElement | null): Promise<boolean | null> {
    if (this.rewardedAdBusy) return null;
    this.rewardedAdBusy = true;
    const savedLabel = btn ? Array.from(btn.childNodes) : [];
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Loading ad…';
    }
    try {
      return await adManager.showRewardedAd(rewardLabel);
    } finally {
      this.rewardedAdBusy = false;
      if (btn?.isConnected) {
        btn.disabled = false;
        btn.replaceChildren(...savedLabel);
      }
    }
  }

  /** A rewarded ad could not load or was closed early: say so on the button, without blame. */
  private showNoAdNote(selector: string): void {
    const btn = this.root.querySelector(selector) as HTMLButtonElement | null;
    if (!btn) return;
    const label = btn.textContent ?? '';
    btn.disabled = true;
    btn.textContent = 'No ad right now';
    window.setTimeout(() => {
      if (!btn.isConnected) return;
      btn.disabled = false;
      btn.textContent = label;
    }, 4000);
  }

  private heartsHtml(on: number, max: number): string {
    const off = Math.max(0, max - on);
    return `<span class="hud-heart-row" aria-label="${on} of ${max} hearts"><span class="hud-heart-on">${'♥'.repeat(Math.max(0, on))}</span><span class="hud-heart-off">${'♥'.repeat(off)}</span></span>`;
  }

  /** Drops leading emoji/arrows and shouting caps from translated labels: "▶ PLAY NIGHT" -> "Play night". */
  private plainLabel(label: string): string {
    const stripped = label.replace(/^[^\p{L}\p{N}]+/u, '').trim();
    const isShouting = /^[\x20-\x7E]+$/.test(stripped) && /[A-Z]{3}/.test(stripped) && stripped === stripped.toUpperCase();
    return isShouting ? stripped.charAt(0) + stripped.slice(1).toLowerCase() : stripped;
  }

  private renderTopStatusBarHtml(): string {
    const save = storage.getData();
    const stam = storage.getStaminaInfo();
    const t = getStrings(storage.getLang());
    const dailyBonus = storage.getDailyBonusStatus();
    const soundIcon = audioEngine.isMuted() ? SVG.soundOff : SVG.soundOn;
    const themeIcon = storage.getTheme() === 'light' ? SVG.moon : SVG.sun;
    const stamRegenStr =
      stam.stamina < stam.max ? ` (${this.formatStaminaCountdown(stam.msUntilNext)})` : '';

    return `
      <div class="hud-bar hud-bar-compact">
        <div class="hud-group" style="flex-direction:row;align-items:center;flex-wrap:wrap;gap:5px">
          ${this.currentScreen === 'menu' ? `<button id="back-hub-btn" class="hud-pill profile-pill-btn desktop-dup-hide" title="All Games">🏠 Apps</button>` : ''}
          <div id="menu-stamina-pill" class="hud-pill">⚡ ${stam.stamina}/${stam.max}${stamRegenStr}</div>
          <div class="hud-pill desktop-dup-hide">🪙 ${save.coins}</div>
          ${dailyBonus.available
        ? `<button id="claim-daily-btn" class="hud-pill profile-pill-btn daily-pill-btn">🌙 +${dailyBonus.rewardCoins}🪙</button>`
        : ''
      }
        </div>
        <div class="hud-actions">
          ${save.winStreak >= 2 ? `<div class="hud-pill" style="color:var(--accent-pink)">🔥 ${save.winStreak}</div>` : ''}
          <button id="menu-lang-btn" class="hud-pill profile-pill-btn desktop-dup-hide" style="white-space:nowrap" title="Switch Kannada / Hindi">${t.langButtonLabel}</button>
          <button id="menu-profile-btn" class="hud-pill profile-pill-btn desktop-dup-hide" title="Profile &amp; Armory" style="max-width:128px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${save.avatar} ${this.escapeHtml(save.nickname)}</button>
          <button id="menu-theme-btn" class="icon-btn desktop-dup-hide" title="Switch Light / Dark">${themeIcon}</button>
          <button id="menu-mute-btn" class="icon-btn" title="Toggle Sound (M)">${soundIcon}</button>
        </div>
      </div>
    `;
  }

  private renderFooterLinksHtml(): string {
    const save = storage.getData();
    return `
      <div class="legal-footer ui-footer">
        <button id="menu-guide-btn" class="ui-textbtn">Guide</button>
        <button id="menu-badges-btn" class="ui-textbtn">Trophies (${save.achievements.length}/${ACHIEVEMENTS.length})</button>
        <button id="legal-privacy-btn" class="ui-textbtn">Privacy</button>
        <button id="legal-terms-btn" class="ui-textbtn">Terms</button>
        <button id="legal-support-btn" class="ui-textbtn">${nativeBridge.hasAndroidBridge() ? 'Settings' : 'Support'}</button>
      </div>
    `;
  }

  private bindChromeActions(rerender: () => void): void {
    const stam = storage.getStaminaInfo();
    if (stam.stamina < stam.max) {
      this.staminaTimerId = window.setInterval(() => {
        const s = storage.getStaminaInfo();
        const el = this.root.querySelector('#menu-stamina-pill');
        if (el) {
          el.textContent =
            s.stamina < s.max
              ? `⚡ ${s.stamina}/${s.max} (${this.formatStaminaCountdown(s.msUntilNext)})`
              : `⚡ ${s.stamina}/${s.max}`;
        }
      }, 1000);
    }

    this.root.querySelector('#back-hub-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.renderAppHub();
    });

    this.root.querySelector('#claim-daily-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      const res = storage.claimDailyBonus();
      if (res.claimed) {
        audioEngine.playPowerUp('pillow');
        nativeBridge.haptic('clear');
        rerender();
      }
    });

    this.root.querySelector('#menu-lang-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      storage.toggleLang();
      audioEngine.stopBuzz();
      rerender();
    });

    this.root.querySelector('#menu-profile-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.renderProfileModal();
    });

    this.root.querySelector('#menu-mute-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      nativeBridge.haptic('ui');
      adManager.syncAudioMute(audioEngine.toggleMute());
      rerender();
    });

    this.root.querySelector('#menu-theme-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      storage.toggleTheme();
      this.applyTheme();
      rerender();
    });

    this.root.querySelector('#menu-guide-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      if (!nativeBridge.openNativeGuide()) this.renderGuideModal();
    });

    this.root.querySelector('#menu-badges-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.renderBadgesModal();
    });

    this.root.querySelector('#legal-privacy-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.renderLegalModal('privacy');
    });
    this.root.querySelector('#legal-terms-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.renderLegalModal('terms');
    });
    this.root.querySelector('#legal-support-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      if (!nativeBridge.openNativeSettings()) this.renderLegalModal('support');
    });
  }

  /** Clean 2-App Portal Launcher so both games feel like separate, uncluttered standalone apps. */
  private renderAppHub(): void {
    this.stopStaminaTicker();
    this.currentScreen = 'hub';
    this.setActiveMode('sniper', false);
    this.updateTopBar();
    const save = storage.getData();
    const lang = storage.getLang();
    const t = getStrings(lang);

    const nextNight = Math.min(save.highestUnlockedLevel, TOTAL_CAMPAIGN_LEVELS);
    const nextRun = Math.min(save.runnerUnlockedLevel, TOTAL_RUNNER_LEVELS);
    const nextHunt = Math.min(save.huntUnlockedLevel, TOTAL_HUNT_LEVELS);
    const sleeperCfg = getLevelConfig(nextNight);
    const runnerCfg = getRunnerLevelConfig(nextRun);
    const huntCfg = getHuntLevelConfig(nextHunt, storage.getHuntBiteLimit());
    const hero = getRunnerCharacter(save.selectedCharacter);
    const heroName = lang === 'kn' ? hero.knName : lang === 'hi' ? hero.hiName : hero.name;
    const goalHint = storage.getNextGoalHint();
    const myCityRow = storage.getMohallaLeaderboard().find((c) => c.isUserCity);
    const raidReady = storage.isDailyRaidAvailable();
    const challengeBanner = this.pendingChallenge
      ? `
          <div class="challenge-banner">
            <span><strong>${this.escapeHtml(this.pendingChallenge.from)}</strong> challenged you to beat <strong>${this.pendingChallenge.targetScore.toLocaleString()} pts</strong>.</span>
            <button id="accept-challenge-btn" class="ui-btn ui-btn--sleep ui-btn--small" type="button">Accept, +100 coins</button>
          </div>
        `
      : '';

    const plain = (label: string) => this.plainLabel(label);
    this.root.innerHTML = `
      ${this.renderTopStatusBarHtml()}
      <div class="screen-backdrop hub-backdrop ui-hub">
        <div class="hub-container ui-hub-inner">
          <header class="ui-hub-head">
            <div>
              <h1 class="ui-brand">${this.escapeHtml(t.brandTitle)}</h1>
              <p class="ui-hub-goal">${this.escapeHtml(goalHint)}</p>
            </div>
            <div class="ui-hub-links">
              <button id="mohalla-btn" class="ui-textbtn" type="button">
                ${this.escapeHtml(storage.getCity())} ladder <strong>${(myCityRow?.totalPoints ?? 0).toLocaleString()} pts</strong>
              </button>
              <button id="daily-raid-btn" class="ui-textbtn ${raidReady ? 'is-ready' : ''}" type="button">
                ${raidReady ? '8 PM raid is open, <strong>+80 coins</strong>' : '8 PM raid: double score'}
              </button>
            </div>
          </header>

          ${challengeBanner}

          <div class="ui-games">
            <article class="ui-game ui-game--sleep">
              <h2>${this.escapeHtml(plain(t.gameSleeperTab))}</h2>
              <p>Grandpa is asleep. Pick off the mosquitoes with a silent rifle before the noise wakes him.</p>
              <p class="ui-game-progress">Night ${nextNight} of ${TOTAL_CAMPAIGN_LEVELS}. ${sleeperCfg.targetKills} mosquitoes, ${sleeperCfg.bulletBudget} bullets.</p>
              <button id="open-app-sleeper" class="ui-btn ui-btn--sleep" type="button">Play</button>
            </article>

            <article class="ui-game ui-game--run">
              <h2>${this.escapeHtml(plain(t.gameRunnerTab))}</h2>
              <p>Run the night streets as ${this.escapeHtml(heroName.split('·')[0].trim())}. Jump the hazards and shoot the swarm.</p>
              <p class="ui-game-progress">Run ${nextRun} of ${TOTAL_RUNNER_LEVELS}. ${runnerCfg.targetKills} mosquitoes.</p>
              <button id="open-app-runner" class="ui-btn ui-btn--run" type="button">Play</button>
            </article>

            <article class="ui-game ui-game--hunt">
              <h2>${this.escapeHtml(plain(t.gameHuntTab))}</h2>
              <p>Hunt through Dadaji's two-storey haveli and the streets of ${this.escapeHtml(storage.getCity())}.</p>
              <p class="ui-game-progress">Stage ${nextHunt} of ${TOTAL_HUNT_LEVELS}, ${huntCfg.huntZone === 'city' ? 'in the city' : 'at home'}. ${storage.getHuntBiteLimit()} bites allowed.</p>
              <button id="open-app-hunt" class="ui-btn ui-btn--hunt" type="button">Play</button>
            </article>
          </div>

          <div class="ui-ar-strip">
            <p><strong>New: mosquitoes in your room</strong>Through your camera: guard sleeping Dadaji on his charpai, or hunt the mosquitoes flying around you.</p>
            <button id="open-ar-hunt" class="ui-btn ui-btn--ar" type="button">Try camera mode</button>
          </div>

          <div class="hub-footer-bar">${this.renderFooterLinksHtml()}</div>
        </div>
      </div>
    `;

    this.bindChromeActions(() => this.renderAppHub());

    this.root.querySelector('#mohalla-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.renderMohallaModal();
    });

    this.root.querySelector('#daily-raid-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playPowerUp('racket');
      nativeBridge.haptic('clear');
      this.isDailyRaidRun = true;
      this.loadout = { scoreMultiplier: 2, starterPowerUp: 'racket' };
      const useRunner = this.runner3dEngine && new Date().getDate() % 2 === 1;
      if (useRunner) {
        this.tryLaunchCampaign(Math.min(3, TOTAL_RUNNER_LEVELS), 'runner');
      } else {
        this.tryLaunchCampaign(Math.min(4, TOTAL_CAMPAIGN_LEVELS), 'sleeper');
      }
    });

    this.root.querySelector('#accept-challenge-btn')?.addEventListener('click', () => {
      if (!this.pendingChallenge) return;
      audioEngine.unlock();
      audioEngine.playPowerUp('coil');
      telemetry.log('challenge_accepted', {
        game: this.pendingChallenge.game,
        levelId: this.pendingChallenge.levelId,
        targetScore: this.pendingChallenge.targetScore,
      });
      this.tryLaunchCampaign(this.pendingChallenge.levelId, this.pendingChallenge.game);
    });

    this.root.querySelector('#open-app-sleeper')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.activeGame = 'sleeper';
      storage.setActiveGame('sleeper');
      this.boostersOpen = false;
      this.renderMenu();
    });

    this.root.querySelector('#open-app-runner')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.activeGame = 'runner';
      storage.setActiveGame('runner');
      this.boostersOpen = false;
      this.renderMenu();
    });

    this.root.querySelector('#open-app-hunt')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.activeGame = 'hunt';
      storage.setActiveGame('hunt');
      this.boostersOpen = false;
      this.renderMenu();
    });

    this.root.querySelector('#open-ar-hunt')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.openArHunt();
    });
  }

  /** AR Mosquito Hunt runs in its own full-screen layer; the other games sleep until it closes. */
  private openArHunt(): void {
    this.stopStaminaTicker();
    this.engine.setSuspended(true);
    this.runner3dEngine?.setSuspended(true);
    this.hunt3dEngine?.setSuspended(true);
    void adManager.hideBanner();
    if (!this.arScreen) {
      this.arScreen = new ARHuntScreen(() => {
        this.renderAppHub();
        void adManager.showBanner();
      });
    }
    this.arScreen.open();
  }

  private renderMenu(heroNote = ''): void {
    this.stopStaminaTicker();
    this.currentScreen = 'menu';
    this.updateTopBar();
    const save = storage.getData();
    const lang = storage.getLang();
    const t = getStrings(lang);

    const isHunt = this.activeGame === 'hunt';
    const isRunner = this.activeGame === 'runner';
    const isAny3d = isHunt || isRunner;
    const biteLimit = storage.getHuntBiteLimit();

    const nextSleeperLevel = Math.min(save.highestUnlockedLevel, TOTAL_CAMPAIGN_LEVELS);
    const nextRunnerLevel = Math.min(save.runnerUnlockedLevel, TOTAL_RUNNER_LEVELS);
    const nextHuntLevel = Math.min(this.selectedHuntStage || save.huntUnlockedLevel, TOTAL_HUNT_LEVELS);
    const activeLevel = isHunt ? nextHuntLevel : isRunner ? nextRunnerLevel : nextSleeperLevel;
    const activeCfg = isHunt
      ? getHuntLevelConfig(activeLevel, biteLimit)
      : isRunner
        ? getRunnerLevelConfig(activeLevel)
        : getLevelConfig(activeLevel);
    const selectedHero = getRunnerCharacter(save.selectedCharacter);
    const heroName = lang === 'kn' ? selectedHero.knName : lang === 'hi' ? selectedHero.hiName : selectedHero.name;

    const totalStages = isHunt ? TOTAL_HUNT_LEVELS : isRunner ? TOTAL_RUNNER_LEVELS : TOTAL_CAMPAIGN_LEVELS;
    const starsMap = isHunt ? save.huntStarsByLevel : isRunner ? save.runnerStarsByLevel : save.starsByLevel;
    const journeyDots = Array.from({ length: totalStages }, (_, idx) => {
      const id = idx + 1;
      const cleared = (starsMap[id] ?? 0) > 0;
      const isCurrent = id === activeLevel;
      const isBoss = id % 5 === 0;
      const cls = [cleared ? 'done' : isCurrent ? 'current' : '', isAny3d ? 'is-3d' : '']
        .filter(Boolean)
        .join(' ');
      return `<span class="journey-dot ${cls} ${isBoss ? 'is-boss' : ''}" title="${isHunt ? 'Stage' : isRunner ? 'Run' : 'Night'} ${id}${isBoss ? ', boss' : ''}">${id}</span>`;
    }).join('');

    const starterHeroes = RUNNER_CHARACTERS.filter((c) => c.cost === 0);
    const heroStrip = starterHeroes
      .map((char) => {
        const selected = save.selectedCharacter === char.id;
        const cName = lang === 'kn' ? char.knName : lang === 'hi' ? char.hiName : char.name;
        return `
        <button class="hero-chip ${selected ? 'active' : ''}" data-hero="${char.id}" title="${this.escapeHtml(char.tagline)}">
          <span class="hero-chip-icon">${char.icon}</span>
          <strong>${this.escapeHtml(cName.split('·')[0].trim())}</strong>
        </button>
      `;
      })
      .join('');
    const unlockedHeroCount = save.unlockedCharacters.length;
    const totalHeroCount = RUNNER_CHARACTERS.length;

    if (isHunt && this.hunt3dEngine) {
      this.hunt3dEngine.setHeroCharacter(save.selectedCharacter);
      this.hunt3dEngine.refreshWorldPreview(activeLevel);
      this.setActiveMode('hunt3d', true);
    } else if (isRunner && this.runner3dEngine) {
      this.runner3dEngine.setHeroCharacter(save.selectedCharacter);
      this.runner3dEngine.previewLevel(activeLevel);
      this.setActiveMode('runner3d', true);
    } else {
      this.setActiveMode('sniper', false);
    }

    const activeBoosterCount =
      (this.loadout.starterPowerUp ? 1 : 0) + (this.loadout.extraHeart ? 1 : 0);
    const cityBp = realCityMapService.getCityBlueprint(storage.getCity());
    const isCitySelected = activeCfg.huntZone === 'city';
    const plain = (label: string) => this.plainLabel(label);
    const lobbyKind = isHunt ? 'hunt' : isRunner ? 'run' : 'sleep';
    const huntControlsRow = isHunt
      ? `<div class="ui-lobby-row">
           <div class="ui-seg" role="group" aria-label="Where to hunt">
             <button id="hunt-zone-home-btn" class="${!isCitySelected ? 'is-on' : ''}" type="button">Home</button>
             <button id="hunt-zone-city-btn" class="${isCitySelected ? 'is-on' : ''}" type="button">City</button>
           </div>
           <button id="hunt-bite-btn" class="ui-textbtn" type="button">${biteLimit} bites allowed</button>
           <button id="hunt-city-osm-btn" class="ui-textbtn" type="button">${this.escapeHtml(cityBp.city)} map</button>
         </div>`
      : '';
    const huntWorld = getHuntWorldPreset(activeLevel).label;
    const subtitle = isHunt
      ? isCitySelected
        ? `${this.escapeHtml(huntWorld)}, ${this.escapeHtml(cityBp.city)}`
        : this.escapeHtml(huntWorld)
      : isRunner
        ? `Run ${activeLevel}: ${this.escapeHtml(getRunnerWorldPreset(activeLevel).label)}, with ${this.escapeHtml(heroName.split('·')[0].trim())}`
        : this.escapeHtml(plain(t.nightNames[activeLevel] ?? activeCfg.name));
    const roleNote = activeCfg.role === 'boss' ? ' Boss level.' : activeCfg.role === 'spike' ? ' Harder than usual.' : '';
    const goalLine = `${activeCfg.targetKills} mosquitoes, ${activeCfg.bulletBudget} bullets${isHunt ? `, ${activeCfg.timeLimitSec} seconds` : ''}.${roleNote}`;
    const playLabel = isHunt ? plain(t.playHuntPrefix) : isRunner ? plain(t.playRunnerPrefix) : plain(t.playNightPrefix);

    this.root.innerHTML = `
      ${this.renderTopStatusBarHtml()}
      <div class="screen-backdrop menu-dock">
        <div class="card menu-glass-card slim-lobby-card ui-lobby ui-lobby--${lobbyKind}">
          <header class="ui-lobby-head">
            <h1 class="ui-lobby-title">${this.escapeHtml(plain(isHunt ? t.gameHuntTab : isRunner ? t.gameRunnerTab : t.gameSleeperTab))}</h1>
            <p class="ui-lobby-sub">${isHunt ? `Stage ${activeLevel}: ` : ''}${subtitle}</p>
          </header>
          <p class="ui-lobby-goal">${goalLine}</p>

          ${heroNote || this.osmStatusNote ? `<div class="menu-alert-note">${this.escapeHtml(heroNote || this.osmStatusNote)}</div>` : ''}

          ${huntControlsRow}

          ${isAny3d
        ? `<div class="runner-hero-inline">
                   <div id="hero-picker-row" class="hero-strip">${heroStrip}</div>
                   <button id="open-heroes-btn" class="ui-textbtn" type="button">All heroes (${unlockedHeroCount}/${totalHeroCount})</button>
                 </div>`
        : `<div class="journey-strip" aria-label="Nights">${journeyDots}</div>`
      }

          ${this.boostersOpen
        ? `<div class="booster-bar">
                  <button id="buy-racket-btn" class="booster-chip ${this.loadout.starterPowerUp === 'racket' ? 'active' : ''}">
                    <span>Zap racket</span>
                    <small>${this.boosterChipNote('racket', this.loadout.starterPowerUp === 'racket')}</small>
                  </button>
                  <button id="buy-coil-btn" class="booster-chip ${this.loadout.starterPowerUp === 'coil' ? 'active' : ''}">
                    <span>Coil</span>
                    <small>${this.boosterChipNote('coil', this.loadout.starterPowerUp === 'coil')}</small>
                  </button>
                  <button id="buy-heart-btn" class="booster-chip ${this.loadout.extraHeart ? 'active' : ''}">
                    <span>Extra heart</span>
                    <small>${this.boosterChipNote('pillow', Boolean(this.loadout.extraHeart))}</small>
                  </button>
                </div>`
        : ''
      }

          <div class="btn-stack">
            ${isHunt
        ? `<button id="play-hunt-btn" class="ui-btn ui-btn--hunt ui-btn--play">${this.escapeHtml(playLabel)} ${activeLevel}</button>`
        : isRunner
          ? `<button id="play-3d-btn" class="ui-btn ui-btn--run ui-btn--play">${this.escapeHtml(playLabel)} ${activeLevel}</button>`
          : `<button id="play-btn" class="ui-btn ui-btn--sleep ui-btn--play">${this.escapeHtml(playLabel)} ${activeLevel}</button>`
      }
            <div class="ui-lobby-secondary">
              <button id="levels-btn" class="ui-textbtn" type="button">${isAny3d ? 'Stages' : this.escapeHtml(plain(t.nightsBtn))}</button>
              <button id="endless-btn" class="ui-textbtn" type="button">${this.escapeHtml(plain(t.endlessBtn))}</button>
              <button id="toggle-boosters-btn" class="ui-textbtn ${this.boostersOpen ? 'is-ready' : ''}" type="button">Gear${activeBoosterCount > 0 ? ` (${activeBoosterCount})` : ''}</button>
              ${isAny3d ? `<button id="open-hud-layout-btn" class="ui-textbtn" type="button">Controls</button>` : ''}
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindChromeActions(() => this.renderMenu());

    this.root.querySelector('#hunt-zone-home-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.selectedHuntStage = 1;
      this.renderMenu();
    });

    this.root.querySelector('#hunt-zone-city-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.selectedHuntStage = 2;
      this.renderMenu();
    });

    this.root.querySelector('#hunt-bite-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      const nextLimit: 3 | 5 = storage.getHuntBiteLimit() === 3 ? 5 : 3;
      storage.setHuntBiteLimit(nextLimit);
      this.renderMenu(`Bite Limit set to ${nextLimit} Bites!`);
    });

    this.root.querySelector('#hunt-city-osm-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.modalReturnScreen = 'menu';
      this.renderMohallaModal('menu');
    });

    this.root.querySelector('#toggle-boosters-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.boostersOpen = !this.boostersOpen;
      this.renderMenu();
    });

    this.root.querySelector('#open-hud-layout-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.renderHudLayoutModal('menu');
    });

    this.root.querySelectorAll('.hero-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const heroId = (btn as HTMLElement).dataset.hero as RunnerCharacterId | undefined;
        if (!heroId) return;
        const res = storage.buyOrSelectCharacter(heroId);
        if (res.action === 'insufficient') {
          audioEngine.playUiClick();
          const def = getRunnerCharacter(heroId);
          this.renderMenu(`Need ${def.cost} 🪙 for ${def.name}!`);
          return;
        }
        audioEngine.playPowerUp('racket');
        nativeBridge.haptic('clear');
        this.renderMenu(res.action === 'bought' ? 'New 3D Hero unlocked!' : '');
      });
    });

    this.root.querySelector('#open-heroes-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.renderHeroGalleryModal();
    });

    this.bindBoosterPurchase('#buy-racket-btn', 'racket');
    this.bindBoosterPurchase('#buy-coil-btn', 'coil');
    this.bindBoosterPurchase('#buy-heart-btn', 'pillow');

    this.root.querySelector('#play-btn')?.addEventListener('click', async () => {
      if (this.isLaunching) return;
      this.isLaunching = true;
      try {
        audioEngine.unlock();
        audioEngine.playUiClick();
        nativeBridge.haptic('ui');
        await adManager.maybeShowInterstitial('start_night', nextSleeperLevel);
        this.tryLaunchCampaign(nextSleeperLevel, 'sleeper');
      } finally {
        this.isLaunching = false;
      }
    });

    this.root.querySelector('#play-3d-btn')?.addEventListener('click', async () => {
      if (this.isLaunching) return;
      this.isLaunching = true;
      try {
        audioEngine.unlock();
        audioEngine.playUiClick();
        nativeBridge.haptic('ui');
        await adManager.maybeShowInterstitial('start_night', nextRunnerLevel);
        this.tryLaunchCampaign(nextRunnerLevel, 'runner');
      } finally {
        this.isLaunching = false;
      }
    });

    this.root.querySelector('#play-hunt-btn')?.addEventListener('click', async () => {
      if (this.isLaunching) return;
      this.isLaunching = true;
      try {
        audioEngine.unlock();
        audioEngine.playUiClick();
        nativeBridge.haptic('ui');
        await adManager.maybeShowInterstitial('start_night', nextHuntLevel);
        this.tryLaunchCampaign(nextHuntLevel, 'hunt');
      } finally {
        this.isLaunching = false;
      }
    });

    this.root.querySelector('#levels-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.stopStaminaTicker();
      this.renderLevelSelect(this.activeGame);
    });

    this.root.querySelector('#endless-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.launchEndlessForGame(this.activeGame);
    });
  }

  private renderHeroGalleryModal(statusNote = ''): void {
    this.stopStaminaTicker();
    this.currentScreen = 'heroes';
    const save = storage.getData();
    const lang = storage.getLang();
    const selectedHero = getRunnerCharacter(save.selectedCharacter);
    const activeHeroName =
      lang === 'kn' ? selectedHero.knName : lang === 'hi' ? selectedHero.hiName : selectedHero.name;
    const batHex = `#${selectedHero.batColor.toString(16).padStart(6, '0')}`;
    const isHuntActive = this.activeGame === 'hunt';
    const nextStage = isHuntActive
      ? Math.min(this.selectedHuntStage || save.huntUnlockedLevel, TOTAL_HUNT_LEVELS)
      : Math.min(save.runnerUnlockedLevel, TOTAL_RUNNER_LEVELS);

    const cards = RUNNER_CHARACTERS.map((char) => {
      const unlocked = save.unlockedCharacters.includes(char.id);
      const selected = save.selectedCharacter === char.id;
      const name = lang === 'kn' ? char.knName : lang === 'hi' ? char.hiName : char.name;
      const cHex = `#${char.batColor.toString(16).padStart(6, '0')}`;
      const badgeText = selected ? 'ACTIVE HERO' : unlocked ? 'FREE · TAP TO USE' : `🔒 ${char.cost} 🪙`;

      return `
        <button class="hero-card ${selected ? 'active' : ''} ${unlocked ? '' : 'locked'}" data-gallery-hero="${char.id}">
          <div class="hero-card-top">
            <span class="hero-card-avatar" style="border-color:${cHex}">${char.icon}</span>
            <span class="age-chip">${this.escapeHtml(char.ageGroup)}</span>
          </div>
          <strong>${this.escapeHtml(name)}</strong>
          <small class="hero-card-desc">${this.escapeHtml(unlocked ? char.tagline : char.teaser)}</small>
          <span class="hero-card-status ${selected ? 'is-active' : ''}">${badgeText}</span>
        </button>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card hero-modal-card">
          <div class="game-badge">HERO ROSTER · 🪙 ${save.coins} · ${save.unlockedCharacters.length}/${RUNNER_CHARACTERS.length}</div>
          <div class="hero-showcase" style="border-color:${batHex}">
            <div class="hero-showcase-icon" style="box-shadow:0 0 18px ${batHex}55">${selectedHero.icon}</div>
            <div class="hero-showcase-info">
              <span class="age-chip">${this.escapeHtml(selectedHero.ageGroup)}</span>
              <h3>${this.escapeHtml(activeHeroName)}</h3>
              <p>${this.escapeHtml(selectedHero.tagline)}</p>
            </div>
          </div>

          ${statusNote ? `<div class="goal-pill" style="margin-bottom:8px;color:var(--accent-gold-ink)">${this.escapeHtml(statusNote)}</div>` : ''}

          <div class="hero-gallery-grid">${cards}</div>

          <div class="btn-stack">
            <button id="heroes-play-btn" class="${isHuntActive ? 'btn-hunt' : 'btn-3d'}">⚡ PLAY ${isHuntActive ? '3D HUNT' : '3D RUN'} ${nextStage} AS ${selectedHero.icon}</button>
            <button id="heroes-back-btn" class="btn-secondary">← BACK TO MENU</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll('.hero-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const heroId = (btn as HTMLElement).dataset.galleryHero as RunnerCharacterId | undefined;
        if (!heroId) return;
        const res = storage.buyOrSelectCharacter(heroId);
        if (res.action === 'insufficient') {
          audioEngine.playUiClick();
          const def = getRunnerCharacter(heroId);
          this.renderHeroGalleryModal(`Need ${def.cost} 🪙 to unlock ${def.name}! Play runs to earn coins.`);
          return;
        }
        audioEngine.playPowerUp('racket');
        nativeBridge.haptic('clear');
        const picked = getRunnerCharacter(heroId);
        this.renderHeroGalleryModal(
          res.action === 'bought'
            ? `🎉 Unlocked & Equipped ${picked.icon} ${picked.name}!`
            : `Equipped ${picked.icon} ${picked.name}!`
        );
      });
    });

    this.root.querySelector('#heroes-play-btn')?.addEventListener('click', async () => {
      if (this.isLaunching) return;
      this.isLaunching = true;
      try {
        audioEngine.unlock();
        audioEngine.playUiClick();
        await adManager.maybeShowInterstitial('start_night', nextStage);
        this.tryLaunchCampaign(nextStage, isHuntActive ? 'hunt' : 'runner');
      } finally {
        this.isLaunching = false;
      }
    });

    this.root.querySelector('#heroes-back-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.renderMenu();
    });
  }

  private renderGuideModal(): void {
    this.stopStaminaTicker();
    this.currentScreen = 'guide';
    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card">
          <div class="game-badge">FIELD GUIDE</div>
          <h2>Mosquito Squad &amp; Gear</h2>
          <p class="subtitle">Spot enemy traits &amp; power-ups before they wake Dadaji.</p>
          <div class="guide-modal-list">
            <div class="guide-row"><span>🦟</span><div><strong>Buzzer (100 pts)</strong><small>1 HP standard pest diving toward bed.</small></div></div>
            <div class="guide-row"><span>🎧</span><div><strong>DJ Singer (300 pts)</strong><small>Sings loud beats — blast mid-song for MIC DROP!</small></div></div>
            <div class="guide-row"><span>🥷</span><div><strong>Shadow Ninja (150 pts)</strong><small>Fast flyer that dodges laser locks.</small></div></div>
            <div class="guide-row"><span>🛡️</span><div><strong>Armored Tank (250 pts)</strong><small>2 HP — first hit stuns with a BONK.</small></div></div>
            <div class="guide-row"><span>👑</span><div><strong>King Boss (1,000 pts)</strong><small>6 HP giant boss on Boss Nights.</small></div></div>
            <div class="guide-row"><span>⚡</span><div><strong>Zap / Coil / Heart</strong><small>Infinite rapid fire, 52% room slow, or +1 heart.</small></div></div>
          </div>
          <div class="btn-stack">
            <a class="btn-secondary" style="text-decoration:none;display:block" href="./guide.html" target="_blank" rel="noopener noreferrer">OPEN FULL MANUAL</a>
            <button id="guide-back-btn" class="btn-primary">← BACK TO GAME</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#guide-back-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      if (this.modalReturnScreen === 'hub') this.renderAppHub();
      else this.renderMenu();
    });
  }

  private renderBadgesModal(): void {
    this.stopStaminaTicker();
    this.currentScreen = 'badges';
    const save = storage.getData();

    const cards = ACHIEVEMENTS.map((a) => {
      const unlocked = save.achievements.includes(a.id);
      return `
        <div class="badge-tile ${unlocked ? '' : 'locked'}">
          <div class="badge-tile-icon">${unlocked ? a.icon : '🔒'}</div>
          <div>
            <strong>${a.title}</strong>
            <small>${a.desc}</small>
          </div>
        </div>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card">
          <div class="game-badge">CAREER TROPHIES</div>
          <h2>Night Watch Badges</h2>
          <p class="subtitle">${save.achievements.length}/${ACHIEVEMENTS.length} unlocked · +10 🪙 per badge!</p>
          <div class="badge-grid">${cards}</div>
          <button id="badges-back-btn" class="btn-primary">← BACK TO MENU</button>
        </div>
      </div>
    `;

    this.root.querySelector('#badges-back-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      if (this.modalReturnScreen === 'hub') this.renderAppHub();
      else this.renderMenu();
    });
  }

  private escapeHtml(raw: string): string {
    return raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private renderProfileModal(statusNote = ''): void {
    this.stopStaminaTicker();
    this.currentScreen = 'profile';
    const save = storage.getData();
    const stats = storage.getProfileStats();
    const activeTitle = storage.getActiveTitleLabel();
    const equippedSkin = getBlasterSkin(save.equippedSkin);

    const avatarButtons = AVATAR_ICONS.map(
      (icon) =>
        `<button class="avatar-chip ${save.avatar === icon ? 'active' : ''}" data-avatar="${icon}" title="Choose Avatar">${icon}</button>`
    ).join('');

    const skinTiles = BLASTER_SKINS.map((skin) => {
      const owned = save.unlockedSkins.includes(skin.id);
      const equipped = save.equippedSkin === skin.id;
      const statusLabel = equipped ? 'EQUIPPED' : owned ? 'OWNED' : `${skin.cost} 🪙`;
      return `
        <button class="skin-tile ${equipped ? 'active' : ''}" data-skin="${skin.id}">
          <strong>${skin.icon} ${this.escapeHtml(skin.name)}</strong>
          <small>${statusLabel} · ${this.escapeHtml(skin.desc)}</small>
        </button>
      `;
    }).join('');

    const titleChips = PLAYER_TITLES.map((t) => {
      const unlocked = t.isUnlocked(stats);
      const active = save.titleId === t.id;
      return `
        <button class="title-chip ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}" data-title="${t.id}" ${unlocked ? '' : 'disabled'}>
          <strong>${unlocked ? '🏷️' : '🔒'} ${this.escapeHtml(t.label)}</strong>
          <small>${unlocked ? (active ? 'Active Title' : 'Tap to equip') : this.escapeHtml(t.requirementText)}</small>
        </button>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card">
          <div class="game-badge">SLEEPER PROFILE &amp; ARMORY · 🪙 ${save.coins}</div>
          <div class="profile-header">
            <div class="profile-avatar-lg">${save.avatar}</div>
            <div style="flex:1;min-width:0">
              <div style="display:flex;gap:6px;align-items:center;margin-bottom:4px">
                <input id="profile-nickname-input" class="profile-input" type="text" maxlength="16" value="${this.escapeHtml(save.nickname)}" aria-label="Player Nickname" />
                <button id="profile-save-btn" class="top-icon-btn" style="padding:6px 10px;border-radius:9px;border:2px solid var(--ink);background:var(--accent-gold);color:#1e1b4b;font-weight:900;cursor:pointer;flex-shrink:0">SAVE</button>
              </div>
              <small style="color:var(--text-muted);font-weight:700">${this.escapeHtml(activeTitle)} · ${equippedSkin.icon} ${this.escapeHtml(equippedSkin.name)}</small>
            </div>
          </div>

          <div class="avatar-row">${avatarButtons}</div>

          <div class="stats-row cols-4">
            <div class="stat-box"><strong>${stats.totalSwatted}</strong><span>Blasted</span></div>
            <div class="stat-box"><strong>${stats.singersSilenced}</strong><span>DJsMuted</span></div>
            <div class="stat-box"><strong>${stats.clutchSaves}</strong><span>Clutch</span></div>
            <div class="stat-box"><strong>${stats.bossesDefeated}</strong><span>Bosses</span></div>
          </div>

          <div style="text-align:left;font-size:11px;font-weight:900;color:var(--text-muted);margin-bottom:4px;letter-spacing:0.06em">BLASTER ARMORY</div>
          <div class="skin-grid">${skinTiles}</div>

          <div style="text-align:left;font-size:11px;font-weight:900;color:var(--text-muted);margin-bottom:4px;letter-spacing:0.06em">FUNNY TITLES</div>
          <div class="title-grid">${titleChips}</div>

          ${statusNote ? `<p class="subtitle" style="margin-bottom:8px;color:var(--accent-gold-ink);font-weight:800">${this.escapeHtml(statusNote)}</p>` : ''}

          <div class="btn-stack">
            <button id="profile-heroes-btn" class="btn-3d">🌟 ALL HEROES &amp; 3D AVATARS (${save.unlockedCharacters.length}/${RUNNER_CHARACTERS.length})</button>
            <button id="profile-controls-btn" class="btn-secondary">🎛️ CUSTOMIZE HUD BUTTONS (DRAG &amp; PLACE)</button>
            <button id="profile-share-btn" class="btn-reward">📤 SHARE MY RANK</button>
            <button id="profile-back-btn" class="btn-primary">← BACK TO MENU</button>
          </div>
        </div>
      </div>
    `;

    const commitNickname = () => {
      const input = this.root.querySelector('#profile-nickname-input') as HTMLInputElement | null;
      if (!input) return;
      const next = input.value.trim();
      if (!next) {
        this.renderProfileModal('Type a nickname first!');
        return;
      }
      storage.updateProfile({ nickname: next });
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.renderProfileModal('Nickname updated!');
    };

    this.root.querySelector('#profile-save-btn')?.addEventListener('click', commitNickname);
    this.root.querySelector('#profile-nickname-input')?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter') {
        e.preventDefault();
        commitNickname();
      }
    });

    this.root.querySelectorAll('.avatar-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const avatar = (btn as HTMLElement).dataset.avatar;
        if (!avatar) return;
        storage.updateProfile({ avatar });
        audioEngine.playUiClick();
        nativeBridge.haptic('ui');
        this.renderProfileModal('Avatar updated!');
      });
    });

    this.root.querySelectorAll('.skin-tile').forEach((btn) => {
      btn.addEventListener('click', () => {
        const skinId = (btn as HTMLElement).dataset.skin as BlasterSkinId | undefined;
        if (!skinId) return;
        const result = storage.buyOrEquipSkin(skinId);
        if (result.action === 'insufficient') {
          audioEngine.playUiClick();
          this.renderProfileModal('Need more coins! Earn coins by clearing nights.');
          return;
        }
        audioEngine.playPowerUp('racket');
        nativeBridge.haptic('clear');
        this.renderProfileModal(result.action === 'bought' ? 'New blaster unlocked & equipped!' : 'Blaster equipped!');
      });
    });

    this.root.querySelectorAll('.title-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const titleId = (btn as HTMLElement).dataset.title;
        if (!titleId) return;
        storage.updateProfile({ titleId });
        audioEngine.playUiClick();
        nativeBridge.haptic('ui');
        this.renderProfileModal('Title equipped!');
      });
    });

    this.root.querySelector('#profile-share-btn')?.addEventListener('click', async () => {
      audioEngine.playUiClick();
      const s = storage.getData();
      const shareText = `${s.avatar} ${s.nickname} ("${storage.getActiveTitleLabel()}") — Blasted ${s.totalSwatted} mosquitoes, Best Score ${s.highScore.toLocaleString()}, ${storage.getTotalStars()}⭐ in Machchhar: Raat ka Daaku!`;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({ title: 'Machchhar Rank', text: shareText });
          this.renderProfileModal('Rank shared!');
          return;
        }
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareText);
          this.renderProfileModal('Rank copied to clipboard!');
          return;
        }
      } catch {
        // Fallback note below when share dialog dismissed or unsupported
      }
      this.renderProfileModal(shareText);
    });

    this.root.querySelector('#profile-heroes-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.renderHeroGalleryModal();
    });

    this.root.querySelector('#profile-controls-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.renderHudLayoutModal('profile');
    });

    this.root.querySelector('#profile-back-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.renderMenu();
    });
  }

  private renderLegalModal(tab: 'privacy' | 'terms' | 'support'): void {
    this.stopStaminaTicker();
    this.currentScreen = 'legal';
    const contentMap: Record<'privacy' | 'terms' | 'support', { title: string; body: string; link: string }> = {
      privacy: {
        title: 'Privacy Policy',
        link: './privacy.html',
        body: `
          <p><strong>Machchhar: Raat ka Daaku</strong> stores your levels, scores, coins, and stamina locally on your device only—no account or login is required.</p>
          <p>Free gameplay is supported by <strong>Google AdMob / AdSense</strong>, which may process your device Advertising ID, IP region, and ad diagnostics to deliver and measure ads.</p>
          <p>You can reset or opt out of personalized ads anytime in your device's Google Ads settings, or clear local progress via device App Storage.</p>
        `,
      },
      terms: {
        title: 'Terms of Service',
        link: './terms.html',
        body: `
          <p>Machchhar: Raat ka Daaku is provided for personal entertainment. In-game coins, stamina, and boosters have no cash value and cannot be exchanged for real money.</p>
          <p>Third-party advertisements displayed in the app are governed by their respective ad network terms.</p>
        `,
      },
      support: {
        title: 'Support & Data Deletion',
        link: './support.html',
        body: `
          <p><strong>Contact:</strong> <a href="mailto:yuvasamrajyaofficial@gmail.com" style="color:var(--accent-sky)">yuvasamrajyaofficial@gmail.com</a></p>
          <p><strong>Package:</strong> <code>com.mct.machchhar</code></p>
          <p><strong>Clear Data:</strong> Android Settings → Apps → Machchhar: Raat ka Daaku → Storage → Clear Data (or uninstall).</p>
        `,
      },
    };

    const current = contentMap[tab];
    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card">
          <div class="game-badge">LEGAL &amp; SUPPORT</div>
          <h2>${current.title}</h2>
          <div class="legal-tabs">
            <button data-tab="privacy" class="booster-chip ${tab === 'privacy' ? 'active' : ''}">Privacy</button>
            <button data-tab="terms" class="booster-chip ${tab === 'terms' ? 'active' : ''}">Terms</button>
            <button data-tab="support" class="booster-chip ${tab === 'support' ? 'active' : ''}">Support</button>
          </div>
          <div class="legal-body">${current.body}</div>
          <div class="btn-stack">
            <a class="btn-secondary" style="text-decoration:none;display:block" href="${current.link}" target="_blank" rel="noopener noreferrer">OPEN FULL PAGE</a>
            <button id="legal-back-btn" class="btn-primary">← BACK TO MENU</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll('.legal-tabs button').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUiClick();
        const nextTab = (btn as HTMLElement).dataset.tab as 'privacy' | 'terms' | 'support';
        this.renderLegalModal(nextTab);
      });
    });

    this.root.querySelector('#legal-back-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.renderMenu();
    });
  }

  /**
   * Small text under a booster chip. When the player can't afford it and an ad can pay for it,
   * the chip says so up front, so tapping it is a clear choice to watch an ad (AdMob opt-in rule).
   */
  private boosterChipNote(kind: PowerUpKind, ready: boolean): string {
    if (ready) return 'Ready';
    const cost = BOOSTER_COSTS[kind];
    if (storage.getData().coins < cost && adManager.hasRewardedAd()) return 'Free: watch ad';
    return `${cost} coins`;
  }

  private bindBoosterPurchase(selector: string, kind: PowerUpKind): void {
    this.root.querySelector(selector)?.addEventListener('click', async (ev) => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      if (kind === 'pillow' && this.loadout.extraHeart) return;
      if (kind !== 'pillow' && this.loadout.starterPowerUp === kind) return;

      const equip = (): void => {
        audioEngine.playPowerUp(kind);
        if (kind === 'pillow') this.loadout.extraHeart = true;
        else this.loadout.starterPowerUp = kind;
        this.renderMenu();
      };

      const cost = BOOSTER_COSTS[kind];
      if (storage.spendCoins(cost)) {
        equip();
        return;
      }
      if (!adManager.hasRewardedAd()) {
        this.showToastNote(`You need ${cost} coins for this booster.`);
        return;
      }
      const rewarded = await this.watchRewardedAd('Free Booster + 25 Coins', ev.currentTarget as HTMLButtonElement);
      if (rewarded === null) return;
      if (rewarded) {
        storage.addCoins(25);
        equip();
      } else {
        this.showToastNote('No ad available right now. Try again in a minute.');
      }
    });
  }

  private renderNoStaminaModal(targetLevelId: number, gameKind: GameId = this.activeGame): void {
    this.currentScreen = 'no_stamina';
    const save = storage.getData();
    const stam = storage.getStaminaInfo();

    const kind = gameKind === 'hunt' ? 'hunt' : gameKind === 'runner' ? 'run' : 'sleep';
    const stepLabel = gameKind === 'hunt' ? `stage ${targetLevelId}` : gameKind === 'runner' ? `run ${targetLevelId}` : `night ${targetLevelId}`;
    const canPayCoins = save.coins >= STAMINA_REFILL_COST;
    this.root.innerHTML = `
      <div class="screen-backdrop ui-scrim">
        <div class="card ui-sheet ui-result ui-lobby--${kind}">
          <p class="ui-sheet-kicker">Out of energy</p>
          <h2 class="ui-sheet-title">Rest a little, or refill now</h2>
          <p class="ui-sheet-sub">Your next energy bolt comes back in ${this.formatStaminaCountdown(stam.msUntilNext)}. Refill to play ${stepLabel} now, or play endless mode for free.</p>
          <div class="ui-result-actions">
            ${adManager.hasRewardedAd()
              ? `<button id="refill-ad-btn" class="ui-btn ui-btn--${kind} ui-btn--play" type="button">Watch ad: full refill</button>
                 <button id="refill-coins-btn" class="ui-btn ui-btn--ghost" type="button" ${canPayCoins ? '' : 'disabled'}>${STAMINA_REFILL_COST} coins (you have ${save.coins})</button>`
              : `<button id="refill-coins-btn" class="ui-btn ui-btn--${kind} ui-btn--play" type="button" ${canPayCoins ? '' : 'disabled'}>Refill for ${STAMINA_REFILL_COST} coins (you have ${save.coins})</button>`}
          </div>
          <div class="ui-lobby-secondary">
            <button id="nostam-endless-btn" class="ui-textbtn" type="button">Play endless (free)</button>
            <button id="nostam-back-btn" class="ui-textbtn" type="button">Back</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#refill-ad-btn')?.addEventListener('click', async () => {
      audioEngine.playUiClick();
      const ok = await this.watchRewardedAd(
        'Full 5/5 Sleep Stamina Refill',
        this.root.querySelector('#refill-ad-btn') as HTMLButtonElement | null,
      );
      if (ok === null) return;
      if (ok) {
        storage.refillFullStamina();
        audioEngine.playPowerUp('pillow');
        this.tryLaunchCampaign(targetLevelId, gameKind);
      } else {
        this.showNoAdNote('#refill-ad-btn');
      }
    });

    this.root.querySelector('#refill-coins-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      if (storage.spendCoins(STAMINA_REFILL_COST)) {
        storage.refillFullStamina();
        audioEngine.playPowerUp('pillow');
        this.tryLaunchCampaign(targetLevelId, gameKind);
      }
    });

    this.root.querySelector('#nostam-endless-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.launchEndlessForGame(gameKind);
    });

    this.root.querySelector('#nostam-back-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.renderMenu();
    });
  }

  private renderLevelSelect(gameKind: GameId = this.activeGame): void {
    this.currentScreen = 'levels';
    const save = storage.getData();
    const t = getStrings(storage.getLang());
    const isHunt = gameKind === 'hunt';
    const isRunner = gameKind === 'runner';
    const biteLimit = storage.getHuntBiteLimit();
    const unlockedCap = isHunt ? save.huntUnlockedLevel : isRunner ? save.runnerUnlockedLevel : save.highestUnlockedLevel;
    const maxDisplay = Math.max(
      isHunt ? TOTAL_HUNT_LEVELS : isRunner ? TOTAL_RUNNER_LEVELS : TOTAL_CAMPAIGN_LEVELS,
      unlockedCap
    );

    const tiles = Array.from({ length: maxDisplay }, (_, idx) => {
      const id = idx + 1;
      const cfg = isHunt
        ? getHuntLevelConfig(id, biteLimit)
        : isRunner
          ? getRunnerLevelConfig(id)
          : getLevelConfig(id);
      const theme = getNightTheme(id);
      const unlocked = id <= unlockedCap;
      const stars = (isHunt ? save.huntStarsByLevel[id] : isRunner ? save.runnerStarsByLevel[id] : save.starsByLevel[id]) ?? 0;
      const rank = (isHunt ? save.huntRanksByLevel[id] : isRunner ? save.runnerRanksByLevel[id] : save.ranksByLevel[id]) as RankGrade | undefined;
      const starsHtml = unlocked
        ? `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}${rank ? ` · Rank ${rank}` : ''}`
        : '🔒 Locked';
      const badge = cfg.isBossLevel ? '👑' : cfg.role === 'spike' ? '🔥' : '';
      const modePill = isHunt ? (cfg.huntZone === 'city' ? '🏙️ OSM' : '🏠 HOME') : isRunner ? '🔫⚡ 3D' : '🎯 SNIPE';
      const localizedName = (isHunt || isRunner ? cfg.name : (t.nightNames[id] ?? cfg.name)).replace(/^(Night|Run|Home|City) \d+:\s*/, '');
      const localizedTwist = isHunt || isRunner ? cfg.twistLabel : (t.nightTwists[id] ?? cfg.twistLabel);
      const extraMeta = isHunt ? ` · ⏱️ ${cfg.timeLimitSec}s · 🩸 ${cfg.maxHearts}` : '';

      return `
        <button class="level-tile ${unlocked ? '' : 'locked'}" data-level="${id}" ${unlocked ? '' : 'disabled'}>
          <div class="level-tile-head">
            <span>${isHunt ? (cfg.huntZone === 'city' ? 'City' : 'Home') : isRunner ? 'Run' : 'Night'} ${id} ${badge} · <small>${modePill}</small></span>
            <span>🎯 ${cfg.targetKills} · 🔫 ${cfg.bulletBudget}${extraMeta}</span>
          </div>
          <div class="level-tile-sub">${this.escapeHtml(localizedName)} · ${isHunt ? cfg.huntZone === 'city' ? storage.getCity() : '3D House' : theme.label} · ${this.escapeHtml(localizedTwist)}</div>
          <div class="level-tile-stars">${starsHtml}</div>
        </button>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card">
          <div class="game-mode-tabs" role="tablist">
            <button id="lvl-tab-sleeper" class="mode-tab ${!isRunner && !isHunt ? 'active' : ''}">${t.gameSleeperTab}</button>
            <button id="lvl-tab-runner" class="mode-tab ${isRunner ? 'active' : ''}">${t.gameRunnerTab}</button>
            <button id="lvl-tab-hunt" class="mode-tab ${isHunt ? 'active' : ''}">${t.gameHuntTab}</button>
          </div>
          <div class="game-badge">${t.chooseNightBadge}</div>
          <h2>${t.selectNightTitle}</h2>
          <p class="subtitle">${t.selectNightSub}</p>
          <div class="level-grid">${tiles}</div>
          <button id="back-menu-btn" class="btn-secondary">← BACK TO MENU</button>
        </div>
      </div>
    `;

    this.root.querySelector('#lvl-tab-sleeper')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.activeGame = 'sleeper';
      storage.setActiveGame('sleeper');
      this.renderLevelSelect('sleeper');
    });

    this.root.querySelector('#lvl-tab-runner')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.activeGame = 'runner';
      storage.setActiveGame('runner');
      this.renderLevelSelect('runner');
    });

    this.root.querySelector('#lvl-tab-hunt')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.activeGame = 'hunt';
      storage.setActiveGame('hunt');
      this.renderLevelSelect('hunt');
    });

    this.root.querySelectorAll('.level-tile').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (this.isLaunching) return;
        const lvl = Number((btn as HTMLElement).dataset.level);
        if (!lvl) return;
        this.isLaunching = true;
        try {
          audioEngine.unlock();
          audioEngine.playUiClick();
          await adManager.maybeShowInterstitial('start_night', lvl);
          this.tryLaunchCampaign(lvl, gameKind);
        } finally {
          this.isLaunching = false;
        }
      });
    });

    this.root.querySelector('#back-menu-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.renderMenu();
    });
  }

  private getControlStyleAttr(pos: HudControlPos): string {
    return `left:clamp(42px, ${pos.xPct}%, calc(100% - 42px));top:clamp(74px, ${pos.yPct}%, calc(100% - 42px - var(--ad-banner-offset, 0px)));transform:translate(-50%, -50%) scale(${pos.scale});opacity:${pos.alpha};`;
  }

  /**
   * Full-screen, WYSIWYG editor for the 3D combat HUD. Controls are placed with the exact same
   * style rule the live HUD uses, so what the player drags here is what they get in-game.
   */
  private renderHudLayoutModal(returnTo: 'menu' | 'profile' | 'paused'): void {
    this.stopStaminaTicker();
    this.currentScreen = 'hud_layout';
    let layout = storage.getHudLayout();
    let selected: HudControlId = 'shoot';

    const CONTROLS: Array<{ id: HudControlId; label: string; icon: string; cls: string }> = [
      { id: 'joy', label: 'Move', icon: '', cls: 'pubg-joy-preview' },
      { id: 'shoot', label: 'FIRE', icon: SVG.fire, cls: 'pubg-shoot' },
      { id: 'bat', label: 'BAT', icon: SVG.bat, cls: 'pubg-bat' },
      { id: 'jump', label: 'JUMP', icon: SVG.jump, cls: 'pubg-jump' },
      { id: 'aim', label: 'AIM', icon: SVG.scope, cls: 'pubg-aim' },
      { id: 'reload', label: 'R', icon: SVG.reload, cls: 'pubg-reload' },
    ];
    const NAMES: Record<HudControlId, string> = {
      joy: 'Joystick',
      shoot: 'Fire',
      bat: 'Electric Bat',
      jump: 'Jump',
      aim: 'Scope Aim',
      reload: 'Reload',
    };
    const PRESETS: Array<{ id: HudPresetId; label: string }> = [
      { id: 'default', label: 'Classic' },
      { id: 'claw', label: '4-Finger Claw' },
      { id: 'lefty', label: 'Left-Handed' },
    ];

    const controlsHtml = CONTROLS.map((c) =>
      c.id === 'joy'
        ? `<div class="hud-edit-ctrl pubg-ctrl-pos hunt-joy-pad" data-ctrl="joy" style="${this.getControlStyleAttr(layout.joy)}">
             <div class="hunt-joy-ring"><div class="hunt-joy-knob">WALK</div></div>
           </div>`
        : `<div class="hud-edit-ctrl pubg-btn ${c.cls} pubg-ctrl-pos" data-ctrl="${c.id}" style="${this.getControlStyleAttr(layout[c.id])}">${c.icon}<span class="pubg-btn-lbl">${c.label}</span></div>`,
    ).join('');

    this.root.innerHTML = `
      <div id="hud-edit-stage" class="hud-edit-stage">
        <div class="hud-edit-grid" aria-hidden="true"></div>
        ${controlsHtml}
        <div class="hud-edit-panel" role="dialog" aria-label="Customize combat buttons">
          <div class="hud-edit-row">
            <strong class="hud-edit-title">Drag buttons to place them</strong>
            <span id="hud-edit-selected" class="hud-edit-selected"></span>
          </div>
          <div class="hud-edit-row">
            ${PRESETS.map((p) => `<button class="hud-edit-chip" data-preset="${p.id}" type="button">${p.label}</button>`).join('')}
          </div>
          <div class="hud-edit-row">
            <label class="hud-edit-slider">Size <input id="hud-edit-scale" type="range" min="70" max="145" step="1" /></label>
            <label class="hud-edit-slider">Opacity <input id="hud-edit-alpha" type="range" min="40" max="100" step="1" /></label>
          </div>
          <div class="hud-edit-row">
            <button id="hud-edit-cancel" class="hud-edit-chip" type="button">Cancel</button>
            <button id="hud-edit-save" class="hud-edit-chip is-primary" type="button">Save layout</button>
          </div>
        </div>
      </div>
    `;

    const stage = this.root.querySelector('#hud-edit-stage') as HTMLElement;
    const scaleInput = this.root.querySelector('#hud-edit-scale') as HTMLInputElement;
    const alphaInput = this.root.querySelector('#hud-edit-alpha') as HTMLInputElement;
    const selectedLbl = this.root.querySelector('#hud-edit-selected') as HTMLElement;
    const ctrlEls = Array.from(this.root.querySelectorAll<HTMLElement>('.hud-edit-ctrl'));

    const paint = (): void => {
      ctrlEls.forEach((el) => {
        const id = el.dataset.ctrl as HudControlId;
        el.setAttribute('style', this.getControlStyleAttr(layout[id]));
        el.classList.toggle('is-selected', id === selected);
      });
      scaleInput.value = String(Math.round(layout[selected].scale * 100));
      alphaInput.value = String(Math.round(layout[selected].alpha * 100));
      selectedLbl.textContent = NAMES[selected];
    };

    ctrlEls.forEach((el) => {
      let ptrId: number | null = null;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        ptrId = e.pointerId;
        el.setPointerCapture?.(e.pointerId);
        selected = el.dataset.ctrl as HudControlId;
        nativeBridge.haptic('ui');
        paint();
      });
      el.addEventListener('pointermove', (e) => {
        if (ptrId !== e.pointerId) return;
        const rect = stage.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        layout[selected] = {
          ...layout[selected],
          xPct: Math.max(6, Math.min(94, Math.round(x))),
          yPct: Math.max(18, Math.min(92, Math.round(y))),
        };
        paint();
      });
      const end = (e: PointerEvent): void => {
        if (ptrId !== e.pointerId) return;
        ptrId = null;
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    });

    scaleInput.addEventListener('input', () => {
      layout[selected] = { ...layout[selected], scale: Number(scaleInput.value) / 100 };
      paint();
    });
    alphaInput.addEventListener('input', () => {
      layout[selected] = { ...layout[selected], alpha: Number(alphaInput.value) / 100 };
      paint();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUiClick();
        const preset = btn.dataset.preset as HudPresetId;
        layout = storage.getHudLayout();
        const src = HUD_PRESETS[preset] ?? HUD_PRESETS.default;
        (Object.keys(src) as HudControlId[]).forEach((k) => {
          layout[k] = { ...src[k] };
        });
        paint();
      });
    });

    const close = (): void => {
      if (returnTo === 'paused') {
        this.currentScreen = 'paused';
        this.renderPauseModal();
      } else if (returnTo === 'profile') {
        this.renderProfileModal();
      } else {
        this.renderMenu();
      }
    };

    this.root.querySelector('#hud-edit-cancel')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      close();
    });
    this.root.querySelector('#hud-edit-save')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      storage.setHudLayout(layout);
      telemetry.log('hud_layout_saved', { selected });
      close();
    });

    paint();
  }

  private renderHudShell(): void {
    this.lastHuntBitesShown = 0;
    const soundIcon = audioEngine.isMuted() ? SVG.soundOff : SVG.soundOn;
    const isHunt = this.activeMode === 'hunt3d';
    const is3d = isHunt || this.activeMode === 'runner3d';
    const layout = storage.getHudLayout();
    this.root.innerHTML = `
      <div id="hunt-bite-flash" class="hunt-bite-flash" aria-hidden="true"></div>
      <div class="hud-bar">
        <div class="hud-group">
          <div id="hud-hearts" class="hud-pill hud-hearts">${isHunt ? `<span class="hud-bites">Bites 0/${storage.getHuntBiteLimit()}</span>${this.heartsHtml(3, 3)}` : this.heartsHtml(4, 4)}</div>
          <div id="hud-goal" class="hud-pill"><div class="hud-goal-stack"><span id="hud-goal-text">${isHunt ? 'Stage 1: 0/10' : is3d ? 'Run 1: 0/13' : 'Night 1: 0/8'}</span><span class="hud-goal-track"><span id="hud-goal-fill" class="hud-goal-fill" style="width:0%"></span></span></div></div>
          <button id="hud-ammo" class="hud-pill hud-ammo-btn" type="button" title="${is3d ? 'Tap or R to Reload Blaster' : 'Tap or press R to reload'}"><span id="hud-ammo-text">${is3d ? '12/12 · 23/23' : '6/6 · 14/14'}</span></button>
          ${is3d
        ? ''
        : `<div id="hud-noise" class="hud-pill hud-noise" role="meter" aria-label="Grandpa sleep meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
               <span id="hud-noise-icon" class="hud-noise-icon">😴</span>
               <span class="hud-noise-track"><span id="hud-noise-fill" class="hud-noise-fill" style="width:0%"></span></span>
             </div>`
      }
        </div>
        <div class="hud-group" style="align-items:flex-end">
          <div class="hud-actions">
            <div id="hud-timer" class="hud-pill hud-timer-pill ${isHunt ? '' : 'hidden'}">1:35</div>
            <div id="hud-score" class="hud-pill">0 pts</div>
            <button id="hud-mute-btn" class="icon-btn" title="Sound (M)">${soundIcon}</button>
            <button id="hud-pause-btn" class="icon-btn" title="Pause (P)">${SVG.pause}</button>
          </div>
          <div id="hud-combo" class="hud-pill hud-combo hidden">x2 combo</div>
        </div>
      </div>
      ${isHunt
        ? `<div id="hunt-compass" class="hunt-compass">Ground floor · N 0°</div>
           <div id="hunt-minimap-wrap" class="hunt-minimap-wrap" aria-label="Tactical Mini-Map">
             <canvas id="hunt-minimap" width="96" height="96"></canvas>
           </div>
           <div id="hunt-killfeed" class="hunt-killfeed hidden"></div>`
        : ''
      }
      <div class="hud-center-info">
        <div id="hud-mechanic" class="hud-mechanic-pill ${this.activeMode === 'runner3d' ? 'hidden' : ''}"></div>
        <div id="hud-boss-wrap" class="boss-bar-wrap hidden">
          <div id="hud-boss-fill" class="boss-bar-fill" style="width:100%"></div>
        </div>
        <div id="hud-tags" class="powerup-tags"></div>
      </div>
      <div class="hud-pubg-layer">
        ${isHunt
          ? `<div id="hunt-joy-pad" class="hunt-joy-pad pubg-ctrl-pos" style="${this.getControlStyleAttr(layout.joy)}" aria-label="Move Joystick">
               <div class="hunt-joy-ring">
                 <div id="hunt-joy-knob" class="hunt-joy-knob">Walk</div>
               </div>
             </div>`
          : ''
        }
        <button id="hud-aim-btn" class="pubg-btn pubg-aim pubg-ctrl-pos ${isHunt ? '' : 'hidden'}" style="${this.getControlStyleAttr(layout.aim)}" type="button" title="Scope Zoom (V)">${SVG.scope}<span id="hud-aim-lbl" class="pubg-btn-lbl">Aim</span></button>
        <button id="hud-jump-btn" class="pubg-btn pubg-jump pubg-ctrl-pos ${is3d ? '' : 'hidden'}" style="${this.getControlStyleAttr(layout.jump)}" type="button" title="Jump (${isHunt ? 'Shift' : 'W'})">${SVG.jump}<span class="pubg-btn-lbl">Jump</span></button>
        <button id="hud-bat-btn" class="pubg-btn pubg-bat pubg-ctrl-pos ${is3d ? '' : 'hidden'}" style="${this.getControlStyleAttr(layout.bat)}" type="button" title="Electric Bat (Space)">${SVG.bat}<span id="hud-bat-lbl" class="pubg-btn-lbl">Bat 25%</span></button>
        <button id="hud-reload-btn" class="pubg-btn pubg-reload pubg-ctrl-pos ${is3d ? '' : 'hidden'}" style="${this.getControlStyleAttr(layout.reload)}" type="button" title="Reload (R)">${SVG.reload}<span class="pubg-btn-lbl">Reload</span></button>
        <button id="hud-shoot-btn" class="pubg-btn pubg-shoot pubg-ctrl-pos ${is3d ? '' : 'hidden'}" style="${this.getControlStyleAttr(layout.shoot)}" type="button" title="Shoot (J)">${SVG.fire}<span class="pubg-btn-lbl">Fire</span></button>
      </div>
    `;

    const joyPad = this.root.querySelector('#hunt-joy-pad') as HTMLElement | null;
    const joyKnob = this.root.querySelector('#hunt-joy-knob') as HTMLElement | null;
    if (joyPad && joyKnob && this.hunt3dEngine) {
      let joyPtrId: number | null = null;
      const updateJoy = (clientX: number, clientY: number): void => {
        const rect = joyPad.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const maxR = Math.max(18, rect.width * 0.36);
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
        this.hunt3dEngine?.setJoystickInput(dx / maxR, dy / maxR);
      };
      const resetJoy = (): void => {
        joyPtrId = null;
        joyKnob.style.transform = 'translate(0px, 0px)';
        this.hunt3dEngine?.setJoystickInput(0, 0);
      };
      joyPad.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        audioEngine.unlock();
        joyPtrId = e.pointerId;
        joyPad.setPointerCapture?.(e.pointerId);
        updateJoy(e.clientX, e.clientY);
      });
      joyPad.addEventListener('pointermove', (e) => {
        if (joyPtrId !== e.pointerId) return;
        e.stopPropagation();
        updateJoy(e.clientX, e.clientY);
      });
      joyPad.addEventListener('pointerup', (e) => {
        if (joyPtrId !== e.pointerId) return;
        e.stopPropagation();
        resetJoy();
      });
      joyPad.addEventListener('pointercancel', resetJoy);
    }

    this.root.querySelector('#hud-ammo')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.activeMode === 'hunt3d') {
        this.hunt3dEngine?.manualReload();
      } else if (this.activeMode === 'runner3d') {
        this.runner3dEngine?.manualReload();
      } else {
        this.engine.manualReload();
      }
    });

    const bindCombatBtn = (id: string, action: () => void): void => {
      const btn = this.root.querySelector(id);
      if (!btn) return;
      let usedPointer = false;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        usedPointer = true;
        audioEngine.unlock();
        action();
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (usedPointer) {
          usedPointer = false;
          return;
        }
        audioEngine.unlock();
        action();
      });
    };

    bindCombatBtn('#hud-aim-btn', () => {
      if (this.activeMode === 'hunt3d') this.hunt3dEngine?.toggleScopeZoom();
    });

    bindCombatBtn('#hud-shoot-btn', () => {
      if (this.activeMode === 'hunt3d') this.hunt3dEngine?.shootBlasterAt();
      else this.runner3dEngine?.shootBlasterAt();
    });

    bindCombatBtn('#hud-jump-btn', () => {
      if (this.activeMode === 'hunt3d') this.hunt3dEngine?.jump();
      else this.runner3dEngine?.jump();
    });

    bindCombatBtn('#hud-bat-btn', () => {
      if (this.activeMode === 'hunt3d') this.hunt3dEngine?.swingElectricBat();
      else this.runner3dEngine?.swingElectricBat();
    });

    bindCombatBtn('#hud-reload-btn', () => {
      if (this.activeMode === 'hunt3d') this.hunt3dEngine?.manualReload();
      else if (this.activeMode === 'runner3d') this.runner3dEngine?.manualReload();
    });

    this.root.querySelector('#hud-mute-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      audioEngine.unlock();
      const muted = audioEngine.toggleMute();
      adManager.syncAudioMute(muted);
      const btn = this.root.querySelector('#hud-mute-btn');
      if (btn) btn.innerHTML = muted ? SVG.soundOff : SVG.soundOn;
    });

    this.root.querySelector('#hud-pause-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      audioEngine.playUiClick();
      this.activeEngine.pause();
    });
  }

  private renderPauseModal(): void {
    const muteText = audioEngine.isMuted() ? 'Sound off' : 'Sound on';
    const t = getStrings(storage.getLang());
    const kind = this.activeMode === 'hunt3d' ? 'hunt' : this.activeMode === 'runner3d' ? 'run' : 'sleep';
    this.root.innerHTML = `
      <div class="screen-backdrop ui-scrim">
        <div class="card ui-sheet ui-lobby--${kind}">
          <p class="ui-sheet-kicker">Paused</p>
          <h2 class="ui-sheet-title">${this.escapeHtml(t.pausedTitle)}</h2>
          <p class="ui-sheet-sub">${this.escapeHtml(t.pausedSub)}</p>
          <button id="resume-btn" class="ui-btn ui-btn--${kind} ui-btn--play">${this.escapeHtml(this.plainLabel(t.resumeBtn))}</button>
          <div class="ui-lobby-secondary">
            <button id="pause-mute-btn" class="ui-textbtn" type="button">${muteText}</button>
            ${this.activeMode !== 'sniper' ? `<button id="pause-controls-btn" class="ui-textbtn" type="button">Move buttons</button>` : ''}
            ${nativeBridge.hasAndroidBridge() ? `<button id="pause-settings-btn" class="ui-textbtn" type="button">Settings</button>` : ''}
            <button id="pause-menu-btn" class="ui-textbtn ui-textbtn--quit" type="button">Quit to menu</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#resume-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.activeEngine.resume();
    });
    this.root.querySelector('#pause-controls-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.renderHudLayoutModal('paused');
    });
    this.root.querySelector('#pause-mute-btn')?.addEventListener('click', () => {
      adManager.syncAudioMute(audioEngine.toggleMute());
      this.renderPauseModal();
    });
    this.root.querySelector('#pause-settings-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.openNativeSettings();
    });
    this.root.querySelector('#pause-menu-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.activeEngine.returnToMenu();
    });
  }

  private renderLevelClearModal(): void {
    const s = this.lastSummary;
    if (!s) return;
    const t = getStrings(storage.getLang());
    const rank = s.rank ?? 'B';
    const rankInfo = RANK_META[rank];
    const isHunt = s.playStyle === 'hunt3d' || this.activeMode === 'hunt3d';
    const is3d = !isHunt && (s.playStyle === 'runner3d' || this.activeMode === 'runner3d');
    const gameKind: GameId = isHunt ? 'hunt' : is3d ? 'runner' : 'sleeper';
    const nextCfg = isHunt
      ? getHuntLevelConfig(Math.min(TOTAL_HUNT_LEVELS, s.levelId + 1), storage.getHuntBiteLimit())
      : is3d
        ? getRunnerLevelConfig(s.levelId + 1)
        : getLevelConfig(s.levelId + 1);
    const nextName = isHunt || is3d ? nextCfg.name : (t.nightNames[s.levelId + 1] ?? nextCfg.name);
    const curName = isHunt || is3d ? s.levelName : (t.nightNames[s.levelId] ?? s.levelName);
    const kind = isHunt ? 'hunt' : is3d ? 'run' : 'sleep';
    const stepWord = isHunt ? 'Stage' : is3d ? 'Run' : 'Night';
    const nextId = isHunt ? Math.min(TOTAL_HUNT_LEVELS, s.levelId + 1) : s.levelId + 1;
    const isFinal = (isHunt && s.levelId >= TOTAL_HUNT_LEVELS) || (is3d && s.levelId >= TOTAL_RUNNER_LEVELS);
    const kicker = storage.getLang() === 'kn' ? this.plainLabel(t.winBadge) : `${stepWord} ${s.levelId} cleared`;
    const stars = `<span class="ui-stars" aria-label="${s.stars} of 3 stars">${'★'.repeat(s.stars)}<span class="ui-stars-empty">${'★'.repeat(3 - s.stars)}</span></span>`;

    let extraWinNote = '';
    if (this.isDailyRaidRun) {
      this.isDailyRaidRun = false;
      const raid = storage.claimDailyRaidReward();
      telemetry.log('daily_raid_clear', { game: gameKind, score: s.score, claimed: raid.claimed });
      extraWinNote = raid.claimed
        ? `8 PM raid cleared: +${raid.coins} coins and +250 city points.`
        : '8 PM raid cleared: +250 city points.';
    }
    if (this.pendingChallenge && gameKind === this.pendingChallenge.game && s.score >= this.pendingChallenge.targetScore) {
      const duelCoins = storage.recordChallengeWin();
      telemetry.log('challenge_won', { from: this.pendingChallenge.from, score: s.score });
      extraWinNote = `You beat ${this.escapeHtml(this.pendingChallenge.from)}'s score: +${duelCoins} coins.`;
      this.pendingChallenge = null;
    }

    const bulletsFact = isHunt
      ? `<div><dt>Accuracy</dt><dd>${s.accuracy}%</dd></div>`
      : `<div><dt>Bullets left</dt><dd>${s.bulletsLeft ?? 0} of ${s.totalBullets ?? 0}</dd></div>`;
    const nextLabel = isFinal ? 'Play again' : `Next ${stepWord.toLowerCase()}`;

    this.root.innerHTML = `
      <div class="screen-backdrop ui-scrim">
        <div class="card ui-sheet ui-result ui-lobby--${kind}">
          <div class="ui-result-head">
            <p class="ui-sheet-kicker">${this.escapeHtml(kicker)}</p>
            ${stars}
          </div>
          <h2 class="ui-sheet-title">${this.escapeHtml(curName)}</h2>
          <p class="ui-result-rank">Rank <strong style="color:${rankInfo.color}">${rank}</strong>, ${this.escapeHtml(rankInfo.title)}</p>
          ${extraWinNote ? `<p class="ui-result-note">${extraWinNote}</p>` : ''}
          <dl class="ui-facts">
            <div><dt>Score</dt><dd>${s.score.toLocaleString()}</dd></div>
            <div><dt>Mosquitoes</dt><dd>${s.kills}</dd></div>
            ${bulletsFact}
            <div><dt>Coins</dt><dd>+${s.coinsEarned}</dd></div>
          </dl>
          ${isFinal ? '' : `<p class="ui-result-next">Next: ${this.escapeHtml(nextName)}</p>`}
          <div class="ui-result-actions">
            <button id="next-level-btn" class="ui-btn ui-btn--${kind} ui-btn--play">${nextLabel}</button>
            ${adManager.hasRewardedAd() ? `<button id="double-coins-btn" class="ui-btn ui-btn--ghost" type="button">Watch ad: +${s.coinsEarned} coins</button>` : ''}
          </div>
          <div class="ui-lobby-secondary">
            ${isFinal ? '' : '<button id="replay-level-btn" class="ui-textbtn" type="button">Replay</button>'}
            <button id="clear-card-btn" class="ui-textbtn" type="button">Share card</button>
            <button id="clear-share-btn" class="ui-textbtn" type="button">Challenge a friend</button>
            <button id="clear-menu-btn" class="ui-textbtn" type="button">Menu</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#next-level-btn')?.addEventListener('click', async () => {
      if (this.isLaunching) return;
      this.isLaunching = true;
      try {
        audioEngine.playUiClick();
        const launchId = isFinal ? s.levelId : nextId;
        await adManager.maybeShowInterstitial('next_night', launchId);
        this.tryLaunchCampaign(launchId, gameKind);
      } finally {
        this.isLaunching = false;
      }
    });

    this.root.querySelector('#replay-level-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.tryLaunchCampaign(s.levelId, gameKind);
    });

    this.root.querySelector('#clear-share-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      const save = storage.getData();
      const duelUrl = buildChallengeUrl({
        game: gameKind,
        levelId: s.levelId,
        targetScore: s.score,
        from: save.nickname,
      });
      telemetry.log('share_card', { mode: 'duel_link', score: s.score });
      nativeBridge.shareScore(s.score, s.kills, duelUrl);
    });

    this.root.querySelector('#clear-card-btn')?.addEventListener('click', async () => {
      audioEngine.playUiClick();
      const btn = this.root.querySelector('#clear-card-btn') as HTMLButtonElement | null;
      const save = storage.getData();
      const duelUrl = buildChallengeUrl({
        game: gameKind,
        levelId: s.levelId,
        targetScore: s.score,
        from: save.nickname,
      });
      const blob = await generateStatusCardBlob({
        nickname: save.nickname,
        avatar: save.avatar,
        titleLabel: storage.getActiveTitleLabel(),
        city: storage.getCity(),
        gameLabel: isHunt ? '3D Home & City' : is3d ? '3D Night Run' : 'Sleep Watch',
        levelLabel: curName,
        score: s.score,
        kills: s.kills,
        accuracy: s.accuracy,
        rank,
        isVictory: true,
      });
      const res = await nativeBridge.shareStatusCard(
        blob,
        `I scored ${s.score.toLocaleString()} (Rank ${rank}) for ${storage.getCity()} in Machchhar! Beat my run for +100 Coins:`,
        duelUrl
      );
      telemetry.log('share_card', { mode: 'status_9x16', result: res });
      if (btn) btn.textContent = res === 'downloaded' ? 'Card saved' : 'Shared';
    });

    this.root.querySelector('#double-coins-btn')?.addEventListener('click', async () => {
      audioEngine.playUiClick();
      const btn = this.root.querySelector('#double-coins-btn') as HTMLButtonElement | null;
      const rewarded = await this.watchRewardedAd(`+${s.coinsEarned} Bonus Coins`, btn);
      if (rewarded === null) return;
      if (rewarded) {
        storage.addCoins(s.coinsEarned);
        audioEngine.playPowerUp('pillow');
        this.updateTopBar();
        if (btn) {
          btn.disabled = true;
          btn.textContent = `+${s.coinsEarned} coins added`;
        }
      } else {
        this.showNoAdNote('#double-coins-btn');
      }
    });

    this.root.querySelector('#clear-menu-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.activeEngine.returnToMenu();
    });
  }

  private renderMohallaModal(returnTo: 'hub' | 'menu' = 'hub', statusNote = ''): void {
    this.stopStaminaTicker();
    this.currentScreen = 'mohalla';
    const userCity = storage.getCity();
    const bp = realCityMapService.getCityBlueprint(userCity);
    const board = storage.getMohallaLeaderboard();
    const cityChips = MOHALLA_CITIES.map(
      (c) =>
        `<button class="hero-chip ${c.name === userCity ? 'active' : ''}" data-city="${c.name}">🏙️ ${c.name}</button>`
    ).join('');
    // Show the next 3 targets above you, you, and the one you just passed.
    const meIdx = Math.max(0, board.findIndex((r) => r.isUserCity));
    const rows = board
      .slice(Math.max(0, meIdx - 3), meIdx + 2)
      .map(
        (row) => `
          <div class="badge-tile ${row.isUserCity ? 'mohalla-my-city' : ''}">
            <span class="badge-tile-icon">#${row.rank}</span>
            <div style="flex:1;text-align:left">
              <strong>${row.isUserCity ? `You · ${this.escapeHtml(row.name)}` : `🎯 ${this.escapeHtml(row.name)} target`}</strong>
              <small>${row.totalPoints.toLocaleString()} pts${row.isTarget ? ' to beat' : ' earned'}</small>
            </div>
          </div>
        `
      )
      .join('');

    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card">
          <div class="game-badge">CITY LADDER · REAL OSM 3D MAP</div>
          <h2>🏙️ ${this.escapeHtml(userCity)} · Mohalla Squads</h2>
          <p class="subtitle">Pick your city or sync real streets from OpenStreetMap (${bp.buildings.length} buildings · ${bp.lat.toFixed(3)}°, ${bp.lng.toFixed(3)}°).</p>
          <div class="hero-strip mohalla-city-grid" style="margin-bottom:8px">${cityChips}</div>
          <div style="display:flex;gap:6px;margin-bottom:8px">
            <button id="mohalla-sync-osm-btn" class="btn-secondary" style="flex:1;padding:7px 10px;font-size:11.5px">🌍 SYNC LIVE OSM STREETS (${this.escapeHtml(userCity.toUpperCase())})</button>
          </div>
          ${statusNote ? `<div class="goal-pill" style="margin-bottom:8px;color:var(--accent-gold-ink)">${this.escapeHtml(statusNote)}</div>` : ''}
          <p class="subtitle" style="margin:0 0 6px">Climb past each city's target score. A live leaderboard with real players is coming later.</p>
          <div class="badge-grid mohalla-board" style="grid-template-columns:1fr;margin-bottom:10px">${rows}</div>
          <button id="mohalla-back-btn" class="btn-primary">${returnTo === 'menu' ? '← BACK TO 3D HUNT' : '← BACK TO HUB'}</button>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-city]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const city = (btn as HTMLElement).dataset.city;
        if (!city) return;
        audioEngine.playUiClick();
        storage.setCity(city);
        telemetry.log('city_selected', { city });
        this.hunt3dEngine?.refreshWorldPreview(this.selectedHuntStage || 2);
        this.renderMohallaModal(returnTo, `Selected ${city}!`);
      });
    });

    this.root.querySelector('#mohalla-sync-osm-btn')?.addEventListener('click', async () => {
      audioEngine.playUiClick();
      const city = storage.getCity();
      this.renderMohallaModal(returnTo, `Syncing live OpenStreetMap footprints for ${city}...`);
      const nextBp = await realCityMapService.fetchLiveOsmCity(city);
      this.hunt3dEngine?.refreshWorldPreview(2);
      const msg =
        nextBp.source === 'osm_live'
          ? `🌍 Synced ${nextBp.buildings.length} live OSM buildings for ${nextBp.city}!`
          : `Using built-in ${nextBp.city} 3D street grid (${nextBp.buildings.length} buildings).`;
      this.renderMohallaModal(returnTo, msg);
    });

    this.root.querySelector('#mohalla-back-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      if (returnTo === 'menu') this.renderMenu();
      else this.renderAppHub();
    });
  }

  private renderGameOverModal(): void {
    this.isDailyRaidRun = false;
    const s = this.lastSummary;
    if (!s) return;
    const t = getStrings(storage.getLang());
    const outOfAmmo = s.loseReason === 'ammo';
    const timeUp = s.loseReason === 'time';
    const woke = s.loseReason === 'woke';
    const isHunt = s.playStyle === 'hunt3d' || this.activeMode === 'hunt3d';
    const isNearMiss = s.mode === 'campaign' && s.remainingToWin > 0 && s.remainingToWin <= 4;
    const maxBites = s.maxBites ?? storage.getHuntBiteLimit();
    const isRun = !isHunt && (s.playStyle === 'runner3d' || this.activeMode === 'runner3d');
    const kind = isHunt ? 'hunt' : isRun ? 'run' : 'sleep';
    const stepWord = isHunt ? 'Stage' : isRun ? 'Run' : 'Night';
    const left = s.remainingToWin;
    const leftWord = `${left} mosquito${left === 1 ? '' : 'es'}`;
    const bites = s.bitesTaken ?? maxBites;
    const plain = (label: string) => this.plainLabel(label);

    const kicker = s.mode === 'endless'
      ? 'Endless run over'
      : isNearMiss
        ? `${stepWord} ${s.levelId}: so close, ${leftWord} left`
        : `${stepWord} ${s.levelId} not cleared`;
    const title = woke
      ? 'Grandpa woke up'
      : timeUp
        ? 'Time ran out'
        : outOfAmmo
          ? plain(t.loseAmmoTitle)
          : isHunt || isRun
            ? 'Too many bites'
            : plain(t.loseBitesTitle);
    const sub = woke
      ? 'Missed shots hit the wall and bites make him stir. Wait for a clean shot and let the room go quiet.'
      : timeUp
        ? `The clock hit zero with ${leftWord} left. Grab the +12s pickups to buy time.`
        : outOfAmmo
          ? `You ran out of bullets with ${leftWord} left. Shoot coins to earn more bullets.`
          : isHunt || isRun
            ? `You took ${bites} of ${maxBites} bites. Keep moving, and swing the electric bat when it is charged.`
            : plain(t.loseBitesSub);
    const revive = outOfAmmo ? 'Watch ad: +10 bullets' : 'Watch ad: +2 hearts';

    this.root.innerHTML = `
      <div class="screen-backdrop ui-scrim">
        <div class="card ui-sheet ui-result ui-result--lost ui-lobby--${kind}">
          <p class="ui-sheet-kicker">${this.escapeHtml(kicker)}</p>
          <h2 class="ui-sheet-title">${this.escapeHtml(title)}</h2>
          <p class="ui-sheet-sub">${this.escapeHtml(sub)}</p>
          <dl class="ui-facts">
            <div><dt>Score</dt><dd>${s.score.toLocaleString()}</dd></div>
            <div><dt>Mosquitoes</dt><dd>${s.kills}</dd></div>
            <div><dt>Accuracy</dt><dd>${s.accuracy}%</dd></div>
            ${s.mode === 'campaign' ? `<div><dt>Still needed</dt><dd>${left}</dd></div>` : ''}
          </dl>
          <div class="ui-result-actions">
            <button id="${isNearMiss ? 'instant-retry-btn' : 'retry-btn'}" class="ui-btn ui-btn--${kind} ui-btn--play">Try again</button>
            ${!s.revivedUsed && adManager.hasRewardedAd() ? `<button id="revive-ad-btn" class="ui-btn ui-btn--ghost" type="button">${revive}</button>` : ''}
          </div>
          <div class="ui-lobby-secondary">
            <button id="gameover-card-btn" class="ui-textbtn" type="button">Share card</button>
            <button id="gameover-menu-btn" class="ui-textbtn" type="button">Menu</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#revive-ad-btn')?.addEventListener('click', async () => {
      audioEngine.playUiClick();
      const ok = await this.watchRewardedAd(
        outOfAmmo ? '+10 Bullets & Zap' : 'Second Wind (+2 Hearts & Zap)',
        this.root.querySelector('#revive-ad-btn') as HTMLButtonElement | null,
      );
      if (ok === null) return;
      if (ok) {
        this.activeEngine.revive(2);
      } else {
        this.showNoAdNote('#revive-ad-btn');
      }
    });

    const retryGameKind: GameId =
      s.playStyle === 'hunt3d' || this.activeMode === 'hunt3d'
        ? 'hunt'
        : s.playStyle === 'runner3d' || this.activeMode === 'runner3d'
          ? 'runner'
          : 'sleeper';

    this.root.querySelector('#instant-retry-btn')?.addEventListener('click', () => {
      if (this.isLaunching) return;
      audioEngine.playUiClick();
      if (s.mode === 'endless') {
        this.launchEndlessForGame(retryGameKind);
      } else {
        this.tryLaunchCampaign(s.levelId, retryGameKind);
      }
    });

    this.root.querySelector('#retry-btn')?.addEventListener('click', async () => {
      if (this.isLaunching) return;
      this.isLaunching = true;
      try {
        audioEngine.playUiClick();
        await adManager.maybeShowInterstitial('game_over', s.levelId);
        if (s.mode === 'endless') {
          this.launchEndlessForGame(retryGameKind);
        } else {
          this.tryLaunchCampaign(s.levelId, retryGameKind);
        }
      } finally {
        this.isLaunching = false;
      }
    });

    this.root.querySelector('#gameover-card-btn')?.addEventListener('click', async () => {
      audioEngine.playUiClick();
      const save = storage.getData();
      const btn = this.root.querySelector('#gameover-card-btn') as HTMLButtonElement | null;
      const duelUrl = buildChallengeUrl({
        game: retryGameKind,
        levelId: s.levelId,
        targetScore: Math.max(300, s.score),
        from: save.nickname,
      });
      const blob = await generateStatusCardBlob({
        nickname: save.nickname,
        avatar: save.avatar,
        titleLabel: storage.getActiveTitleLabel(),
        city: storage.getCity(),
        gameLabel: retryGameKind === 'hunt' ? '3D Home & City' : retryGameKind === 'runner' ? '3D Night Run' : 'Sleep Watch',
        levelLabel: s.levelName,
        score: s.score,
        kills: s.kills,
        accuracy: s.accuracy,
        rank: 'FAIL',
        isVictory: false,
      });
      const res = await nativeBridge.shareStatusCard(
        blob,
        `Machchhar took a selfie after waking Grandpa in ${s.levelName}! Can you keep Dadaji asleep?`,
        duelUrl
      );
      telemetry.log('share_card', { mode: 'fail_9x16', result: res });
      if (btn) btn.textContent = res === 'downloaded' ? 'Card saved' : 'Shared';
    });

    this.root.querySelector('#gameover-menu-btn')?.addEventListener('click', async () => {
      if (this.isLaunching) return;
      this.isLaunching = true;
      try {
        audioEngine.playUiClick();
        await adManager.maybeShowInterstitial('game_over', s.levelId);
        this.activeEngine.returnToMenu();
      } finally {
        this.isLaunching = false;
      }
    });
  }
}
