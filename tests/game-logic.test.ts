import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal browser-global polyfills so GameEngine & StorageService can run cleanly in Node
function installBrowserGlobals() {
  const store = new Map<string, string>();
  const mockLocalStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.has(k) ? (store.get(k) ?? null) : null;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    value: mockLocalStorage,
    configurable: true,
  });

  const noop = () => { };
  if (typeof globalThis.window === 'undefined') {
    Object.defineProperty(globalThis, 'window', {
      value: {
        addEventListener: noop,
        removeEventListener: noop,
        AudioContext: undefined,
      },
      configurable: true,
    });
  }
  if (typeof globalThis.requestAnimationFrame === 'undefined') {
    Object.defineProperty(globalThis, 'requestAnimationFrame', {
      value: () => 1,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'cancelAnimationFrame', {
      value: noop,
      configurable: true,
    });
  }
  return mockLocalStorage;
}

const memStorage = installBrowserGlobals();

import {
  CLUTCH_SAVE_BONUS,
  RANK_META,
  computeCampaignCoins,
  computeComboMultiplier,
  computeDailyReward,
  computeStarRating,
  computeWinningRank,
  getDateKey,
  getYesterdayDateKey,
  isClutchSave,
  isFeverCombo,
  resolveDefaultTheme,
} from '../src/engine/GameRules';
import { getStrings } from '../src/config/i18n';
import { AD_CONFIG, getActiveAndroidAdIds } from '../src/config/ads';
import {
  TOTAL_CAMPAIGN_LEVELS,
  TOTAL_HUNT_LEVELS,
  TOTAL_RUNNER_LEVELS,
  getHuntLevelConfig,
  getLevelConfig,
  getNightTheme,
  getRunnerLevelConfig,
} from '../src/config/levels';
import { RUNNER_CHARACTERS } from '../src/config/profile';
import { MAX_STAMINA, STAMINA_REGEN_MS, StorageService, storage } from '../src/services/Storage';
import * as THREE from 'three';
import { GameEngine } from '../src/engine/GameEngine';
import { LAYOUT } from '../src/engine/Entities';
import { Hunt3DEngine } from '../src/engine/Hunt3DEngine';
import { Runner3DEngine } from '../src/engine/Runner3DEngine';
import { RunnerHeroRig } from '../src/engine/RunnerHeroRig';
import { buildRealCityWorld, buildRealHomeWorld, resolveFloorElevation } from '../src/engine/World3DBuilder';
import { realCityMapService } from '../src/services/RealCityMapService';
import { buildChallengeUrl, parseIncomingChallenge } from '../src/services/ShareCard';
import { telemetry } from '../src/services/Telemetry';

function createMockCanvas() {
  const grad = { addColorStop: () => { } };
  const ctx: Record<string, unknown> = {
    save: () => { },
    restore: () => { },
    translate: () => { },
    scale: () => { },
    rotate: () => { },
    fillRect: () => { },
    strokeRect: () => { },
    beginPath: () => { },
    closePath: () => { },
    moveTo: () => { },
    lineTo: () => { },
    quadraticCurveTo: () => { },
    arc: () => { },
    arcTo: () => { },
    ellipse: () => { },
    fill: () => { },
    stroke: () => { },
    fillText: () => { },
    strokeText: () => { },
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'round',
    font: '12px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
  };

  return {
    width: 960,
    height: 540,
    clientWidth: 960,
    clientHeight: 540,
    parentElement: { clientWidth: 960, clientHeight: 540 },
    getContext: () => ctx,
    addEventListener: () => { },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
  } as unknown as HTMLCanvasElement;
}

test('GameRules: combo multiplier, fever threshold, and clutch save detection', () => {
  assert.equal(computeComboMultiplier(0), 1);
  assert.equal(computeComboMultiplier(1), 1);
  assert.equal(computeComboMultiplier(3), 1);
  assert.equal(computeComboMultiplier(4), 2);
  assert.equal(computeComboMultiplier(7), 3);
  assert.equal(computeComboMultiplier(13), 5);
  assert.equal(computeComboMultiplier(40), 5);

  assert.equal(isFeverCombo(4), false);
  assert.equal(isFeverCombo(5), true);
  assert.equal(isFeverCombo(10), true);

  assert.equal(isClutchSave('flying', 210, 560, 210, 562), false);
  assert.equal(isClutchSave('stunned', 210, 560, 210, 562), false);
  assert.equal(isClutchSave('diving', 210, 300, 210, 562), false);
  assert.equal(isClutchSave('diving', 210, 480, 210, 562), true);
  assert.equal(CLUTCH_SAVE_BONUS, 50);
});

test('GameRules: stars, campaign coins, daily rewards, and date keys', () => {
  assert.equal(computeStarRating(4, 4), 3);
  assert.equal(computeStarRating(2, 4), 2);
  assert.equal(computeStarRating(1, 4), 1);
  assert.equal(computeCampaignCoins(10, 3), 45);

  assert.equal(computeDailyReward(1), 20);
  assert.equal(computeDailyReward(2), 25);
  assert.equal(computeDailyReward(3), 30);
  assert.equal(computeDailyReward(4), 40);
  assert.equal(computeDailyReward(5), 50);
  assert.equal(computeDailyReward(12), 50);

  assert.equal(getDateKey(new Date(2026, 2, 1)), '2026-03-01');
  assert.equal(getYesterdayDateKey(new Date(2026, 2, 1)), '2026-02-28');
  assert.equal(getYesterdayDateKey(new Date(2026, 0, 1)), '2025-12-31');

  assert.equal(resolveDefaultTheme({ isNative: true, viewportWidth: 1280 }), 'dark');
  assert.equal(resolveDefaultTheme({ isNative: false, viewportWidth: 412 }), 'dark');
  assert.equal(resolveDefaultTheme({ isNative: false, viewportWidth: 1280 }), 'light');
});

test('Levels: campaign pacing, boss cadence, and endless wave generation', () => {
  assert.equal(TOTAL_CAMPAIGN_LEVELS, 10);
  for (let i = 1; i <= TOTAL_CAMPAIGN_LEVELS; i++) {
    const cfg = getLevelConfig(i);
    assert.ok(cfg.targetKills > 0, `Night ${i} targetKills positive`);
    assert.ok(cfg.maxConcurrent >= 3, `Night ${i} maxConcurrent >= 3`);
    if (i % 5 === 0) {
      assert.equal(cfg.isBossLevel, true);
      assert.equal(cfg.role, 'boss');
    } else {
      assert.equal(cfg.isBossLevel, false);
    }
  }
  const endlessBoss = getLevelConfig(15);
  assert.equal(endlessBoss.isBossLevel, true);
  assert.ok(endlessBoss.targetKills > getLevelConfig(10).targetKills);

  // Distinct night themes per progression stage
  assert.equal(getNightTheme(1).id, 'midnight');
  assert.equal(getNightTheme(3).id, 'monsoon');
  assert.equal(getNightTheme(3).weather, 'rain');
  assert.equal(getNightTheme(5).id, 'crimson');
  assert.equal(getNightTheme(5).fullMoon, true);
  assert.equal(getNightTheme(6).id, 'aurora');
  assert.equal(getNightTheme(10).id, 'dawn');

  // Every campaign night 1..10 has a distinct level mechanic & twist label
  const expectedMechanics = [
    'classic',
    'flashlight',
    'soundwave',
    'fan_wind',
    'boss_guard',
    'gecko',
    'splitter',
    'alarm_clock',
    'disco_swarm',
    'emperor_boss',
  ];
  const actualMechanics = Array.from({ length: TOTAL_CAMPAIGN_LEVELS }, (_, i) => getLevelConfig(i + 1).mechanic);
  assert.deepEqual(actualMechanics, expectedMechanics);
  for (let i = 1; i <= TOTAL_CAMPAIGN_LEVELS; i++) {
    const cfg = getLevelConfig(i);
    assert.ok(cfg.twistLabel.length > 0, `Night ${i} has twistLabel`);
    assert.ok(cfg.bulletBudget > cfg.targetKills, `Night ${i} bulletBudget > targetKills`);
  }

  // Winning Ranks calculation & payout bonus
  assert.equal(computeWinningRank(92, 6, 13, 4, 4), 'S+');
  assert.equal(computeWinningRank(80, 2, 13, 3, 4), 'S');
  assert.equal(computeWinningRank(60, 1, 13, 2, 4), 'A');
  assert.equal(computeWinningRank(35, 0, 13, 1, 4), 'C');
  assert.equal(RANK_META['S+'].bonusCoins, 15);
});

