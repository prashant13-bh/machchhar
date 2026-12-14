import { Capacitor } from '@capacitor/core';

export type HapticKind = 'shot' | 'hit' | 'hurt' | 'clear' | 'ui';

interface MachchharAndroidInterface {
  triggerHaptic?: (kind: string) => void;
  openNativeGuide?: () => void;
  openNativeSettings?: () => void;
  shareScore?: (score: number, kills: number) => void;
  setOrientationMode?: (mode: string) => void;
  exitApp?: () => void;
  isHapticsEnabled?: () => boolean;
}

declare global {
  interface Window {
    MachchharAndroid?: MachchharAndroidInterface;
  }
}

class NativeBridgeService {
  readonly isNative = Capacitor.isNativePlatform();
  private orientationMode: 'portrait' | 'landscape' = 'landscape';

  getOrientationMode(): 'portrait' | 'landscape' {
    return this.orientationMode;
  }

  setOrientationMode(mode: 'portrait' | 'landscape'): void {
    if (this.orientationMode === mode) return;
    this.orientationMode = mode;
    try {
      window.MachchharAndroid?.setOrientationMode?.(mode);
    } catch {
      // Ignore bridge errors on web
    }
  }

  hasAndroidBridge(): boolean {
    return typeof window !== 'undefined' && Boolean(window.MachchharAndroid);
  }

  haptic(kind: HapticKind): void {
    const bridge = window.MachchharAndroid;
    if (bridge?.triggerHaptic) {
      try {
        bridge.triggerHaptic(kind);
      } catch {
        // Ignore bridge invocation errors
      }
      return;
    }

    if (this.isNative && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const durations: Record<HapticKind, number> = {
        ui: 10,
        shot: 14,
        hit: 22,
        hurt: 45,
        clear: 35,
      };
      navigator.vibrate(durations[kind]);
    }
  }

  openNativeGuide(): boolean {
    const bridge = window.MachchharAndroid;
    if (bridge?.openNativeGuide) {
      bridge.openNativeGuide();
      return true;
    }
    return false;
  }

  openNativeSettings(): boolean {
    const bridge = window.MachchharAndroid;
    if (bridge?.openNativeSettings) {
      bridge.openNativeSettings();
      return true;
    }
    return false;
  }

  shareScore(score: number, kills: number, challengeUrl?: string): boolean {
    const shareTarget = challengeUrl || window.location.origin;
    const bridge = window.MachchharAndroid;
    if (bridge?.shareScore && !challengeUrl) {
      bridge.shareScore(score, kills);
      return true;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      void navigator.share({
        title: 'Machchhar: Raat ka Daaku',
        text: `I blasted ${kills} mosquitoes and scored ${score.toLocaleString()} in Machchhar: Raat ka Daaku! Can you beat my score for +100 Coins?`,
        url: shareTarget,
      });
      return true;
    }
    return false;
  }

  async shareStatusCard(blob: Blob | null, text: string, url: string): Promise<'shared' | 'downloaded' | 'fallback'> {
    if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const file = new File([blob], 'machchhar-rank-card.png', { type: 'image/png' });
        const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
        if (!nav.canShare || nav.canShare({ files: [file] })) {
          await navigator.share({ title: 'Machchhar: Raat ka Daaku', text, url, files: [file] });
          return 'shared';
        }
      } catch {
        // Fall through to link share or download
      }
    }
    if (blob && typeof document !== 'undefined') {
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = 'machchhar-9x16-status-card.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
      return 'downloaded';
    }
    return 'fallback';
  }

  exitApp(): void {
    window.MachchharAndroid?.exitApp?.();
  }
}

export const nativeBridge = new NativeBridgeService();
