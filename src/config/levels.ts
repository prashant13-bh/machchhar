export type MosquitoKind = 'normal' | 'ninja' | 'tank' | 'singer' | 'splitter' | 'mini' | 'guard' | 'boss';

export type PowerUpKind = 'racket' | 'coil' | 'pillow';

export type LevelPacingRole = 'onboarding' | 'spike' | 'relief' | 'boss';

export type LevelMechanic =
  | 'classic'
  | 'flashlight'
  | 'soundwave'
  | 'fan_wind'
  | 'boss_guard'
  | 'gecko'
  | 'splitter'
  | 'alarm_clock'
  | 'disco_swarm'
  | 'emperor_boss';

export type NightThemeId = 'midnight' | 'monsoon' | 'crimson' | 'aurora' | 'dawn';

export interface NightThemeConfig {
  id: NightThemeId;
  label: string;
  wallTop: string;
  wallMid: string;
  wallBottom: string;
  skyColor: string;
  moonColor: string;
  fullMoon: boolean;
  curtainColor: string;
  blanketTop: string;
  blanketBottom: string;
  weather: 'clear' | 'rain' | 'storm' | 'aurora' | 'dawn';
}

const NIGHT_THEMES: Record<NightThemeId, NightThemeConfig> = {
  midnight: {
    id: 'midnight',
    label: 'Midnight Room',
    wallTop: '#121a35',
    wallMid: '#1d274b',
    wallBottom: '#261f3a',
    skyColor: '#091024',
    moonColor: '#ffe58f',
    fullMoon: false,
    curtainColor: '#483b7a',
    blanketTop: '#4f7cac',
    blanketBottom: '#365880',
    weather: 'clear',
  },
  monsoon: {
    id: 'monsoon',
    label: 'Monsoon Storm',
    wallTop: '#0d2236',
    wallMid: '#16324a',
    wallBottom: '#1c243b',
    skyColor: '#061322',
    moonColor: '#bae6fd',
    fullMoon: false,
    curtainColor: '#37417a',
    blanketTop: '#0ea5e9',
    blanketBottom: '#0369a1',
    weather: 'rain',
  },
  crimson: {
    id: 'crimson',
    label: 'Blood Moon Boss',
    wallTop: '#261026',
    wallMid: '#3a1833',
    wallBottom: '#29152a',
    skyColor: '#190814',
    moonColor: '#fb7185',
    fullMoon: true,
    curtainColor: '#7f1d1d',
    blanketTop: '#e11d48',
    blanketBottom: '#9f1239',
    weather: 'storm',
  },
  aurora: {
    id: 'aurora',
    label: 'Aurora Sky',
    wallTop: '#0e242c',
    wallMid: '#173840',
    wallBottom: '#1f233c',
    skyColor: '#05151d',
    moonColor: '#a7f3d0',
    fullMoon: false,
    curtainColor: '#0f766e',
    blanketTop: '#14b8a6',
    blanketBottom: '#0f766e',
    weather: 'aurora',
  },
  dawn: {
    id: 'dawn',
    label: 'Emperor Dusk',
    wallTop: '#25163a',
    wallMid: '#3c214f',
    wallBottom: '#2b1b36',
    skyColor: '#1c0f2e',
    moonColor: '#fcd34d',
    fullMoon: true,
    curtainColor: '#6d28d9',
    blanketTop: '#f59e0b',
    blanketBottom: '#b45309',
    weather: 'dawn',
  },
};

export function getNightTheme(levelId: number): NightThemeConfig {
  if (levelId % 10 === 5) return NIGHT_THEMES.crimson;
  if (levelId % 10 === 0) return NIGHT_THEMES.dawn;
  const mod = ((levelId - 1) % 10) + 1;
  if (mod <= 2) return NIGHT_THEMES.midnight;
  if (mod <= 4) return NIGHT_THEMES.monsoon;
  if (mod <= 7) return NIGHT_THEMES.aurora;
  return NIGHT_THEMES.dawn;
}

export interface SpawnWeights {
  normal: number;
  ninja: number;
  tank: number;
  singer: number;
  splitter?: number;
}

export type PlayStyle = 'sniper' | 'runner3d';

