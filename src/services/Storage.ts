import { Capacitor } from '@capacitor/core';
import type { GameLang } from '../config/i18n';
import { PLAYER_TITLES, getBlasterSkin, type BlasterSkinId } from '../config/profile';
import {
  RANK_META,
  computeCampaignCoins,
  computeDailyReward,
  getDateKey,
  getYesterdayDateKey,
  pickBetterRank,
  resolveDefaultTheme,
  type RankGrade,
} from '../engine/GameRules';

export const MAX_STAMINA = 5;
export const STAMINA_REGEN_MS = 10 * 60 * 1000; // 10 minutes per stamina bolt
export const STAMINA_REFILL_COST = 50;

export interface DdaModifiers {
  speedScale: number;
  spawnScale: number;
  dodgeBonus: number;
  powerUpBonus: number;
  statusLabel: 'Flow' | 'Spicy!' | 'Mercy';
}

export interface AchievementDef {
  id: string;
  icon: string;
  title: string;
  desc: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_swat', icon: '🦟', title: 'First Swat', desc: 'Blast your first mosquito' },
  { id: 'combo_8', icon: '🔥', title: 'Fever Hands', desc: 'Reach an 8x hit combo' },
  { id: 'singer_5', icon: '🎧', title: 'Mic Dropper', desc: 'Silence 5 DJ Singing mosquitoes' },
  { id: 'sharpshooter', icon: '🎯', title: 'Sniper Uncle', desc: 'Clear a night with 85%+ accuracy' },
  { id: 'king_slayer', icon: '👑', title: 'King Slayer', desc: 'Defeat a Giant King Mosquito' },
  { id: 'endless_25', icon: '🌙', title: 'Night Watchman', desc: 'Blast 25+ in Endless Night' },
];

export interface SaveData {
  highestUnlockedLevel: number;
  starsByLevel: Record<number, number>;
  ranksByLevel: Record<number, RankGrade>;
  failsByLevel: Record<number, number>;
  highScore: number;
  bestEndlessScore: number;
  totalSwatted: number;
  singersSilenced: number;
  bossesDefeated: number;
  coins: number;
  muted: boolean;
  stamina: number;
  lastStaminaUpdatedAt: number;
  winStreak: number;
  lastAccuracy: number;
  achievements: string[];
  theme: 'light' | 'dark';
  dailyStreak: number;
  lastDailyClaimDate: string;
  nickname: string;
  avatar: string;
  titleId: string;
  unlockedSkins: BlasterSkinId[];
  equippedSkin: BlasterSkinId;
  clutchSaves: number;
  lang: GameLang;
}

const STORAGE_KEY = 'sleep_swatter_save_v2';

const DEFAULT_SAVE: SaveData = {
  highestUnlockedLevel: 1,
  starsByLevel: {},
  ranksByLevel: {},
  failsByLevel: {},
  highScore: 0,
  bestEndlessScore: 0,
  totalSwatted: 0,
  singersSilenced: 0,
  bossesDefeated: 0,
  coins: 40, // Starter coins so players experience the Booster Shop early
  muted: false,
  stamina: MAX_STAMINA,
  lastStaminaUpdatedAt: Date.now(),
  winStreak: 0,
  lastAccuracy: 70,
  achievements: [],
  theme: 'dark',
  dailyStreak: 0,
  lastDailyClaimDate: '',
  nickname: 'Uncle Guard',
  avatar: '🧔🏻',
  titleId: 'rookie',
  unlockedSkins: ['classic'],
  equippedSkin: 'classic',
  clutchSaves: 0,
  lang: 'kn',
};

export class StorageService {
  private data: SaveData;

  constructor() {
    this.data = this.load();
    this.syncStaminaRegen();
  }

  private getStorage(): Storage | null {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? globalThis.localStorage
      : null;
  }

  private getDefaultPlatformTheme(): 'light' | 'dark' {
    const isNative =
      Capacitor.isNativePlatform() ||
      (typeof document !== 'undefined' && document.body?.classList.contains('is-native'));
    const viewportWidth =
      typeof globalThis !== 'undefined' && 'innerWidth' in globalThis
        ? Number((globalThis as { innerWidth?: number }).innerWidth ?? 0)
        : 0;
    return resolveDefaultTheme({ isNative, viewportWidth });
  }