test('StorageService: defaults to dark theme, persists toggle, daily streak, and DDA', () => {
  memStorage.clear();
  const s = new StorageService();
  assert.equal(s.getTheme(), 'dark');
  assert.equal(s.toggleTheme(), 'light');

  const reloaded = new StorageService();
  assert.equal(reloaded.getTheme(), 'light');
  assert.equal(reloaded.toggleTheme(), 'dark');

  // Daily bonus progression & idempotency
  const day1 = new Date(2026, 10, 28, 9, 0);
  const day2 = new Date(2026, 10, 29, 9, 0);
  const day4 = new Date(2026, 11, 1, 9, 0);

  const claim1 = reloaded.claimDailyBonus(day1);
  assert.deepEqual(claim1, { claimed: true, streak: 1, coins: 20 });
  const dup = reloaded.claimDailyBonus(day1);
  assert.equal(dup.claimed, false);

  const claim2 = reloaded.claimDailyBonus(day2);
  assert.deepEqual(claim2, { claimed: true, streak: 2, coins: 25 });

  // Skipping day 3 resets streak back to Day 1
  const claim4 = reloaded.claimDailyBonus(day4);
  assert.deepEqual(claim4, { claimed: true, streak: 1, coins: 20 });

  // DDA Mercy & Spicy modes
  assert.equal(reloaded.computeDdaModifiers(2).statusLabel, 'Flow');
  reloaded.consumeStaminaOnLoss(2, 50);
  reloaded.consumeStaminaOnLoss(2, 55);
  assert.equal(reloaded.computeDdaModifiers(2).statusLabel, 'Mercy');
  assert.equal(reloaded.getStaminaInfo().stamina, MAX_STAMINA - 2);

  // Revive refund: gives one bolt back, is saved at once, and never goes over the maximum
  reloaded.refundStaminaBolt();
  assert.equal(new StorageService().getStaminaInfo().stamina, MAX_STAMINA - 1, 'refund is saved');
  reloaded.refundStaminaBolt();
  reloaded.refundStaminaBolt();
  assert.equal(reloaded.getStaminaInfo().stamina, MAX_STAMINA, 'refund caps at max');
  reloaded.consumeStaminaOnLoss(2, 50);
  reloaded.consumeStaminaOnLoss(2, 50);

  // Stamina regeneration
  reloaded.getData().lastStaminaUpdatedAt = Date.now() - STAMINA_REGEN_MS * 2 - 500;
  assert.equal(reloaded.getStaminaInfo().stamina, MAX_STAMINA);

  // Win streak ramps to Spicy!
  reloaded.recordLevelWin(1, 2500, 3, 8, 92);
  reloaded.recordLevelWin(2, 4100, 3, 12, 90);
  reloaded.recordLevelWin(3, 6200, 3, 16, 88);
  assert.equal(reloaded.computeDdaModifiers(4).statusLabel, 'Spicy!');

  // Goal-gradient hint & achievement coins
  assert.match(reloaded.getNextGoalHint(), /Next Trophy/);
  const badge = reloaded.unlockAchievement('first_swat');
  assert.ok(badge);
  assert.equal(reloaded.unlockAchievement('first_swat'), null);
});

test('GameEngine: clip reload, Zap infinite fire, and pause/resume lifecycle', () => {
  memStorage.clear();
  let lastPhase = 'menu';
  let lastHud: { ammo: number; reloadMs: number; racketMs: number } | null = null;

  const canvas = createMockCanvas();
  const engine = new GameEngine(canvas, {
    onPhaseChange: (phase) => {
      lastPhase = phase;
    },
    onHudUpdate: (hud) => {
      lastHud = { ammo: hud.ammo, reloadMs: hud.reloadMs, racketMs: hud.racketMs };
    },
  });

  engine.startCampaignLevel(1);
  assert.equal(engine.getPhase(), 'playing');
  assert.equal(lastPhase, 'playing');
  assert.equal(lastHud?.ammo, 6);

  // Access internal shot firing through canvas pointerdown mouse event
  const fire = () => {
    (engine as unknown as { handlePointerDown: (e: unknown) => void }).handlePointerDown({
      pointerType: 'mouse',
      button: 0,
      clientX: 240,
      clientY: 240,
    });
  };

  for (let i = 0; i < 6; i++) fire();
  assert.equal(lastHud?.ammo, 0);
  assert.ok((lastHud?.reloadMs ?? 0) > 0, '6th shot triggers reload timer');

  engine.pause();
  assert.equal(engine.getPhase(), 'paused');
  engine.resume();
  assert.equal(engine.getPhase(), 'playing');

  // Starter Zap Ammo allows shooting without reload gating
  engine.startCampaignLevel(2, { starterPowerUp: 'racket' });
  assert.ok((lastHud?.racketMs ?? 0) > 0);
  for (let i = 0; i < 8; i++) fire();
  assert.equal(lastHud?.reloadMs, 0);

  // Touch drag-aim on empty sky fires on release; direct target tap fires immediately
  engine.startCampaignLevel(1);
  const internal = engine as unknown as {
    mosquitoes: Array<{
      id: number;
      kind: string;
      x: number;
      y: number;
      vx: number;
      vy: number;
      radius: number;
      hitRadius: number;
      hp: number;
      maxHp: number;
      speed: number;
      wingPhase: number;
      wobblePhase: number;
      wobbleFreq: number;
      state: string;
      stateTimer: number;
      flashTimer: number;
      points: number;
      targetX: number;
      targetY: number;
    }>;
    handlePointerDown: (e: unknown) => void;
    handlePointerUp: (e: unknown) => void;
  };
  internal.mosquitoes.push({
    id: 99,
    kind: 'normal',
    x: 160,
    y: 260,
    vx: 0,
    vy: 0,
    radius: 17,
    hitRadius: 27,
    hp: 1,
    maxHp: 1,
    speed: 60,
    wingPhase: 0,
    wobblePhase: 0,
    wobbleFreq: 3,
    state: 'flying',
    stateTimer: 1000,
    flashTimer: 0,
    points: 100,
    targetX: 210,
    targetY: 562,
  });

  // Tapping directly on mosquito fires immediately on pointerdown and kills it
  internal.handlePointerDown({ pointerType: 'touch', button: 0, clientX: 160, clientY: 260 });
  assert.equal(internal.mosquitoes.length, 0);
  assert.equal(lastHud?.ammo, 5);
  // Lifting finger does not double-fire
  internal.handlePointerUp({ pointerType: 'touch', button: 0, clientX: 160, clientY: 260 });
  assert.equal(lastHud?.ammo, 5);

  engine.returnToMenu();
  assert.equal(engine.getPhase(), 'menu');
  engine.destroy();
});

test('StorageService: Player Profile customization, Armory skins, and unlockable titles', () => {
  memStorage.clear();
  const s = new StorageService();
  assert.equal(s.getData().nickname, 'Dadaji Guard');
  assert.equal(s.getData().equippedSkin, 'classic');

  s.updateProfile({ nickname: '  ChappalKing99  ', avatar: '🩴' });
  assert.equal(s.getData().nickname, 'ChappalKing99');
  assert.equal(s.getData().avatar, '🩴');

  // Cannot buy chappal (60 coins) with 0 coins
  assert.deepEqual(s.buyOrEquipSkin('chappal'), { ok: false, action: 'insufficient' });

  // Grant coins via wins & clutch saves to unlock skin + titles
  s.recordClutchSave();
  s.recordClutchSave();
  s.recordClutchSave();
  s.recordLevelWin(1, 3000, 3, 28, 95);
  assert.ok(s.getData().coins >= 60);

  assert.deepEqual(s.buyOrEquipSkin('chappal'), { ok: true, action: 'bought' });
  assert.equal(s.getData().equippedSkin, 'chappal');
  assert.deepEqual(s.buyOrEquipSkin('classic'), { ok: true, action: 'equipped' });
  assert.deepEqual(s.buyOrEquipSkin('chappal'), { ok: true, action: 'equipped' });

  s.updateProfile({ titleId: 'clutch_master' });
  assert.equal(s.getActiveTitleLabel(), 'Clutch Uncle');

  const reloaded = new StorageService();
  assert.equal(reloaded.getData().nickname, 'ChappalKing99');
  assert.equal(reloaded.getData().equippedSkin, 'chappal');
  assert.equal(reloaded.getActiveTitleLabel(), 'Clutch Uncle');

  // Players still on the old default nickname move to the new one; chosen nicknames are kept
  reloaded.updateProfile({ nickname: 'Uncle Guard' });
  assert.equal(new StorageService().getData().nickname, 'Dadaji Guard');
});

