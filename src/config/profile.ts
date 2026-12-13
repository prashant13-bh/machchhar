export type GameId = 'sleeper' | 'runner' | 'hunt';

export type RunnerCharacterId =
  | 'grandpa'
  | 'kid'
  | 'young'
  | 'lady'
  | 'cyber'
  | 'disco'
  | 'ninja'
  | 'hero';

export interface RunnerCharacterDef {
  id: RunnerCharacterId;
  name: string;
  knName: string;
  hiName: string;
  icon: string;
  ageGroup: string;
  cost: number;
  tagline: string;
  teaser: string;
  outfitColor: number;
  accentColor: number;
  skinColor: number;
  hairColor: number;
  batColor: number;
  style: RunnerCharacterId;
}

export const RUNNER_CHARACTERS: RunnerCharacterDef[] = [
  {
    id: 'grandpa',
    name: 'Ajja / Grandpa',
    knName: 'ಅಜ್ಜ · Grandpa',
    hiName: 'दादा जी · Grandpa',
    icon: '👴',
    ageGroup: 'Senior Legend',
    cost: 0,
    tagline: 'Wise sleeping grandpa with turbo electric bat!',
    teaser: 'Classic glasses & mustache hero',
    outfitColor: 0x3b82f6,
    accentColor: 0x1d4ed8,
    skinColor: 0xf5c29b,
    hairColor: 0xe2e8f0,
    batColor: 0x38bdf8,
    style: 'grandpa',
  },
  {
    id: 'kid',
    name: 'Chotu / Gamer Kid',
    knName: 'ಚೋಟು · Kid',
    hiName: 'छोटू · Kid',
    icon: '🧒',
    ageGroup: 'Kids & Fun',
    cost: 0,
    tagline: 'Backwards cap sprinter swinging a Lightning Bat!',
    teaser: 'Fast hoodie kid with neon zap',
    outfitColor: 0xf97316,
    accentColor: 0x1e293b,
    skinColor: 0xf3c196,
    hairColor: 0x1f2937,
    batColor: 0xfacc15,
    style: 'kid',
  },
  {
    id: 'young',
    name: 'Raju / Young Hero',
    knName: 'ರಾಜು · Young',
    hiName: 'राजू · Young',
    icon: '🧑',
    ageGroup: 'Youth',
    cost: 0,
    tagline: 'Energetic college sprinter with emerald bat arcs!',
    teaser: 'Street cap & emerald electric racket',
    outfitColor: 0x10b981,
    accentColor: 0x0f172a,
    skinColor: 0xedb98a,
    hairColor: 0x1e293b,
    batColor: 0x34d399,
    style: 'young',
  },
  {
    id: 'lady',
    name: 'Meena / Lady',
    knName: 'ಮೀನಾ · Lady',
    hiName: 'मीना · Lady',
    icon: '👩',
    ageGroup: 'Family Hero',
    cost: 0,
    tagline: 'Quick kurti runner with blazing pink zap waves!',
    teaser: 'Festive kurti sash & pink shockwaves',
    outfitColor: 0xe11d48,
    accentColor: 0xfbbf24,
    skinColor: 0xf2bf97,
    hairColor: 0x18181b,
    batColor: 0xf472b6,
    style: 'lady',
  },
  {
    id: 'cyber',
    name: 'Cyber Bhai',
    knName: 'ಸೈಬರ್ ಭಾಯ್',
    hiName: 'साइबर भाई',
    icon: '🤖',
    ageGroup: 'Sci-Fi Mystery',
    cost: 60,
    tagline: 'Glowing neon visor & plasma arc electric bat!',
    teaser: 'Locked Sci-Fi Striker · Neon Visor',
    outfitColor: 0x0ea5e9,
    accentColor: 0x0f172a,
    skinColor: 0xd9e6f2,
    hairColor: 0x0284c7,
    batColor: 0x22d3ee,
    style: 'cyber',
  },
  {
    id: 'disco',
    name: 'Disco Chacha',
    knName: 'ಡಿಸ್ಕೋ ಬಾಸ್',
    hiName: 'डिस्को चाचा',
    icon: '🕺',
    ageGroup: 'Retro Cool',
    cost: 100,
    tagline: 'Gold jacket & retro shades — party zap shockwaves!',
    teaser: 'Locked Retro Icon · Gold Afro Vibes',
    outfitColor: 0xf59e0b,
    accentColor: 0x7c3aed,
    skinColor: 0xe5ae83,
    hairColor: 0x0f172a,
    batColor: 0xfacc15,
    style: 'disco',
  },
  {
    id: 'ninja',
    name: 'Shadow Ninja',
    knName: 'ಶ್ಯಾಡೋ ನಿಂಜಾ',
    hiName: 'शैडो निंजा',
    icon: '🥷',
    ageGroup: 'Action Master',
    cost: 140,
    tagline: 'Stealth shinobi headband & razor plasma racket!',
    teaser: 'Locked Stealth Warrior · Emerald Sparks',
    outfitColor: 0x1e293b,
    accentColor: 0xdc2626,
    skinColor: 0xedb98a,
    hairColor: 0x090d16,
    batColor: 0x4ade80,
    style: 'ninja',
  },
  {
    id: 'hero',
    name: 'Super Rani',
    knName: 'ಸೂಪರ್ ರಾಣಿ',
    hiName: 'सुपर रानी',
    icon: '🦸‍♀️',
    ageGroup: 'Grand Champion',
    cost: 180,
    tagline: 'Flying cape & cyber tiara — royal lightning swings!',
    teaser: 'Locked Mythic Champion · Flying Cape',
    outfitColor: 0x8b5cf6,
    accentColor: 0xef4444,
    skinColor: 0xf5c29b,
    hairColor: 0x1e1b4b,
    batColor: 0xa78bfa,
    style: 'hero',
  },
];

