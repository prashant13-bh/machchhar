// Captures Play Store screenshots of the current game at 1920 x 1080 (16:9, landscape).
//
//   node scripts/store-screenshots.mjs
//
// 1. Builds a screenshot copy of the game (VITE_SHOT_HOOKS=1 exposes window.__ui) into
//    node_modules/.cache/shot-dist, so the normal dist/ folder is left alone.
// 2. Opens it in headless Chrome at 960 x 540 CSS px with 2x pixels (= 1920 x 1080 images),
//    as a returning player with every level unlocked, and with ad network requests blocked.
// 3. Starts each scene and saves it to store-assets/screenshot-landscape-*.png.
//
// Needs Google Chrome at the usual Windows path (the same one tests/e2e-ui.mjs uses).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const WORKSPACE = path.resolve('.');
const SHOT_DIR = path.join(WORKSPACE, 'node_modules/.cache/shot-dist');
const OUT_DIR = path.join(WORKSPACE, 'store-assets');
const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE_DIR = path.join(WORKSPACE, 'node_modules/.cache/shot-chrome');
const WIDTH = 960;
const HEIGHT = 540;
const SCALE = 2;

/** A returning player: tutorial done, all levels open, plenty of coins and energy. */
const SAVE = {
  onboardingDone: true,
  highestUnlockedLevel: 10,
  runnerUnlockedLevel: 10,
  huntUnlockedLevel: 10,
  coins: 640,
  stamina: 5,
  lastStaminaUpdatedAt: Date.now(),
  lang: 'hi',
  theme: 'dark',
  totalSwatted: 412,
  nickname: 'Chhotu',
  city: 'Bengaluru',
  starsByLevel: { 1: 3, 2: 3, 3: 2, 4: 3 },
  dailyStreak: 3,
};

/**
 * Each scene: how to get there, and how long to let it play before the picture.
 * `run` is evaluated in the page; `ui` is the game's UIController.
 * `until` (optional) is a page expression to wait for (up to 40 s) before `waitMs` starts.
 * While a scene plays, AUTOPLAY below shoots mosquitoes so the picture shows real action.
 */
const SCENES = [
  { file: 'screenshot-landscape-1-sleep-watch.png', run: `ui.tryLaunchCampaign(3, 'sleeper')`, waitMs: 9000 },
  { file: 'screenshot-landscape-2-king-mosquito.png', run: `ui.tryLaunchCampaign(5, 'sleeper')`, waitMs: 11000 },
  { file: 'screenshot-landscape-3-night-run.png', run: `ui.tryLaunchCampaign(3, 'runner')`, waitMs: 9000 },
  { file: 'screenshot-landscape-4-neon-bazaar-run.png', run: `ui.tryLaunchCampaign(4, 'runner')`, waitMs: 9000 },
  { file: 'screenshot-landscape-5-wedding-lane-hunt.png', run: `ui.tryLaunchCampaign(6, 'hunt')`, waitMs: 9000 },
  { file: 'screenshot-landscape-6-power-cut-hunt.png', run: `ui.tryLaunchCampaign(7, 'hunt')`, waitMs: 9000 },
  {
    file: 'screenshot-landscape-7-night-cleared.png',
    run: `ui.tryLaunchCampaign(1, 'sleeper')`,
    until: `window.__ui.engine.getPhase() !== 'playing'`,
    waitMs: 1800,
  },
];

/**
 * Plays for the screenshots: aims at a live mosquito and fires through the engines' own aim and
 * shot functions. Sleep Watch fires every 0.7 s (bullets are limited); the 3D games turn toward the
 * nearest mosquito (Hunt) and shoot any mosquito that is on screen.
 */