test('GameEngine: Boss Guard shield, Splitter mitosis, Gecko snack, and interactive Fan/Clock props', () => {
  memStorage.clear();
  const canvas = createMockCanvas();
  const engine = new GameEngine(canvas, {
    onPhaseChange: () => { },
    onHudUpdate: () => { },
  });
  const internal = engine as unknown as {
    mosquitoes: Array<Record<string, unknown>>;
    props: { fanAngle: number; fanTurboMs: number; alarmCooldownMs: number; lampOff: boolean };
    gecko: { active: boolean; x: number; y: number; scaredTimerMs: number; snackCooldownMs: number };
    handlePointerDown: (e: unknown) => void;
    updateGameplay: (dtMs: number, dtSec: number) => void;
  };

  // 1. Night 5 Boss Guard blocks Boss damage until Guard dies
  engine.startCampaignLevel(5);
  internal.mosquitoes = [
    {
      id: 201,
      kind: 'boss',
      x: 200,
      y: 220,
      vx: 0,
      vy: 0,
      radius: 34,
      hitRadius: 42,
      hp: 6,
      maxHp: 6,
      speed: 35,
      wingPhase: 0,
      wobblePhase: 0,
      wobbleFreq: 2,
      state: 'flying',
      stateTimer: 1000,
      flashTimer: 0,
      points: 1000,
      targetX: 210,
      targetY: 562,
    },
    {
      id: 202,
      kind: 'guard',
      x: 200,
      y: 110,
      vx: 0,
      vy: 0,
      radius: 19,
      hitRadius: 27,
      hp: 1,
      maxHp: 1,
      speed: 75,
      wingPhase: 0,
      wobblePhase: 0,
      wobbleFreq: 3,
      state: 'flying',
      stateTimer: 1000,
      flashTimer: 0,
      points: 160,
      targetX: 200,
      targetY: 220,
      orbitParentId: 201,
      orbitAngle: 0,
    },
  ];
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 200, clientY: 220 });
  assert.equal(internal.mosquitoes[0].hp, 6, 'Boss shielded while guard lives');
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 200, clientY: 110 });
  assert.equal(
    internal.mosquitoes.some((m) => m.kind === 'guard'),
    false,
    'Guard killed'
  );
  assert.equal(internal.mosquitoes.length, 2, 'Guard revenge diver spawned');
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 200, clientY: 220 });
  assert.equal(internal.mosquitoes[0].hp, 5, 'Boss vulnerable once guards cleared');

  // 2. Night 7 Splitter divides into 2 mini mosquitoes when shot normally
  engine.startCampaignLevel(7);
  internal.mosquitoes = [
    {
      id: 301,
      kind: 'splitter',
      x: 220,
      y: 250,
      vx: 0,
      vy: 0,
      radius: 22,
      hitRadius: 30,
      hp: 1,
      maxHp: 1,
      speed: 50,
      wingPhase: 0,
      wobblePhase: 0,
      wobbleFreq: 2,
      state: 'flying',
      stateTimer: 1000,
      flashTimer: 0,
      points: 180,
      targetX: 210,
      targetY: 562,
    },
  ];
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 220, clientY: 250 });
  assert.equal(internal.mosquitoes.length, 2);
  assert.equal(internal.mosquitoes[0].kind, 'mini');
  assert.equal(internal.mosquitoes[1].kind, 'mini');

  // 3. Night 6 Chhipkali helper + interactive Fan & Alarm Clock props
  engine.startCampaignLevel(6);
  assert.equal(internal.gecko.active, true);
  // Tapping Ceiling Fan (LAYOUT.fan) triggers 5s turbo gust
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: LAYOUT.fan.x, clientY: LAYOUT.fan.y });
  assert.equal(internal.props.fanTurboMs, 5000);

  // Tapping Alarm Clock (LAYOUT.clock) stuns mosquitoes
  internal.mosquitoes = [
    {
      id: 401,
      kind: 'normal',
      x: 600,
      y: 120,
      vx: 0,
      vy: 0,
      radius: 17,
      hitRadius: 27,
      hp: 1,
      maxHp: 1,
      speed: 50,
      wingPhase: 0,
      wobblePhase: 0,
      wobbleFreq: 2,
      state: 'flying',
      stateTimer: 1000,
      flashTimer: 0,
      points: 100,
      targetX: 210,
      targetY: 562,
    },
  ];
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: LAYOUT.clock.x, clientY: LAYOUT.clock.y });
  assert.equal(internal.mosquitoes[0].state, 'stunned');

  // Accidentally shooting Chhipkali scares her instead of game crash
  const gx = internal.gecko.x;
  const gy = internal.gecko.y;
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: gx, clientY: gy });
  assert.ok(internal.gecko.scaredTimerMs > 0);

  // When not scared and snack cooldown ready, Chhipkali eats nearby normal mosquito
  internal.gecko.scaredTimerMs = 0;
  internal.gecko.snackCooldownMs = 0;
  internal.mosquitoes[0].x = internal.gecko.x + 12;
  internal.mosquitoes[0].y = internal.gecko.y;
  internal.mosquitoes[0].state = 'flying';
  internal.updateGameplay(16, 0.016);
  assert.equal(internal.mosquitoes.length, 0);

  engine.destroy();
});

test('GameEngine: strict aim-only hit detection, side miss, and finite level bullets', () => {
  memStorage.clear();
  let lastSummary: Record<string, unknown> | undefined;
  let lastHud: { bulletsRemaining: number; totalBullets: number } | undefined;
  const canvas = createMockCanvas();
  const engine = new GameEngine(canvas, {
    onPhaseChange: (_p, summary) => {
      if (summary) lastSummary = summary as unknown as Record<string, unknown>;
    },
    onHudUpdate: (hud) => {
      lastHud = { bulletsRemaining: hud.bulletsRemaining, totalBullets: hud.totalBullets };
    },
  });

  engine.startCampaignLevel(1); // Night 1: 14 Par Shots
  assert.equal(lastHud?.totalBullets, 14);
  assert.equal(lastHud?.bulletsRemaining, 14);

  const internal = engine as unknown as {
    mosquitoes: Array<Record<string, unknown>>;
    reloadMs: number;
    handlePointerDown: (e: unknown) => void;
  };
  internal.mosquitoes = [
    {
      id: 901,
      kind: 'normal',
      x: 200,
      y: 260,
      vx: 0,
      vy: 0,
      radius: 18,
      hitRadius: 19,
      hp: 1,
      maxHp: 1,
      speed: 50,
      wingPhase: 0,
      wobblePhase: 0,
      wobbleFreq: 3,
      state: 'flying',
      stateTimer: 1000,
      flashTimer: 0,
      points: 100,
      targetX: 210,
      targetY: 562,
    },
  ];

  // Shooting 38px off the line of fire from (200, 260) MUST MISS (do NOT hit side)
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 200, clientY: 222 });
  assert.equal(internal.mosquitoes.length, 1, 'Side shot must miss cleanly');
  assert.equal(lastHud?.bulletsRemaining, 13);

  // Shooting directly on target (200, 260) hits cleanly
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 200, clientY: 260 });
  assert.equal(internal.mosquitoes.length, 0, 'Direct aimed shot kills target');
  assert.equal(lastHud?.bulletsRemaining, 12);

  // Emptying the rifle does not end the night instantly (noise reset so only ammo is tested)
  const quiet = engine as unknown as { noise: number };
  for (let i = 0; i < 12; i++) {
    internal.reloadMs = 0;
    quiet.noise = 0;
    internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 40, clientY: 120 });
  }
  assert.equal(engine.getPhase(), 'playing');
  assert.equal(lastSummary, undefined);
  assert.equal(lastHud?.bulletsRemaining, 0);

  // With 0 bullets, further shots are blocked (bullets are truly limited)
  internal.reloadMs = 0;
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 40, clientY: 120 });
  assert.equal(lastHud?.bulletsRemaining, 0);

  engine.destroy();
});