export function getRunnerCharacter(id: string | undefined): RunnerCharacterDef {
  return RUNNER_CHARACTERS.find((c) => c.id === id) ?? RUNNER_CHARACTERS[0];
}

export type BlasterSkinId = 'classic' | 'chappal' | 'racket' | 'diya' | 'belan';

export interface BlasterSkinDef {
  id: BlasterSkinId;
  name: string;
  icon: string;
  cost: number;
  tracerColor: string;
  impactLabels: string[];
  desc: string;
}

export const BLASTER_SKINS: BlasterSkinDef[] = [
  {
    id: 'classic',
    name: 'Classic Blaster',
    icon: '🔫',
    cost: 0,
    tracerColor: '#fde047',
    impactLabels: ['BANG!', 'HEADSHOT!', 'DHISHOOM!', 'BOOM!'],
    desc: 'Trusty midnight bedside pistol.',
  },
  {
    id: 'chappal',
    name: 'Chappal Launcher',
    icon: '🩴',
    cost: 60,
    tracerColor: '#fb7185',
    impactLabels: ['PHAT!', 'CHAPPAL!', 'SLAP!', 'BHAAG!'],
    desc: 'Fires flying rubber chappals with comedy slaps.',
  },
  {
    id: 'racket',
    name: 'Electric Racket',
    icon: '⚡',
    cost: 120,
    tracerColor: '#38bdf8',
    impactLabels: ['ZAP-ZAP!', 'CRACKLE!', 'SPARK!', 'FRIED!'],
    desc: 'High-voltage cyan arcs with sizzling hits.',
  },
  {
    id: 'diya',
    name: 'Agarbatti Coil',
    icon: '🔥',
    cost: 200,
    tracerColor: '#c084fc',
    impactLabels: ['KHAAS-KHAAS!', 'SMOKE!', 'DIZZY!', 'BHASM!'],
    desc: 'Emits purple agarbatti smoke rings that stun nearby swarms.',
  },
  {
    id: 'belan',
    name: 'Belan Boomerang',
    icon: '🥖',
    cost: 160,
    tracerColor: '#f59e0b',
    impactLabels: ['BELAN!', 'BONK!', 'PIERCE!', 'CHUTNEY!'],
    desc: 'Heavy spinning rolling pin that pierces 2 bugs in one shot.',
  },
];

export interface MohallaCityDef {
  name: string;
  basePoints: number;
}

export const MOHALLA_CITIES: MohallaCityDef[] = [
  { name: 'Bengaluru', basePoints: 48200 },
  { name: 'Mumbai', basePoints: 46800 },
  { name: 'Delhi', basePoints: 45400 },
  { name: 'Hyderabad', basePoints: 41900 },
  { name: 'Pune', basePoints: 39600 },
  { name: 'Chennai', basePoints: 37400 },
  { name: 'Mysuru', basePoints: 35800 },
  { name: 'Lucknow', basePoints: 34200 },
  { name: 'Patna', basePoints: 33500 },
  { name: 'Jaipur', basePoints: 31900 },
  { name: 'Kolkata', basePoints: 30800 },
  { name: 'Ahmedabad', basePoints: 29500 },
  { name: 'Global', basePoints: 26400 },
];

export interface PlayerTitleDef {
  id: string;
  label: string;
  requirementText: string;
  isUnlocked: (stats: {
    totalSwatted: number;
    singersSilenced: number;
    clutchSaves: number;
    bossesDefeated: number;
    stars: number;
  }) => boolean;
}

export const PLAYER_TITLES: PlayerTitleDef[] = [
  {
    id: 'rookie',
    label: 'Sleepy Rookie',
    requirementText: 'Starter title',
    isUnlocked: () => true,
  },
  {
    id: 'chappal_sniper',
    label: 'Chappal Sniper',
    requirementText: 'Blast 25 mosquitoes',
    isUnlocked: (s) => s.totalSwatted >= 25,
  },
  {
    id: 'dj_silencer',
    label: 'DJ Silencer',
    requirementText: 'Silence 5 DJ Singers',
    isUnlocked: (s) => s.singersSilenced >= 5,
  },
  {
    id: 'clutch_master',
    label: 'Clutch Uncle',
    requirementText: 'Score 3 Clutch Saves',
    isUnlocked: (s) => s.clutchSaves >= 3,
  },
  {
    id: 'king_slayer',
    label: 'King Slayer',
    requirementText: 'Defeat a Boss Mosquito',
    isUnlocked: (s) => s.bossesDefeated >= 1,
  },
  {
    id: 'raat_don',
    label: 'Raat ka Don',
    requirementText: 'Earn 20 Campaign Stars',
    isUnlocked: (s) => s.stars >= 20,
  },
];

export const AVATAR_ICONS = ['🧔🏻', '😎', '🩴', '🎯', '👑', '🦉'] as const;

export function getBlasterSkin(id: BlasterSkinId): BlasterSkinDef {
  return BLASTER_SKINS.find((s) => s.id === id) ?? BLASTER_SKINS[0];
}
