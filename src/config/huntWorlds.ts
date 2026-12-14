/**
 * Per-stage "world look" for the 3D Mosquito Hunt (a Godot-style resource).
 * The level layout (home or city) comes from levels.ts; this decides how that
 * place looks tonight: sky, fog, light colour, weather and special lighting.
 */
export type HuntWeather = 'clear' | 'rain' | 'storm';

export interface HuntWorldPreset {
  /** Short name shown in the lobby, e.g. "Monsoon lane". */
  label: string;
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  keyHex: number;
  keyIntensity: number;
  exposure: number;
  weather: HuntWeather;
  /** Strength of the soft sky glow that fills shadows (0 = none). */
  envIntensity: number;
  /** Moon (or low sun) colour and its size in the sky; omit for an overcast sky. */
  moonHex?: number;
  moonSize?: number;
  /** Height of the moon above the horizon, 0..1. */
  moonHeight?: number;
  /** Festival string lights across the yard or street, in these colours. */
  stringLights?: number[];
  /** Power cut: world lights dimmed, player carries a torch. */
  torch?: boolean;
}

const PRESETS: HuntWorldPreset[] = [
  {
    label: 'Dusk at the haveli',
    envIntensity: 0.42, moonHex: 0xffa45c, moonSize: 11, moonHeight: 0.06,
    skyHex: 0x4a3358, fogHex: 0x6b4560, fogDensity: 0.012,
    hemiSkyHex: 0xffb37a, hemiGroundHex: 0x2a1f35, hemiIntensity: 1.25,
    keyHex: 0xffa860, keyIntensity: 2.3, exposure: 1.15, weather: 'clear',
  },
  {
    label: 'Chai stall street',
    envIntensity: 0.3, moonHex: 0xf2eed8, moonSize: 5, moonHeight: 0.45,
    skyHex: 0x0d1830, fogHex: 0x1a2238, fogDensity: 0.01,
    hemiSkyHex: 0x8fa7d6, hemiGroundHex: 0x1b2133, hemiIntensity: 1.1,
    keyHex: 0xffcf8a, keyIntensity: 1.3, exposure: 1.15, weather: 'clear',
  },
  {
    label: 'Moonrise on the terrace',
    envIntensity: 0.34, moonHex: 0xf4f1d0, moonSize: 10, moonHeight: 0.16,
    skyHex: 0x10234a, fogHex: 0x1b3366, fogDensity: 0.012,
    hemiSkyHex: 0xa9c4ff, hemiGroundHex: 0x1a2440, hemiIntensity: 1.3,
    keyHex: 0xdbe8ff, keyIntensity: 2.0, exposure: 1.1, weather: 'clear',
  },
  {
    label: 'Monsoon lane',
    envIntensity: 0.3,
    skyHex: 0x1d2b2f, fogHex: 0x2c3c40, fogDensity: 0.022,
    hemiSkyHex: 0x9fb8bf, hemiGroundHex: 0x1c2426, hemiIntensity: 1.05,
    keyHex: 0xc8d8dc, keyIntensity: 0.9, exposure: 1.1, weather: 'rain',
  },
  {
    label: 'Blood moon over the haveli',
    envIntensity: 0.26, moonHex: 0xff3b2f, moonSize: 12, moonHeight: 0.3,
    skyHex: 0x2a0c14, fogHex: 0x4a1420, fogDensity: 0.014,
    hemiSkyHex: 0xff8a7a, hemiGroundHex: 0x200810, hemiIntensity: 1.05,
    keyHex: 0xff5a4a, keyIntensity: 1.9, exposure: 1.12, weather: 'clear',
  },
  {
    label: 'Wedding baraat lane',
    envIntensity: 0.28, moonHex: 0xf2eed8, moonSize: 4, moonHeight: 0.55,
    skyHex: 0x1a1030, fogHex: 0x2a1a40, fogDensity: 0.01,
    hemiSkyHex: 0xe8b4ff, hemiGroundHex: 0x20142c, hemiIntensity: 1.1,
    keyHex: 0xffd27a, keyIntensity: 1.2, exposure: 1.15, weather: 'clear',
    stringLights: [0xff4fa3, 0xffd23f, 0x4fd1ff, 0x7dff7a],
  },
  {
    label: 'Power cut',
    envIntensity: 0.03, moonHex: 0x9aa6c4, moonSize: 3, moonHeight: 0.6,
    skyHex: 0x05070d, fogHex: 0x05070d, fogDensity: 0.03,
    hemiSkyHex: 0x4a5a7a, hemiGroundHex: 0x05070d, hemiIntensity: 0.3,
    keyHex: 0x8899bb, keyIntensity: 0.2, exposure: 1.2, weather: 'clear',
    torch: true,
  },
  {
    label: 'Diwali bazaar',
    envIntensity: 0.28,
    skyHex: 0x140c22, fogHex: 0x2a1630, fogDensity: 0.01,
    hemiSkyHex: 0xffc58a, hemiGroundHex: 0x1a1020, hemiIntensity: 1.15,
    keyHex: 0xffb347, keyIntensity: 1.3, exposure: 1.15, weather: 'clear',
    stringLights: [0xffb020, 0xff7a1a, 0xffe08a],
  },
  {
    label: 'Storm on the rooftop',
    envIntensity: 0.22,
    skyHex: 0x141c26, fogHex: 0x1f2a36, fogDensity: 0.02,
    hemiSkyHex: 0x9fb0c4, hemiGroundHex: 0x141a22, hemiIntensity: 0.95,
    keyHex: 0xc0d0e0, keyIntensity: 1.0, exposure: 1.12, weather: 'storm',
  },
  {
    label: "The emperor's night",
    envIntensity: 0.25, moonHex: 0xc9b8ff, moonSize: 8, moonHeight: 0.4,
    skyHex: 0x0f0a24, fogHex: 0x241446, fogDensity: 0.012,
    hemiSkyHex: 0xb49bff, hemiGroundHex: 0x120a20, hemiIntensity: 1.1,
    keyHex: 0x9be7ff, keyIntensity: 1.4, exposure: 1.15, weather: 'storm',
    stringLights: [0x9b7bff, 0x4fd1ff],
  },
];

export function getHuntWorldPreset(stageId: number): HuntWorldPreset {
  const idx = Math.max(1, Math.min(PRESETS.length, Math.floor(stageId))) - 1;
  return PRESETS[idx];
}

export const HUNT_WORLD_PRESET_COUNT = PRESETS.length;
