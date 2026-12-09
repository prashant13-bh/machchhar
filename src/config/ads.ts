export interface AdUnitSet {
  banner: string;
  bannerSecondary?: string;
  interstitial: string;
  nativeAdvanced?: string;
  rewarded: string;
}

export const AD_CONFIG = {
  /**
   * Live production AdMob IDs active (`useTestAds: false`).
   * Toggle to `true` during local emulator/device debugging with Google test ads.
   */
  useTestAds: false,

  /** Google's official AdMob test IDs */
  androidTestIds: {
    banner: 'ca-app-pub-3940256099942544/6300978111',
    bannerSecondary: 'ca-app-pub-3940256099942544/6300978111',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    nativeAdvanced: 'ca-app-pub-3940256099942544/2247696110',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
  } satisfies AdUnitSet,

  /** Live AdMob Unit IDs from admob.google.com (App ID: ca-app-pub-4294909088049855~5765433077) */
  androidProdIds: {
    banner: 'ca-app-pub-4294909088049855/8799827935', // Latest AdMob Banner Unit (also available: 7667641872)
    bannerSecondary: 'ca-app-pub-4294909088049855/1181284258', // Unit "Gulla" (Banner - Pause / Results)
    interstitial: 'ca-app-pub-4294909088049855/8868202580', // Unit "Gilli" (Interstitial)
    nativeAdvanced: 'ca-app-pub-4294909088049855/7962315022', // Unit "Billi" (Native advanced)
    rewarded: '', // Create a Rewarded Ad unit in AdMob & paste ID here to enable rewarded video ads
  } satisfies AdUnitSet,

  /** Minimum milliseconds between interstitial ads so players are never spammed */
  interstitialCooldownMs: 35_000,

  /** Show interstitial whenever user taps Next Night / Start Night button or loses */
  interstitialLevelInterval: 1,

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