  private load(): SaveData {
    const fallbackTheme = this.getDefaultPlatformTheme();
    try {
      const store = this.getStorage();
      const raw = store?.getItem(STORAGE_KEY) ?? store?.getItem('sleep_swatter_save_v1') ?? null;
      if (!raw) {
        return {
          ...DEFAULT_SAVE,
          theme: fallbackTheme,
          starsByLevel: {},
          ranksByLevel: {},
          failsByLevel: {},
          achievements: [],
        };
      }
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return {
        ...DEFAULT_SAVE,
        ...parsed,
        theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : fallbackTheme,
        lang: parsed.lang === 'hi' || parsed.lang === 'kn' ? parsed.lang : 'kn',
        starsByLevel: { ...(parsed.starsByLevel ?? {}) },
        ranksByLevel: { ...(parsed.ranksByLevel ?? {}) },
        failsByLevel: { ...(parsed.failsByLevel ?? {}) },
        achievements: Array.isArray(parsed.achievements) ? [...parsed.achievements] : [],
        unlockedSkins:
          Array.isArray(parsed.unlockedSkins) && parsed.unlockedSkins.length > 0
            ? [...parsed.unlockedSkins]
            : ['classic'],
      };
    } catch {
      return {
        ...DEFAULT_SAVE,
        theme: fallbackTheme,
        starsByLevel: {},
        ranksByLevel: {},
        failsByLevel: {},
        achievements: [],
      };
    }
  }

  private save(): void {
    try {
      this.getStorage()?.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota errors
    }
  }

  /** Regenerates 1 stamina bolt every 10 minutes when below MAX_STAMINA */
  syncStaminaRegen(): void {
    if (this.data.stamina >= MAX_STAMINA) {
      this.data.stamina = MAX_STAMINA;
      this.data.lastStaminaUpdatedAt = Date.now();
      return;
    }

    const now = Date.now();
    const elapsed = now - this.data.lastStaminaUpdatedAt;
    if (elapsed >= STAMINA_REGEN_MS) {
      const gained = Math.floor(elapsed / STAMINA_REGEN_MS);
      this.data.stamina = Math.min(MAX_STAMINA, this.data.stamina + gained);
      if (this.data.stamina >= MAX_STAMINA) {
        this.data.lastStaminaUpdatedAt = now;
      } else {
        this.data.lastStaminaUpdatedAt += gained * STAMINA_REGEN_MS;
      }
      this.save();
    }
  }

  getData(): SaveData {
    this.syncStaminaRegen();
    return this.data;
  }

  getStaminaInfo(): { stamina: number; max: number; msUntilNext: number } {
    this.syncStaminaRegen();
    if (this.data.stamina >= MAX_STAMINA) {
      return { stamina: MAX_STAMINA, max: MAX_STAMINA, msUntilNext: 0 };
    }
    const elapsed = Date.now() - this.data.lastStaminaUpdatedAt;
    return {
      stamina: this.data.stamina,
      max: MAX_STAMINA,
      msUntilNext: Math.max(0, STAMINA_REGEN_MS - elapsed),
    };
  }

  consumeStaminaOnLoss(levelId: number, accuracy: number): void {
    this.syncStaminaRegen();
    if (this.data.stamina === MAX_STAMINA) {
      this.data.lastStaminaUpdatedAt = Date.now();
    }
    this.data.stamina = Math.max(0, this.data.stamina - 1);
    this.data.winStreak = 0;
    this.data.lastAccuracy = accuracy;
    this.data.failsByLevel[levelId] = (this.data.failsByLevel[levelId] ?? 0) + 1;
    this.save();
  }

  refillFullStamina(): void {
    this.data.stamina = MAX_STAMINA;
    this.data.lastStaminaUpdatedAt = Date.now();
    this.save();
  }

  spendCoins(amount: number): boolean {
    if (this.data.coins < amount) return false;
    this.data.coins -= amount;
    this.save();
    return true;
  }

  isMuted(): boolean {
    return this.data.muted;
  }

  setMuted(muted: boolean): void {
    this.data.muted = muted;
    this.save();
  }

