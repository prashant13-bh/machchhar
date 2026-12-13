import type { MemeClipKey } from '../services/AudioEngine';

export type GameLang = 'kn' | 'hi';

export interface LocalizedStrings {
  langButtonLabel: string;
  brandTitle: string;
  brandTagline: string;
  gameSleeperTab: string;
  gameRunnerTab: string;
  gameHuntTab: string;
  playNightPrefix: string;
  playRunnerPrefix: string;
  playHuntPrefix: string;
  play3dChaseBtn: string;
  chooseRunnerHero: string;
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
    gameSleeperTab: '😴 Sleep Watch',
    gameRunnerTab: '🔫 3D Run & Shoot',
    gameHuntTab: '🏠 3D Home & City',
    playNightPrefix: '▶ PLAY NIGHT',
    playRunnerPrefix: '▶ START 3D RUN',
    playHuntPrefix: '▶ START 3D HUNT',
    play3dChaseBtn: '⚡ 3D BAT CHASE',
    chooseRunnerHero: 'CHOOSE YOUR 3D HERO',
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
    gameSleeperTab: '😴 ಅಜ್ಜನ ನಿದ್ದೆ',
    gameRunnerTab: '🔫 3D ಓಟ & ಶೂಟ್',
    gameHuntTab: '🏠 3D ಮನೆ & ಸಿಟಿ',
    playNightPrefix: '▶ ಆಟ ಶುರು · NIGHT',
    playRunnerPrefix: '▶ 3D ಓಟ ಶುರು · RUN',
    playHuntPrefix: '▶ 3D ಹಂಟ್ ಶುರು · HUNT',
    play3dChaseBtn: '⚡ 3D ಬ್ಯಾಟ್ ಚೇಸ್!',
    chooseRunnerHero: 'ಹೀರೋ ಆಯ್ಕೆ · PICK HERO',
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
      2: 'Night 2: ಕತ್ತಲೆ ಕೋಣೆ ಟಾರ್ಚ್',
      3: 'Night 3: ಡಿಜೆ ಸೊಳ್ಳೆ ಕಛೇರಿ',
      4: 'Night 4: ಮಳೆಗಾಲ ಫ್ಯಾನ್ ಗಾಳಿ',
      5: 'Night 5: ಸೊಳ್ಳೆ ರಾಜ & ಗಾರ್ಡ್ಸ್',
      6: 'Night 6: ಹಲ್ಲಿ ಗೆಳತಿ ಸಹಾಯ',
      7: 'Night 7: ಕಾಯಿನ್ ಸ್ಪ್ಲಿಟ್ಟರ್ಸ್',
      8: 'Night 8: ಅಲಾರಾಂ ಸ್ನೂಜ್ ಫ್ರೀಜ್',
      9: 'Night 9: ಡಿಸ್ಕೋ ಸ್ವಾರ್ಮ್ ಫೀವರ್',
      10: 'Night 10: ಮಹಾರಾಜ ಡ್ರಾಕುಲಾ',
    },
    nightTwists: {
      1: '🎯 ನಿಖರ ಗುರಿ · ಸೈಡ್ ಹೊಡೆತ ಮಿಸ್!',
      2: '🔦 ಕತ್ತಲೆ ಮೋಡ್ · ಲ್ಯಾಂಪ್ ಆನ್ ಮಾಡಿ!',
      3: '🎵 ಡಿಜೆ ಸೊಳ್ಳೆ ಹೊಡೆದ್ರೆ +300 ಮೈಕ್ ಡ್ರಾಪ್!',
      4: '🌀 ಗಾಳಿಯ ದಿಕ್ಕು ಬದಲಾಗುತ್ತೆ · ಫ್ಯಾನ್ ಹೊಡಿ!',
      5: '👑 ರಾಜನ ಶೀಲ್ಡ್ ಮುರಿಯಲು ಗಾರ್ಡ್ಸ್ ಹೊಡಿ!',
      6: '🦎 ಗೋಡೆ ಹಲ್ಲಿ ಸೊಳ್ಳೆ ತಿಂತಾಳೆ!',
      7: '🦠 ಕಾಯಿನ್ ಸ್ಪ್ಲಿಟ್ಟರ್ & ಆರ್ಮರ್ಡ್ ಟ್ಯಾಂಕ್!',
      8: '⏰ ಅಲಾರಾಂ ಹೊಡೆದು 2.4 ಸೆಕೆಂಡ್ ಫ್ರೀಜ್ ಮಾಡು!',
      9: '🪩 ಡಿಸ್ಕೋ ಬೀಟ್ · ವೇಗದ ಸೊಳ್ಳೆಗಳ ದಾಳಿ!',
      10: '👑 3 ಹಂತದ ಮಹಾರಾಜ ಬಾಸ್ ಯುದ್ಧ!',
    },
  },
};

export function getStrings(lang: GameLang): LocalizedStrings {
  return STRINGS[lang] ?? STRINGS.kn;
}
