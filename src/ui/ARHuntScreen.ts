import { ARHuntEngine, type ArHud, type ArMode, type ArPopup, type ArSummary } from '../engine/ARHuntEngine';
import { AR_ROUND_SEC } from '../engine/arMath';
import { audioEngine } from '../services/AudioEngine';
import { nativeBridge } from '../services/NativeBridge';
import { storage } from '../services/Storage';
import { telemetry } from '../services/Telemetry';
import { sheetHead } from './art';
import { PartyController } from './partyController';

/**
 * Screens for AR Mosquito Hunt (camera mode): intro with the camera and safety notes, the in-game
 * HUD drawn over the live camera, pause, and results. Lives in its own full-screen layer so the
 * rest of the UI (Screens.ts) only has to open it and get control back on exit.
 */
export class ARHuntScreen {
  private layer: HTMLDivElement | null = null;
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private engine: ARHuntEngine | null = null;
  private cameraNote = '';
  private hintTimer: number | null = null;
  /** Which camera game: guard sleeping Dadaji (default) or the free hunt. */
  private mode: ArMode = 'guard';
  /** The intro choice: one of the solo games, or a Swarm Party with friends. */
  private choice: ArMode | 'party' = 'guard';
  private party: PartyController | null = null;
  private partyTimer: number | null = null;

  private readonly onBack = (e: Event): void => {
    if (!this.layer) return;
    e.stopImmediatePropagation();
    if (this.engine?.getPhase() === 'playing' && !this.party) this.pauseRound();
    else this.close();
  };

  private readonly onVisibility = (): void => {
    if (document.hidden && this.engine?.getPhase() === 'playing') this.pauseRound();
  };

  private readonly onResize = (): void => this.engine?.resize();

  constructor(private readonly onExit: () => void) {}