test('GameEngine silent sniper: noise wakes Grandpa, coins refund bullets, empty rifle can grab coins', () => {
  memStorage.clear();
  let lastSummary: Record<string, unknown> | undefined;
  let lastHud: { bulletsRemaining: number; noisePct?: number } | undefined;
  const engine = new GameEngine(createMockCanvas(), {
    onPhaseChange: (_p, summary) => {
      if (summary) lastSummary = summary as unknown as Record<string, unknown>;
    },
    onHudUpdate: (hud) => {
      lastHud = { bulletsRemaining: hud.bulletsRemaining, noisePct: hud.noisePct };
    },
  });
  type Internal = {
    noise: number;
    reloadMs: number;
    bulletsRemaining: number;
    coins: Array<Record<string, unknown>>;
    handlePointerDown: (e: unknown) => void;
    updateGameplay: (dtMs: number, dtSec: number) => void;
  };
  const internal = engine as unknown as Internal;
  const coin = (x: number, y: number) => ({
    id: 77, kind: 'silver', x, y, vx: 0, vy: 0, bobPhase: 0, radius: 15, lifeMs: 6000, maxLifeMs: 6000,
  });

  // 1. A miss makes noise; the room calms down when quiet
  engine.startCampaignLevel(1);
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 40, clientY: 120 });
  assert.ok((lastHud?.noisePct ?? 0) >= 8, 'missed shot thuds and adds noise');
  const before = internal.noise;
  internal.updateGameplay(1000, 1);
  internal.updateGameplay(1000, 1);
  assert.ok(internal.noise < before, 'noise decays when Chhotu stays quiet');

  // 2. Spamming misses wakes Grandpa -> game over 'woke'
  for (let i = 0; i < 13 && engine.getPhase() === 'playing'; i++) {
    (engine as unknown as { mosquitoes: unknown[] }).mosquitoes = [];
    internal.coins = [];
    internal.reloadMs = 0;
    internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 40, clientY: 120 });
  }
  assert.equal(engine.getPhase(), 'game_over');
  assert.equal(lastSummary?.loseReason, 'woke');

  // 3. Shooting a coin on the aim ray refunds +2 bullets
  engine.startCampaignLevel(1);
  const start = internal.bulletsRemaining;
  internal.coins = [coin(200, 260)];
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 200, clientY: 260 });
  assert.equal(internal.coins.length, 0, 'coin collected');
  assert.equal(internal.bulletsRemaining, start - 1 + 2);

  // 4. Empty rifle: tapping directly on a coin grabs it
  internal.bulletsRemaining = 0;
  internal.coins = [coin(120, 200)];
  internal.handlePointerDown({ pointerType: 'mouse', button: 0, clientX: 125, clientY: 204 });
  assert.equal(internal.bulletsRemaining, 2, 'grabbed coin gives bullets with an empty rifle');

  // 5. Empty rifle and nothing grabbed for 9s -> out of ammo
  internal.bulletsRemaining = 0;
  internal.coins = [];
  for (let i = 0; i < 10 && engine.getPhase() === 'playing'; i++) {
    internal.noise = 0;
    (engine as unknown as { mosquitoes: unknown[] }).mosquitoes = [];
    internal.updateGameplay(1000, 1);
  }
  assert.equal(engine.getPhase(), 'game_over');
  assert.equal(lastSummary?.loseReason, 'ammo');

  engine.destroy();
});

test('Levels & Runner3DEngine: two separate games, selectable hero avatars, and suspend lifecycle', () => {
  memStorage.clear();
  for (let id = 1; id <= TOTAL_CAMPAIGN_LEVELS; id++) {
    assert.equal(getLevelConfig(id).playStyle, 'sniper', `Sleeper Night ${id} should use sniper`);
  }
  for (let id = 1; id <= TOTAL_RUNNER_LEVELS; id++) {
    assert.equal(getRunnerLevelConfig(id).playStyle, 'runner3d', `Runner Stage ${id} should use runner3d`);
  }

  // Hero characters: 8 age-diverse avatars; Grandpa, Kid, Young, Lady free; Cyber/Disco/Ninja/Hero unlock with coins
  assert.equal(RUNNER_CHARACTERS.length, 8);
  assert.ok(RUNNER_CHARACTERS.some((c) => c.id === 'grandpa' && c.cost === 0));
  assert.ok(RUNNER_CHARACTERS.some((c) => c.id === 'kid' && c.cost === 0));
  assert.ok(RUNNER_CHARACTERS.some((c) => c.id === 'young' && c.cost === 0));
  assert.ok(RUNNER_CHARACTERS.some((c) => c.id === 'lady' && c.cost === 0));
  assert.ok(RUNNER_CHARACTERS.some((c) => c.id === 'cyber' && c.cost === 60));
  assert.ok(RUNNER_CHARACTERS.some((c) => c.id === 'ninja' && c.cost === 140));

  const store = new StorageService();
  assert.equal(store.getSelectedCharacter(), 'grandpa');
  assert.equal(store.buyOrSelectCharacter('kid').action, 'selected');
  assert.equal(store.buyOrSelectCharacter('young').action, 'selected');
  assert.equal(store.buyOrSelectCharacter('lady').action, 'selected');
  assert.equal(store.getSelectedCharacter(), 'lady');
  assert.equal(store.buyOrSelectCharacter('hero').action, 'insufficient');
  store.addCoins(160);
  assert.equal(store.buyOrSelectCharacter('hero').action, 'bought');

  // Security sanitization check against corrupted/tampered localStorage
  memStorage.setItem(
    'sleep_swatter_save_v2',
    JSON.stringify({
      coins: -999,
      stamina: 999,
      highestUnlockedLevel: -5,
      selectedCharacter: 'xss<script>',
      equippedSkin: 'invalid_skin',
      achievements: ['first_swat', '<img src=x onerror=alert(1)>'],
    })
  );
  const sanitized = new StorageService();
  assert.equal(sanitized.getData().coins, 0);
  assert.equal(sanitized.getData().stamina, MAX_STAMINA);
  assert.equal(sanitized.getData().highestUnlockedLevel, 1);
  assert.equal(sanitized.getSelectedCharacter(), 'grandpa');
  assert.equal(sanitized.getData().equippedSkin, 'classic');
  assert.deepEqual(sanitized.getData().achievements, ['first_swat']);

  let lastHud:
    | {
        playStyle?: string;
        levelId: number;
        blasterAmmo?: number;
        blasterMaxAmmo?: number;
        bulletsRemaining?: number;
        totalBullets?: number;
        targetKills?: number;
      }
    | undefined;
  let clearSummary: { playStyle?: string; levelId: number; bulletsLeft?: number; totalBullets?: number } | undefined;
  const canvas = createMockCanvas();
  const runner = new Runner3DEngine(canvas, {
    onPhaseChange: (phase, summary) => {
      if (phase === 'level_clear' && summary) {
        clearSummary = {
          playStyle: summary.playStyle,
          levelId: summary.levelId,
          bulletsLeft: summary.bulletsLeft,
          totalBullets: summary.totalBullets,
        };
      }
    },
    onHudUpdate: (hud) => {
      lastHud = {
        playStyle: hud.playStyle,
        levelId: hud.levelId,
        blasterAmmo: hud.blasterAmmo,
        blasterMaxAmmo: hud.blasterMaxAmmo,
        bulletsRemaining: hud.bulletsRemaining,
        totalBullets: hud.totalBullets,
        targetKills: hud.targetKills,
      };
    },
  });

  runner.setHeroCharacter('lady');
  runner.startCampaignLevel(1);
  assert.equal(runner.getPhase(), 'playing');
  assert.equal(lastHud?.playStyle, 'runner3d');
  assert.equal(lastHud?.levelId, 1);
  assert.equal(lastHud?.targetKills, 13);
  assert.equal(lastHud?.totalBullets, 23);
  assert.equal(lastHud?.bulletsRemaining, 23);
  assert.equal(lastHud?.blasterAmmo, 12);

  runner.shootBlasterAt();
  assert.equal(lastHud?.blasterAmmo, 11);
  assert.equal(lastHud?.bulletsRemaining, 22);
  runner.jump();
  runner.manualReload();
  runner.swingElectricBat();
  assert.equal(lastHud?.bulletsRemaining, 22, 'Electric Bat swing must not waste blaster bullet budget');

  // Strict 3D aiming verification: off-center mosquito must NOT auto-lock from center forward aim
  const rInternals = runner as unknown as {
    spawnBug: () => void;
    bugs: Array<{ x: number; y: number; z: number; bobPhase: number; knockedOut: boolean }>;
    camera: THREE.PerspectiveCamera;
    pickMosquitoAtNdc: (x: number, y: number) => unknown;
    triggerWin: () => void;
  };
  rInternals.bugs.length = 0;
  rInternals.spawnBug();
  const offBug = rInternals.bugs[0];
  offBug.x = 2.8;
  offBug.y = 1.65;
  offBug.z = -18;
  offBug.bobPhase = 0;
  assert.equal(
    rInternals.pickMosquitoAtNdc(0, 0),
    null,
    'Center aim must not auto-lock an off-lane mosquito at x=2.8'
  );
  const exactProj = new THREE.Vector3(offBug.x, offBug.y, offBug.z).project(rInternals.camera);
  assert.equal(
    rInternals.pickMosquitoAtNdc(exactProj.x, exactProj.y),
    offBug,
    'Exact reticle placement over mosquito must lock cleanly'
  );

  runner.pause();
  assert.equal(runner.getPhase(), 'paused');
  runner.resume();
  assert.equal(runner.getPhase(), 'playing');
  runner.setSuspended(true);
  runner.setSuspended(false);

  // Trigger win on Run 1 and assert Run 1 summary strictly stays 'runner3d' for Next Run 2
  rInternals.triggerWin();
  assert.equal(runner.getPhase(), 'level_clear');
  assert.equal(clearSummary?.playStyle, 'runner3d');
  assert.equal(clearSummary?.levelId, 1);

  for (const biomeRun of [2, 3, 4, 6, 10]) {
    runner.startCampaignLevel(biomeRun);
    assert.equal(runner.getPhase(), 'playing');
    assert.equal(lastHud?.playStyle, 'runner3d');
    assert.equal(lastHud?.levelId, biomeRun);
  }

  runner.returnToMenu();
  assert.equal(runner.getPhase(), 'menu');
  runner.destroy();
});

