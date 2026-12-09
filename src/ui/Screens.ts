import { getStrings } from '../config/i18n';
import {
  BOOSTER_COSTS,
  TOTAL_CAMPAIGN_LEVELS,
  TOTAL_RUNNER_LEVELS,
  getLevelConfig,
  getNightTheme,
  getRunnerLevelConfig,
  type PlayStyle,
  type PowerUpKind,
} from '../config/levels';
import {
  AVATAR_ICONS,
  BLASTER_SKINS,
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
import type { Runner3DEngine } from '../engine/Runner3DEngine';
import { RANK_META, type RankGrade } from '../engine/GameRules';
import { adManager } from '../services/AdManager';
import { audioEngine } from '../services/AudioEngine';
import { nativeBridge } from '../services/NativeBridge';
import { ACHIEVEMENTS, STAMINA_REFILL_COST, storage, type AchievementDef } from '../services/Storage';

type ScreenName =
  | 'menu'
  | 'profile'
  | 'heroes'
  | 'levels'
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
};

export class UIController {
  private root: HTMLElement;
  private engine: GameEngine;
  private runner3dEngine?: Runner3DEngine;
  private activeMode: PlayStyle = 'sniper';
  private activeGame: GameId = storage.getActiveGame();
  private isLaunching = false;
  private currentScreen: ScreenName = 'menu';
  private lastSummary?: RunSummary;
  private loadout: StartRunOptions = {};
  private staminaTimerId: number | null = null;
  private toastTimerId: number | null = null;

  constructor(root: HTMLElement, engine: GameEngine, runner3dEngine?: Runner3DEngine) {
    this.root = root;
    this.engine = engine;
    this.runner3dEngine = runner3dEngine;
    this.applyTheme();
    this.bindGlobalControls();
    this.renderMenu();
    void adManager.showBanner();
  }

  private get activeEngine(): GameEngine | Runner3DEngine {
    return this.activeMode === 'runner3d' && this.runner3dEngine ? this.runner3dEngine : this.engine;
  }

