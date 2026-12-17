// Plays every level of every mode in headless Chrome and reports what happened.
//
//   node scripts/playtest-all-levels.mjs            (all levels, ~15 minutes)
//   node scripts/playtest-all-levels.mjs --quick    (levels 1, 5 and 10 of each game)
//
// For each level: did it start, how did it end within the time limit (won / lost / still going),
// kills, frames per second, page errors, HUD elements overlapping each other, and one screenshot
// (for checking camera angles) saved to node_modules/.cache/playtest/. A bot aims and fires through
// the games' own aim and shot functions (Hunt also turns to face the nearest mosquito), so results
// show that levels can be played and won, not how hard they feel to a person.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const QUICK = process.argv.includes('--quick');
const WORKSPACE = path.resolve('.');
const BUILD_DIR = path.join(WORKSPACE, 'node_modules/.cache/shot-dist');
const OUT_DIR = path.join(WORKSPACE, 'node_modules/.cache/playtest');
const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE_DIR = path.join(WORKSPACE, 'node_modules/.cache/playtest-chrome');
const PLAY_SECONDS = { sleeper: 22, runner: 24, hunt: 26 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LEVELS = QUICK ? [1, 5, 10] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const SAVE = {
  onboardingDone: true,
  highestUnlockedLevel: 10,
  runnerUnlockedLevel: 10,
  huntUnlockedLevel: 10,
  coins: 500,
  stamina: 5,
  lastStaminaUpdatedAt: Date.now(),
  lang: 'hi',
  theme: 'dark',
};

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
};

/** Bot: aims at a live mosquito and fires through the engines' own functions. */
const AUTOPLAY = `(() => {
  if (window.__autoplay) return true;
  let lastShot = 0;
  window.__autoplay = setInterval(() => {
    const ui = window.__ui; if (!ui) return;
    try {
      const now = performance.now();
      if (ui.activeMode === 'sniper') {
        const e = ui.engine;
        if (e.phase !== 'playing' || now - lastShot < 650) return;
        const live = e.mosquitoes.filter((m) => m.hp > 0);
        const target = live.find((m) => m.state === 'diving') || live[0] || (e.bulletsRemaining < 4 ? e.coins[0] : null);
        if (!target) return;
        e.updateAimTarget(target.x, target.y);
        e.fireShot(e.sleeper.aimX, e.sleeper.aimY, e.sleeper.rayEndX, e.sleeper.rayEndY);
        lastShot = now; return;
      }
      const e = ui.activeMode === 'hunt3d' ? ui.hunt3dEngine : ui.runner3dEngine;
      if (!e || e.phase !== 'playing' || !e.bugs.length || now - lastShot < 330) return;
      if (ui.activeMode === 'hunt3d') {
        let near = null, best = Infinity;
        for (const b of e.bugs) { const d = Math.hypot(b.mesh.position.x - e.playerX, b.mesh.position.z - e.playerZ); if (d < best) { best = d; near = b; } }
        if (near) e.yaw = Math.atan2(-(near.mesh.position.x - e.playerX), -(near.mesh.position.z - e.playerZ));
      }
      for (const b of e.bugs) {
        const p = b.mesh.getWorldPosition(b.mesh.position.clone()).project(e.camera);
        if (p.z < 1 && Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.9) { e.shootBlasterAt(p.x, p.y); lastShot = now; break; }
      }
      if ((e.shockwaveCharge >= 100 || e.batChargePct >= 100) && typeof e.swingElectricBat === 'function') e.swingElectricBat();
    } catch (err) { window.__autoplayError = String(err); }
  }, 60);
  return true;
})()`;