const AUTOPLAY = `(() => {
  if (window.__autoplay) return true;
  let lastShot = 0;
  window.__autoplay = setInterval(() => {
    const ui = window.__ui;
    if (!ui) return;
    try {
      const now = performance.now();
      if (ui.activeMode === 'sniper') {
        const e = ui.engine;
        if (e.phase !== 'playing' || now - lastShot < 700) return;
        const live = e.mosquitoes.filter((m) => m.hp > 0);
        const target = live.find((m) => m.state === 'diving') || live[0] || (e.bulletsRemaining < 4 ? e.coins[0] : null);
        if (!target) return;
        e.updateAimTarget(target.x, target.y);
        e.fireShot(e.sleeper.aimX, e.sleeper.aimY, e.sleeper.rayEndX, e.sleeper.rayEndY);
        lastShot = now;
        return;
      }
      const e = ui.activeMode === 'hunt3d' ? ui.hunt3dEngine : ui.runner3dEngine;
      if (!e || e.phase !== 'playing' || !e.bugs.length || now - lastShot < 380) return;
      if (ui.activeMode === 'hunt3d') {
        let near = null;
        let best = Infinity;
        for (const b of e.bugs) {
          const d = Math.hypot(b.mesh.position.x - e.playerX, b.mesh.position.z - e.playerZ);
          if (d < best) { best = d; near = b; }
        }
        if (near) e.yaw = Math.atan2(-(near.mesh.position.x - e.playerX), -(near.mesh.position.z - e.playerZ));
      }
      for (const b of e.bugs) {
        const p = b.mesh.getWorldPosition(b.mesh.position.clone()).project(e.camera);
        if (p.z < 1 && Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.9) {
          e.shootBlasterAt(p.x, p.y);
          lastShot = now;
          break;
        }
      }
    } catch (err) {
      window.__autoplayError = String(err);
    }
  }, 60);
  return true;
})()`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.glb': 'model/gltf-binary',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function buildShotCopy() {
  console.log('Building screenshot copy of the game...');
  const res = spawnSync(`npx vite build --outDir "${SHOT_DIR}" --emptyOutDir`, {
    cwd: WORKSPACE,
    env: { ...process.env, VITE_SHOT_HOOKS: '1' },
    stdio: 'inherit',
    shell: true,
  });
  if (res.status !== 0) throw new Error('vite build failed');
}

function startStaticServer() {
  const root = path.resolve(SHOT_DIR);
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const clean = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.resolve(root, clean === '/' ? 'index.html' : clean.replace(/^\/+/, ''));
      // Serve only files inside the build folder.
      if (!filePath.startsWith(root + path.sep) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(root, 'index.html');
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

async function launchChrome(port) {
  fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  const proc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${PROFILE_DIR}`,
      '--no-first-run',
      '--no-default-browser-check',
      // Draw with the real graphics chip (Direct3D 11) when there is one; software drawing is so
      // slow that game time barely moves. SHOT_GL=swiftshader forces software drawing.
      ...(process.env.SHOT_GL === 'swiftshader'
        ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']),
      '--autoplay-policy=no-user-gesture-required',
      '--hide-scrollbars',
    ],
    { stdio: 'ignore' }
  );
  for (let i = 0; i < 60; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = targets.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return { proc, cdp: new CDPClient(page.webSocketDebuggerUrl) };
    } catch {
      // Chrome still starting
    }
    await sleep(150);
  }
  proc.kill();
  throw new Error('Chrome failed to start');
}

async function evalJs(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) throw new Error(`Page error: ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}`);
  return res.result?.value;
}

async function waitFor(cdp, expression, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evalJs(cdp, expression)) return;
    await sleep(120);
  }
  throw new Error(`Timed out waiting for: ${expression}`);
}

async function main() {
  if (!fs.existsSync(CHROME_PATH)) throw new Error(`Chrome not found at ${CHROME_PATH}`);
  buildShotCopy();
  const { server, port } = await startStaticServer();
  const { proc, cdp } = await launchChrome(9241);
  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Network.setBlockedURLs', {
      urls: ['*googlesyndication*', '*doubleclick*', '*googleads*', '*adservice*', '*openstreetmap*', '*overpass*'],
    });
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: SCALE,
      mobile: true,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    // Seed the save before the game's own scripts run.
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `try { localStorage.setItem('sleep_swatter_save_v2', ${JSON.stringify(JSON.stringify(SAVE))}); } catch (e) {}`,
    });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await waitFor(cdp, `Boolean(window.__ui) && !document.getElementById('app-loader')`);
    await sleep(800);
    const gpu = await evalJs(
      cdp,
      `(() => { const gl = document.createElement('canvas').getContext('webgl'); const ext = gl && gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`
    );
    console.log(`Drawing with: ${gpu}`);

    fs.mkdirSync(OUT_DIR, { recursive: true });
    await evalJs(cdp, AUTOPLAY);
    for (const scene of SCENES) {
      await evalJs(cdp, `(() => { const ui = window.__ui; ${scene.run}; return true; })()`);
      if (scene.until) await waitFor(cdp, scene.until, 40000);
      await sleep(scene.waitMs);
      const fps = await evalJs(
        cdp,
        `new Promise((done) => { let n = 0; const t0 = performance.now(); const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else done(n); }; requestAnimationFrame(tick); })`
      );
      console.log(`  ${scene.file}: ${fps} frames per second`);
      const autoplayError = await evalJs(cdp, `window.__autoplayError || ''`);
      if (autoplayError) console.warn(`  autoplay problem: ${autoplayError}`);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      const out = path.join(OUT_DIR, scene.file);
      fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
      console.log(`Saved ${path.relative(WORKSPACE, out)}`);
      // Leave any running game before the next scene.
      await evalJs(cdp, `(() => { const ui = window.__ui; try { ui.activeEngine.pause?.(); } catch (e) {} return true; })()`);
      await sleep(300);
    }
  } finally {
    cdp.close();
    proc.kill();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
