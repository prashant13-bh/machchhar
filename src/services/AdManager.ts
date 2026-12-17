import { Capacitor } from '@capacitor/core';
import {
  AdMob,
  AdmobConsentStatus,
  BannerAdPluginEvents,
  BannerAdPosition,
  BannerAdSize,
  InterstitialAdPluginEvents,
  MaxAdContentRating,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';
import { AD_CONFIG, getActiveAndroidAdIds, shouldShowInterstitial } from '../config/ads';
import { storage } from './Storage';
import { audioEngine } from './AudioEngine';
import { nativeBridge } from './NativeBridge';
import { telemetry } from './Telemetry';

/**
 * Unified AdManager supporting Native Android (AdMob) & Web.
 * Protects Day-1 retention on Night 1 while maximizing live fill with Adaptive Banners,
 * dual-unit fallback, UMP consent, and policy-safe interstitial pacing.
 */
class AdManager {
  private initialized = false;
  private bannerVisible = false;
  private activeBannerSlot: 'primary' | 'secondary' | null = null;
  private bannerOrientation: 'portrait' | 'landscape' = 'portrait';
  private bannerFallbackUsed = false;
  private lastInterstitialAt = 0;
  /** Eligible ad moments since the last full-screen ad (for every-2nd pacing). */
  private triggersSinceLast = 0;
  private interstitialPrepared = false;
  private preloadPromise: Promise<void> | null = null;
  private preloadRetryTimer: ReturnType<typeof setTimeout> | null = null;
  /** True while a rewarded ad is loading or showing: a second request is refused so a reward can't be paid twice. */
  private rewardedInFlight = false;
  private readonly isNative = Capacitor.isNativePlatform();

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    if (this.isNative) {
      try {
        try {
          const consent = await AdMob.requestConsentInfo();
          if (consent.status === AdmobConsentStatus.REQUIRED && consent.isConsentFormAvailable) {
            await AdMob.showConsentForm();
          }
        } catch {
          // Non-blocking fallback when offline or outside EEA
        }

        await AdMob.initialize({
          initializeForTesting: AD_CONFIG.useTestAds,
          maxAdContentRating: MaxAdContentRating.ParentalGuidance,
        });
        void AdMob.setApplicationMuted({ muted: audioEngine.isMuted() }).catch(() => {});

        void AdMob.addListener(BannerAdPluginEvents.SizeChanged, (info: { width?: number; height?: number }) => {
          const h = typeof info?.height === 'number' && info.height > 0 ? info.height : 60;
          this.setBannerOffset(this.bannerVisible ? h : 0);
        });
        void AdMob.addListener(BannerAdPluginEvents.Loaded, () => {
          this.bannerFallbackUsed = false;
          telemetry.log('ad_shown', { type: 'banner', slot: this.activeBannerSlot ?? 'primary' });
        });
        void AdMob.addListener(BannerAdPluginEvents.FailedToLoad, () => {
          if (this.bannerVisible && !this.bannerFallbackUsed && this.activeBannerSlot) {
            const ids = getActiveAndroidAdIds();
            if (ids.bannerFallback) {
              this.bannerFallbackUsed = true;
              void this.mountBannerAdUnit(ids.bannerFallback, true);
              return;
            }
          }
          this.bannerVisible = false;
          this.activeBannerSlot = null;
          this.setBannerOffset(0);
        });
        void AdMob.addListener(InterstitialAdPluginEvents.Loaded, () => {
          this.interstitialPrepared = true;
        });
        void this.preloadInterstitial();
      } catch (err) {
        console.warn('[AdManager] Native AdMob init skipped:', err);
      }
    }
  }

  syncAudioMute(muted: boolean): void {
    if (!this.isNative || !this.initialized) return;
    void AdMob.setApplicationMuted({ muted }).catch(() => {});
  }

  async preloadInterstitial(): Promise<void> {
    if (!this.isNative || this.interstitialPrepared) return;
    if (this.preloadPromise) return this.preloadPromise;

    const ids = getActiveAndroidAdIds();
    if (!ids.interstitial) return;

    this.preloadPromise = (async () => {
      try {
        await AdMob.prepareInterstitial({
          adId: ids.interstitial,
          isTesting: AD_CONFIG.useTestAds,
        });
        this.interstitialPrepared = true;
      } catch {
        this.interstitialPrepared = false;
        if (this.preloadRetryTimer === null) {
          this.preloadRetryTimer = setTimeout(() => {
            this.preloadRetryTimer = null;
            void this.preloadInterstitial();
          }, 8000);
        }
      } finally {
        this.preloadPromise = null;
      }
    })();

    return this.preloadPromise;
  }

  private setBannerOffset(heightPx: number): void {
    if (typeof document === 'undefined') return;
    const active = heightPx > 0;
    const reserved = active ? Math.max(76, Math.round(heightPx) + 16) : 0;
    document.body?.classList.toggle('has-ad-banner', active);
    document.documentElement.style.setProperty('--ad-banner-height', `${reserved}px`);
  }

  private async mountBannerAdUnit(adId: string, replaceExisting: boolean): Promise<void> {
    if (replaceExisting) {
      await AdMob.removeBanner().catch(() => {});
    }
    await AdMob.showBanner({
      adId,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin: 0,
      isTesting: AD_CONFIG.useTestAds,
    });
  }

  refreshBannerForOrientation(): void {
    if (!this.isNative || !this.bannerVisible || !this.activeBannerSlot) return;
    const curOrient = nativeBridge.getOrientationMode();
    if (curOrient !== this.bannerOrientation) {
      void this.showBanner(this.activeBannerSlot, true);
    }
  }

  async showBanner(slotKind: 'primary' | 'secondary' = 'primary', forceRefresh = false): Promise<void> {
    const curOrient = nativeBridge.getOrientationMode();
    if (!forceRefresh && this.bannerVisible && this.activeBannerSlot === slotKind && this.bannerOrientation === curOrient) {
      return;
    }

    const switchingOrRotating =
      forceRefresh || (this.activeBannerSlot !== null && (this.activeBannerSlot !== slotKind || this.bannerOrientation !== curOrient));
    this.bannerVisible = true;
    this.activeBannerSlot = slotKind;
    this.bannerOrientation = curOrient;
    this.bannerFallbackUsed = false;

    if (this.isNative) {
      this.setBannerOffset(curOrient === 'landscape' ? 60 : 76);
      try {
        const ids = getActiveAndroidAdIds();
        const adId = slotKind === 'secondary' && ids.bannerSecondary ? ids.bannerSecondary : ids.banner;
        if (!adId) return;
        await this.mountBannerAdUnit(adId, switchingOrRotating);
      } catch (err) {
        this.bannerVisible = false;
        this.activeBannerSlot = null;
        this.setBannerOffset(0);
        console.warn('[AdManager] Native showBanner failed:', err);
      }
      return;
    }

    const slot = document.getElementById('web-banner-slot');
    if (slot && AD_CONFIG.web.enabled && AD_CONFIG.web.adsenseClientId && AD_CONFIG.web.bannerSlotId) {
      slot.classList.remove('hidden');
      this.setBannerOffset(50);
      if (!slot.dataset.rendered) {
        slot.dataset.rendered = '1';
        slot.innerHTML = `<ins class="adsbygoogle" style="display:inline-block;width:320px;height:50px" data-ad-client="${AD_CONFIG.web.adsenseClientId}" data-ad-slot="${AD_CONFIG.web.bannerSlotId}"></ins>`;
        const w = window as unknown as { adsbygoogle?: unknown[] };
        try {
          (w.adsbygoogle = w.adsbygoogle || []).push({});
        } catch {
          // Ignore AdSense initialization errors on offline/dev hosts
        }
      }
    }
  }

  async hideBanner(): Promise<void> {
    if (!this.bannerVisible) return;
    this.bannerVisible = false;
    this.setBannerOffset(0);

    if (this.isNative) {
      try {
        await AdMob.hideBanner();
      } catch {
        // Ignore if banner was not mounted
      }
      return;
    }

    const slot = document.getElementById('web-banner-slot');
    if (slot) {
      slot.classList.add('hidden');
    }
  }

  async maybeShowInterstitial(
    trigger: 'start_night' | 'next_night' | 'level_clear' | 'game_over',
    levelId = 2
  ): Promise<void> {
    // Gentle pacing: no full-screen ads for new players, then every 2nd moment, 90s apart.
    void levelId;
    const save = storage.getData();
    const clearedNights = Math.max(
      save.highestUnlockedLevel - 1,
      save.runnerUnlockedLevel - 1,
      save.huntUnlockedLevel - 1,
    );
    this.triggersSinceLast += 1;
    const now = Date.now();
    if (
      !shouldShowInterstitial({
        clearedNights,
        triggersSinceLast: this.triggersSinceLast,
        msSinceLast: this.lastInterstitialAt === 0 ? Number.POSITIVE_INFINITY : now - this.lastInterstitialAt,
      })
    ) {
      return;
    }

    if (this.isNative) {
      const ids = getActiveAndroidAdIds();
      if (!ids.interstitial) return;
      const handles: Array<{ remove: () => Promise<void> }> = [];
      let shown = false;
      try {
        if (!this.interstitialPrepared) {
          // Bound on-demand prepare wait so offline/no-fill players never freeze for 8s
          await Promise.race([
            this.preloadInterstitial(),
            new Promise<void>((resolve) => setTimeout(resolve, 2500)),
          ]);
        }
        if (!this.interstitialPrepared) {
          return;
        }
        const hadBanner = this.bannerVisible;
        if (hadBanner) {
          await AdMob.hideBanner().catch(() => {});
        }
        audioEngine.handleVisibility(true);
        await new Promise<void>(async (resolve) => {
          let settled = false;
          let timerId: ReturnType<typeof setTimeout> | null = null;
          const finish = () => {
            if (!settled) {
              settled = true;
              if (timerId !== null) clearTimeout(timerId);
              resolve();
            }
          };
          handles.push(
            await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => {
              shown = true;
              finish();
            })
          );
          handles.push(await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, finish));
          handles.push(await AdMob.addListener(InterstitialAdPluginEvents.FailedToLoad, finish));
          timerId = setTimeout(finish, 8000);
          void AdMob.showInterstitial().catch(finish);
        });
        if (shown) {
          this.lastInterstitialAt = Date.now();
          this.triggersSinceLast = 0;
          telemetry.log('ad_shown', { type: 'interstitial', trigger, levelId });
        }
      } catch (err) {
        console.warn('[AdManager] Interstitial skipped:', err);
      } finally {
        this.interstitialPrepared = false;
        audioEngine.handleVisibility(false);
        await Promise.all(handles.map((h) => h.remove().catch(() => {})));
        void this.preloadInterstitial();
      }
      return;
    }

    const w = window as unknown as { adBreak?: (opts: Record<string, unknown>) => void };
    if (typeof w.adBreak === 'function') {
      this.lastInterstitialAt = now;
      this.triggersSinceLast = 0;
      audioEngine.handleVisibility(true);
      try {
        await new Promise<void>((resolve) => {
          let settled = false;
          let timerId: ReturnType<typeof setTimeout> | null = null;
          const finish = () => {
            if (!settled) {
              settled = true;
              if (timerId !== null) clearTimeout(timerId);
              resolve();
            }
          };
          timerId = setTimeout(finish, 4000);
          w.adBreak?.({
            type: 'next',
            name: trigger,
            adBreakDone: finish,
          });
        });
      } finally {
        audioEngine.handleVisibility(false);
      }
    }
  }

  hasRewardedAd(): boolean {
    if (!this.isNative) return Boolean(AD_CONFIG.web.simulateRewardedInDemo);
    return Boolean(getActiveAndroidAdIds().rewarded);
  }

  async showRewardedAd(rewardLabel: string): Promise<boolean> {
    if (this.rewardedInFlight) return false;
    this.rewardedInFlight = true;
    try {
      return await this.playRewardedAd(rewardLabel);
    } finally {
      this.rewardedInFlight = false;
    }
  }

  private async playRewardedAd(rewardLabel: string): Promise<boolean> {
    if (this.isNative) {
      const ids = getActiveAndroidAdIds();
      if (!ids.rewarded) {
        console.warn('[AdManager] Rewarded ad skipped: no Rewarded Ad Unit ID configured yet.');
        return false;
      }
      const handles: Array<{ remove: () => Promise<void> }> = [];
      try {
        await AdMob.prepareRewardVideoAd({
          adId: ids.rewarded,
          isTesting: AD_CONFIG.useTestAds,
        });

        audioEngine.handleVisibility(true);
        return await new Promise<boolean>(async (resolve) => {
          let earned = false;
          let settled = false;
          let timerId: ReturnType<typeof setTimeout> | null = null;
          const finish = (ok: boolean) => {
            if (!settled) {
              settled = true;
              if (timerId !== null) clearTimeout(timerId);
              resolve(ok);
            }
          };

          handles.push(
            await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
              earned = true;
            })
          );
          handles.push(await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => finish(earned)));
          handles.push(await AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => finish(false)));
          handles.push(await AdMob.addListener(RewardAdPluginEvents.FailedToLoad, () => finish(false)));
          timerId = setTimeout(() => finish(earned), 45_000);
          void AdMob.showRewardVideoAd().catch(() => finish(false));
        });
      } catch (err) {
        console.warn('[AdManager] Rewarded ad failed:', err);
        return false;
      } finally {
        audioEngine.handleVisibility(false);
        await Promise.all(handles.map((h) => h.remove().catch(() => {})));
      }
    }

    const w = window as unknown as { adBreak?: (opts: Record<string, unknown>) => void };
    if (typeof w.adBreak === 'function') {
      return await new Promise<boolean>((resolve) => {
        let rewarded = false;
        w.adBreak?.({
          type: 'reward',
          name: rewardLabel,
          beforeReward: (showAdFn: () => void) => showAdFn(),
          adViewed: () => {
            rewarded = true;
          },
          adDismissed: () => resolve(false),
          adBreakDone: () => resolve(rewarded),
        });
      });
    }

    if (!AD_CONFIG.web.simulateRewardedInDemo) {
      return false;
    }

    return await this.runWebRewardedPreview(rewardLabel);
  }

  private escapeHtml(raw: string): string {
    return raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private runWebRewardedPreview(rewardLabel: string): Promise<boolean> {
    return new Promise((resolve) => {
      const modal = document.createElement('div');
      modal.className = 'ad-preview-backdrop';
      modal.innerHTML = `
        <div class="ad-preview-card">
          <div class="ad-preview-badge">REWARDED AD PREVIEW</div>
          <h3>Earning: ${this.escapeHtml(rewardLabel)}</h3>
          <p>In your live Android / H5 build, a real AdMob / AdSense video plays here.</p>
          <div class="ad-preview-timer">Reward unlocks in <strong id="ad-sec">3</strong>s...</div>
          <button id="ad-cancel-btn" class="btn-secondary">Cancel</button>
        </div>
      `;
      document.body.appendChild(modal);

      let seconds = 3;
      let done = false;
      const cleanup = (result: boolean) => {
        if (done) return;
        done = true;
        clearInterval(timer);
        modal.remove();
        resolve(result);
      };

      const secEl = modal.querySelector('#ad-sec');
      const cancelBtn = modal.querySelector('#ad-cancel-btn');
      cancelBtn?.addEventListener('click', () => cleanup(false));

      const timer = setInterval(() => {
        seconds -= 1;
        if (secEl) secEl.textContent = String(Math.max(0, seconds));
        if (seconds <= 0) {
          cleanup(true);
        }
      }, 1000);
    });
  }
}

export const adManager = new AdManager();