  open(): void {
    if (this.layer) return;
    const layer = document.createElement('div');
    layer.className = 'ar-layer';
    layer.innerHTML = `
      <div class="ar-room" aria-hidden="true"></div>
      <video class="ar-video" playsinline muted autoplay></video>
      <canvas class="ar-canvas" aria-label="Your room with mosquitoes"></canvas>
      <div class="ar-hud hidden" aria-live="polite">
        <div class="ar-tl">
          <button class="ar-round ar-round--small ar-pause" type="button" data-ar="pause" aria-label="Pause"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg></button>
          <span class="ar-time" data-ar="time"></span>
        </div>
        <div class="ar-tc">
          <span class="ar-chip ar-noise hidden" data-ar="noise" role="meter" aria-label="Noise" aria-valuemin="0" aria-valuemax="100"><span>Noise</span><i><b data-ar="noise-fill"></b></i></span>
          <span class="ar-chip ar-party hidden" data-ar="party" aria-label="Party scoreboard"></span>
        </div>
        <div class="ar-tr">
          <span class="ar-score" data-ar="score"></span>
          <span class="ar-combo hidden" data-ar="combo"></span>
        </div>
        <div class="ar-health" role="meter" aria-label="Hearts">
          <span class="ar-health-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z" fill="currentColor"/></svg></span>
          <div class="ar-health-bar" data-ar="hearts"></div>
        </div>
        <div class="ar-ammo" aria-label="Ammo">
          <span class="ar-ammo-count" data-ar="ammo-count"></span>
          <div class="ar-ammo-bar" data-ar="ammo-bar"></div>
        </div>
        <div class="ar-boss hidden" data-ar="boss"><span>King mosquito</span><i><b data-ar="boss-fill"></b></i></div>
        <div class="ar-crosshair" data-ar="crosshair" aria-hidden="true"></div>
        <div class="ar-arrows" data-ar="arrows" aria-hidden="true"></div>
        <div class="ar-popups" data-ar="popups" aria-hidden="true"></div>
        <p class="ar-hint" data-ar="hint"></p>
        <button class="ar-round ar-bomb" type="button" data-ar="bomb" aria-label="Zap bomb"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2.5 5 13.6h6l-1.4 7.9 8.9-11.6h-6z" fill="currentColor"/></svg><span class="ar-badge" data-ar="bomb-count">0</span></button>
        <button class="ar-round ar-aim" type="button" data-ar="aim" aria-label="Aim: hold to look down the sight">AIM</button>
        <button class="ar-round ar-round--small ar-reload" type="button" data-ar="reload" aria-label="Reload"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.05-4.95" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M19.5 4.5v4.2h-4.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button class="ar-round ar-fire" type="button" data-ar="fire">FIRE</button>
      </div>
      <div class="ar-sheet-wrap" data-ar="sheet"></div>
    `;
    document.body.appendChild(layer);
    document.body.classList.add('ar-open');
    this.layer = layer;
    this.video = layer.querySelector('.ar-video');

    window.addEventListener('machchhar:back', this.onBack, { capture: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('resize', this.onResize);

    layer.querySelector('[data-ar="fire"]')?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.engine?.fire();
    });
    layer.querySelector('[data-ar="pause"]')?.addEventListener('click', () => this.pauseRound());
    const aim = layer.querySelector('[data-ar="aim"]');
    const aimOn = (e: Event) => {
      e.stopPropagation();
      this.engine?.setAiming(true);
    };
    const aimOff = () => this.engine?.setAiming(false);
    aim?.addEventListener('pointerdown', aimOn);
    aim?.addEventListener('pointerup', aimOff);
    aim?.addEventListener('pointercancel', aimOff);
    aim?.addEventListener('pointerleave', aimOff);
    layer.querySelector('[data-ar="reload"]')?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.engine?.reload();
    });
    layer.querySelector('[data-ar="bomb"]')?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.engine?.useBomb();
    });

    this.showIntro();
  }

  close(): void {
    if (!this.layer) return;
    this.party?.close();
    this.party = null;
    if (this.partyTimer !== null) window.clearInterval(this.partyTimer);
    this.partyTimer = null;
    this.engine?.destroy();
    this.engine = null;
    this.stopCamera();
    if (this.hintTimer !== null) window.clearTimeout(this.hintTimer);
    window.removeEventListener('machchhar:back', this.onBack, { capture: true });
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('resize', this.onResize);
    this.layer.remove();
    this.layer = null;
    document.body.classList.remove('ar-open', 'ar-camera-on');
    this.onExit();
  }

  private el<T extends HTMLElement = HTMLElement>(name: string): T | null {
    return this.layer?.querySelector(`[data-ar="${name}"]`) as T | null;
  }

  private setSheet(html: string): void {
    const sheet = this.el('sheet');
    if (!sheet) return;
    sheet.innerHTML = html;
    sheet.classList.toggle('hidden', html === '');
  }

  private showIntro(): void {
    this.layer?.querySelector('.ar-hud')?.classList.add('hidden');
    const best = storage.getData().arBestScore;
    const canUseCamera = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
    this.setSheet(`
      <div class="card ui-sheet ui-lobby--ar ar-sheet">
        ${sheetHead('camera', '<p class="ui-sheet-kicker">New: camera mode</p><h2 class="ui-sheet-title">Mosquitoes in your room</h2>')}
        <div class="ui-seg ar-modes" role="radiogroup" aria-label="Camera game">
          <button type="button" role="radio" data-ar-mode="guard" aria-checked="${this.choice === 'guard'}">Guard Dadaji</button>
          <button type="button" role="radio" data-ar-mode="hunt" aria-checked="${this.choice === 'hunt'}">Free hunt</button>
          <button type="button" role="radio" data-ar-mode="party" aria-checked="${this.choice === 'party'}">Party with friends</button>
        </div>
        <p class="ui-sheet-sub" data-ar="mode-sub">${this.modeSummary()}</p>
        <ul class="ar-points">
          <li>Your camera picture stays on your phone. Nothing is recorded or sent.</li>
          <li>Stay in one spot and keep clear of stairs and furniture while you turn.</li>
        </ul>
        ${best > 0 ? `<p class="ui-result-rank">Your best: <strong>${best.toLocaleString()}</strong></p>` : ''}
        <div class="ui-result-actions" data-ar="solo-actions" ${this.choice === 'party' ? 'hidden' : ''}>
          ${canUseCamera ? '<button class="ui-btn ui-btn--ar ui-btn--play" type="button" data-ar="start-camera">Start with camera</button>' : ''}
          <button class="ui-btn ${canUseCamera ? 'ui-btn--ghost' : 'ui-btn--ar ui-btn--play'}" type="button" data-ar="start-plain">Play without camera</button>
        </div>
        <div class="party-join" data-ar="party-actions" ${this.choice === 'party' ? '' : 'hidden'}>
          <label class="party-field"><span>Your name</span><input data-ar="party-name" maxlength="16" autocomplete="nickname" value="${storage.getData().nickname.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)}"></label>
          <div class="ui-result-actions">
            <button class="ui-btn ui-btn--ar ui-btn--play" type="button" data-ar="party-create">Create a room</button>
          </div>
          <div class="party-join-row">
            <label class="party-field"><span>Friend's room code</span><input data-ar="party-code" maxlength="4" autocapitalize="characters" autocomplete="off" placeholder="ABCD"></label>
            <button class="ui-btn ui-btn--ghost" type="button" data-ar="party-join">Join</button>
          </div>
          <p class="ui-result-next hidden" data-ar="party-error" role="alert"></p>
        </div>
        <div class="ui-lobby-secondary">
          <button class="ui-textbtn" type="button" data-ar="back">Back</button>
        </div>
      </div>
    `);
    this.layer?.querySelectorAll<HTMLButtonElement>('[data-ar-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUiClick();
        const picked = btn.dataset.arMode;
        this.choice = picked === 'hunt' || picked === 'party' ? picked : 'guard';
        if (this.choice !== 'party') this.mode = this.choice;
        this.el('solo-actions')?.toggleAttribute('hidden', this.choice === 'party');
        this.el('party-actions')?.toggleAttribute('hidden', this.choice !== 'party');
        this.layer?.querySelectorAll('[data-ar-mode]').forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
        const sub = this.el('mode-sub');
        if (sub) sub.textContent = this.modeSummary();
      });
    });
    this.el('party-create')?.addEventListener('click', () => void this.openParty(null));
    this.el('party-join')?.addEventListener('click', () => void this.openParty(this.el<HTMLInputElement>('party-code')?.value ?? ''));
    this.el('start-camera')?.addEventListener('click', () => void this.begin(true));
    this.el('start-plain')?.addEventListener('click', () => void this.begin(false));
    this.el('back')?.addEventListener('click', () => this.close());
  }

  private modeSummary(): string {
    if (this.choice === 'party') {
      return 'Play with friends in the same room. Each of you holds a phone: everyone joins one room code and shoots the same swarm of mosquitoes and insects at the same time. Most points in 60 seconds wins, or play in two teams.';
    }
    return this.mode === 'guard'
      ? `Dadaji is asleep on a charpai in your room. Mosquitoes fly at him from all sides: turn your phone to find them and tap to shoot. Missed shots are loud, so too many wake him up. One round is ${AR_ROUND_SEC} seconds; three bites and it is over.`
      : `Mosquitoes fly all around you in your room. Turn your phone to find them and tap to shoot. One round is ${AR_ROUND_SEC} seconds. Three bites and the round is over.`;
  }

  /** Create (code null) or join a Swarm Party room, then show its lobby. */
  private async openParty(code: string | null): Promise<void> {
    audioEngine.unlock();
    audioEngine.playUiClick();
    const name = (this.el<HTMLInputElement>('party-name')?.value ?? '').trim() || 'Player';
    const err = this.el('party-error');
    const party = new PartyController({
      setSheet: (html) => this.setSheet(html),
      query: (sel) => this.layer?.querySelector(sel) ?? null,
      beginRound: (seed) => void this.beginPartyRound(seed),
      partyChanged: () => this.renderPartyChip(),
      leaveParty: () => {
        this.party = null;
        this.showIntro();
      },
    });
    try {
      if (code === null) await party.create(name);
      else {
        if (!/^[A-Za-z]{4}$/.test(code.trim())) throw new Error('Room codes are four letters, like ABCD.');
        await party.join(code, name);
      }
    } catch (e) {
      if (err) {
        err.textContent =
          e instanceof Error && e.message.startsWith('Room codes')
            ? e.message
            : 'No open room has that code. Check the letters with your friend. (This test version connects tabs of one browser only.)';
        err.classList.remove('hidden');
      }
      party.close();
      return;
    }
    this.party = party;
    party.renderLobby();
  }

  private async beginPartyRound(seed: number): Promise<void> {
    this.mode = 'hunt';
    this.cameraNote = '';
    const ok = await this.startCamera();
    if (!ok) this.cameraNote = 'The camera is off, so you are playing in a dark room.';
    if (!this.layer) return;
    this.startRound(seed);
  }

  private renderPartyChip(): void {
    const chip = this.el('party');
    if (!chip) return;
    const on = Boolean(this.party?.inMatch);
    chip.classList.toggle('hidden', !on);
    if (on && this.party) chip.textContent = this.party.scoreboardText();
  }

  /** My round ended (time or bites): show the room's standings, final once the room timer runs out. */
  private showPartyResults(): void {
    const party = this.party;
    if (!party) return;
    this.layer?.querySelector('.ar-hud')?.classList.add('hidden');
    const render = () => {
      const final = party.timeLeftMs() <= 0;
      this.setSheet(party.resultsHtml(final));
      this.layer?.querySelector('[data-party="done"]')?.addEventListener('click', () => {
        party.close();
        this.party = null;
        if (this.partyTimer !== null) window.clearInterval(this.partyTimer);
        this.partyTimer = null;
        this.showIntro();
      });
      if (final && this.partyTimer !== null) {
        window.clearInterval(this.partyTimer);
        this.partyTimer = null;
      }
    };
    render();
    if (this.partyTimer !== null) window.clearInterval(this.partyTimer);
    this.partyTimer = window.setInterval(render, 1000);
  }

  private async begin(useCamera: boolean): Promise<void> {
    audioEngine.unlock();
    audioEngine.playUiClick();
    nativeBridge.haptic('ui');
    const startBtn = this.el<HTMLButtonElement>('start-camera');
    if (startBtn) {
      startBtn.disabled = true;
      startBtn.textContent = 'Opening camera…';
    }
    this.cameraNote = '';
    if (useCamera) {
      const ok = await this.startCamera();
      if (!ok) this.cameraNote = 'The camera is off, so you are playing in a dark room. You can allow the camera in your phone settings.';
    } else {
      this.stopCamera();
    }
    if (!this.layer) return;
    this.startRound();
  }

  private async startCamera(): Promise<boolean> {
    if (this.stream) return true;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (this.video) {
        this.video.srcObject = this.stream;
        await this.video.play().catch(() => {});
      }
      document.body.classList.add('ar-camera-on');
      return true;
    } catch {
      this.stopCamera();
      return false;
    }
  }

  private stopCamera(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    document.body.classList.remove('ar-camera-on');
  }

  private startRound(seed?: number): void {
    if (!this.layer) return;
    const canvas = this.layer.querySelector('.ar-canvas') as HTMLCanvasElement;
    if (!this.engine) {
      this.engine = new ARHuntEngine(canvas, {
        onHud: (h) => this.renderHud(h),
        onPopup: (p) => this.showPopup(p),
        onBite: () => {
          this.flashBite();
          this.party?.reportBite();
        },
        onShot: (hit) => this.kickFire(hit),
        onEnd: (s) => (this.party ? this.showPartyResults() : this.showResults(s)),
        onKill: (insect, points) => this.party?.reportKill(insect, points),
      });
    }
    this.setSheet('');
    this.layer.querySelector('.ar-hud')?.classList.remove('hidden');
    const popups = this.el('popups');
    if (popups) popups.innerHTML = '';
    this.engine.resize();
    this.engine.start(this.mode, seed);
    this.el('pause')?.toggleAttribute('hidden', Boolean(this.party)); // the room clock doesn't stop
    this.renderPartyChip();
    telemetry.log('ar_start', { camera: Boolean(this.stream), mode: this.party ? 'party' : this.mode });
    this.showHint();
  }

  private showHint(): void {
    const hint = this.el('hint');
    if (!hint) return;
    const say = (text: string) => {
      hint.textContent = text;
      hint.classList.toggle('hidden', text === '');
    };
    say(
      this.cameraNote ||
        (this.mode === 'guard'
          ? 'Look down at Dadaji. Shoot the mosquitoes before they bite him, and don\'t miss too much.'
          : 'Turn your phone to look around. Tap anywhere to shoot.')
    );
    if (this.hintTimer !== null) window.clearTimeout(this.hintTimer);
    // Once the gyro has spoken (or not), say how to look around on this phone, then step aside.
    this.hintTimer = window.setTimeout(() => {
      if (!this.engine) return;
      say(this.engine.usesGyro() ? 'Arrows at the edge point to mosquitoes you can\'t see.' : 'Drag to look around. Tap to shoot.');
      this.hintTimer = window.setTimeout(() => say(''), 4500);
    }, this.cameraNote ? 5000 : 3200);
  }

  private renderHud(h: ArHud): void {
    if (!this.layer) return;
    const hearts = this.el('hearts');
    if (hearts) {
      if (hearts.children.length !== h.maxHearts) hearts.innerHTML = '<i></i>'.repeat(h.maxHearts);
      Array.from(hearts.children).forEach((seg, i) => seg.classList.toggle('on', i >= h.maxHearts - h.hearts));
      hearts.parentElement?.setAttribute('aria-label', `${h.hearts} of ${h.maxHearts} hearts`);
    }
    const ammoCount = this.el('ammo-count');
    if (ammoCount) ammoCount.innerHTML = h.reloading ? '<small>Reloading</small>' : `${h.clip}<small>/${h.clipMax}</small>`;
    const ammoBar = this.el('ammo-bar');
    if (ammoBar) {
      if (ammoBar.children.length !== h.clipMax) ammoBar.innerHTML = '<i></i>'.repeat(h.clipMax);
      Array.from(ammoBar.children).forEach((seg, i) => seg.classList.toggle('on', !h.reloading && i >= h.clipMax - h.clip));
      ammoBar.parentElement?.classList.toggle('is-low', h.clip <= 3 && !h.reloading);
    }
    this.el('reload')?.classList.toggle('is-active', h.reloading);
    this.el('aim')?.classList.toggle('is-active', h.aiming);
    this.el('crosshair')?.classList.toggle('is-aiming', h.aiming);
    const bomb = this.el<HTMLButtonElement>('bomb');
    if (bomb) {
      bomb.disabled = h.bombs <= 0;
      bomb.style.setProperty('--charge', String(h.bombCharge));
      bomb.classList.toggle('is-ready', h.bombs > 0);
    }
    const bombCount = this.el('bomb-count');
    if (bombCount) bombCount.textContent = String(h.bombs);
    const secs = Math.ceil(h.timeLeftSec);
    const time = this.el('time');
    if (time) {
      time.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      time.classList.toggle('is-low', secs <= 10);
    }
    const score = this.el('score');
    if (score) score.textContent = h.score.toLocaleString();
    const combo = this.el('combo');
    if (combo) {
      combo.textContent = `x${h.multiplier} combo`;
      combo.classList.toggle('hidden', h.multiplier <= 1);
    }
    const noise = this.el('noise');
    const noiseFill = this.el('noise-fill');
    if (noise && noiseFill) {
      noise.classList.toggle('hidden', h.noise === null);
      noise.classList.toggle('is-high', (h.noise ?? 0) >= 60);
      noise.setAttribute('aria-valuenow', String(h.noise ?? 0));
      noiseFill.style.width = `${h.noise ?? 0}%`;
    }
    const boss = this.el('boss');
    const bossFill = this.el('boss-fill');
    if (boss && bossFill) {
      boss.classList.toggle('hidden', h.bossHealth === null);
      bossFill.style.width = `${Math.round((h.bossHealth ?? 0) * 100)}%`;
    }
    const arrows = this.el('arrows');
    if (arrows) {
      while (arrows.children.length < h.arrows.length) {
        const a = document.createElement('i');
        a.className = 'ar-arrow';
        arrows.appendChild(a);
      }
      Array.from(arrows.children).forEach((node, i) => {
        const el = node as HTMLElement;
        const a = h.arrows[i];
        if (!a) {
          el.style.display = 'none';
          return;
        }
        el.style.display = '';
        el.style.left = `${((a.x + 1) / 2) * 100}%`;
        el.style.top = `${((1 - a.y) / 2) * 100}%`;
        el.style.transform = `translate(-50%, -50%) rotate(${-a.angle}rad)`;
      });
    }
  }

  private showPopup(p: ArPopup): void {
    const box = this.el('popups');
    if (!box) return;
    const el = document.createElement('span');
    el.className = `ar-popup ar-popup--${p.tone}`;
    el.textContent = p.text;
    el.style.left = `${Math.min(92, Math.max(8, ((p.x + 1) / 2) * 100))}%`;
    el.style.top = `${Math.min(88, Math.max(14, ((1 - p.y) / 2) * 100))}%`;
    box.appendChild(el);
    window.setTimeout(() => el.remove(), 900);
  }

  private flashBite(): void {
    const layer = this.layer;
    if (!layer) return;
    layer.classList.remove('ar-bitten');
    void layer.offsetWidth; // restart the flash
    layer.classList.add('ar-bitten');
  }

  private kickFire(hit: boolean): void {
    const btn = this.el('fire');
    if (!btn) return;
    btn.classList.remove('is-kick', 'is-hit');
    void btn.offsetWidth;
    btn.classList.add('is-kick');
    if (hit) btn.classList.add('is-hit');
  }

  private pauseRound(): void {
    if (!this.engine || this.engine.getPhase() !== 'playing') return;
    this.engine.pause();
    this.setSheet(`
      <div class="card ui-sheet ui-lobby--ar ar-sheet">
        ${sheetHead('pause', '<p class="ui-sheet-kicker">Paused</p><h2 class="ui-sheet-title">Take a breath</h2>')}
        <p class="ui-sheet-sub">The mosquitoes wait where they are.</p>
        <div class="ui-result-actions">
          <button class="ui-btn ui-btn--ar ui-btn--play" type="button" data-ar="resume">Resume</button>
        </div>
        <div class="ui-lobby-secondary">
          <button class="ui-textbtn ui-textbtn--quit" type="button" data-ar="quit">Quit round</button>
        </div>
      </div>
    `);
    this.el('resume')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.setSheet('');
      this.engine?.resume();
    });
    this.el('quit')?.addEventListener('click', () => this.close());
  }

  private showResults(s: ArSummary): void {
    if (!this.layer) return;
    this.layer.querySelector('.ar-hud')?.classList.add('hidden');
    const reward = storage.recordArRun({ score: s.score, kills: s.kills, survived: s.survived });
    telemetry.log('ar_end', {
      mode: s.mode,
      score: s.score,
      kills: s.kills,
      survived: s.survived,
      boss: s.bossDefeated,
      camera: Boolean(this.stream),
    });
    const accuracy = s.shots > 0 ? Math.round((s.hits / s.shots) * 100) : 0;
    const guard = s.mode === 'guard';
    const title = s.survived
      ? guard
        ? s.bossDefeated
          ? 'You beat the King, and Dadaji slept on!'
          : 'Dadaji slept right through it!'
        : s.bossDefeated
          ? 'You beat the King mosquito!'
          : `You lasted ${AR_ROUND_SEC} seconds!`
      : s.wokeUp
        ? 'Too loud: Dadaji woke up!'
        : guard
          ? 'Dadaji got bitten three times'
          : 'Bitten three times';
    const tipText = s.survived
      ? ''
      : s.wokeUp
        ? 'Tip: misses are loud. Wait until a mosquito is inside the crosshair before you shoot.'
        : 'Tip: follow the arrows at the edge of the screen to find mosquitoes before they dive.';
    const tip = tipText ? `<p class="ui-result-next">${tipText}</p>` : '';
    this.setSheet(`
      <div class="card ui-sheet ui-result ui-lobby--ar ar-sheet ${s.survived ? '' : 'ui-result--lost'}">
        ${sheetHead(
          s.survived ? (guard ? 'sleeping' : 'trophy') : s.wokeUp ? 'awake' : 'bitten',
          `<p class="ui-sheet-kicker">${s.survived ? 'Round cleared' : 'Round over'}</p><h2 class="ui-sheet-title">${title}</h2>`
        )}
        ${reward.isBest && s.score > 0 ? '<p class="ui-result-note">New best score!</p>' : ''}
        <dl class="ui-facts">
          <div><dt>Score</dt><dd>${s.score.toLocaleString()}</dd></div>
          <div><dt>Mosquitoes</dt><dd>${s.kills}</dd></div>
          <div><dt>Accuracy</dt><dd>${accuracy}%</dd></div>
          <div><dt>Coins</dt><dd>+${reward.coins}</dd></div>
        </dl>
        ${tip}
        <div class="ui-result-actions">
          <button class="ui-btn ui-btn--ar ui-btn--play" type="button" data-ar="again">Play again</button>
          <button class="ui-btn ui-btn--ghost" type="button" data-ar="share">Challenge a friend</button>
        </div>
        <div class="ui-lobby-secondary">
          <button class="ui-textbtn" type="button" data-ar="done">Back to games</button>
        </div>
      </div>
    `);
    this.el('again')?.addEventListener('click', () => {
      audioEngine.playUiClick();
      this.startRound();
    });
    this.el('share')?.addEventListener('click', () => void this.share(s));
    this.el('done')?.addEventListener('click', () => this.close());
  }

  private async share(s: ArSummary): Promise<void> {
    const text =
      s.mode === 'guard'
        ? `I guarded Dadaji from ${s.kills} mosquitoes in my own room with Machchhar's camera mode and scored ${s.score.toLocaleString()}. Can you beat that?`
        : `I shot ${s.kills} mosquitoes in my own room with Machchhar's camera mode and scored ${s.score.toLocaleString()}. Can you beat that?`;
    const url = 'https://play.google.com/store/apps/details?id=com.mct.machchhar';
    const btn = this.el<HTMLButtonElement>('share');
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'Machchhar: Raat ka Daaku', text, url });
        if (btn) btn.textContent = 'Shared';
        return;
      }
      await navigator.clipboard?.writeText(`${text} ${url}`);
      if (btn) btn.textContent = 'Copied, paste it to a friend';
    } catch {
      // The player closed the share sheet: nothing to do.
    }
  }
}