test('i18n & StorageService: defaults to Hindi, toggles Kannada cleanly, and exposes localized strings', () => {
  memStorage.clear();
  const s = new StorageService();
  assert.equal(s.getLang(), 'hi');
  assert.equal(getStrings('hi').brandTitle, 'Machchhar');
  assert.match(getStrings('kn').brandTitle, /Sulle/);
  assert.ok(getStrings('hi').memes.memeChalo.length);
  assert.ok(getStrings('kn').nightTwists[1]?.length);

  assert.equal(s.toggleLang(), 'kn');
  const reloaded = new StorageService();
  assert.equal(reloaded.getLang(), 'kn');
  assert.equal(reloaded.toggleLang(), 'hi');
});

test('AD_CONFIG: active Android production AdMob IDs and Web AdSense client are wired correctly', () => {
  assert.equal(AD_CONFIG.useTestAds, false);
  const ids = getActiveAndroidAdIds();
  assert.equal(ids.banner, 'ca-app-pub-4294909088049855/8799827935');
  assert.equal(ids.bannerSecondary, 'ca-app-pub-4294909088049855/1181284258');
  assert.equal(ids.bannerFallback, 'ca-app-pub-4294909088049855/7667641872');
  assert.equal(ids.interstitial, 'ca-app-pub-4294909088049855/8868202580');
  assert.equal(ids.nativeAdvanced, 'ca-app-pub-4294909088049855/7962315022');
  assert.equal(AD_CONFIG.web.adsenseClientId, 'ca-pub-4294909088049855');
});

test('Phase 1 Growth & Comedy: Mohalla leaderboard, Daily Raid reward, Belan skin, Challenge links & Telemetry', () => {
  memStorage.clear();
  const s = new StorageService();
  s.setCity('Mysuru');
  assert.equal(s.getCity(), 'Mysuru');

  s.recordLevelWin(1, 3000, 3, 8, 92, 'S+');
  const board = s.getMohallaLeaderboard();
  const mysuru = board.find((c) => c.isUserCity);
  // Honest board: your row shows only points you earned; other cities are labelled targets, not players.
  assert.ok(mysuru && mysuru.name === 'Mysuru' && mysuru.totalPoints === s.getData().cityPoints && mysuru.totalPoints > 0);
  assert.ok(board.filter((c) => !c.isUserCity).every((c) => c.isTarget));
  assert.equal(board.filter((c) => c.isTarget).length, board.length - 1, 'every other row is a target');

  assert.equal(s.isDailyRaidAvailable(), true);
  const raid1 = s.claimDailyRaidReward();
  assert.equal(raid1.claimed, true);
  assert.equal(raid1.coins, 80);
  assert.equal(s.isDailyRaidAvailable(), false);
  assert.equal(s.claimDailyRaidReward().claimed, false);

  s.addCoins(200);
  assert.equal(s.buyOrEquipSkin('belan').action, 'bought');
  assert.equal(s.getData().equippedSkin, 'belan');

  const url = buildChallengeUrl({ game: 'runner', levelId: 3, targetScore: 2450, from: 'Raju<script>' });
  const parsed = parseIncomingChallenge('?' + url.split('?')[1]);
  assert.deepEqual(parsed, {
    game: 'runner',
    levelId: 3,
    targetScore: 2450,
    from: 'Raju<script>',
  });
  assert.equal(s.recordChallengeWin(), 100);

  telemetry.log('city_selected', { city: 'Mysuru' });
  assert.ok(telemetry.getRecentEvents().some((e) => e.name === 'city_selected'));
});

