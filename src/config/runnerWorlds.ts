/**
 * Runner settings ("biomes"). Each run level names one; the Runner engine uses it to pick
 * light colours, sky, weather, set dressing, roadside props and which obstacles appear.
 */
import type { KitAssetName } from '../engine/AssetKit';

export type RunnerBiomeId = 'gully' | 'monsoon' | 'bazaar' | 'bloodmoon';

export interface RunnerWorldPreset {
  biome: RunnerBiomeId;
  label: string;
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  keyHex: number;
  keyIntensity: number;
  rimHex: number;
  rimIntensity: number;
  moonHex?: number;
  moonSize?: number;
  moonHeight?: number;
  weather: 'none' | 'rain' | 'embers';
  wetRoad: boolean;
  neonSigns: boolean;
  overheadArches: boolean;
  railHex: number;
  /** Which building facade texture to use (index into the runner texture set). */
  facade: 0 | 1 | 2 | 3;
  skylineScale: number;
  roadside: KitAssetName[];
  obstacles: Array<'cow' | 'auto_rickshaw' | 'barricade' | 'open_manhole'>;
}

const GULLY: Omit<RunnerWorldPreset, 'label'> = {
  biome: 'gully',
  skyHex: 0x1a1428, fogHex: 0x2a1c2c, fogDensity: 0.016,
  hemiSkyHex: 0xffc89a, hemiGroundHex: 0x241a20, hemiIntensity: 1.2,
  keyHex: 0xffd08a, keyIntensity: 1.9, rimHex: 0xff8a3d, rimIntensity: 0.6,
  moonHex: 0xf6e7c8, moonSize: 6, moonHeight: 0.35,
  weather: 'none', wetRoad: false, neonSigns: false, overheadArches: false,
  railHex: 0xffa94d, facade: 0, skylineScale: 1.0,
  roadside: ['chai_tapri', 'charpai', 'tulsi_planter', 'desert_cooler'],
  obstacles: ['cow', 'barricade', 'open_manhole', 'cow'],
};

const MONSOON: Omit<RunnerWorldPreset, 'label'> = {
  biome: 'monsoon',
  skyHex: 0x16242a, fogHex: 0x223238, fogDensity: 0.024,
  hemiSkyHex: 0x9fc3cc, hemiGroundHex: 0x10181b, hemiIntensity: 1.0,
  keyHex: 0xcfe3ea, keyIntensity: 1.1, rimHex: 0x22d3ee, rimIntensity: 0.9,
  weather: 'rain', wetRoad: true, neonSigns: false, overheadArches: false,
  railHex: 0x22d3ee, facade: 1, skylineScale: 1.15,
  roadside: ['auto_rickshaw', 'water_tank', 'desert_cooler'],
  obstacles: ['open_manhole', 'barricade', 'auto_rickshaw', 'open_manhole'],
};

const BAZAAR: Omit<RunnerWorldPreset, 'label'> = {
  biome: 'bazaar',
  skyHex: 0x150a2a, fogHex: 0x22113a, fogDensity: 0.016,
  hemiSkyHex: 0xd9a8ff, hemiGroundHex: 0x1a0f28, hemiIntensity: 1.15,
  keyHex: 0xfff0d0, keyIntensity: 1.4, rimHex: 0xe879f9, rimIntensity: 1.0,
  moonHex: 0xe9dcff, moonSize: 4, moonHeight: 0.5,
  weather: 'none', wetRoad: false, neonSigns: true, overheadArches: false,
  railHex: 0xe879f9, facade: 2, skylineScale: 1.12,
  roadside: ['chai_tapri', 'auto_rickshaw', 'desert_cooler'],
  obstacles: ['cow', 'auto_rickshaw', 'barricade', 'open_manhole'],
};

const BLOODMOON: Omit<RunnerWorldPreset, 'label'> = {
  biome: 'bloodmoon',
  skyHex: 0x2a0912, fogHex: 0x3a0c18, fogDensity: 0.018,
  hemiSkyHex: 0xff8a7a, hemiGroundHex: 0x1a060c, hemiIntensity: 1.05,
  keyHex: 0xff6a4a, keyIntensity: 1.7, rimHex: 0xf43f5e, rimIntensity: 1.0,
  moonHex: 0xff3b2f, moonSize: 12, moonHeight: 0.28,
  weather: 'embers', wetRoad: false, neonSigns: true, overheadArches: true,
  railHex: 0xf43f5e, facade: 3, skylineScale: 1.38,
  roadside: ['water_tank', 'auto_rickshaw', 'charpai'],
  obstacles: ['cow', 'auto_rickshaw', 'barricade', 'open_manhole'],
};

const LEVELS: RunnerWorldPreset[] = [
  { ...GULLY, label: 'Gully market' },
  { ...GULLY, label: 'Chai corner' },
  { ...MONSOON, label: 'Monsoon alley' },
  { ...BAZAAR, label: 'Neon bazaar' },
  { ...BLOODMOON, label: 'Blood moon chase' },
  { ...MONSOON, label: 'Monsoon flyover', overheadArches: true },
  { ...BAZAAR, label: 'Bazaar after dark' },
  { ...MONSOON, label: 'Thunder flyover', overheadArches: true, fogDensity: 0.028 },
  { ...BAZAAR, label: 'Neon skybridge', overheadArches: true, skylineScale: 1.38 },
  { ...BLOODMOON, label: "The emperor's last run" },
];

export function getRunnerWorldPreset(levelId: number): RunnerWorldPreset {
  const idx = Math.max(1, Math.floor(levelId));
  return LEVELS[(idx - 1) % LEVELS.length];
}