  recordLevelWin(
    levelId: number,
    score: number,
    stars: number,
    kills: number,
    accuracy: number,
    rank: RankGrade = 'B'
  ): void {
    const prevStars = this.data.starsByLevel[levelId] ?? 0;
    this.data.starsByLevel[levelId] = Math.max(prevStars, stars);
    this.data.ranksByLevel[levelId] = pickBetterRank(this.data.ranksByLevel[levelId], rank);
    if (levelId >= this.data.highestUnlockedLevel) {
      this.data.highestUnlockedLevel = levelId + 1;
    }
    this.data.highScore = Math.max(this.data.highScore, score);
    this.data.totalSwatted += kills;
    this.data.coins += computeCampaignCoins(kills, stars, RANK_META[rank].bonusCoins);
    this.data.winStreak += 1;
    this.data.lastAccuracy = accuracy;
    this.data.failsByLevel[levelId] = 0;
    this.save();
  }

  recordEndlessRun(score: number, kills: number, accuracy: number): void {
    this.data.bestEndlessScore = Math.max(this.data.bestEndlessScore, score);
    this.data.highScore = Math.max(this.data.highScore, score);
    this.data.totalSwatted += kills;
    this.data.coins += Math.max(4, Math.round(kills * 1.2));
    this.data.lastAccuracy = accuracy;
    this.save();
  }

  addCoins(amount: number): void {
    this.data.coins += amount;
    this.save();
  }

  recordSpecialKill(kind: 'singer' | 'boss'): void {
    if (kind === 'singer') this.data.singersSilenced += 1;
    if (kind === 'boss') this.data.bossesDefeated += 1;
    this.save();
  }

  recordClutchSave(): void {
    this.data.clutchSaves += 1;
    this.save();
  }

  getProfileStats(): {
    totalSwatted: number;
    singersSilenced: number;
    clutchSaves: number;
    bossesDefeated: number;
    stars: number;
  } {
    return {
      totalSwatted: this.data.totalSwatted,
      singersSilenced: this.data.singersSilenced,
      clutchSaves: this.data.clutchSaves,
      bossesDefeated: this.data.bossesDefeated,
      stars: this.getTotalStars(),
    };
  }

  getActiveTitleLabel(): string {
    const stats = this.getProfileStats();
    const chosen = PLAYER_TITLES.find((t) => t.id === this.data.titleId && t.isUnlocked(stats));
    return (chosen ?? PLAYER_TITLES[0]).label;
  }

  updateProfile(patch: { nickname?: string; avatar?: string; titleId?: string }): void {
    if (typeof patch.nickname === 'string') {
      const clean = patch.nickname.trim().slice(0, 16);
      if (clean.length > 0) this.data.nickname = clean;
    }
    if (typeof patch.avatar === 'string' && patch.avatar.length > 0) {
      this.data.avatar = patch.avatar;
    }
    if (typeof patch.titleId === 'string') {
      const stats = this.getProfileStats();
      const found = PLAYER_TITLES.find((t) => t.id === patch.titleId && t.isUnlocked(stats));
      if (found) this.data.titleId = found.id;
    }
    this.save();
  }

  buyOrEquipSkin(skinId: BlasterSkinId): { ok: boolean; action: 'equipped' | 'bought' | 'insufficient' } {
    if (this.data.unlockedSkins.includes(skinId)) {
      this.data.equippedSkin = skinId;
      this.save();
      return { ok: true, action: 'equipped' };
    }
    const skin = getBlasterSkin(skinId);
    if (this.data.coins < skin.cost) {
      return { ok: false, action: 'insufficient' };
    }
    this.data.coins -= skin.cost;
    this.data.unlockedSkins.push(skinId);
    this.data.equippedSkin = skinId;
    this.save();
    return { ok: true, action: 'bought' };
  }

  unlockAchievement(id: string): AchievementDef | null {
    if (this.data.achievements.includes(id)) return null;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return null;
    this.data.achievements.push(id);
    this.data.coins += 10;
    this.save();
    return def;
  }

  getTotalStars(): number {
    return Object.values(this.data.starsByLevel).reduce((sum, s) => sum + s, 0);
  }

  getTheme(): 'light' | 'dark' {
    return this.data.theme === 'light' ? 'light' : 'dark';
  }

