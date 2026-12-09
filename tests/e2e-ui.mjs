import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';

const WORKSPACE = path.resolve('.');
const DIST_DIR = path.join(WORKSPACE, 'dist');
const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE_DIR = path.join(WORKSPACE, 'node_modules/.cache/e2e-chrome');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let relPath = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      let filePath = path.join(DIST_DIR, relPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html');
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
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
    this.events = [];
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
      } else if (msg.method) {
        this.events.push(msg);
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

async function launchChrome(port = 9231) {
  try {
    fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
  } catch {}
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  const proc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${PROFILE_DIR}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
    ],
    { stdio: 'ignore' }
  );
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) {
        return { proc, cdp: new CDPClient(page.webSocketDebuggerUrl) };
      }
    } catch { }
    await new Promise((r) => setTimeout(r, 150));
  }
  proc.kill();
  throw new Error('Chrome failed to start');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForEl(cdp, id, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await evalJs(cdp, `Boolean(document.getElementById(${JSON.stringify(id)}))`);
    if (ok) return;
    await sleep(80);
  }
  throw new Error(`Timed out waiting for #${id}`);
}

async function evalJs(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  return res.result?.value;
}

async function main() {
  const { server, port } = await startStaticServer();
  const { proc, cdp } = await launchChrome(9231);

  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 412,
      height: 892,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await sleep(120);

    // 1. Verify loading screen appears initially
    const loaderSeen = await evalJs(cdp, `Boolean(document.getElementById('app-loader'))`);
    assert.equal(loaderSeen, true, 'Boot loader #app-loader should be present on initial paint');

    // Wait for loader dismissal & menu hydration
    for (let i = 0; i < 30; i++) {
      const playExists = await evalJs(cdp, `Boolean(document.getElementById('play-btn'))`);
      const loaderGone = await evalJs(cdp, `!document.getElementById('app-loader')`);
      if (playExists && loaderGone) break;
      await sleep(150);
    }

    // 2. Verify Dark Theme is default & colors are genuinely dark
    const themeState = await evalJs(
      cdp,
      `(() => {
        const card = document.querySelector('.card');
        const bodyBg = getComputedStyle(document.body).backgroundColor;
        const cardBg = card ? getComputedStyle(card).backgroundColor : '';
        return {
          theme: document.documentElement.dataset.theme,
          bodyBg,
          cardBg,
          hasPlay: Boolean(document.getElementById('play-btn')),
          hasDaily: Boolean(document.getElementById('claim-daily-btn')),
        };
      })()`
    );
    assert.equal(themeState.theme, 'dark');
    assert.equal(themeState.bodyBg, 'rgb(9, 14, 30)');
    assert.equal(themeState.cardBg, 'rgb(20, 30, 59)');
    assert.equal(themeState.hasPlay, true);
    assert.equal(themeState.hasDaily, true);

    // 3. Verify 10-Night Journey strip, Kannada/Hindi switcher, ad-banner safe spacing, Daily Bonus & Goal Pill
    const langBtnText = await evalJs(cdp, `document.getElementById('menu-lang-btn')?.textContent?.trim()`);
    assert.equal(langBtnText, 'ಕನ್ನಡ', 'Kannada edition should default to Kannada on fresh load');
    await evalJs(cdp, `document.getElementById('menu-lang-btn').click()`);
    await sleep(80);
    assert.equal(
      await evalJs(cdp, `document.getElementById('menu-lang-btn')?.textContent?.trim()`),
      '🇮🇳 हिं'
    );
    await evalJs(cdp, `document.getElementById('menu-lang-btn').click()`);
    await sleep(80);

    const journeyCount = await evalJs(cdp, `document.querySelectorAll('.journey-dot').length`);
    assert.equal(journeyCount, 10, 'Campaign journey strip should show all 10 nights');

    await evalJs(
      cdp,
      `document.body.classList.add('has-ad-banner');
       document.documentElement.style.setProperty('--ad-banner-height', '76px');`
    );
    await sleep(60);
    const footerBottom = await evalJs(
      cdp,
      `document.querySelector('.card').getBoundingClientRect().bottom`
    );
    assert.ok(
      footerBottom <= 892 - 76 + 1,
      `Menu card bottom (${footerBottom}) must stay above 76px AdMob banner on 412x892`
    );

    // Check compact 360x640 viewport keeps AdMob safe bottom clearance & single-row header clear of card
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 360,
      height: 640,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await sleep(80);
    const compactMetrics = await evalJs(
      cdp,
      `(() => {
        const dock = document.querySelector('.screen-backdrop.menu-dock');
        const card = document.querySelector('.screen-backdrop.menu-dock .card');
        const bar = document.querySelector('.hud-bar');
        return {
          padBottom: parseFloat(getComputedStyle(dock).paddingBottom),
          cardBottom: card.getBoundingClientRect().bottom,
          barBottom: bar.getBoundingClientRect().bottom,
          cardTop: card.getBoundingClientRect().top,
        };
      })()`
    );
    assert.ok(
      compactMetrics.padBottom >= 90,
      `Compact 360x640 menu-dock paddingBottom (${compactMetrics.padBottom}) must reserve AdMob space`
    );
    assert.ok(
      compactMetrics.cardTop >= compactMetrics.barBottom - 1,
      `Compact 360x640 cardTop (${compactMetrics.cardTop}) must clear header bar (${compactMetrics.barBottom})`
    );
    assert.ok(
      compactMetrics.cardBottom <= 640 - 76 + 1 || compactMetrics.padBottom >= 90,
      'Compact 360x640 must clear 76px AdMob banner'
    );

    // Check Levels cards on 360x640 never horizontally overlap inside .level-tile-head
    await evalJs(cdp, `document.getElementById('levels-btn').click()`);
    await waitForEl(cdp, 'back-menu-btn');
    const levelCardNoOverlap = await evalJs(
      cdp,
      `(() => {
        const heads = Array.from(document.querySelectorAll('.level-tile-head'));
        return heads.every((h) => {
          const kids = h.querySelectorAll('span');
          if (kids.length < 2) return true;
          const a = kids[0].getBoundingClientRect();
          const b = kids[1].getBoundingClientRect();
          return a.right <= b.left + 1 || a.bottom <= b.top + 1;
        });
      })()`
    );
    assert.equal(levelCardNoOverlap, true, 'Level card header badges must never overlap on 360px Android');
    await evalJs(cdp, `document.getElementById('back-menu-btn').click()`);
    await waitForEl(cdp, 'play-btn');

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 412,
      height: 892,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await evalJs(
      cdp,
      `document.body.classList.remove('has-ad-banner');
       document.documentElement.style.setProperty('--ad-banner-height', '0px');`
    );

    await evalJs(cdp, `document.getElementById('claim-daily-btn').click()`);
    await sleep(100);
    const goalVisible = await evalJs(cdp, `Boolean(document.querySelector('.goal-pill'))`);
    assert.equal(goalVisible, true, 'Goal gradient pill should render after claiming daily bonus');

    // 3b. Verify Profile Modal, nickname persistence, Armory skin unlock & Night 2/4 launch
    await evalJs(
      cdp,
      `(() => {
        const s = JSON.parse(localStorage.getItem('sleep_swatter_save_v2') || '{}');
        s.coins = 120;
        s.highestUnlockedLevel = 4;
        localStorage.setItem('sleep_swatter_save_v2', JSON.stringify(s));
      })()`
    );
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitForEl(cdp, 'menu-profile-btn');
    await evalJs(cdp, `document.getElementById('menu-profile-btn').click()`);
    await waitForEl(cdp, 'profile-nickname-input');
    await evalJs(
      cdp,
      `(() => {
        const input = document.getElementById('profile-nickname-input');
        input.value = 'ChappalBoss';
        document.getElementById('profile-save-btn').click();
      })()`
    );
    await waitForEl(cdp, 'profile-back-btn');
    await evalJs(cdp, `document.querySelector('.skin-tile[data-skin="chappal"]').click()`);
    await sleep(100);
    await evalJs(cdp, `document.getElementById('profile-back-btn').click()`);
    await waitForEl(cdp, 'menu-profile-btn');
    assert.match(
      await evalJs(cdp, `document.getElementById('menu-profile-btn').textContent`),
      /ChappalBoss/
    );
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitForEl(cdp, 'menu-profile-btn');
    assert.match(
      await evalJs(cdp, `document.getElementById('menu-profile-btn').textContent`),
      /ChappalBoss/
    );
    assert.match(
      await evalJs(cdp, `document.querySelector('.card .subtitle').textContent`),
      /Chappal Launcher/
    );

    // Launch Night 2 (flashlight) & Night 4 (fan_wind) cleanly
    await evalJs(cdp, `document.getElementById('levels-btn').click()`);
    await sleep(120);
    await evalJs(cdp, `document.querySelector('.level-tile[data-level="2"]').click()`);
    await sleep(200);
    assert.equal(await evalJs(cdp, `Boolean(document.getElementById('hud-score'))`), true);
    await evalJs(cdp, `document.getElementById('hud-pause-btn').click()`);
    await sleep(120);
    await evalJs(cdp, `document.getElementById('pause-menu-btn').click()`);
    await sleep(120);
    await evalJs(cdp, `document.getElementById('levels-btn').click()`);
    await sleep(120);
    await evalJs(cdp, `document.querySelector('.level-tile[data-level="4"]').click()`);
    await sleep(200);
    assert.equal(await evalJs(cdp, `Boolean(document.getElementById('hud-score'))`), true);
    await evalJs(cdp, `document.getElementById('hud-pause-btn').click()`);
    await sleep(120);
    await evalJs(cdp, `document.getElementById('pause-menu-btn').click()`);
    await sleep(120);

    // 4. Verify Light Theme toggle & persistence across reload, then restore Dark Theme
    await evalJs(cdp, `document.getElementById('menu-theme-btn').click()`);
    await sleep(100);
    assert.equal(await evalJs(cdp, `document.documentElement.dataset.theme`), 'light');
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitForEl(cdp, 'menu-theme-btn');
    assert.equal(await evalJs(cdp, `document.documentElement.dataset.theme`), 'light');
    await evalJs(cdp, `document.getElementById('menu-theme-btn').click()`);
    await sleep(100);
    assert.equal(await evalJs(cdp, `document.documentElement.dataset.theme`), 'dark');

    // 5. Verify gameplay flow: 2D Sniper + 3D Electric Bat Chase -> Pause -> Menu
    await evalJs(cdp, `document.getElementById('play-btn').click()`);
    await sleep(250);
    assert.equal(await evalJs(cdp, `Boolean(document.getElementById('hud-score'))`), true);
    assert.equal(await evalJs(cdp, `Boolean(document.querySelector('#hud-goal .hud-goal-fill'))`), true);
    await evalJs(cdp, `document.getElementById('hud-pause-btn').click()`);
    await sleep(150);
    assert.equal(await evalJs(cdp, `Boolean(document.getElementById('resume-btn'))`), true);
    await evalJs(cdp, `document.getElementById('pause-menu-btn').click()`);
    await sleep(150);
    assert.equal(await evalJs(cdp, `Boolean(document.getElementById('play-btn'))`), true);

    // 5b. Switch to Game 2 (3D Run & Bat), open All-Age Hero Avatar Gallery Modal, unlock Cyber Bhai, and launch 3D Chase
    await evalJs(cdp, `document.getElementById('tab-runner-btn').click()`);
    await waitForEl(cdp, 'hero-picker-row');
    await evalJs(cdp, `document.querySelector('.hero-chip[data-hero="kid"]').click()`);
    await sleep(60);
    assert.equal(
      await evalJs(cdp, `document.querySelector('.hero-chip[data-hero="kid"]').classList.contains('active')`),
      true
    );
    await evalJs(cdp, `document.getElementById('open-heroes-btn').click()`);
    await waitForEl(cdp, 'heroes-play-btn');
    assert.equal(await evalJs(cdp, `document.querySelectorAll('.hero-card').length`), 8);
    await evalJs(cdp, `document.querySelector('.hero-card[data-gallery-hero="cyber"]').click()`);
    await sleep(80);
    assert.equal(
      await evalJs(cdp, `document.querySelector('.hero-card[data-gallery-hero="cyber"]').classList.contains('active')`),
      true
    );
    await evalJs(cdp, `document.getElementById('heroes-play-btn').click()`);
    await sleep(260);
    assert.equal(await evalJs(cdp, `document.body.classList.contains('mode-3d')`), true);
    assert.equal(await evalJs(cdp, `!document.getElementById('runner-canvas').classList.contains('hidden')`), true);
    assert.equal(await evalJs(cdp, `!document.getElementById('hud-bat-btn').classList.contains('hidden')`), true);
    await evalJs(cdp, `document.getElementById('hud-bat-btn').click()`);
    await sleep(100);
    await evalJs(cdp, `document.getElementById('hud-pause-btn').click()`);
    await sleep(120);
    await evalJs(cdp, `document.getElementById('pause-menu-btn').click()`);
    await sleep(150);
    assert.equal(await evalJs(cdp, `document.body.classList.contains('mode-3d')`), false);
    // Verify Game 2 stays on Runner tab cleanly & switch back cleanly to Game 1 (Sleep Watch)
    await waitForEl(cdp, 'play-3d-btn');
    await evalJs(cdp, `document.getElementById('tab-sleeper-btn').click()`);
    await waitForEl(cdp, 'play-btn');

    // 6. Verify Desktop (1280x800) wide theater layout, light theme & language switch
    await evalJs(cdp, `localStorage.clear()`);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitForEl(cdp, 'play-btn');
    const desktopState = await evalJs(
      cdp,
      `(() => ({
        theme: document.documentElement.dataset.theme,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        topBtnText: document.getElementById('desktop-theme-btn')?.textContent?.trim(),
        langBtnExists: Boolean(document.getElementById('desktop-lang-btn')),
        stageWidth: Math.round(document.getElementById('stage-frame').getBoundingClientRect().width),
        cardBg: getComputedStyle(document.querySelector('.card')).backgroundColor,
      }))()`
    );
    assert.equal(desktopState.theme, 'light');
    assert.equal(desktopState.bodyBg, 'rgb(246, 243, 234)');
    assert.equal(desktopState.cardBg, 'rgb(255, 253, 248)');
    assert.equal(desktopState.topBtnText, 'Dark');
    assert.equal(desktopState.langBtnExists, true);
    assert.ok(desktopState.stageWidth >= 700, `Expected wide Desktop stage >= 700px, got ${desktopState.stageWidth}`);

    await evalJs(cdp, `document.getElementById('desktop-theme-btn').click()`);
    await sleep(100);
    assert.equal(await evalJs(cdp, `document.documentElement.dataset.theme`), 'dark');
    assert.equal(
      await evalJs(cdp, `document.getElementById('desktop-theme-btn').textContent.trim()`),
      'Light'
    );

    // 7. Verify no uncaught runtime exceptions occurred
    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    assert.equal(exceptions.length, 0, `Unexpected runtime exceptions: ${JSON.stringify(exceptions)}`);

    console.log('E2E UI, loading screen, mobile dark + desktop light theme, and gameplay flow checks passed!');
  } finally {
    try { cdp.close(); } catch {}
    try { proc.kill('SIGKILL'); } catch {}
    try { server.closeAllConnections?.(); server.close(); } catch {}
    try { fs.rmSync(PROFILE_DIR, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
