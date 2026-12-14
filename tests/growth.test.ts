import test from 'node:test';
import assert from 'node:assert/strict';
import { AD_CONFIG, shouldShowInterstitial } from '../src/config/ads';
import { hasFinishedOnboarding } from '../src/services/Onboarding';
import { Coach } from '../src/engine/Coach';

test('Gentle ads: no interstitial before Night 4 is cleared, then every 2nd trigger and 90s apart', () => {
  const ok = { clearedNights: 4, triggersSinceLast: 2, msSinceLast: 120_000 };
  assert.equal(shouldShowInterstitial(ok), true);
  assert.equal(shouldShowInterstitial({ ...ok, clearedNights: 3 }), false, 'new players never see interstitials');
  assert.equal(shouldShowInterstitial({ ...ok, triggersSinceLast: 1 }), false, 'at most every 2nd level');
  assert.equal(shouldShowInterstitial({ ...ok, msSinceLast: 60_000 }), false, '90s cooldown');
  assert.equal(AD_CONFIG.interstitialCooldownMs, 90_000);
});

test('Onboarding: brand-new save needs it; any existing progress counts as done', () => {
  assert.equal(hasFinishedOnboarding({ highestUnlockedLevel: 1, totalSwatted: 0 }), false);
  assert.equal(hasFinishedOnboarding({ highestUnlockedLevel: 1, totalSwatted: 0, onboardingDone: true }), true);
  assert.equal(hasFinishedOnboarding({ highestUnlockedLevel: 3, totalSwatted: 0 }), true);
  assert.equal(hasFinishedOnboarding({ highestUnlockedLevel: 1, totalSwatted: 12 }), true);
});

test('Coach: aim -> fire -> coin -> meter -> done, one hint at a time', () => {
  const seen: string[] = [];
  const coach = new Coach(true);
  coach.stepChanged.connect((s) => seen.push(s));
  assert.equal(coach.step, 'aim');
  assert.ok(coach.text.length > 0);
  coach.onShot(); // out of order: ignored
  assert.equal(coach.step, 'aim');
  coach.onAim();
  assert.equal(coach.step, 'fire');
  coach.onShot();
  assert.equal(coach.step, 'coin');
  coach.onCoin();
  assert.equal(coach.step, 'meter');
  coach.update(2);
  assert.equal(coach.step, 'meter');
  coach.update(3);
  assert.equal(coach.step, 'done');
  assert.equal(coach.text, '');
  assert.deepEqual(seen, ['fire', 'coin', 'meter', 'done']);

  const off = new Coach(false);
  assert.equal(off.step, 'done');
  assert.equal(off.active, false);
});
