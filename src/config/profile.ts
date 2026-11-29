export type BlasterSkinId = 'classic' | 'chappal' | 'racket' | 'diya';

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
    name: 'Coil Cannon',
    icon: '🔥',
    cost: 200,
    tracerColor: '#fb923c',
    impactLabels: ['BHASM!', 'SWAAHA!', 'ROASTED!', 'BOOM!'],
    desc: 'Blazing mosquito-coil ember blasts.',
  },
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
