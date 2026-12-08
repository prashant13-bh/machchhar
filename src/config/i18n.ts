import type { MemeClipKey } from '../services/AudioEngine';

export type GameLang = 'kn' | 'hi';

export interface LocalizedStrings {
  langButtonLabel: string;
  brandTitle: string;
  brandTagline: string;
  playNightPrefix: string;
  play3dChaseBtn: string;
  bulletsBadgeSuffix: string;
  nightsBtn: string;
  endlessBtn: string;
  freeBoostBtn: string;
  freeBoostArmed: string;
  selectNightTitle: string;
  selectNightSub: string;
  chooseNightBadge: string;
  pausedTitle: string;
  pausedSub: string;
  resumeBtn: string;
  winBadge: string;
  winTitleSuffix: string;
  nextNightBtn: string;
  doubleCoinsBtn: string;
  loseAmmoBadge: string;
  loseAmmoTitle: string;
  loseBitesBadge: string;
  loseBitesTitle: string;
  loseBitesSub: string;
  reviveAmmoBtn: string;
  reviveBitesBtn: string;
  tryAgainBtn: string;
  geckoSnackText: string;
  geckoFriendlyFireText: string;
  geckoSpeechText: string;
  geckoTitleSuffix: string;
  bossNameKing: string;
  bossNameEmperor: string;
  missVoiceText: string;
  bainganVoiceText: string;
  hitCallouts: string[];
  memes: Record<MemeClipKey, string>;
  nightNames: Record<number, string>;
  nightTwists: Record<number, string>;
}