test('3D Home & Real City Hunt: World3DBuilder, CityBlueprint, Bite Limit (3/5), Timer & Bat Charge', () => {
  memStorage.clear();
  storage.setCity('Mumbai');
  storage.setHuntBiteLimit(3);

  const mumbaiBp = realCityMapService.getCityBlueprint('Mumbai');
  assert.equal(mumbaiBp.city, 'Mumbai');
  assert.ok(mumbaiBp.buildings.length >= 10 && mumbaiBp.roads.length >= 4);
  assert.equal(mumbaiBp.hasCoastline, true);

  const homeWorld = buildRealHomeWorld(null, 'full_home');
  assert.ok(homeWorld.colliders.length >= 12 && homeWorld.spawnPoints.length >= 6);
  assert.ok(homeWorld.stairs.length >= 1 && homeWorld.decks.length >= 1);
  assert.ok(homeWorld.miniMapBlocks.length >= 2);
  assert.ok(homeWorld.animatedFan !== null);

  // Staircase & 2F Rooftop elevation check (ground 0m -> stair ramp -> 4.2m balcony deck)
  const stair = homeWorld.stairs[0];
  const midX = (stair.minX + stair.maxX) * 0.5;
  const lowZ = stair.axis === 'z' ? stair.lowCoord : (stair.minZ + stair.maxZ) * 0.5;
  const highZ = stair.axis === 'z' ? stair.highCoord : (stair.minZ + stair.maxZ) * 0.5;
  const midZ = (lowZ + highZ) * 0.5;
  assert.equal(resolveFloorElevation(midX, lowZ, 0, homeWorld), 0);
  const rampH = resolveFloorElevation(midX, midZ, 1.8, homeWorld);
  assert.ok(rampH > 1.5 && rampH < 3.0, `Expected mid-stair elevation ~2.1m, got ${rampH}`);
  const deckH = resolveFloorElevation(0, 2.0, 4.1, homeWorld);
  assert.equal(deckH, 4.2, 'Standing on 2F Balcony Slab should resolve to 4.2m elevation');

  const cityWorld = buildRealCityWorld(null, mumbaiBp);
  assert.ok(cityWorld.colliders.length >= 10 && cityWorld.spawnPoints.length >= 3);
  assert.ok(cityWorld.stairs.length >= 1 && cityWorld.miniMapBlocks.length >= 10);

  assert.equal(TOTAL_HUNT_LEVELS, 10);
  assert.equal(getHuntLevelConfig(1, 3).huntZone, 'home');
  assert.equal(getHuntLevelConfig(2, 5).huntZone, 'city');
  assert.equal(getHuntLevelConfig(3, 3).hasShrinkZone, true);
  assert.equal(getHuntLevelConfig(10, 5).isBossLevel, true);
  assert.equal(getHuntLevelConfig(2, 5).maxHearts, 5);

  const mock3dCanvas = createMockCanvas() as unknown as HTMLCanvasElement;
  let lastHud: Parameters<ConstructorParameters<typeof Hunt3DEngine>[1]['onHudUpdate']>[0] | null = null;
  let lastLoseReason: string | undefined;

  const hunt = new Hunt3DEngine(mock3dCanvas, {
    onPhaseChange: (_p, sum) => {
      if (sum) lastLoseReason = sum.loseReason;
    },
    onHudUpdate: (hud) => {
      lastHud = hud;
    },
  });

  hunt.startCampaignLevel(1);
  assert.equal(hunt.getPhase(), 'playing');
  assert.equal(lastHud?.playStyle, 'hunt3d');
  assert.equal(lastHud?.maxBites, 3);
  assert.equal(lastHud?.bulletsRemaining, 18);
  assert.equal(lastHud?.weaponKind, 'blaster');
  assert.ok(Boolean(lastHud?.miniMap) && (lastHud?.miniMap?.blocks.length ?? 0) >= 2);
  assert.ok((lastHud?.timeLeftSec ?? 0) >= 90);

  // ADS Scope zoom toggle works cleanly
  hunt.toggleScopeZoom(true);
  assert.equal(lastHud?.adsZoom, true);
  hunt.toggleScopeZoom(false);
  assert.equal(lastHud?.adsZoom, false);

  // Hitting a mosquito with the Electric Bat charges the Bat Battery (+25%) without spending gun bullets!
  const hInt = hunt as unknown as {
    playerX: number;
    playerY: number;
    playerZ: number;
    weaponKind: 'blaster' | 'shotgun' | 'carbine';
    bugs: Array<{ x: number; y: number; z: number; hp: number; knockedOut: boolean }>;
    batChargePct: number;
    bulletsRemaining: number;
    timeLeftSec: number;
    updateSimulation: (dt: number) => void;
    triggerGameOver: (r: 'bites' | 'time') => void;
  };
  hInt.batChargePct = 0;
  hInt.bugs[0].x = hInt.playerX + 1.0;
  hInt.bugs[0].y = hInt.playerY + 1.4;
  hInt.bugs[0].z = hInt.playerZ;
  hInt.bugs[0].hp = 3;
  hInt.bugs[0].knockedOut = false;

  hunt.swingElectricBat();
  assert.ok(hInt.batChargePct >= 25, 'Electric Bat hit should charge batChargePct by at least 25%');
  assert.equal(lastHud?.bulletsRemaining, 18, 'Electric Bat swing must preserve gun bullets');

  // Shotgun fires 5-pellet burst while costing only 1 bullet
  hInt.weaponKind = 'shotgun';
  hunt.shootBlasterAt();
  assert.equal(lastHud?.weaponKind, 'shotgun');
  assert.equal(lastHud?.bulletsRemaining, 17);

  // Switch Bite Limit to 5 and launch City stage 2 (and Shrink Zone stage 3)
  storage.setHuntBiteLimit(5);
  hunt.startCampaignLevel(3);
  assert.equal(lastHud?.maxBites, 5);
  assert.ok((lastHud?.zoneRadius ?? 0) > 0, 'Stage 3 should emit shrinking Safe Zone radius');

  // Verify bite limit death triggers 'bites' loseReason and timeout triggers 'time' loseReason
  hInt.triggerGameOver('bites');
  assert.equal(lastLoseReason, 'bites');

  // Verify HUD Customizer layout persistence & presets
  const claw = storage.applyHudPreset('claw');
  assert.ok(claw.shoot.yPct < 50, 'Claw preset puts fire button in upper zone');
  storage.setHudLayout({ ...claw, shoot: { xPct: 45, yPct: 55, scale: 1.3, alpha: 0.75 } });
  const loadedHud = storage.getHudLayout();
  assert.equal(loadedHud.shoot.xPct, 45);
  assert.equal(loadedHud.shoot.scale, 1.3);
  storage.applyHudPreset('default');

  hunt.startCampaignLevel(1);
  hInt.timeLeftSec = 0.01;
  hInt.updateSimulation(0.05);
  assert.equal(hunt.getPhase(), 'game_over');
  assert.equal(lastLoseReason, 'time');

  hunt.setSuspended(true);

  // RunnerHeroRig must visibly swing Electric Bat & slash arc even when standing still ('idle')
  const rig = new RunnerHeroRig('grandpa');
  rig.updatePose(0.016, {
    mode: 'idle',
    elapsedSec: 1.0,
    jumpY: 0,
    jumpVelY: 0,
    lateralLean: 0,
    swingProgress: 0.5,
    shootRecoil: 0,
    aimYaw: 0,
    aimPitch: 0,
    shockwaveReady: false,
  });
  const rigInt = rig as unknown as { shoulderR: THREE.Group };
  assert.ok(rigInt.shoulderR.rotation.x > 1.0, 'Idle bat swing must animate right arm shoulderR forward');
  assert.ok(
    (rig.slashArcMesh.material as THREE.MeshBasicMaterial).opacity > 0.5,
    'Idle bat swing must make electric slashArcMesh visible'
  );
});

test('Rewarded ads: a second request while one is running is refused, so a reward is never paid twice', async () => {
  const { adManager } = await import('../src/services/AdManager');
  const w = globalThis.window as unknown as { adBreak?: (opts: Record<string, unknown>) => void };
  let finishFirst: (() => void) | null = null;
  let adsStarted = 0;
  w.adBreak = (opts) => {
    adsStarted += 1;
    (opts.beforeReward as (show: () => void) => void)(() => {});
    (opts.adViewed as () => void)();
    finishFirst = opts.adBreakDone as () => void;
  };
  try {
    const first = adManager.showRewardedAd('first tap');
    // Without the guard the second call starts a second ad and never settles here, so cap the wait.
    const second = await Promise.race([
      adManager.showRewardedAd('second tap'),
      new Promise<string>((resolve) => setTimeout(() => resolve('still waiting: a second ad was started'), 300)),
    ]);
    assert.equal(second, false, 'second tap while the ad is loading is refused');
    assert.equal(adsStarted, 1, 'only one ad was started');
    assert.ok(finishFirst, 'first ad is running');
    finishFirst!();
    assert.equal(await first, true, 'first ad still pays its reward');
    const next = adManager.showRewardedAd('later tap');
    finishFirst!();
    assert.equal(await next, true, 'a new ad can play once the first has closed');
    assert.equal(adsStarted, 2);
  } finally {
    delete w.adBreak;
  }
});

test('StorageService: AR rounds pay coins once, keep the best score and survive a reload', () => {
  memStorage.clear();
  const s = new StorageService();
  const coinsBefore = s.getData().coins;
  const first = s.recordArRun({ score: 1800, kills: 14, survived: false });
  assert.equal(first.coins, 21);
  assert.equal(first.isBest, true);
  assert.equal(s.getData().coins, coinsBefore + 21);
  const second = s.recordArRun({ score: 900, kills: 6, survived: true });
  assert.equal(second.isBest, false, 'a lower score is not a new best');
  assert.equal(second.coins, 24);
  const reloaded = new StorageService();
  assert.equal(reloaded.getData().arBestScore, 1800);
  assert.equal(reloaded.getData().arTotalKills, 20);
  assert.equal(reloaded.getData().arRuns, 2);
  localStorage.setItem('sleep_swatter_save_v2', JSON.stringify({ ...reloaded.getData(), arBestScore: -50, arRuns: 'x' }));
  const cleaned = new StorageService();
  assert.equal(cleaned.getData().arBestScore, 0, 'bad saved values are cleaned');
  assert.equal(cleaned.getData().arRuns, 0);
});