export interface LevelConfig {
  id: number;
  name: string;
  subtitle: string;
  twistLabel: string;
  playStyle: PlayStyle;
  mechanic: LevelMechanic;
  role: LevelPacingRole;
  targetKills: number;
  bulletBudget: number;
  spawnIntervalMs: number;
  maxConcurrent: number;
  speedMultiplier: number;
  dodgeChance: number;
  weights: SpawnWeights;
  /** Song indices (0..3 -> singer-1..4.mp3) sung by Singing Mosquitoes in this level */
  singerSongs: number[];
  isBossLevel: boolean;
  maxHearts: number;
  powerUpChance: number;
}

export const BOOSTER_COSTS: Record<PowerUpKind, number> = {
  racket: 30,
  coil: 25,
  pillow: 40,
};

export const POWER_UP_META: Record<
  PowerUpKind,
  { label: string; color: string; durationMs: number; description: string }
> = {
  racket: {
    label: 'ZAP AMMO',
    color: '#38bdf8',
    durationMs: 7000,
    description: 'Infinite rapid clip + electric chain blast!',
  },
  coil: {
    label: 'SLEEP COIL',
    color: '#a78bfa',
    durationMs: 7500,
    description: 'Slows all mosquitoes in the room!',
  },
  pillow: {
    label: 'DEEP SLEEP',
    color: '#fb7185',
    durationMs: 0,
    description: 'Starts or restores +1 Sleep Heart!',
  },
};

