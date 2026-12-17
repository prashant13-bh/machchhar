import { Capacitor } from '@capacitor/core';
import { hasFinishedOnboarding } from './Onboarding';
import { computeArCoins } from '../engine/arMath';
import type { GameLang } from '../config/i18n';
import {
  BLASTER_SKINS,
  MOHALLA_CITIES,
  PLAYER_TITLES,
  RUNNER_CHARACTERS,
  getBlasterSkin,
  type BlasterSkinId,
  type GameId,
  type RunnerCharacterId,
} from '../config/profile';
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

export type HudControlId = 'joy' | 'shoot' | 'bat' | 'jump' | 'aim' | 'reload';

export interface HudControlPos {
  xPct: number;
  yPct: number;
  scale: number;
  alpha: number;
}

export type HudLayoutMap = Record<HudControlId, HudControlPos>;
export type HudPresetId = 'default' | 'claw' | 'lefty';

export const HUD_PRESETS: Record<HudPresetId, HudLayoutMap> = {
  default: {
    joy: { xPct: 14, yPct: 79, scale: 1.0, alpha: 0.92 },
    shoot: { xPct: 87, yPct: 80, scale: 1.08, alpha: 0.94 },
    bat: { xPct: 74, yPct: 82, scale: 1.0, alpha: 0.92 },
    jump: { xPct: 87, yPct: 58, scale: 0.96, alpha: 0.92 },
    aim: { xPct: 75, yPct: 62, scale: 0.96, alpha: 0.92 },
    reload: { xPct: 62, yPct: 85, scale: 0.9, alpha: 0.88 },
  },
  claw: {
    joy: { xPct: 14, yPct: 78, scale: 1.0, alpha: 0.92 },
    shoot: { xPct: 15, yPct: 33, scale: 1.12, alpha: 0.95 },
    aim: { xPct: 88, yPct: 43, scale: 1.0, alpha: 0.92 },
    jump: { xPct: 88, yPct: 66, scale: 0.98, alpha: 0.92 },
    bat: { xPct: 76, yPct: 82, scale: 1.04, alpha: 0.94 },
    reload: { xPct: 64, yPct: 85, scale: 0.9, alpha: 0.88 },
  },
  lefty: {
    joy: { xPct: 86, yPct: 79, scale: 1.0, alpha: 0.92 },
    shoot: { xPct: 13, yPct: 80, scale: 1.08, alpha: 0.94 },
    bat: { xPct: 26, yPct: 82, scale: 1.0, alpha: 0.92 },
    jump: { xPct: 13, yPct: 58, scale: 0.96, alpha: 0.92 },
    aim: { xPct: 25, yPct: 62, scale: 0.96, alpha: 0.92 },
    reload: { xPct: 38, yPct: 85, scale: 0.9, alpha: 0.88 },
  },
};

function cloneHudLayout(src: HudLayoutMap): HudLayoutMap {
  return {
    joy: { ...src.joy },
    shoot: { ...src.shoot },
    bat: { ...src.bat },
    jump: { ...src.jump },
    aim: { ...src.aim },
    reload: { ...src.reload },
  };
}

function sanitizeHudLayout(raw: unknown): HudLayoutMap {
  const base = cloneHudLayout(HUD_PRESETS.default);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<Record<HudControlId, Partial<HudControlPos>>>;
  (Object.keys(base) as HudControlId[]).forEach((key) => {
    const item = obj[key];
    if (!item || typeof item !== 'object') return;
    if (typeof item.xPct === 'number' && Number.isFinite(item.xPct)) {
      base[key].xPct = Math.max(6, Math.min(94, Math.round(item.xPct)));
    }
    if (typeof item.yPct === 'number' && Number.isFinite(item.yPct)) {
      base[key].yPct = Math.max(18, Math.min(92, Math.round(item.yPct)));
    }
    if (typeof item.scale === 'number' && Number.isFinite(item.scale)) {
      base[key].scale = Math.max(0.7, Math.min(1.45, Number(item.scale.toFixed(2))));
    }
    if (typeof item.alpha === 'number' && Number.isFinite(item.alpha)) {
      base[key].alpha = Math.max(0.4, Math.min(1, Number(item.alpha.toFixed(2))));
    }
  });
  return base;
}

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
  activeGame: GameId;
  selectedCharacter: RunnerCharacterId;
  unlockedCharacters: RunnerCharacterId[];
  runnerUnlockedLevel: number;
  runnerStarsByLevel: Record<number, number>;
  runnerRanksByLevel: Record<number, RankGrade>;
  runnerBestScore: number;
  runnerTotalKills: number;
  huntUnlockedLevel: number;
  huntStarsByLevel: Record<number, number>;
  huntRanksByLevel: Record<number, RankGrade>;
  huntBestScore: number;
  huntTotalKills: number;
  huntBiteLimit: 3 | 5;
  city: string;
  cityPoints: number;
  dailyRaidDate: string;
  challengesWon: number;
  hudLayout?: HudLayoutMap;
  /** True once the first-run night (with coach hints) has been won. */
  onboardingDone?: boolean;
  /** AR Mosquito Hunt (camera mode). */
  arBestScore: number;
  arTotalKills: number;
  arRuns: number;
}