test('ARHuntEngine: centre shots kill and score, misses reset the combo, bites end the round, a clean round lasts 60 s', async () => {
  const { ARHuntEngine } = await import('../src/engine/ARHuntEngine');
  const { AR_ROUND_SEC, AR_MAX_HEARTS } = await import('../src/engine/arMath');
  const fakeCanvas = {
    clientWidth: 960,
    clientHeight: 540,
    width: 960,
    height: 540,
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as HTMLCanvasElement;
  let ended: { score: number; kills: number; survived: boolean; bitesTaken: number; bossDefeated: boolean } | null = null;
  let lastHud: { hearts: number; combo: number; score: number; bossHealth: number | null } | null = null;
  let bites = 0;
  const engine = new ARHuntEngine(fakeCanvas, {
    onHud: (h) => (lastHud = h),
    onPopup: () => {},
    onBite: () => (bites += 1),
    onShot: () => {},
    onEnd: (s) => (ended = s),
  });
  type Bug = { yaw: number; elev: number; baseElev: number; dist: number; diving: boolean; kind: string; hp: number };
  const e = engine as unknown as {
    bugs: Bug[];
    spawnBug(kind: string): void;
    placeBug(b: Bug): void;
    bossSpawned: boolean;
  };
  const putInFront = (b: Bug, dist = 2.5) => {
    b.yaw = 0;
    b.elev = 0;
    b.baseElev = 0;
    b.dist = dist;
    e.placeBug(b);
  };

  engine.start();
  e.bugs = [];
  e.spawnBug('normal');
  putInFront(e.bugs[0]);
  engine.fire();
  assert.equal(e.bugs.length, 0, 'a centre shot kills the mosquito in front');
  assert.equal(lastHud!.score, 100);
  assert.equal(lastHud!.combo, 1);

  e.spawnBug('normal');
  e.bugs[0].yaw = Math.PI; // behind the player
  e.placeBug(e.bugs[0]);
  engine.fire();
  assert.equal(e.bugs.length, 1, 'the shot misses a mosquito behind you');
  assert.equal(lastHud!.combo, 0, 'a miss resets the combo');

  e.spawnBug('tank');
  const tank = e.bugs[1];
  putInFront(tank, 2.0);
  e.bugs[0].dist = 3.5; // keep the other one away
  engine.fire();
  assert.equal(tank.hp, 1, 'armoured mosquitoes take two hits');
  engine.fire();
  assert.ok(!e.bugs.includes(tank), 'second hit kills the armoured one');

  // Three mosquitoes reach the player: three bites end the round.
  for (let i = 0; i < AR_MAX_HEARTS; i++) {
    e.bugs = [];
    e.spawnBug('normal');
    putInFront(e.bugs[0], 0.5);
    e.bugs[0].diving = true;
    for (let s = 0; s < 40 && !ended; s++) engine.updateSimulation(0.05);
  }
  assert.equal(bites, AR_MAX_HEARTS);
  assert.ok(ended, 'round ends after the last heart');
  assert.equal(ended!.survived, false);
  assert.equal(ended!.bitesTaken, AR_MAX_HEARTS);
  assert.equal(engine.getPhase(), 'ended');

  // A clean round: clear the room every step, the King still arrives, and time runs out.
  ended = null;
  engine.start();
  let sawBoss = false;
  for (let s = 0; s < (AR_ROUND_SEC + 1) * 20 && !ended; s++) {
    engine.updateSimulation(0.05);
    if (e.bugs.some((b) => b.kind === 'boss')) sawBoss = true;
    e.bugs = [];
  }
  assert.ok(sawBoss, 'the King mosquito arrives during the round');
  assert.ok(ended, 'the round ends when time is up');
  assert.equal(ended!.survived, true);
  engine.destroy();
});
test('ARHuntEngine Guard Dadaji: mosquitoes go for Dadaji, missed shots wake him, bites end the round', async () => {
  const { ARHuntEngine, GUARD_MISS_NOISE } = await import('../src/engine/ARHuntEngine');
  const fakeCanvas = {
    clientWidth: 960,
    clientHeight: 540,
    width: 960,
    height: 540,
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as HTMLCanvasElement;
  let ended: { survived: boolean; wokeUp: boolean; mode: string; bitesTaken: number } | null = null;
  let lastHud: { noise: number | null; mode: string; hearts: number } | null = null;
  const engine = new ARHuntEngine(fakeCanvas, {
    onHud: (h) => (lastHud = h),
    onPopup: () => {},
    onBite: () => {},
    onShot: () => {},
    onEnd: (s) => (ended = s),
  });
  type Bug = { yaw: number; elev: number; baseElev: number; dist: number; diving: boolean; root: { position: { x: number; y: number; z: number } } };
  const e = engine as unknown as { bugs: Bug[]; spawnBug(kind: string): void; placeBug(b: Bug): void; center: { x: number; y: number; z: number } };

  engine.start('guard');
  assert.equal(lastHud!.mode, 'guard');
  assert.equal(lastHud!.noise, 0, 'guard mode shows the noise meter');
  assert.ok(e.center.z < -1 && e.center.y < 0, 'Dadaji lies ahead of the player and below eye level');

  // A mosquito orbits Dadaji, not the player.
  e.bugs = [];
  e.spawnBug('normal');
  const b = e.bugs[0];
  b.dist = 1.5;
  b.elev = 0;
  b.baseElev = 0;
  e.placeBug(b);
  const p = b.root.position;
  const fromDadaji = Math.hypot(p.x - e.center.x, p.y - e.center.y, p.z - e.center.z);
  assert.ok(Math.abs(fromDadaji - 1.5) < 1e-6, 'positioned around Dadaji');

  // Diving onto Dadaji bites him.
  b.dist = 0.5;
  b.diving = true;
  for (let s = 0; s < 40 && e.bugs.length; s++) engine.updateSimulation(0.05);
  assert.equal(lastHud!.hearts, 2, 'Dadaji got bitten');

  // Shots that miss (nothing in the crosshair) are loud; enough of them wake Dadaji.
  e.bugs = [];
  const missesToWake = Math.ceil(100 / GUARD_MISS_NOISE);
  for (let i = 0; i < missesToWake && !ended; i++) engine.fire();
  assert.ok(ended, 'the round ends when Dadaji wakes');
  assert.equal(ended!.wokeUp, true);
  assert.equal(ended!.survived, false);
  assert.equal(ended!.mode, 'guard');

  // Hunt mode has no noise meter and misses never end the round.
  ended = null;
  engine.start('hunt');
  assert.equal(lastHud!.noise, null);
  e.bugs = [];
  for (let i = 0; i < 10; i++) engine.fire();
  assert.equal(ended, null, 'misses are free in the free hunt');
  engine.destroy();
});

test('Levels: every stage of all three games is winnable on bullets, gets harder in order, and has bosses at 5 and 10', () => {
  const games = [
    { name: 'Sleep Watch', count: TOTAL_CAMPAIGN_LEVELS, get: (i: number) => getLevelConfig(i) },
    { name: 'Night Run', count: TOTAL_RUNNER_LEVELS, get: (i: number) => getRunnerLevelConfig(i) },
    { name: 'Mosquito Hunt', count: TOTAL_HUNT_LEVELS, get: (i: number) => getHuntLevelConfig(i) },
  ];
  for (const g of games) {
    let prev: ReturnType<typeof getLevelConfig> | null = null;
    for (let i = 1; i <= g.count; i++) {
      const c = g.get(i);
      const where = `${g.name} level ${i}`;
      assert.ok(c.bulletBudget >= c.targetKills * 1.5, `${where}: ${c.bulletBudget} bullets for ${c.targetKills} kills leaves too little room for misses`);
      const w = c.weights;
      const parts = [w.normal, w.ninja, w.tank, w.singer, w.splitter ?? 0];
      assert.ok(parts.every((p) => p >= 0) && parts.reduce((a, b) => a + b, 0) > 0, `${where}: spawn weights`);
      assert.ok(c.maxHearts >= 3 && c.maxConcurrent >= 1 && c.spawnIntervalMs >= 400, `${where}: sane hearts/spawns`);
      assert.equal(c.isBossLevel, i === 5 || i === 10, `${where}: boss levels are 5 and 10`);
      if (prev) {
        assert.ok(c.targetKills >= prev.targetKills, `${where}: target never drops`);
        assert.ok(c.speedMultiplier >= prev.speedMultiplier, `${where}: mosquitoes never get slower`);
        assert.ok(c.spawnIntervalMs <= prev.spawnIntervalMs, `${where}: spawns never get slower`);
      }
      prev = c;
    }
  }
  // Endless nights keep the same guarantees as they climb.
  for (let i = TOTAL_CAMPAIGN_LEVELS + 1; i <= TOTAL_CAMPAIGN_LEVELS + 20; i++) {
    const c = getLevelConfig(i);
    assert.ok(c.bulletBudget >= c.targetKills * 1.5, `Endless night ${i}: bullets`);
    assert.ok(c.speedMultiplier <= 1.85 && c.dodgeChance <= 0.42 && c.maxConcurrent <= 11, `Endless night ${i}: capped difficulty`);
  }
});

test('Probability: mosquito types spawn in the proportions each night sets', () => {
  memStorage.clear();
  const engine = new GameEngine(createMockCanvas(), {
    onPhaseChange: () => {},
    onHudUpdate: () => {},
    onAchievementUnlock: () => {},
  });
  const e = engine as unknown as { level: ReturnType<typeof getLevelConfig>; pickMosquitoKind(): string };
  for (const night of [1, 3, 7, 10]) {
    e.level = getLevelConfig(night);
    const w = e.level.weights;
    const total = w.normal + w.ninja + w.tank + w.singer + (w.splitter ?? 0);
    const counts: Record<string, number> = {};
    const N = 20000;
    for (let i = 0; i < N; i++) {
      const k = e.pickMosquitoKind();
      counts[k] = (counts[k] ?? 0) + 1;
    }
    for (const kind of ['normal', 'ninja', 'tank', 'singer', 'splitter'] as const) {
      const expected = (w[kind] ?? 0) / total;
      const actual = (counts[kind] ?? 0) / N;
      assert.ok(Math.abs(actual - expected) < 0.02, `Night ${night} ${kind}: expected ${(expected * 100).toFixed(1)}%, got ${(actual * 100).toFixed(1)}%`);
      if (expected === 0) assert.equal(counts[kind] ?? 0, 0, `Night ${night}: no ${kind} when its weight is 0`);
    }
  }
  engine.destroy();
});

test('City map service (OpenStreetMap): offline falls back to the built-in city, a real reply builds streets, thin replies are ignored', async () => {
  const { realCityMapService } = await import('../src/services/RealCityMapService');
  const w = globalThis.window as unknown as { setTimeout?: typeof setTimeout };
  w.setTimeout ??= setTimeout;
  const realFetch = globalThis.fetch;
  try {
    // Offline: every request fails, the built-in blueprint is used and nothing throws.
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    const offline = await realCityMapService.fetchLiveOsmCity('Mumbai');
    assert.notEqual(offline.source, 'osm_live', 'offline keeps the built-in city');
    assert.ok(offline.buildings.length > 0);

    // A real-looking reply: 4 square buildings away from the spawn plaza and one road.
    const nodes: Array<{ type: 'node'; id: number; lat: number; lon: number }> = [];
    const ways: Array<{ type: 'way'; id: number; nodes: number[]; tags: Record<string, string> }> = [];
    const base = { lat: 18.9389, lng: 72.8258 }; // the service's preset centre for Mumbai
    let nid = 1;
    const square = (dLat: number, dLng: number) => {
      const ids: number[] = [];
      for (const [a, b] of [[0, 0], [0, 0.00012], [0.00012, 0.00012], [0.00012, 0]]) {
        nodes.push({ type: 'node', id: nid, lat: base.lat + dLat + a, lon: base.lng + dLng + b });
        ids.push(nid++);
      }
      return ids;
    };
    ways.push({ type: 'way', id: 100, nodes: square(0.0002, 0.0002), tags: { building: 'yes' } });
    ways.push({ type: 'way', id: 101, nodes: square(-0.0003, 0.0002), tags: { building: 'commercial' } });
    ways.push({ type: 'way', id: 102, nodes: square(0.0002, -0.0003), tags: { building: 'yes', 'building:levels': '5' } });
    ways.push({ type: 'way', id: 103, nodes: square(-0.0003, -0.0003), tags: { building: 'yes' } });
    nodes.push({ type: 'node', id: 900, lat: base.lat - 0.0004, lon: base.lng }, { type: 'node', id: 901, lat: base.lat + 0.0004, lon: base.lng });
    ways.push({ type: 'way', id: 104, nodes: [900, 901], tags: { highway: 'residential' } });
    let requests = 0;
    globalThis.fetch = (async () => {
      requests += 1;
      return new Response(JSON.stringify({ elements: [...nodes, ...ways] }), { status: 200 });
    }) as typeof fetch;
    const live = await realCityMapService.fetchLiveOsmCity('Mumbai');
    assert.equal(requests, 1, 'one request when the first server answers');
    assert.equal(live.source, 'osm_live');
    assert.equal(live.buildings.length, 4);
    assert.ok(live.buildings.some((b) => b.levels === 5), 'building heights come from the map');
    assert.ok(live.roads.length >= 1);
    assert.equal(realCityMapService.getCityBlueprint('Mumbai').source, 'osm_live', 'the live map is cached for next time');

    // Too few buildings: keep what we had instead of an empty city.
    globalThis.fetch = (async () => new Response(JSON.stringify({ elements: [...nodes.slice(0, 4), ways[0]] }), { status: 200 })) as typeof fetch;
    const thin = await realCityMapService.fetchLiveOsmCity('Delhi');
    assert.notEqual(thin.source, 'osm_live');
  } finally {
    globalThis.fetch = realFetch;
  }
});


test('Swarm Party engine: same seed gives every phone the same insects in the same order; new insects behave', async () => {
  const { ARHuntEngine } = await import('../src/engine/ARHuntEngine');
  const { arWaveAt } = await import('../src/engine/arMath');
  const canvas = { clientWidth: 960, clientHeight: 540, width: 960, height: 540, addEventListener: () => {}, removeEventListener: () => {} } as unknown as HTMLCanvasElement;
  const kills: Array<[string, number]> = [];
  const make = () => new ARHuntEngine(canvas, { onHud: () => {}, onPopup: () => {}, onBite: () => {}, onShot: () => {}, onEnd: () => {}, onKill: (k, p) => kills.push([k, p]) });
  type Bug = { kind: string; hp: number; yaw: number; elev: number; baseElev: number; dist: number };
  const spawnOrder = (seed: number) => {
    const e = make();
    const ei = e as unknown as { bugs: Bug[]; spawnBug(kind: string): void; pickKind(w: unknown): string; rand: () => number };
    e.start('hunt', seed);
    const kinds: string[] = [];
    for (let i = 0; i < 40; i++) {
      const kind = ei.pickKind(arWaveAt(45));
      ei.spawnBug(kind);
      kinds.push(kind);
    }
    e.destroy();
    return kinds;
  };
  const a = spawnOrder(2024);
  assert.deepEqual(a, spawnOrder(2024), 'same seed, same swarm on every phone');
  assert.notDeepEqual(a, spawnOrder(7), 'another match gets another swarm');
  for (const insect of ['fly', 'moth', 'cockroach']) assert.ok(spawnOrder(2024).concat(spawnOrder(99), spawnOrder(5)).includes(insect), insect + ' joins the swarm');

  const e = make();
  const ei = e as unknown as { bugs: Bug[]; spawnBug(kind: string): void; placeBug(b: Bug): void };
  e.start('hunt', 1);
  ei.bugs = [];
  ei.spawnBug('cockroach');
  const roach = ei.bugs[0];
  Object.assign(roach, { yaw: 0, elev: 0, baseElev: 0, dist: 2.2 });
  ei.placeBug(roach);
  e.fire();
  assert.equal(roach.hp, 1, 'cockroaches take two hits');
  e.fire();
  assert.equal(ei.bugs.length, 0);
  assert.deepEqual(kills.at(-1), ['cockroach', 250], 'the kill is reported for the party scoreboard');
  e.destroy();
});