  private setActiveMode(mode: PlayStyle): void {
    const use3d = mode === 'runner3d' && Boolean(this.runner3dEngine);
    this.activeMode = use3d ? 'runner3d' : 'sniper';
    document.body.classList.toggle('mode-3d', use3d);

    // Suspend hidden engine completely so 2D & 3D loops never contend for GPU/CPU!
    if (use3d) {
      this.engine.setSuspended(true);
      this.runner3dEngine?.setSuspended(false);
    } else {
      this.runner3dEngine?.setSuspended(true);
      this.engine.setSuspended(false);
    }

    const canvas2d = document.getElementById('game-canvas');
    const canvas3d = document.getElementById('runner-canvas');
    if (canvas2d) canvas2d.classList.toggle('hidden', use3d);
    if (canvas3d) canvas3d.classList.toggle('hidden', !use3d);

    requestAnimationFrame(() => {
      if (use3d) {
        this.runner3dEngine?.resize();
      } else {
        this.engine.resize();
      }
    });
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
      if (this.currentScreen === 'menu') {
        this.renderMenu();
      }
    });

    document.getElementById('desktop-lang-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      storage.toggleLang();
      audioEngine.stopBuzz();
      this.updateTopBar();
      if (this.currentScreen === 'menu') {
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
      this.renderGuideModal();
    });

    document.getElementById('top-badges-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      if (this.currentScreen === 'hud') this.activeEngine.pause();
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
      } else if (this.currentScreen !== 'menu') {
        this.activeEngine.returnToMenu();
      } else {
        nativeBridge.exitApp();
      }
    });
  }

  private toggleFullscreen(): void {
    const target = document.getElementById('stage-frame') ?? document.documentElement;
    if (!document.fullscreenElement) {
      void target.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }

  showAchievementToast(badge: AchievementDef): void {
    const toast = document.getElementById('achievement-toast');
    if (!toast) return;
    if (this.toastTimerId !== null) {
      clearTimeout(this.toastTimerId);
    }
    toast.textContent = `Trophy Unlocked: ${badge.title} (+10 Coins)`;
    toast.classList.remove('hidden');
    this.updateTopBar();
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
      this.renderLevelClearModal();
    } else if (phase === 'game_over') {
      this.currentScreen = 'game_over';
      void adManager.showBanner('secondary');
      this.renderGameOverModal();
    } else {
      this.currentScreen = 'menu';
      this.setActiveMode('sniper');
      void adManager.showBanner('primary');
      this.renderMenu();
    }
    this.updateTopBar();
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

    if (heartsEl) {
      heartsEl.textContent = '❤️'.repeat(hud.hearts) + '🖤'.repeat(Math.max(0, hud.maxHearts - hud.hearts));
    }
    if (scoreEl) {
      scoreEl.textContent = `${hud.score.toLocaleString()} pts`;
    }
    const goalTextEl = this.root.querySelector('#hud-goal-text');
    const goalFillEl = this.root.querySelector('#hud-goal-fill') as HTMLElement | null;
    if (goalEl) {
      if (hud.mode === 'endless') {
        if (goalTextEl) {
          goalTextEl.textContent = `${hud.playStyle === 'runner3d' ? '3D Endless · ' : ''}${hud.kills} Blasted`;
        }
        if (goalFillEl) goalFillEl.style.width = '100%';
      } else {
        const pct = Math.min(100, Math.round((hud.kills / Math.max(1, hud.targetKills)) * 100));
        const label = hud.playStyle === 'runner3d' ? `Run ${hud.levelId}` : `Night ${hud.levelId}`;
        if (goalTextEl) {
          goalTextEl.textContent = `${label} · ${Math.min(hud.kills, hud.targetKills)}/${hud.targetKills}`;
        }
        if (goalFillEl) {
          goalFillEl.style.width = `${pct}%`;
        }
      }
    }
    const batBtn = this.root.querySelector('#hud-bat-btn') as HTMLButtonElement | null;
    const ammoTextEl = this.root.querySelector('#hud-ammo-text') as HTMLElement | null;
    if (hud.playStyle === 'runner3d' || this.activeMode === 'runner3d') {
      const charge = Math.min(100, Math.max(0, Math.round(hud.shockwavePct ?? 0)));
      if (ammoTextEl) {
        ammoTextEl.textContent =
          charge >= 100 ? `⚡ SHOCKWAVE 100% READY!` : `⚡ BAT CHARGE ${charge}%`;
        ammoTextEl.style.color = charge >= 100 ? 'var(--accent-gold-ink)' : 'var(--accent-sky)';
      }
      if (batBtn) {
        batBtn.classList.remove('hidden');
        batBtn.classList.toggle('is-ready', charge >= 100);
        batBtn.textContent = charge >= 100 ? '⚡ MEGA ZAP WAVE!' : '⚡ BAT SWING';
      }
    } else {
      if (batBtn) batBtn.classList.add('hidden');
      if (ammoTextEl) {
        if (hud.racketMs > 0) {
          ammoTextEl.textContent = '⚡ INFINITE ZAP';
          ammoTextEl.style.color = 'var(--accent-sky)';
        } else if (hud.reloadMs > 0) {
          ammoTextEl.textContent = 'RELOADING...';
          ammoTextEl.style.color = 'var(--accent-orange)';
        } else {
          const bullets = '🔸'.repeat(hud.ammo) + '▫️'.repeat(Math.max(0, hud.maxAmmo - hud.ammo));
          ammoTextEl.textContent = `${bullets} · ${hud.bulletsRemaining} PAR`;
          ammoTextEl.style.color = hud.bulletsRemaining <= 4 ? 'var(--accent-sky)' : '';
        }
      }
    }
    if (mechEl) {
      mechEl.textContent = hud.mechanicHint ?? '';
      mechEl.classList.toggle('is-alert', Boolean(hud.chaserAlert));
    }
    if (comboEl) {
      if (hud.combo >= 2) {
        const fever = hud.combo >= 5;
        comboEl.textContent = fever ? `🔥 x${hud.combo} FEVER` : `x${hud.combo} COMBO`;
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
        tags.push(`<span class="powerup-tag" style="color:var(--accent-sky)">ZAP ${(hud.racketMs / 1000).toFixed(1)}s</span>`);
      }
      if (hud.coilMs > 0) {
        tags.push(`<span class="powerup-tag" style="color:#7c3aed">COIL ${(hud.coilMs / 1000).toFixed(1)}s</span>`);
      }
      if (hud.scoreMultiplier > 1) {
        tags.push(`<span class="powerup-tag" style="color:var(--accent-gold-ink)">${hud.scoreMultiplier}X SCORE</span>`);
      }
      tagsEl.innerHTML = tags.join('');
    }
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
    if (gameKind === 'runner' && this.runner3dEngine) {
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
    if (gameKind === 'runner' && this.runner3dEngine) {
      this.setActiveMode('runner3d');
      this.runner3dEngine.startEndlessMode(opts);
    } else {
      this.setActiveMode('sniper');
      this.engine.startEndlessMode(opts);
    }
  }

  private renderMenu(heroNote = ''): void {
    this.stopStaminaTicker();
    this.currentScreen = 'menu';
    this.updateTopBar();
    const save = storage.getData();
    const stam = storage.getStaminaInfo();
    const lang = storage.getLang();
    const t = getStrings(lang);

    const isRunnerTab = this.activeGame === 'runner';
    const nextSleeperLevel = Math.min(save.highestUnlockedLevel, TOTAL_CAMPAIGN_LEVELS);
    const nextRunnerLevel = Math.min(save.runnerUnlockedLevel, TOTAL_RUNNER_LEVELS);
    const activeLevel = isRunnerTab ? nextRunnerLevel : nextSleeperLevel;
    const activeCfg = isRunnerTab ? getRunnerLevelConfig(activeLevel) : getLevelConfig(activeLevel);
    const dda = storage.computeDdaModifiers(activeLevel);
    const dailyBonus = storage.getDailyBonusStatus();
    const goalHint = storage.getNextGoalHint();
    const activeTitle = storage.getActiveTitleLabel();
    const equippedSkin = getBlasterSkin(save.equippedSkin);
    const selectedHero = getRunnerCharacter(save.selectedCharacter);
    const heroName = lang === 'kn' ? selectedHero.knName : lang === 'hi' ? selectedHero.hiName : selectedHero.name;

    const twistDisplay = isRunnerTab
      ? `${selectedHero.icon} ${heroName} · ${activeCfg.twistLabel}`
      : (t.nightTwists[activeLevel] ?? activeCfg.twistLabel);

    const totalStages = isRunnerTab ? TOTAL_RUNNER_LEVELS : TOTAL_CAMPAIGN_LEVELS;
    const starsMap = isRunnerTab ? save.runnerStarsByLevel : save.starsByLevel;
    const journeyDots = Array.from({ length: totalStages }, (_, idx) => {
      const id = idx + 1;
      const cleared = (starsMap[id] ?? 0) > 0;
      const isCurrent = id === activeLevel;
      const isBoss = id % 5 === 0;
      const cls = [cleared ? 'done' : isCurrent ? 'current' : '', isRunnerTab ? 'is-3d' : '']
        .filter(Boolean)
        .join(' ');
      return `<span class="journey-dot ${cls}" title="${isRunnerTab ? 'Run' : 'Night'} ${id}">${isBoss ? '👑' : id}</span>`;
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
          <small>${selected ? 'ACTIVE' : 'FREE'}</small>
        </button>
      `;
      })
      .join('');
    const unlockedHeroCount = save.unlockedCharacters.length;
    const totalHeroCount = RUNNER_CHARACTERS.length;
    const nextLockedHero = RUNNER_CHARACTERS.find((c) => !save.unlockedCharacters.includes(c.id));

    const soundIcon = audioEngine.isMuted() ? SVG.soundOff : SVG.soundOn;
    const themeIcon = storage.getTheme() === 'light' ? SVG.moon : SVG.sun;

    const stamRegenStr =
      stam.stamina < stam.max ? ` (${this.formatStaminaCountdown(stam.msUntilNext)})` : '';

    this.root.innerHTML = `
      <div class="hud-bar hud-bar-compact">
        <div class="hud-group" style="flex-direction:row;align-items:center">
          <div id="menu-stamina-pill" class="hud-pill">⚡ ${stam.stamina}/${stam.max}${stamRegenStr}</div>
          <div class="hud-pill">🪙 ${save.coins}</div>
        </div>
        <div class="hud-actions">
          ${save.winStreak >= 2 ? `<div class="hud-pill" style="color:var(--accent-pink)">🔥 ${save.winStreak}</div>` : ''}
          <button id="menu-lang-btn" class="hud-pill profile-pill-btn" title="Switch Kannada / Hindi">${t.langButtonLabel}</button>
          <button id="menu-profile-btn" class="hud-pill profile-pill-btn" title="Profile &amp; Blaster Armory" style="max-width:96px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${save.avatar} ${this.escapeHtml(save.nickname)}</button>
          <button id="menu-theme-btn" class="icon-btn" title="Switch Light / Dark">${themeIcon}</button>
          <button id="menu-mute-btn" class="icon-btn" title="Toggle Sound (M)">${soundIcon}</button>
        </div>
      </div>

      <div class="screen-backdrop menu-dock">
        <div class="card">
          <div class="game-mode-tabs" role="tablist" aria-label="Select Game">
            <button id="tab-sleeper-btn" class="mode-tab ${!isRunnerTab ? 'active' : ''}" role="tab" aria-selected="${!isRunnerTab}">${t.gameSleeperTab}</button>
            <button id="tab-runner-btn" class="mode-tab ${isRunnerTab ? 'active' : ''}" role="tab" aria-selected="${isRunnerTab}">${t.gameRunnerTab}</button>
          </div>

          <div class="game-badge">
            ${activeCfg.role === 'spike' ? '🔥' : activeCfg.role === 'boss' ? '👑' : ''} ${t.brandTagline} · ${isRunnerTab ? `⚡ RUN ${activeLevel}` : `🔫 ${activeCfg.bulletBudget} ${t.bulletsBadgeSuffix}`}
          </div>
          <h1 class="title-main">${this.escapeHtml(t.brandTitle)}</h1>
          <p class="subtitle">
            ${this.escapeHtml(twistDisplay)}<br>
            <small style="color:var(--text-muted)">${this.escapeHtml(activeTitle)} · ${isRunnerTab ? `${selectedHero.icon} ${this.escapeHtml(selectedHero.tagline)}` : `${equippedSkin.icon} ${this.escapeHtml(equippedSkin.name)}`}</small>
            ${!isRunnerTab && dda.statusLabel === 'Spicy!' ? '<br><strong style="color:var(--accent-pink)">🌶️ Win Streak Boost Active</strong>' : ''}
            ${heroNote ? `<br><strong style="color:var(--accent-gold-ink)">${this.escapeHtml(heroNote)}</strong>` : ''}
          </p>

          ${
            dailyBonus.available
              ? `<button id="claim-daily-btn" class="daily-bonus-btn">🌙 Claim Night Bonus · Day ${dailyBonus.nextStreak} <strong>(+${dailyBonus.rewardCoins} 🪙)</strong></button>`
              : `<div class="goal-pill">🎯 ${this.escapeHtml(goalHint)}</div>`
          }

          ${
            isRunnerTab
              ? `<div class="hero-picker-label">${t.chooseRunnerHero} (${unlockedHeroCount}/${totalHeroCount})</div>
                 <div id="hero-picker-row" class="hero-strip">${heroStrip}</div>
                 <button id="open-heroes-btn" class="hero-gallery-trigger">
                   <span>🌟 ALL HEROES &amp; NEW AVATARS (${unlockedHeroCount}/${totalHeroCount})</span>
                   <small>${nextLockedHero ? `Next: ${nextLockedHero.icon} ${nextLockedHero.cost} 🪙` : 'ALL UNLOCKED!'}</small>
                 </button>`
              : `<div class="journey-strip" aria-label="Campaign Nights Progress">${journeyDots}</div>`
          }

          <div class="booster-bar">
            <button id="buy-racket-btn" class="booster-chip ${this.loadout.starterPowerUp === 'racket' ? 'active' : ''}">
              <span>⚡ Zap</span>
              <small>${this.loadout.starterPowerUp === 'racket' ? 'READY' : `${BOOSTER_COSTS.racket} 🪙`}</small>
            </button>
            <button id="buy-coil-btn" class="booster-chip ${this.loadout.starterPowerUp === 'coil' ? 'active' : ''}">
              <span>🌀 Coil</span>
              <small>${this.loadout.starterPowerUp === 'coil' ? 'READY' : `${BOOSTER_COSTS.coil} 🪙`}</small>
            </button>
            <button id="buy-heart-btn" class="booster-chip ${this.loadout.extraHeart ? 'active' : ''}">
              <span>💖 +1 ❤️</span>
              <small>${this.loadout.extraHeart ? 'READY' : `${BOOSTER_COSTS.pillow} 🪙`}</small>
            </button>
          </div>

          <div class="btn-stack">
            ${
              isRunnerTab
                ? `<button id="play-3d-btn" class="btn-3d">${t.playRunnerPrefix} ${activeLevel} · ${selectedHero.icon}</button>`
                : `<button id="play-btn" class="btn-primary">${t.playNightPrefix} ${activeLevel}</button>`
            }
            <div class="btn-row">
              <button id="levels-btn" class="btn-secondary">${isRunnerTab ? 'RUN STAGES' : t.nightsBtn}</button>
              <button id="endless-btn" class="btn-secondary">${isRunnerTab ? '3D ENDLESS' : t.endlessBtn}</button>
            </div>
            ${
              adManager.hasRewardedAd()
                ? `<button id="boost-ad-btn" class="btn-reward">
              ${
                this.loadout.scoreMultiplier === 2 && this.loadout.starterPowerUp === 'racket'
                  ? t.freeBoostArmed
                  : t.freeBoostBtn
              }
            </button>`
                : ''
            }
          </div>
          <div class="legal-footer">
            <button id="menu-guide-btn" class="link-btn">Guide</button>
            <span>·</span>
            <button id="menu-badges-btn" class="link-btn">Trophies (${save.achievements.length}/${ACHIEVEMENTS.length})</button>
            <span>·</span>
            <button id="legal-privacy-btn" class="link-btn">Privacy</button>
            <span>·</span>
            <button id="legal-terms-btn" class="link-btn">Terms</button>
            <span>·</span>
            <button id="legal-support-btn" class="link-btn">${nativeBridge.hasAndroidBridge() ? 'Settings' : 'Support'}</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#tab-sleeper-btn')?.addEventListener('click', () => {
      if (this.activeGame === 'sleeper') return;
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.activeGame = 'sleeper';
      storage.setActiveGame('sleeper');
      this.renderMenu();
    });

    this.root.querySelector('#tab-runner-btn')?.addEventListener('click', () => {
      if (this.activeGame === 'runner') return;
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.activeGame = 'runner';
      storage.setActiveGame('runner');
      this.renderMenu();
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

    this.root.querySelector('#claim-daily-btn')?.addEventListener('click', () => {
      audioEngine.unlock();
      const res = storage.claimDailyBonus();
      if (res.claimed) {
        audioEngine.playPowerUp('pillow');
        nativeBridge.haptic('clear');
        this.renderMenu();
      }
    });

    this.root.querySelector('#menu-lang-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      storage.toggleLang();
      audioEngine.stopBuzz();
      this.renderMenu();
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
      audioEngine.toggleMute();
      this.renderMenu();
    });

    this.root.querySelector('#menu-theme-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      storage.toggleTheme();
      this.applyTheme();
      this.renderMenu();
    });

    this.root.querySelector('#menu-guide-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      if (!nativeBridge.openNativeGuide()) {
        this.renderGuideModal();
      }
    });

    this.root.querySelector('#menu-badges-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.haptic('ui');
      this.renderBadgesModal();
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

    this.root.querySelector('#boost-ad-btn')?.addEventListener('click', async () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      if (this.loadout.scoreMultiplier === 2 && this.loadout.starterPowerUp === 'racket') return;
      const rewarded = await adManager.showRewardedAd('Zap Ammo + 2x Score Boost');
      if (rewarded) {
        this.loadout.starterPowerUp = 'racket';
        this.loadout.scoreMultiplier = 2;
        audioEngine.playPowerUp('racket');
        this.renderMenu();
      }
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
      if (!nativeBridge.openNativeSettings()) {
        this.renderLegalModal('support');
      }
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
    const nextStage = Math.min(save.runnerUnlockedLevel, TOTAL_RUNNER_LEVELS);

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
            <button id="heroes-play-btn" class="btn-3d">⚡ PLAY 3D RUN ${nextStage} AS ${selectedHero.icon}</button>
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
        this.tryLaunchCampaign(nextStage, 'runner');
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
          <p class="subtitle">Spot enemy traits &amp; power-ups before they wake Uncle.</p>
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
      this.renderMenu();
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
      this.renderMenu();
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

  private bindBoosterPurchase(selector: string, kind: PowerUpKind): void {
    this.root.querySelector(selector)?.addEventListener('click', async () => {
      audioEngine.unlock();
      audioEngine.playUiClick();
      if (kind === 'pillow' && this.loadout.extraHeart) return;
      if (kind !== 'pillow' && this.loadout.starterPowerUp === kind) return;

      const cost = BOOSTER_COSTS[kind];
      if (storage.spendCoins(cost)) {
        audioEngine.playPowerUp(kind);
        if (kind === 'pillow') this.loadout.extraHeart = true;
        else this.loadout.starterPowerUp = kind;
        this.renderMenu();
      } else {
        const rewarded = await adManager.showRewardedAd('Free Booster + 25 Coins');
        if (rewarded) {
          storage.addCoins(25);
          audioEngine.playPowerUp(kind);
          if (kind === 'pillow') this.loadout.extraHeart = true;
          else this.loadout.starterPowerUp = kind;
          this.renderMenu();
        }
      }
    });
  }

  private renderNoStaminaModal(targetLevelId: number, gameKind: GameId = this.activeGame): void {
    this.currentScreen = 'no_stamina';
    const save = storage.getData();
    const stam = storage.getStaminaInfo();

    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card">
          <div class="game-badge badge-danger">SLEEPY HANDS</div>
          <h2>Out of Sleep Stamina</h2>
          <p class="subtitle">
            Next bolt regenerates in <strong>${this.formatStaminaCountdown(stam.msUntilNext)}</strong>.<br>
            Refill instantly to tackle <strong>${gameKind === 'runner' ? `Run ${targetLevelId}` : `Night ${targetLevelId}`}</strong>!
          </p>
          <div class="btn-stack">
            ${adManager.hasRewardedAd() ? `<button id="refill-ad-btn" class="btn-reward">REFILL 5/5 STAMINA (WATCH AD)</button>` : ''}
            <button id="refill-coins-btn" class="btn-primary" ${save.coins < STAMINA_REFILL_COST ? 'disabled' : ''}>
              REFILL WITH ${STAMINA_REFILL_COST} COINS (You: ${save.coins})
            </button>
            <button id="nostam-endless-btn" class="btn-secondary">PLAY ENDLESS (FREE)</button>
            <button id="nostam-back-btn" class="btn-secondary">← BACK</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#refill-ad-btn')?.addEventListener('click', async () => {
      audioEngine.playUiClick();
      const ok = await adManager.showRewardedAd('Full 5/5 Sleep Stamina Refill');
      if (ok) {
        storage.refillFullStamina();
        audioEngine.playPowerUp('pillow');
        this.tryLaunchCampaign(targetLevelId, gameKind);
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
    const isRunner = gameKind === 'runner';
    const unlockedCap = isRunner ? save.runnerUnlockedLevel : save.highestUnlockedLevel;
    const maxDisplay = Math.max(isRunner ? TOTAL_RUNNER_LEVELS : TOTAL_CAMPAIGN_LEVELS, unlockedCap);

    const tiles = Array.from({ length: maxDisplay }, (_, idx) => {
      const id = idx + 1;
      const cfg = isRunner ? getRunnerLevelConfig(id) : getLevelConfig(id);
      const theme = getNightTheme(id);
      const unlocked = id <= unlockedCap;
      const stars = (isRunner ? save.runnerStarsByLevel[id] : save.starsByLevel[id]) ?? 0;
      const rank = (isRunner ? save.runnerRanksByLevel[id] : save.ranksByLevel[id]) as RankGrade | undefined;
      const starsHtml = unlocked
        ? `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}${rank ? ` · Rank ${rank}` : ''}`
        : '🔒 Locked';
      const badge = cfg.isBossLevel ? '👑' : cfg.role === 'spike' ? '🔥' : '';
      const modePill = isRunner ? '⚡ 3D BAT' : '🎯 SNIPE';
      const localizedName = (isRunner ? cfg.name : (t.nightNames[id] ?? cfg.name)).replace(/^(Night|Run) \d+:\s*/, '');
      const localizedTwist = isRunner ? cfg.twistLabel : (t.nightTwists[id] ?? cfg.twistLabel);

      return `
        <button class="level-tile ${unlocked ? '' : 'locked'}" data-level="${id}" ${unlocked ? '' : 'disabled'}>
          <div class="level-tile-head">
            <span>${isRunner ? 'Run' : 'Night'} ${id} ${badge} · <small>${modePill}</small></span>
            <span>${cfg.targetKills} 🦟${isRunner ? '' : ` · 🔫 ${cfg.bulletBudget}`}</span>
          </div>
          <div class="level-tile-sub">${this.escapeHtml(localizedName)} · ${theme.label} · ${this.escapeHtml(localizedTwist)}</div>
          <div class="level-tile-stars">${starsHtml}</div>
        </button>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card">
          <div class="game-mode-tabs" role="tablist">
            <button id="lvl-tab-sleeper" class="mode-tab ${!isRunner ? 'active' : ''}">${t.gameSleeperTab}</button>
            <button id="lvl-tab-runner" class="mode-tab ${isRunner ? 'active' : ''}">${t.gameRunnerTab}</button>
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

  private renderHudShell(): void {
    const soundIcon = audioEngine.isMuted() ? SVG.soundOff : SVG.soundOn;
    const is3d = this.activeMode === 'runner3d';
    this.root.innerHTML = `
      <div class="hud-bar">
        <div class="hud-group">
          <div id="hud-hearts" class="hud-pill">❤️❤️❤️❤️</div>
          <div id="hud-goal" class="hud-pill"><div class="hud-goal-stack"><span id="hud-goal-text">${is3d ? 'Run 1 · 0/13' : 'Night 1 · 0/8'}</span><span class="hud-goal-track"><span id="hud-goal-fill" class="hud-goal-fill" style="width:0%"></span></span></div></div>
          <button id="hud-ammo" class="hud-pill hud-ammo-btn" type="button" title="${is3d ? 'Tap or Space to Swing Bat' : 'Tap or press R to reload'}"><span id="hud-ammo-text">${is3d ? '⚡ BAT CHARGE 0%' : '🔸🔸🔸🔸🔸🔸'}</span></button>
        </div>
        <div class="hud-group" style="align-items:flex-end">
          <div class="hud-actions">
            <div id="hud-score" class="hud-pill">0 pts</div>
            <button id="hud-mute-btn" class="icon-btn" title="Sound (M)">${soundIcon}</button>
            <button id="hud-pause-btn" class="icon-btn" title="Pause (P)">${SVG.pause}</button>
          </div>
          <div id="hud-combo" class="hud-pill hidden" style="color:var(--accent-gold-ink)">x2 COMBO</div>
        </div>
      </div>
      <div class="hud-center-info">
        <div id="hud-mechanic" class="hud-mechanic-pill"></div>
        <div id="hud-boss-wrap" class="boss-bar-wrap hidden">
          <div id="hud-boss-fill" class="boss-bar-fill" style="width:100%"></div>
        </div>
        <div id="hud-tags" class="powerup-tags"></div>
      </div>
      <button id="hud-bat-btn" class="hud-bat-btn ${is3d ? '' : 'hidden'}" type="button">⚡ BAT SWING</button>
    `;

    this.root.querySelector('#hud-ammo')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.activeMode === 'runner3d') {
        this.runner3dEngine?.swingElectricBat();
      } else {
        this.engine.manualReload();
      }
    });

    this.root.querySelector('#hud-bat-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      audioEngine.unlock();
      this.runner3dEngine?.swingElectricBat();
    });

    this.root.querySelector('#hud-mute-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      audioEngine.unlock();
      const muted = audioEngine.toggleMute();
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
    const muteText = audioEngine.isMuted() ? 'SOUND: OFF' : 'SOUND: ON';
    const t = getStrings(storage.getLang());
    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card">
          <div class="game-badge">PAUSED</div>
          <h2>${t.pausedTitle}</h2>
          <p class="subtitle">${t.pausedSub}</p>
          <div class="btn-stack">
            <button id="resume-btn" class="btn-primary">${t.resumeBtn}</button>
            <button id="pause-mute-btn" class="btn-secondary">${muteText}</button>
            ${
              nativeBridge.hasAndroidBridge()
                ? `<button id="pause-settings-btn" class="btn-secondary">ANDROID SETTINGS</button>`
                : ''
            }
            <button id="pause-menu-btn" class="btn-danger">MAIN MENU</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#resume-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.activeEngine.resume();
    });
    this.root.querySelector('#pause-mute-btn')?.addEventListener('click', () => {
      audioEngine.toggleMute();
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
    const starsHtml = '⭐'.repeat(s.stars) + '☆'.repeat(3 - s.stars);
    const rank = s.rank ?? 'B';
    const rankInfo = RANK_META[rank];
    const is3d = s.playStyle === 'runner3d' || this.activeMode === 'runner3d';
    const gameKind: GameId = is3d ? 'runner' : 'sleeper';
    const nextCfg = is3d ? getRunnerLevelConfig(s.levelId + 1) : getLevelConfig(s.levelId + 1);
    const nextTheme = getNightTheme(s.levelId + 1);
    const nextName = is3d ? nextCfg.name : (t.nightNames[s.levelId + 1] ?? nextCfg.name);
    const curName = is3d ? s.levelName : (t.nightNames[s.levelId] ?? s.levelName);

    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card">
          <div class="game-badge">${t.winBadge}</div>
          <h2>${this.escapeHtml(curName)} ${t.winTitleSuffix}</h2>
          <div class="rank-emblem" style="border-color:${rankInfo.color}">
            <strong style="color:${rankInfo.color}">RANK ${rank}</strong>
            <span>${this.escapeHtml(rankInfo.title)}</span>
          </div>
          <div class="stars-display">${starsHtml}</div>
          <div class="goal-pill">Up Next: ${this.escapeHtml(nextName)} (${is3d ? '⚡ 3D Bat' : '🎯 Sniper'} · ${nextTheme.label})</div>
          <div class="stats-row cols-4">
            <div class="stat-box"><strong>${s.score.toLocaleString()}</strong><span>Score</span></div>
            <div class="stat-box"><strong>${s.accuracy}%</strong><span>Accuracy</span></div>
            <div class="stat-box"><strong>${is3d ? `${s.kills}` : `${s.bulletsLeft ?? 0}/${s.totalBullets ?? 0}`}</strong><span>${is3d ? 'Zapped' : 'Par Shots'}</span></div>
            <div class="stat-box"><strong>+${s.coinsEarned} 🪙</strong><span>Coins</span></div>
          </div>
          <div class="btn-stack">
            <button id="next-level-btn" class="btn-primary">${is3d ? '⚡ NEXT 3D RUN' : t.nextNightBtn} (${s.levelId + 1})</button>
            ${adManager.hasRewardedAd() ? `<button id="double-coins-btn" class="btn-reward">DOUBLE COINS (+${s.coinsEarned}) — ${t.doubleCoinsBtn}</button>` : ''}
            <div class="btn-row">
              <button id="replay-level-btn" class="btn-secondary">REPLAY</button>
              <button id="clear-share-btn" class="btn-secondary">SHARE</button>
            </div>
            <button id="clear-menu-btn" class="btn-secondary">MAIN MENU</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#next-level-btn')?.addEventListener('click', async () => {
      if (this.isLaunching) return;
      this.isLaunching = true;
      try {
        audioEngine.playUiClick();
        await adManager.maybeShowInterstitial('next_night', s.levelId + 1);
        this.tryLaunchCampaign(s.levelId + 1, gameKind);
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
      nativeBridge.shareScore(s.score, s.kills);
    });

    this.root.querySelector('#double-coins-btn')?.addEventListener('click', async () => {
      audioEngine.playUiClick();
      const btn = this.root.querySelector('#double-coins-btn') as HTMLButtonElement | null;
      const rewarded = await adManager.showRewardedAd(`+${s.coinsEarned} Bonus Coins`);
      if (rewarded) {
        storage.addCoins(s.coinsEarned);
        audioEngine.playPowerUp('pillow');
        this.updateTopBar();
        if (btn) {
          btn.disabled = true;
          btn.textContent = `+${s.coinsEarned} BONUS COINS ADDED!`;
        }
      }
    });

    this.root.querySelector('#clear-menu-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.activeEngine.returnToMenu();
    });
  }

  private renderGameOverModal(): void {
    const s = this.lastSummary;
    if (!s) return;
    const t = getStrings(storage.getLang());
    const outOfAmmo = s.loseReason === 'ammo';
    const isNearMiss = s.mode === 'campaign' && s.remainingToWin > 0 && s.remainingToWin <= 4;

    this.root.innerHTML = `
      <div class="screen-backdrop">
        <div class="card">
          <div class="game-badge badge-danger">
            ${outOfAmmo ? t.loseAmmoBadge : isNearMiss ? `SO CLOSE! ONLY ${s.remainingToWin} LEFT` : t.loseBitesBadge}
          </div>
          <h2>${outOfAmmo ? t.loseAmmoTitle : t.loseBitesTitle}</h2>
          <p class="subtitle">
            ${
              outOfAmmo
                ? `You used all bullets with <strong>${s.remainingToWin}</strong> left! Aim carefully.`
                : isNearMiss
                  ? `You only needed <strong>${s.remainingToWin} more</strong> mosquito${s.remainingToWin > 1 ? 'es' : ''}! Finish it now!`
                  : t.loseBitesSub
            }
          </p>
          <div class="stats-row">
            <div class="stat-box"><strong>${s.score.toLocaleString()}</strong><span>Score</span></div>
            <div class="stat-box"><strong>${s.kills}</strong><span>Blasted</span></div>
            <div class="stat-box"><strong>${s.accuracy}%</strong><span>Accuracy</span></div>
          </div>
          <div class="btn-stack">
            ${
              !s.revivedUsed && adManager.hasRewardedAd()
                ? `<button id="revive-ad-btn" class="btn-reward">${outOfAmmo ? t.reviveAmmoBtn : t.reviveBitesBtn}</button>`
                : ''
            }
            <button id="retry-btn" class="btn-primary">${t.tryAgainBtn}</button>
            <div class="btn-row">
              <button id="gameover-share-btn" class="btn-secondary">SHARE</button>
              <button id="gameover-menu-btn" class="btn-secondary">MENU</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#revive-ad-btn')?.addEventListener('click', async () => {
      audioEngine.playUiClick();
      const ok = await adManager.showRewardedAd(outOfAmmo ? '+10 Bullets & Zap' : 'Second Wind (+2 Hearts & Zap)');
      if (ok) {
        this.activeEngine.revive(2);
      }
    });

    const retryGameKind: GameId =
      s.playStyle === 'runner3d' || this.activeMode === 'runner3d' ? 'runner' : 'sleeper';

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

    this.root.querySelector('#gameover-share-btn')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      nativeBridge.shareScore(s.score, s.kills);
    });

    this.root.querySelector('#gameover-menu-btn')?.addEventListener('click', async () => {
      audioEngine.playUiClick();
      await adManager.maybeShowInterstitial('game_over', s.levelId);
      this.activeEngine.returnToMenu();
    });
  }
}