const STRINGS: Record<GameLang, LocalizedStrings> = {
  hi: {
    langButtonLabel: '🇮🇳 हिं',
    brandTitle: 'Machchhar',
    brandTagline: 'RAAT KA DAAKU',
    playNightPrefix: '▶ PLAY NIGHT',
    play3dChaseBtn: '⚡ 3D BAT CHASE',
    bulletsBadgeSuffix: 'PAR SHOTS',
    nightsBtn: 'NIGHTS',
    endlessBtn: 'ENDLESS',
    freeBoostBtn: 'FREE ZAP + 2X SCORE (WATCH AD)',
    freeBoostArmed: 'ZAP + 2X SCORE ARMED!',
    selectNightTitle: 'Choose Your Battle',
    selectNightSub: '👑 Boss · 🔥 Hard · Aim wisely—each Night has fixed bullets!',
    chooseNightBadge: 'SELECT NIGHT',
    pausedTitle: "Shhh... Don't Wake Him",
    pausedSub: 'Take a breather before the mosquitoes return.',
    resumeBtn: '▶ RESUME',
    winBadge: 'SWEET DREAMS',
    winTitleSuffix: 'Cleared!',
    nextNightBtn: '▶ NEXT NIGHT',
    doubleCoinsBtn: 'WATCH AD',
    loseAmmoBadge: 'EMPTY CLIP · OUT OF BULLETS',
    loseAmmoTitle: 'Out of Bullets!',
    loseBitesBadge: 'ALARM RINGING',
    loseBitesTitle: 'He Woke Up Grumpy!',
    loseBitesSub: 'Too many mosquito bites disturbed his sleep.',
    reviveAmmoBtn: '+10 BULLETS & ZAP (WATCH AD)',
    reviveBitesBtn: 'REVIVE +2 HEARTS & ZAP (WATCH AD)',
    tryAgainBtn: 'TRY AGAIN',
    geckoSnackText: '🦎 CHHIPKALI SNACK! +75',
    geckoFriendlyFireText: '🦎 FRIENDLY FIRE! -100',
    geckoSpeechText: 'Chhipkali ko kyun maara?!',
    geckoTitleSuffix: 'Protect Chhipkali!',
    bossNameKing: '👑 KING MOSQUITO!',
    bossNameEmperor: '👑 EMPEROR DRACULA!',
    missVoiceText: 'Arre baap re!',
    bainganVoiceText: 'Baingan!',
    hitCallouts: ['BANG!', 'HEADSHOT!', 'DHISHOOM!', 'BOOM!'],
    memes: {
      memeChalo: 'Chalo!',
      memeAayein: 'Aayein?!',
      memeYehKyaHai: 'Yeh kya hai?!',
      memeKyaRe: 'Kya re?!',
      memeBaingan: 'Baingan!',
      memeBaapRe: 'Baap re!',
      memeBachaLo: 'Amma! Bacha lo!',
      memeEkSecond: 'Lekin ek second...',
      memeYeLe: 'Ye le!',
    },
    nightNames: {},
    nightTwists: {},
  },
  kn: {
    langButtonLabel: 'ಕನ್ನಡ',
    brandTitle: 'ಸೊಳ್ಳೆ · Sulle',
    brandTagline: 'ರಾತ್ರಿ ಕಳ್ಳ · RAATRI KALLA',
    playNightPrefix: '▶ ಆಟ ಶುರು · NIGHT',
    play3dChaseBtn: '⚡ 3D ಬ್ಯಾಟ್ ಚೇಸ್!',
    bulletsBadgeSuffix: 'PAR SHOTS',
    nightsBtn: 'ರಾತ್ರಿಗಳು · NIGHTS',
    endlessBtn: 'ENDLESS',
    freeBoostBtn: 'FREE ZAP + 2X SCORE (WATCH AD)',
    freeBoostArmed: 'ZAP + 2X SCORE READY!',
    selectNightTitle: 'ಯಾವ ರಾತ್ರಿ? Choose Night',
    selectNightSub: '👑 ಬಾಸ್ · 🔥 ಕಷ್ಟ · ಗುಂಡು ನೋಡ್ಕೊಂಡು ಹೊಡಿ ಗುರು!',
    chooseNightBadge: 'ರಾತ್ರಿ ಆಯ್ಕೆ · SELECT NIGHT',
    pausedTitle: 'ಶ್ಶ್... ಅಂಕಲ್ ಎಬ್ಬಿಸಬೇಡ!',
    pausedSub: 'ಸೊಳ್ಳೆ ಸೈನ್ಯ ವಾಪಸ್ ಬರೋಕೆ ಮುಂಚೆ ರೆಸ್ಟ್ ತಗೋ.',
    resumeBtn: '▶ ಮುಂದುವರಿಸು · RESUME',
    winBadge: 'ಶುಭರಾತ್ರಿ · SWEET DREAMS',
    winTitleSuffix: 'ಗೆದ್ದೆ ಗುರು!',
    nextNightBtn: '▶ ಮುಂದಿನ ರಾತ್ರಿ · NEXT',
    doubleCoinsBtn: 'ಡಬಲ್ ಕಾಯಿನ್ (AD)',
    loseAmmoBadge: 'ಗುಂಡು ಖಾಲಿ · OUT OF BULLETS',
    loseAmmoTitle: 'ಗುಂಡು ಖಾಲಿ ಆಯ್ತು!',
    loseBitesBadge: 'ಅಲಾರಾಂ ಮೊಳಗ್ತು!',
    loseBitesTitle: 'ಅಂಕಲ್ ಎದ್ದುಬಿಟ್ರು!',
    loseBitesSub: 'ಸೊಳ್ಳೆ ಕಚ್ಚಿ ಅಂಕಲ್ ನಿದ್ದೆ ಹಾಳಾಯ್ತು ಗುರು.',
    reviveAmmoBtn: '+10 ಗುಂಡು & ZAP (WATCH AD)',
    reviveBitesBtn: '+2 ಹಾರ್ಟ್ಸ್ & ZAP (WATCH AD)',
    tryAgainBtn: 'ಮತ್ತೆ ಆಡು · TRY AGAIN',
    geckoSnackText: '🦎 ಹಲ್ಲಿ ಸ್ನ್ಯಾಕ್! +75',
    geckoFriendlyFireText: '🦎 ಹಲ್ಲಿಗೆ ಯಾಕೆ ಹೊಡೆದೆ?! -100',
    geckoSpeechText: 'ಅಯ್ಯೋ ಹಲ್ಲಿಗೆ ಹೊಡೆದ್ಬುಟ್ಟೆ?!',
    geckoTitleSuffix: 'ಹಲ್ಲಿ ಉಳಿಸು!',
    bossNameKing: '👑 ಸೊಳ್ಳೆ ರಾಜ! KING!',
    bossNameEmperor: '👑 ಮಹಾರಾಜ ಡ್ರಾಕುಲಾ!',
    missVoiceText: 'ಹಹಹಾ ಮಿಸ್ ಆಯ್ತು!',
    bainganVoiceText: 'ಮಿಸ್ ಆಯ್ತು ಗುರು!',
    hitCallouts: ['ಪಟಾಕ್!', 'ತಗೋ!', 'ಹೊಡಿ!', 'ಖತಂ!'],
    memes: {
      memeChalo: 'ನಾಳೆ exam ಅದಾವೆ ಎದ್ದೇಳು! 📚',
      memeAayein: 'ಎಲ್ಲಿ ಓಡಿ ಹೋಯ್ತು?! 👀',
      memeYehKyaHai: 'ಶಾಂತಿ ಪಾಸ್ ಆದಂಗಿದೆ ಬಾಸ್! 🦟',
      memeKyaRe: 'ಎದ್ದು ಓದಲೆ ಸೊಳ್ಳೆ ಬರ್ತಿದೆ! 😤',
      memeBaingan: 'ಮಿಸ್ ಆಯ್ತು ಗುರು!',
      memeBaapRe: 'ಅಯ್ಯೋ ಕಚ್ಚಿತು! 😣',
      memeBachaLo: 'ಇಷ್ಟು ಹೇಳಿದ್ರೂ ಮಕ್ಕೊಂಡಿದ್ಯಲ್ಲಾ! 😱',
      memeEkSecond: 'ನಂಗೆ ಸಂಗ ಬರದಂಗೆ ಹೆಲ್ಮೆಟ್! 🪖',
      memeYeLe: 'ತಗೋ ಪಟಾಕ್! 💥',
    },
    nightNames: {
      1: 'Night 1: ಮೊದಲ ಸೊಳ್ಳೆ · Snipe',
      2: 'Night 2: 3D ಹಾಸ್ಟೆಲ್ ಬ್ಯಾಟ್ ರನ್!',
      3: 'Night 3: ಡಿಜೆ ಸೊಳ್ಳೆ ಕಛೇರಿ',
      4: 'Night 4: 3D ಮಳೆ ಟೆರೇಸ್ ಚೇಸ್!',
      5: 'Night 5: ಸೊಳ್ಳೆ ರಾಜ & ಗಾರ್ಡ್ಸ್',
      6: 'Night 6: 3D ನಿಯಾನ್ ಬೀದಿ ಬ್ಲಿಟ್ಜ್!',
      7: 'Night 7: ಹಲ್ಲಿ & ಕಾಯಿನ್ ಸ್ಪ್ಲಿಟ್ಟರ್',
      8: 'Night 8: ಫ್ಯಾನ್ & ಅಲಾರಾಂ ಕಂಟ್ರೋಲ್',
      9: 'Night 9: 3D ಸ್ಕೈಬ್ರಿಡ್ಜ್ ರಾಂಪೇಜ್!',
      10: 'Night 10: ಮಹಾರಾಜ ಡ್ರಾಕುಲಾ',
    },
    nightTwists: {
      1: '🎯 ನಿಖರ ಗುರಿ · ಸೈಡ್ ಹೊಡೆತ ಮಿಸ್!',
      2: '🏏⚡ 3D ರನ್ & ಎಲೆಕ್ಟ್ರಿಕ್ ಬ್ಯಾಟ್! ಟ್ಯಾಪ್ ಮಾಡಿ ಹೊಡಿ!',
      3: '🎵 ಡಿಜೆ ಸೊಳ್ಳೆ ಹೊಡೆದ್ರೆ +300 ಮೈಕ್ ಡ್ರಾಪ್!',
      4: '🏏⚡ 3D ರೂಫ್ ರನ್ · ಹಿಂದೆ ಬರೋ ಸೊಳ್ಳೆ ಬ್ಯಾಟ್ ಮಾಡು!',
      5: '👑 ರಾಜನ ಶೀಲ್ಡ್ ಮುರಿಯಲು ಗಾರ್ಡ್ಸ್ ಹೊಡಿ!',
      6: '🏏⚡ 3D ಸ್ಟ್ರೀಟ್ ರನ್ · 100% ಶಾಕ್‌ವೇವ್ ಚಾರ್ಜ್!',
      7: '🦎 ಹಲ್ಲಿ ಸ್ನೇಹಿ + 🦠 ಕಾಯಿನ್ ಸ್ಪ್ಲಿಟ್ಟರ್!',
      8: '🌀 ಫ್ಯಾನ್ ಗಾಳಿ · ⏰ ಅಲಾರಾಂ ಫ್ರೀಜ್!',
      9: '🏏⚡ 3D ಮೆಗಾ ಚೇಸ್ · ಎಲೆಕ್ಟ್ರಿಕ್ ಬ್ಯಾಟ್!',
      10: '👑 3 ಹಂತದ ಮಹಾರಾಜ ಬಾಸ್ ಯುದ್ಧ!',
    },
  },
};

export function getStrings(lang: GameLang): LocalizedStrings {
  return STRINGS[lang] ?? STRINGS.kn;
}