const HANDCRAFTED_LEVELS: LevelConfig[] = [
  {
    id: 1,
    name: 'Night 1: First Buzz',
    subtitle: 'Aim directly at bugs & swat diving swarms before Uncle wakes!',
    twistLabel: '🎯 Classic Bedroom Snipe · Tap to Blast!',
    playStyle: 'sniper',
    mechanic: 'classic',
    role: 'onboarding',
    targetKills: 8,
    bulletBudget: 14,
    spawnIntervalMs: 1350,
    maxConcurrent: 3,
    speedMultiplier: 0.86,
    dodgeChance: 0,
    weights: { normal: 78, ninja: 0, tank: 0, singer: 22 },
    singerSongs: [0],
    isBossLevel: false,
    maxHearts: 4,
    powerUpChance: 0.2,
  },
  {
    id: 2,
    name: 'Night 2: Flashlight',
    subtitle: 'Power cut in the hostel! Follow your gun beam & emergency lamp!',
    twistLabel: '🔦 Darkness Mode · Tap Lamp Switch for 4.5s Light!',
    playStyle: 'sniper',
    mechanic: 'flashlight',
    role: 'onboarding',
    targetKills: 11,
    bulletBudget: 18,
    spawnIntervalMs: 1200,
    maxConcurrent: 4,
    speedMultiplier: 0.94,
    dodgeChance: 0.06,
    weights: { normal: 65, ninja: 18, tank: 0, singer: 17 },
    singerSongs: [1, 0],
    isBossLevel: false,
    maxHearts: 4,
    powerUpChance: 0.22,
  },
  {
    id: 3,
    name: 'Night 3: Midnight DJ Concert',
    subtitle: 'DJ mosquitoes blast funky waves—silence them for +300 MIC DROP!',
    twistLabel: '🎵 DJ Concert · +300 Mic Drop Bonus!',
    playStyle: 'sniper',
    mechanic: 'soundwave',
    role: 'spike',
    targetKills: 14,
    bulletBudget: 24,
    spawnIntervalMs: 1080,
    maxConcurrent: 5,
    speedMultiplier: 1.04,
    dodgeChance: 0.14,
    weights: { normal: 38, ninja: 18, tank: 10, singer: 34 },
    singerSongs: [2, 3],
    isBossLevel: false,
    maxHearts: 4,
    powerUpChance: 0.24,
  },
  {
    id: 4,
    name: 'Night 4: Monsoon Ceiling Fan',
    subtitle: 'Crosswinds bend bug flight paths—shoot the fan for turbo updrafts!',
    twistLabel: '🌬️ Shifting Wind · Shoot Fan for Updrafts!',
    playStyle: 'sniper',
    mechanic: 'fan_wind',
    role: 'relief',
    targetKills: 15,
    bulletBudget: 26,
    spawnIntervalMs: 1050,
    maxConcurrent: 5,
    speedMultiplier: 1.05,
    dodgeChance: 0.14,
    weights: { normal: 46, ninja: 22, tank: 20, singer: 12 },
    singerSongs: [3],
    isBossLevel: false,
    maxHearts: 4,
    powerUpChance: 0.25,
  },
  {
    id: 5,
    name: 'Night 5: King & Bodyguards',
    subtitle: 'BOSS NIGHT! Break his spinning guards & crush King Mosquito!',
    twistLabel: '👑 Shielded Boss · Shatter 2 Guards First!',
    playStyle: 'sniper',
    mechanic: 'boss_guard',
    role: 'boss',
    targetKills: 16,
    bulletBudget: 34,
    spawnIntervalMs: 1000,
    maxConcurrent: 5,
    speedMultiplier: 1.12,
    dodgeChance: 0.18,
    weights: { normal: 38, ninja: 22, tank: 20, singer: 20 },
    singerSongs: [2, 3, 0],
    isBossLevel: true,
    maxHearts: 4,
    powerUpChance: 0.26,
  },
  {
    id: 6,
    name: 'Night 6: Chhipkali Wall Buddy',
    subtitle: 'A friendly wall gecko snacks on nearby mosquitoes—don’t scare her!',
    twistLabel: '🦎 Gecko Buddy Eats Bugs (+75 Bonus)!',
    playStyle: 'sniper',
    mechanic: 'gecko',
    role: 'relief',
    targetKills: 18,
    bulletBudget: 30,
    spawnIntervalMs: 960,
    maxConcurrent: 6,
    speedMultiplier: 1.12,
    dodgeChance: 0.18,
    weights: { normal: 40, ninja: 24, tank: 20, singer: 16 },
    singerSongs: [1, 3],
    isBossLevel: false,
    maxHearts: 4,
    powerUpChance: 0.26,
  },
  {
    id: 7,
    name: 'Night 7: Coin Splitters',
    subtitle: 'Purple Splitters burst into twin Mini-Bugs + bonus coins on blast!',
    twistLabel: '🦠 Coin Piñata Splitters + Armored Tanks!',
    playStyle: 'sniper',
    mechanic: 'splitter',
    role: 'spike',
    targetKills: 20,
    bulletBudget: 38,
    spawnIntervalMs: 920,
    maxConcurrent: 6,
    speedMultiplier: 1.16,
    dodgeChance: 0.2,
    weights: { normal: 28, ninja: 20, tank: 14, singer: 12, splitter: 26 },
    singerSongs: [2, 3],
    isBossLevel: false,
    maxHearts: 4,
    powerUpChance: 0.26,
  },
  {
    id: 8,
    name: 'Night 8: Alarm Clock Snooze',
    subtitle: 'Blast the ringing Bedside Clock to stun the entire room!',
    twistLabel: '⏰ Shoot Alarm Clock for 2.4s SNOOZE Freeze!',
    playStyle: 'sniper',
    mechanic: 'alarm_clock',
    role: 'relief',
    targetKills: 22,
    bulletBudget: 42,
    spawnIntervalMs: 880,
    maxConcurrent: 6,
    speedMultiplier: 1.18,
    dodgeChance: 0.2,
    weights: { normal: 30, ninja: 24, tank: 18, singer: 18, splitter: 10 },
    singerSongs: [0, 3],
    isBossLevel: false,
    maxHearts: 4,
    powerUpChance: 0.28,
  },
  {
    id: 9,
    name: 'Night 9: Disco Swarm Fever',
    subtitle: 'Bass rings & neon disco pulses accelerate the final swarm!',
    twistLabel: '🪩 Disco Strobe + High-Speed Ninjas!',
    playStyle: 'sniper',
    mechanic: 'disco_swarm',
    role: 'spike',
    targetKills: 24,
    bulletBudget: 46,
    spawnIntervalMs: 800,
    maxConcurrent: 7,
    speedMultiplier: 1.22,
    dodgeChance: 0.22,
    weights: { normal: 26, ninja: 28, tank: 22, singer: 16, splitter: 8 },
    singerSongs: [1, 2, 3],
    isBossLevel: false,
    maxHearts: 5,
    powerUpChance: 0.28,
  },
  {
    id: 10,
    name: 'Night 10: Emperor Dracula',
    subtitle: 'FINAL BOSS! Guard shields, teleports & enraged finale!',
    twistLabel: '👑 3-Phase Emperor · Unlock Golden Title!',
    playStyle: 'sniper',
    mechanic: 'emperor_boss',
    role: 'boss',
    targetKills: 26,
    bulletBudget: 54,
    spawnIntervalMs: 760,
    maxConcurrent: 7,
    speedMultiplier: 1.28,
    dodgeChance: 0.24,
    weights: { normal: 22, ninja: 26, tank: 22, singer: 18, splitter: 12 },
    singerSongs: [0, 1, 2, 3],
    isBossLevel: true,
    maxHearts: 5,
    powerUpChance: 0.3,
  },
];