  toggleTheme(): 'light' | 'dark' {
    this.data.theme = this.getTheme() === 'light' ? 'dark' : 'light';
    this.save();
    return this.data.theme;
  }

  getLang(): GameLang {
    return this.data.lang === 'hi' ? 'hi' : 'kn';
  }

  setLang(lang: GameLang): void {
    this.data.lang = lang;
    this.save();
  }

  toggleLang(): GameLang {
    this.data.lang = this.getLang() === 'kn' ? 'hi' : 'kn';
    this.save();
    return this.data.lang;
  }

  /** Evaluates whether today's Daily Night Bonus is available and how many coins it pays. */
  getDailyBonusStatus(now: Date = new Date()): {
    available: boolean;
    nextStreak: number;
    rewardCoins: number;
    currentStreak: number;
  } {
    const today = getDateKey(now);
    if (this.data.lastDailyClaimDate === today) {
      return {
        available: false,
        nextStreak: this.data.dailyStreak,
        rewardCoins: computeDailyReward(this.data.dailyStreak),
        currentStreak: this.data.dailyStreak,
      };
    }
    const yesterday = getYesterdayDateKey(now);
    const nextStreak = this.data.lastDailyClaimDate === yesterday ? this.data.dailyStreak + 1 : 1;
    return {
      available: true,
      nextStreak,
      rewardCoins: computeDailyReward(nextStreak),
      currentStreak: this.data.dailyStreak,
    };
  }

  /** Claims today's Daily Night Bonus once per calendar day and increments streak. */
  claimDailyBonus(now: Date = new Date()): { claimed: boolean; streak: number; coins: number } {
    const status = this.getDailyBonusStatus(now);
    if (!status.available) {
      return { claimed: false, streak: this.data.dailyStreak, coins: 0 };
    }
    this.data.dailyStreak = status.nextStreak;
    this.data.lastDailyClaimDate = getDateKey(now);
    this.data.coins += status.rewardCoins;
    this.save();
    return { claimed: true, streak: status.nextStreak, coins: status.rewardCoins };
  }

  /**
   * Goal-Gradient psychology helper: returns the player's closest actionable milestone
   * so they always see tangible progress toward the next reward.
   */
  getNextGoalHint(): string {
    if (!this.data.achievements.includes('first_swat')) {
      return 'Next Trophy: Blast 1 mosquito (+10 🪙)';
    }
    if (!this.data.achievements.includes('singer_5')) {
      const done = Math.min(5, this.data.singersSilenced);
      return `Mic Dropper: ${done}/5 DJ Singers silenced (+10 🪙)`;
    }
    if (!this.data.achievements.includes('king_slayer')) {
      return 'King Slayer: Defeat Boss on Night 5 (+10 🪙)';
    }
    return `Campaign Mastery: ${this.getTotalStars()}/30 ★ Stars`;
  }

  /**
   * Candy Crush-style Dynamic Difficulty Adjustment (SkillDirector):
   * - If player is cruising (winStreak >= 3 or accuracy >= 82%), ramps up speed, spawn pressure & Ninja dodge!
   * - If player failed >= 2 times on this night, subtly eases pace & drops more power-ups to keep flow fun.
   */
  computeDdaModifiers(levelId: number): DdaModifiers {
    const fails = this.data.failsByLevel[levelId] ?? 0;
    if (fails >= 2) {
      return {
        speedScale: 0.9,
        spawnScale: 1.12,
        dodgeBonus: -0.08,
        powerUpBonus: 0.1,
        statusLabel: 'Mercy',
      };
    }

    if (this.data.winStreak >= 3 || (this.data.winStreak >= 2 && this.data.lastAccuracy >= 82)) {
      const pressure = Math.min(0.24, 0.1 + (this.data.winStreak - 2) * 0.04);
      return {
        speedScale: 1 + pressure,
        spawnScale: Math.max(0.8, 1 - pressure * 0.65),
        dodgeBonus: 0.14,
        powerUpBonus: -0.02,
        statusLabel: 'Spicy!',
      };
    }

    return {
      speedScale: 1,
      spawnScale: 1,
      dodgeBonus: 0,
      powerUpBonus: 0,
      statusLabel: 'Flow',
    };
  }
}

export const storage = new StorageService();
