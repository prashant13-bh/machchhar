import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mct.machchhar',
  appName: 'Machchhar: Raat ka Daaku',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    AdMob: {
      initializeForTesting: false,
    },
  },
};

export default config;
