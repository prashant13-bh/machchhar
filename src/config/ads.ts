export interface AdUnitSet {
  banner: string;
  bannerSecondary?: string;
  bannerFallback?: string;
  interstitial: string;
  nativeAdvanced?: string;
  rewarded: string;
}

export const AD_CONFIG = {
  /**
   * Live production AdMob IDs are active. Builds made with VITE_TEST_ADS=1 (phone test APKs)
   * use Google's test ads instead, so testing never taps your own live ads.
   */
  useTestAds: import.meta.env?.VITE_TEST_ADS === '1',

  /** Google's official AdMob test IDs */
  androidTestIds: {
    banner: 'ca-app-pub-3940256099942544/6300978111',
    bannerSecondary: 'ca-app-pub-3940256099942544/6300978111',
    bannerFallback: 'ca-app-pub-3940256099942544/6300978111',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    nativeAdvanced: 'ca-app-pub-3940256099942544/2247696110',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
  } satisfies AdUnitSet,

  /** Live AdMob Unit IDs from admob.google.com (App ID: ca-app-pub-4294909088049855~5765433077) */
  androidProdIds: {
    banner: 'ca-app-pub-4294909088049855/8799827935', // Primary Adaptive Banner (Hub / Lobbies)
    bannerSecondary: 'ca-app-pub-4294909088049855/1181284258', // Unit "Gulla" (Pause / Results Banner)
    bannerFallback: 'ca-app-pub-4294909088049855/7667641872', // Approved Banner [1] automatic fill fallback
    interstitial: 'ca-app-pub-4294909088049855/8868202580', // Unit "Gilli" (Interstitial)
    nativeAdvanced: 'ca-app-pub-4294909088049855/7962315022', // Unit "Billi" (Native advanced)
    rewarded: 'ca-app-pub-4294909088049855/5282627435', // Unit "Munna" (Rewarded: double coins, revive, energy refill, free booster)
  } satisfies AdUnitSet,

  /** Minimum milliseconds between full-screen ads (frequent ads drive 1-star "too many ads" reviews). */
  interstitialCooldownMs: 90_000,

  /** At most one full-screen ad per this many eligible moments (start / next / game over). */
  interstitialLevelInterval: 2,

  /** New players see no full-screen ads until they have cleared this many nights/stages. */
  interstitialMinClearedNight: 4,

  /** Web AdSense / H5 Games Ads configuration */
  web: {
    enabled: true,
    adsenseClientId: 'ca-pub-4294909088049855',
    bannerSlotId: '', // Optional manual Web AdSense display slot ID; Auto Ads runs via index.html script
    simulateRewardedInDemo: true,
  },
} as const;

export function getActiveAndroidAdIds(): AdUnitSet {
  return AD_CONFIG.useTestAds ? AD_CONFIG.androidTestIds : AD_CONFIG.androidProdIds;
}

/** Gentle ad pacing (see docs/GROWTH_STRATEGY.md move 7). Pure so it can be unit-tested. */
export function shouldShowInterstitial(p: {
  clearedNights: number;
  triggersSinceLast: number;
  msSinceLast: number;
}): boolean {
  return (
    p.clearedNights >= AD_CONFIG.interstitialMinClearedNight &&
    p.triggersSinceLast >= AD_CONFIG.interstitialLevelInterval &&
    p.msSinceLast >= AD_CONFIG.interstitialCooldownMs
  );
}