export const TOTAL_CAMPAIGN_LEVELS = HANDCRAFTED_LEVELS.length;

export function getLevelConfig(levelId: number): LevelConfig {
  const existing = HANDCRAFTED_LEVELS[levelId - 1];
  if (existing) {
    return existing;
  }

  const extra = levelId - HANDCRAFTED_LEVELS.length;
  const isBoss = levelId % 5 === 0;
  const isSpike = !isBoss && levelId % 2 === 1;
  const mechanics: LevelMechanic[] = ['flashlight', 'soundwave', 'fan_wind', 'gecko', 'splitter', 'alarm_clock', 'disco_swarm'];
  const mechanic: LevelMechanic = isBoss ? 'emperor_boss' : mechanics[extra % mechanics.length];
  return {
    id: levelId,
    name: `Night ${levelId}: Endless Swarm`,
    subtitle: isBoss ? 'BOSS NIGHT! Giant Buzz Incoming!' : isSpike ? 'HARD NIGHT! Fast & Armored!' : 'Survive the night!',
    twistLabel: isBoss ? '👑 Shielded Boss Wave!' : '♾️ Master Endless Twist',
    playStyle: 'sniper',
    mechanic,
    role: isBoss ? 'boss' : isSpike ? 'spike' : 'relief',
    targetKills: 30 + extra * 4,
    bulletBudget: Math.round((30 + extra * 4) * 1.55) + (isBoss ? 12 : 4),
    spawnIntervalMs: Math.max(460, 720 - extra * 25),
    maxConcurrent: Math.min(11, 8 + Math.floor(extra / 2)),
    speedMultiplier: Math.min(1.85, 1.45 + extra * 0.04),
    dodgeChance: Math.min(0.42, 0.32 + extra * 0.015),
    weights: { normal: 18, ninja: 30, tank: 22, singer: 18, splitter: 12 },
    singerSongs: [(levelId - 1) % 4, levelId % 4, 3],
    isBossLevel: isBoss,
    maxHearts: isBoss ? 5 : 4,
    powerUpChance: 0.26,
  };
}

export const TOTAL_RUNNER_LEVELS = 10;

const RUNNER_BIOMES = [
  'Hostel Hallway Dash',
  'Midnight Terrace Run',
  'Monsoon Alley Blitz',
  'Neon Bazaar Sprint',
  'Warden Courtyard Boss',
  'Moonlit Flyover Chase',
  'Disco Boulevard Dash',
  'Thunder Overpass Run',
  'Voltage Skybridge',
  'Emperor Skywalk Finale',
];

export function getRunnerLevelConfig(stageId: number): LevelConfig {
  const safeId = Math.max(1, Math.floor(stageId));
  const title = RUNNER_BIOMES[safeId - 1] ?? `3D Hyper Run ${safeId}`;
  const isBoss = safeId % 5 === 0;
  const isSpike = !isBoss && safeId % 3 === 0;
  const targetKills = 10 + safeId * 3;
  return {
    id: safeId,
    name: `Run ${safeId}: ${title}`,
    subtitle: isBoss
      ? '3D CHASE WAVE! Heavy tanks & swarms pursuing your hero!'
      : 'Steer left/right & swing your Electric Bat at pursuing mosquitoes!',
    twistLabel: isBoss
      ? '👑 Boss Chase · Charge 100% Shockwave!'
      : '🏏⚡ Drag/Arrows to Steer · Tap/Space to Bat!',
    playStyle: 'runner3d',
    mechanic: 'classic',
    role: isBoss ? 'boss' : isSpike ? 'spike' : safeId === 1 ? 'onboarding' : 'relief',
    targetKills,
    bulletBudget: Math.round(targetKills * 1.8),
    spawnIntervalMs: Math.max(540, 1180 - (safeId - 1) * 65),
    maxConcurrent: Math.min(9, 4 + Math.floor(safeId / 2)),
    speedMultiplier: Math.min(1.75, 0.96 + (safeId - 1) * 0.075),
    dodgeChance: 0,
    weights: { normal: 46, ninja: 0, tank: Math.min(35, 10 + safeId * 2), singer: 24 },
    singerSongs: [(safeId - 1) % 4, safeId % 4],
    isBossLevel: isBoss,
    maxHearts: isBoss ? 5 : 4,
    powerUpChance: 0.28,
  };
}