const STORAGE_KEY = 'sleep_swatter_save_v2';
const FREE_CHARACTERS: RunnerCharacterId[] = ['grandpa', 'kid', 'young', 'lady'];

function safeInt(val: unknown, fallback: number, min = 0, max = 1_000_000_000): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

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
  nickname: 'Dadaji Guard',
  avatar: '🧔🏻',
  titleId: 'rookie',
  unlockedSkins: ['classic'],
  equippedSkin: 'classic',
  clutchSaves: 0,
  lang: 'hi',
  activeGame: 'sleeper',
  selectedCharacter: 'grandpa',
  unlockedCharacters: [...FREE_CHARACTERS],
  runnerUnlockedLevel: 1,
  runnerStarsByLevel: {},
  runnerRanksByLevel: {},
  runnerBestScore: 0,
  runnerTotalKills: 0,
  huntUnlockedLevel: 2,
  huntStarsByLevel: {},
  huntRanksByLevel: {},
  huntBestScore: 0,
  huntTotalKills: 0,
  huntBiteLimit: 3,
  city: 'Bengaluru',
  cityPoints: 0,
  dailyRaidDate: '',
  challengesWon: 0,
  onboardingDone: false,
  hudLayout: cloneHudLayout(HUD_PRESETS.default),
  arBestScore: 0,
  arTotalKills: 0,
  arRuns: 0,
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
      const validSkins = new Set(BLASTER_SKINS.map((s) => s.id));
      const validChars = new Set(RUNNER_CHARACTERS.map((c) => c.id));
      const validAch = new Set(ACHIEVEMENTS.map((a) => a.id));

      const unlockedSkins = Array.isArray(parsed.unlockedSkins)
        ? parsed.unlockedSkins.filter((s): s is BlasterSkinId => validSkins.has(s))
        : [];
      if (!unlockedSkins.includes('classic')) unlockedSkins.unshift('classic');

      const unlockedChars = Array.isArray(parsed.unlockedCharacters)
        ? parsed.unlockedCharacters.filter((c): c is RunnerCharacterId => validChars.has(c))
        : [];
      for (const freeId of FREE_CHARACTERS) {
        if (!unlockedChars.includes(freeId)) unlockedChars.push(freeId);
      }

      const selectedChar =
        parsed.selectedCharacter && unlockedChars.includes(parsed.selectedCharacter)
          ? parsed.selectedCharacter
          : 'grandpa';
      const equippedSkin =
        parsed.equippedSkin && unlockedSkins.includes(parsed.equippedSkin) ? parsed.equippedSkin : 'classic';

      return {
        ...DEFAULT_SAVE,
        ...parsed,
        highestUnlockedLevel: safeInt(parsed.highestUnlockedLevel, 1, 1, 999),
        highScore: safeInt(parsed.highScore, 0),
        bestEndlessScore: safeInt(parsed.bestEndlessScore, 0),
        totalSwatted: safeInt(parsed.totalSwatted, 0),
        singersSilenced: safeInt(parsed.singersSilenced, 0),
        bossesDefeated: safeInt(parsed.bossesDefeated, 0),
        coins: safeInt(parsed.coins, DEFAULT_SAVE.coins),
        stamina: safeInt(parsed.stamina, MAX_STAMINA, 0, MAX_STAMINA),
        lastStaminaUpdatedAt: safeInt(parsed.lastStaminaUpdatedAt, Date.now(), 0, Date.now() + 86_400_000),
        winStreak: safeInt(parsed.winStreak, 0, 0, 9999),
        lastAccuracy: safeInt(parsed.lastAccuracy, 70, 0, 100),
        dailyStreak: safeInt(parsed.dailyStreak, 0, 0, 9999),
        clutchSaves: safeInt(parsed.clutchSaves, 0),
        nickname:
          // 'Uncle Guard' was the old default nickname: move those players to the new default.
          typeof parsed.nickname === 'string' && parsed.nickname.trim().length > 0 && parsed.nickname.trim() !== 'Uncle Guard'
            ? parsed.nickname.trim().slice(0, 16)
            : DEFAULT_SAVE.nickname,
        theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : fallbackTheme,
        lang: parsed.lang === 'hi' || parsed.lang === 'kn' ? parsed.lang : 'hi',
        activeGame: parsed.activeGame === 'runner' ? 'runner' : parsed.activeGame === 'hunt' ? 'hunt' : 'sleeper',
        selectedCharacter: selectedChar,
        unlockedCharacters: unlockedChars,
        runnerUnlockedLevel: safeInt(parsed.runnerUnlockedLevel, 1, 1, 999),
        runnerStarsByLevel: { ...(parsed.runnerStarsByLevel ?? {}) },
        runnerRanksByLevel: { ...(parsed.runnerRanksByLevel ?? {}) },
        runnerBestScore: safeInt(parsed.runnerBestScore, 0),
        runnerTotalKills: safeInt(parsed.runnerTotalKills, 0),
        huntUnlockedLevel: Math.max(2, safeInt(parsed.huntUnlockedLevel, 2, 1, 999)),
        huntStarsByLevel: { ...(parsed.huntStarsByLevel ?? {}) },
        huntRanksByLevel: { ...(parsed.huntRanksByLevel ?? {}) },
        huntBestScore: safeInt(parsed.huntBestScore, 0),
        huntTotalKills: safeInt(parsed.huntTotalKills, 0),
        huntBiteLimit: parsed.huntBiteLimit === 5 ? 5 : 3,
        starsByLevel: { ...(parsed.starsByLevel ?? {}) },
        ranksByLevel: { ...(parsed.ranksByLevel ?? {}) },
        failsByLevel: { ...(parsed.failsByLevel ?? {}) },
        achievements: Array.isArray(parsed.achievements)
          ? parsed.achievements.filter((a): a is string => typeof a === 'string' && validAch.has(a))
          : [],
        unlockedSkins,
        equippedSkin,
        city:
          typeof parsed.city === 'string' && MOHALLA_CITIES.some((c) => c.name === parsed.city)
            ? parsed.city
            : DEFAULT_SAVE.city,
        cityPoints: safeInt(parsed.cityPoints, 0),
        dailyRaidDate: typeof parsed.dailyRaidDate === 'string' ? parsed.dailyRaidDate : '',
        challengesWon: safeInt(parsed.challengesWon, 0),
        onboardingDone: parsed.onboardingDone === true,
        hudLayout: sanitizeHudLayout(parsed.hudLayout),
        arBestScore: safeInt(parsed.arBestScore, 0),
        arTotalKills: safeInt(parsed.arTotalKills, 0),
        arRuns: safeInt(parsed.arRuns, 0),
      };
    } catch {
      return {
        ...DEFAULT_SAVE,
        theme: fallbackTheme,
        starsByLevel: {},
        ranksByLevel: {},
        failsByLevel: {},
        achievements: [],
        hudLayout: cloneHudLayout(HUD_PRESETS.default),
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

  /** Gives back the bolt a lost campaign run cost, when the player revives that run with an ad. */
  refundStaminaBolt(): void {
    this.syncStaminaRegen();
    if (this.data.stamina >= MAX_STAMINA) return;
    this.data.stamina += 1;
    if (this.data.stamina >= MAX_STAMINA) {
      this.data.lastStaminaUpdatedAt = Date.now();
    }
    this.save();
  }

  refillFullStamina(): void {
    this.data.stamina = MAX_STAMINA;
    this.data.lastStaminaUpdatedAt = Date.now();
    this.save();
  }

  spendCoins(amount: number): boolean {
    const safeAmt = safeInt(amount, 0, 0);
    if (safeAmt <= 0) return true;
    if (this.data.coins < safeAmt) return false;
    this.data.coins -= safeAmt;
    this.save();
    return true;
  }

  getActiveGame(): GameId {
    if (this.data.activeGame === 'runner') return 'runner';
    if (this.data.activeGame === 'hunt') return 'hunt';
    return 'sleeper';
  }

  getHuntBiteLimit(): 3 | 5 {
    return this.data.huntBiteLimit === 5 ? 5 : 3;
  }

  setHuntBiteLimit(limit: 3 | 5): void {
    this.data.huntBiteLimit = limit === 5 ? 5 : 3;
    this.save();
  }

  setActiveGame(game: GameId): void {
    this.data.activeGame = game;
    this.save();
  }

  getSelectedCharacter(): RunnerCharacterId {
    return this.data.selectedCharacter ?? 'grandpa';
  }

  buyOrSelectCharacter(
    charId: RunnerCharacterId
  ): { ok: boolean; action: 'selected' | 'bought' | 'insufficient' } {
    if (this.data.unlockedCharacters.includes(charId)) {
      this.data.selectedCharacter = charId;
      this.save();
      return { ok: true, action: 'selected' };
    }
    const def = RUNNER_CHARACTERS.find((c) => c.id === charId);
    if (!def || this.data.coins < def.cost) {
      return { ok: false, action: 'insufficient' };
    }
    this.data.coins -= def.cost;
    this.data.unlockedCharacters.push(charId);
    this.data.selectedCharacter = charId;
    this.save();
    return { ok: true, action: 'bought' };
  }

  recordRunnerWin(
    stageId: number,
    score: number,
    stars: number,
    kills: number,
    accuracy: number,
    rank: RankGrade = 'B'
  ): void {
    const prevStars = this.data.runnerStarsByLevel[stageId] ?? 0;
    this.data.runnerStarsByLevel[stageId] = Math.max(prevStars, stars);
    this.data.runnerRanksByLevel[stageId] = pickBetterRank(this.data.runnerRanksByLevel[stageId], rank);
    if (stageId >= this.data.runnerUnlockedLevel) {
      this.data.runnerUnlockedLevel = stageId + 1;
    }
    this.data.runnerBestScore = Math.max(this.data.runnerBestScore, score);
    this.data.highScore = Math.max(this.data.highScore, score);
    this.data.runnerTotalKills += kills;
    this.data.totalSwatted += kills;
    this.data.coins += computeCampaignCoins(kills, stars, RANK_META[rank].bonusCoins);
    this.data.cityPoints += Math.max(15, Math.round(score / 60));
    this.data.winStreak += 1;
    this.data.lastAccuracy = accuracy;
    this.save();
  }

  recordRunnerEndless(score: number, kills: number, accuracy: number): void {
    this.data.runnerBestScore = Math.max(this.data.runnerBestScore, score);
    this.data.highScore = Math.max(this.data.highScore, score);
    this.data.runnerTotalKills += kills;
    this.data.totalSwatted += kills;
    this.data.coins += Math.max(4, Math.round(kills * 1.2));
    this.data.cityPoints += Math.max(10, Math.round(score / 80));
    this.data.lastAccuracy = accuracy;
    this.save();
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
    this.data.cityPoints += Math.max(15, Math.round(score / 60));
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

  recordHuntWin(
    stageId: number,
    score: number,
    stars: number,
    kills: number,
    accuracy: number,
    rank: RankGrade = 'B'
  ): void {
    const prevStars = this.data.huntStarsByLevel[stageId] ?? 0;
    this.data.huntStarsByLevel[stageId] = Math.max(prevStars, stars);
    this.data.huntRanksByLevel[stageId] = pickBetterRank(this.data.huntRanksByLevel[stageId], rank);
    if (stageId >= this.data.huntUnlockedLevel) {
      this.data.huntUnlockedLevel = stageId + 1;
    }
    this.data.huntBestScore = Math.max(this.data.huntBestScore, score);
    this.data.highScore = Math.max(this.data.highScore, score);
    this.data.huntTotalKills += kills;
    this.data.totalSwatted += kills;
    this.data.coins += computeCampaignCoins(kills, stars, RANK_META[rank].bonusCoins);
    this.data.cityPoints += Math.max(25, Math.round(score / 45));
    this.data.winStreak += 1;
    this.data.lastAccuracy = accuracy;
    this.save();
  }

  recordHuntEndless(score: number, kills: number, accuracy: number): void {
    this.data.huntBestScore = Math.max(this.data.huntBestScore, score);
    this.data.highScore = Math.max(this.data.highScore, score);
    this.data.huntTotalKills += kills;
    this.data.totalSwatted += kills;
    this.data.coins += Math.max(5, Math.round(kills * 1.4));
    this.data.cityPoints += Math.max(15, Math.round(score / 60));
    this.data.lastAccuracy = accuracy;
    this.save();
  }

  /** Saves a finished AR Mosquito Hunt round and pays its coins. */
  recordArRun(run: { score: number; kills: number; survived: boolean }): { coins: number; isBest: boolean } {
    const score = safeInt(run.score, 0);
    const kills = safeInt(run.kills, 0);
    const coins = computeArCoins(kills, run.survived);
    const isBest = score > this.data.arBestScore;
    if (isBest) this.data.arBestScore = score;
    this.data.arTotalKills += kills;
    this.data.arRuns += 1;
    this.data.coins += coins;
    this.save();
    return { coins, isBest };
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
    return this.data.lang === 'kn' ? 'kn' : 'hi';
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

  getCity(): string {
    return this.data.city || 'Bengaluru';
  }

  isOnboardingDone(): boolean {
    return hasFinishedOnboarding(this.data);
  }

  markOnboardingDone(): void {
    if (this.data.onboardingDone) return;
    this.data.onboardingDone = true;
    this.save();
  }

  getHudLayout(): HudLayoutMap {
    return cloneHudLayout(sanitizeHudLayout(this.data.hudLayout));
  }

  setHudLayout(layout: HudLayoutMap): void {
    this.data.hudLayout = sanitizeHudLayout(layout);
    this.save();
  }

  applyHudPreset(preset: HudPresetId): HudLayoutMap {
    const next = cloneHudLayout(HUD_PRESETS[preset] ?? HUD_PRESETS.default);
    this.data.hudLayout = next;
    this.save();
    return cloneHudLayout(next);
  }

  setCity(cityName: string): void {
    if (!MOHALLA_CITIES.some((c) => c.name === cityName)) return;
    this.data.city = cityName;
    this.save();
  }

  /**
   * City ladder. There is no online server yet, so other cities are fixed *target scores* to climb
   * past (isTarget), never presented as real players. The user's row shows only points they earned.
   */
  getMohallaLeaderboard(): Array<{ name: string; totalPoints: number; isUserCity: boolean; isTarget: boolean; rank: number }> {
    const userCity = this.getCity();
    const sorted = [
      ...MOHALLA_CITIES.map((c) => ({ name: c.name, totalPoints: c.basePoints, isUserCity: false, isTarget: true })),
      { name: userCity, totalPoints: this.data.cityPoints, isUserCity: true, isTarget: false },
    ]
      .sort((a, b) => b.totalPoints - a.totalPoints)
      .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
    return sorted;
  }

  isDailyRaidAvailable(now: Date = new Date()): boolean {
    return this.data.dailyRaidDate !== getDateKey(now);
  }

  claimDailyRaidReward(now: Date = new Date()): { claimed: boolean; coins: number } {
    if (!this.isDailyRaidAvailable(now)) return { claimed: false, coins: 0 };
    const reward = 80;
    this.data.dailyRaidDate = getDateKey(now);
    this.data.coins += reward;
    this.data.cityPoints += 250;
    this.save();
    return { claimed: true, coins: reward };
  }

  recordChallengeWin(): number {
    const reward = 100;
    this.data.challengesWon += 1;
    this.data.coins += reward;
    this.data.cityPoints += 300;
    this.save();
    return reward;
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
      return 'Next Trophy: Blast 1 mosquito (+10 coins)';
    }
    if (!this.data.achievements.includes('singer_5')) {
      const done = Math.min(5, this.data.singersSilenced);
      return `Mic Dropper: ${done}/5 DJ Singers silenced (+10 coins)`;
    }
    if (!this.data.achievements.includes('king_slayer')) {
      return 'King Slayer: Defeat Boss on Night 5 (+10 coins)';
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