/** Visible HUD pieces that overlap each other (they should never cover one another). */
const OVERLAPS = `(() => {
  const els = [...document.querySelectorAll('.hud-pill, .pubg-btn, #hunt-minimap-wrap, .hud-bar .icon-btn')]
    .filter((el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('.hidden'); });
  const name = (el) => el.id || el.className.toString().split(' ').slice(0, 2).join('.');
  const hits = [];
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
    const a = els[i].getBoundingClientRect(), b = els[j].getBoundingClientRect();
    const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (ox > 4 && oy > 4) hits.push(name(els[i]) + ' / ' + name(els[j]));
  }
  const removedTags = ['#hud-mechanic', '#hud-tags', '#hunt-compass', '#hunt-killfeed'].filter((s) => document.querySelector(s));
  return { hits: [...new Set(hits)], removedTags };
})()`;

function build() {
  console.log('Building a test copy of the game...');
  const res = spawnSync(`npx vite build --outDir "${BUILD_DIR}" --emptyOutDir`, {
    cwd: WORKSPACE, env: { ...process.env, VITE_SHOT_HOOKS: '1' }, stdio: 'ignore', shell: true,
  });
  if (res.status !== 0) throw new Error('vite build failed');
}

function serve() {
  const root = path.resolve(BUILD_DIR);
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const clean = decodeURIComponent((req.url || '/').split('?')[0]);
      let f = path.resolve(root, clean === '/' ? 'index.html' : clean.replace(/^\/+/, ''));
      if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function launch(port) {
  fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  const proc = spawn(CHROME_PATH, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${PROFILE_DIR}`, '--no-first-run',
    '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars',
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required',
  ], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
      if (page) return { proc, url: page.webSocketDebuggerUrl };
    } catch { /* starting */ }
    await sleep(150);
  }
  proc.kill();
  throw new Error('Chrome failed to start');
}

async function main() {
  if (!fs.existsSync(CHROME_PATH)) throw new Error(`Chrome not found at ${CHROME_PATH}`);
  build();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { server, port } = await serve();
  const { proc, url } = await launch(9281);
  const ws = new WebSocket(url);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const pending = new Map();
  let pageErrors = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'page error');
    return r.result?.result?.value;
  };
  const shot = async (file) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT_DIR, file), Buffer.from(r.result.data, 'base64'));
  };
  const fps = () => ev(`new Promise((done) => { let n = 0; const t0 = performance.now(); const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else done(n); }; requestAnimationFrame(tick); })`);

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*googlesyndication*', '*doubleclick*', '*openstreetmap*', '*overpass*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 892, height: 412, deviceScaleFactor: 2, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('sleep_swatter_save_v2', ${JSON.stringify(JSON.stringify(SAVE))});` });
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  for (let i = 0; i < 100; i++) { if (await ev(`Boolean(window.__ui) && !document.getElementById('app-loader')`)) break; await sleep(150); }
  await sleep(800);
  await ev(AUTOPLAY);

  const rows = [];
  const games = [
    { game: 'sleeper', mode: 'sniper', engine: 'engine', label: 'Sleep Watch' },
    { game: 'runner', mode: 'runner3d', engine: 'runner3dEngine', label: 'Night Run' },
    { game: 'hunt', mode: 'hunt3d', engine: 'hunt3dEngine', label: 'Mosquito Hunt' },
  ];
  for (const g of games) {
    for (const lvl of [...LEVELS, 'endless']) {
      pageErrors = [];
      const start = lvl === 'endless'
        ? `ui.launchEndlessForGame('${g.game}')`
        : `ui.activeGame = '${g.game}'; ui.setActiveMode('${g.mode}'); ui.${g.engine}.startCampaignLevel(${lvl})`;
      const label = `${g.label} ${lvl === 'endless' ? 'endless' : `level ${lvl}`}`;
      try {
        await ev(`(() => { const ui = window.__ui; ${start}; return true; })()`);
        await sleep(5000);
        const file = `${g.game}-${lvl}.png`;
        await shot(file);
        const overlap = await ev(OVERLAPS);
        const rate = await fps();
        const limit = lvl === 'endless' ? 10 : PLAY_SECONDS[g.game];
        let phase = 'playing';
        for (let t = 6; t < limit; t++) {
          phase = await ev(`window.__ui.${g.engine}.getPhase()`);
          if (phase !== 'playing') break;
          await sleep(1000);
        }
        const kills = await ev(`window.__ui.${g.engine}.kills ?? 0`);
        const outcome = phase === 'level_clear' ? 'won' : phase === 'game_over' ? 'lost' : 'still going';
        rows.push({ level: label, started: true, outcome, kills, fps: rate, overlaps: overlap.hits.join('; ') || '-', oldTags: overlap.removedTags.join(' ') || '-', errors: pageErrors.length, screenshot: file });
        await ev(`(() => { try { window.__ui.${g.engine}.pause(); } catch (e) {} return true; })()`);
      } catch (err) {
        rows.push({ level: label, started: false, outcome: 'crashed', kills: 0, fps: 0, overlaps: '-', oldTags: '-', errors: pageErrors.length + 1, screenshot: '-', detail: String(err).slice(0, 160) });
      }
      console.log(`${label}: ${rows.at(-1).outcome}, ${rows.at(-1).kills} kills, ${rows.at(-1).fps} fps, overlaps: ${rows.at(-1).overlaps}, errors: ${rows.at(-1).errors}`);
    }
  }

  // Camera mode: both games, a short round each.
  for (const mode of ['guard', 'hunt']) {
    pageErrors = [];
    try {
      await ev(`(() => { window.__ui.renderAppHub(); return true; })()`);
      await sleep(500);
      await ev(`document.getElementById('open-ar-hunt').click()`);
      await sleep(500);
      await ev(`document.querySelector('[data-ar-mode="${mode}"]').click()`);
      await ev(`document.querySelector('[data-ar="start-camera"]').click()`);
      await sleep(4000);
      for (let i = 0; i < 12; i++) {
        await ev(`(() => { const e = window.__ui.arScreen.engine; const b = e.bugs[0]; if (b) { const p = b.root.position; e.dragYaw = Math.atan2(-p.x, -p.z); e.dragPitch = Math.atan2(p.y, Math.hypot(p.x, p.z)); e.updateCamera(); e.fire(); } return true; })()`);
        await sleep(500);
      }
      const file = `camera-${mode}.png`;
      await shot(file);
      const rate = await fps();
      const kills = await ev(`window.__ui.arScreen.engine.kills`);
      const phase = await ev(`window.__ui.arScreen.engine.getPhase()`);
      rows.push({ level: `Camera mode: ${mode === 'guard' ? 'Guard Dadaji' : 'Free hunt'}`, started: true, outcome: phase === 'playing' ? 'still going' : phase, kills, fps: rate, overlaps: '-', oldTags: '-', errors: pageErrors.length, screenshot: file });
      await ev(`(() => { window.__ui.arScreen.close(); return true; })()`);
    } catch (err) {
      rows.push({ level: `Camera mode: ${mode}`, started: false, outcome: 'crashed', kills: 0, fps: 0, overlaps: '-', oldTags: '-', errors: pageErrors.length + 1, screenshot: '-', detail: String(err).slice(0, 160) });
    }
    console.log(`${rows.at(-1).level}: ${rows.at(-1).outcome}, ${rows.at(-1).kills} kills, ${rows.at(-1).fps} fps, errors: ${rows.at(-1).errors}`);
  }

  fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(rows, null, 2));
  const crashed = rows.filter((r) => !r.started || r.errors > 0);
  const overlapping = rows.filter((r) => r.overlaps !== '-');
  console.log(`\n${rows.length} levels played. Crashes or page errors: ${crashed.length}. HUD overlaps: ${overlapping.length}. Report and screenshots: ${path.relative(WORKSPACE, OUT_DIR)}`);
  ws.close();
  proc.kill();
  server.close();
  process.exit(crashed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
