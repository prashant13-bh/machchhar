import { getNightTheme, POWER_UP_META, type LevelMechanic, type NightThemeConfig } from '../config/levels';
import { getBlasterSkin } from '../config/profile';
import { Ease } from '../core/Tween';
import {
  LAYOUT,
  RIFLE_MUZZLE_DIST,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type BulletTracer,
  type CoinTarget,
  type FloatingPowerUp,
  type FloatingText,
  type GeckoHelper,
  type ImpactEffect,
  type InteractivePropsState,
  type Mosquito,
  type Particle,
  type ShellCasing,
  type SleeperState,
  type SoundWaveRing,
  type ZzzBubble,
} from './Entities';

export interface RenderContextState {
  timeSec: number;
  levelId?: number;
  mechanic?: LevelMechanic;
  reloadProgress?: number;
  sleeper: SleeperState;
  mosquitoes: Mosquito[];
  powerUps: FloatingPowerUp[];
  coins?: CoinTarget[];
  /** Grandpa wake meter 0..1 */
  noisePct?: number;
  impacts: ImpactEffect[];
  tracers: BulletTracer[];
  casings: ShellCasing[];
  particles: Particle[];
  texts: FloatingText[];
  zzzs: ZzzBubble[];
  soundWaves?: SoundWaveRing[];
  gecko?: GeckoHelper;
  props?: InteractivePropsState;
  bossShielded?: boolean;
  racketActive: boolean;
  coilActive: boolean;
  feverActive?: boolean;
  dangerLevel: number;
  screenFlashMs: number;
  screenFlashColor: string;
  /** Camera2D shake offset (world units / radians). */
  camera?: { x: number; y: number; angle: number };
  /** First-run coach hint ('' = hidden). */
  coachText?: string;
}

export class CartoonRenderer {
  private stars: Array<{ x: number; y: number; r: number; twinkle: number }> = [];

  constructor() {
    for (let i = 0; i < 24; i++) {
      this.stars.push({
        x: 35 + ((i * 73) % 130),
        y: 65 + ((i * 41) % 145),
        r: (i % 3) * 0.7 + 0.8,
        twinkle: i * 0.9,
      });
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    canvasWidth: number,
    canvasHeight: number,
    state: RenderContextState
  ): { scale: number; offsetX: number; offsetY: number } {
    ctx.save();

    const theme = getNightTheme(state.levelId ?? 1);

    // Seamless night-bedroom outer backdrop matching the active level theme
    const outerGrad = ctx.createLinearGradient(0, 0, 0, canvasHeight);
    outerGrad.addColorStop(0, theme.skyColor);
    outerGrad.addColorStop(0.32, theme.wallTop);
    outerGrad.addColorStop(0.75, theme.wallMid);
    outerGrad.addColorStop(1, '#0d0a16');
    ctx.fillStyle = outerGrad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    const scale = Math.min(canvasWidth / WORLD_WIDTH, canvasHeight / WORLD_HEIGHT);
    const offsetX = (canvasWidth - WORLD_WIDTH * scale) / 2;
    const offsetY = (canvasHeight - WORLD_HEIGHT * scale) / 2;

    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    if (state.camera && (state.camera.x !== 0 || state.camera.y !== 0 || state.camera.angle !== 0)) {
      ctx.translate(WORLD_WIDTH / 2 + state.camera.x, WORLD_HEIGHT / 2 + state.camera.y);
      ctx.rotate(state.camera.angle);
      ctx.translate(-WORLD_WIDTH / 2, -WORLD_HEIGHT / 2);
    }

    this.drawBedroom(ctx, state.timeSec, state.coilActive, theme, state.props, state.mechanic);
    this.drawMoonlightMotes(ctx, state.timeSec);
    if (state.gecko?.active) {
      this.drawGecko(ctx, state.gecko, state.timeSec);
    }
    this.drawDottedAimLine(ctx, state.sleeper, state.timeSec, state.racketActive);
    ctx.save();
    ctx.translate(LAYOUT.bed.dx, LAYOUT.bed.dy);
    this.drawBedAndSleeper(ctx, state.sleeper, state.timeSec, theme);
    ctx.restore();
    this.drawGrandsonSniper(ctx, state.sleeper, state.timeSec, state.reloadProgress ?? 0);
    this.drawZzzBubbles(ctx, state.zzzs);
    this.drawSoundWaves(ctx, state.soundWaves ?? []);
    this.drawPowerUps(ctx, state.powerUps, state.timeSec);
    this.drawCoins(ctx, state.coins ?? [], state.timeSec);

    for (const m of state.mosquitoes) {
      this.drawMosquito(ctx, m, state.timeSec, Boolean(state.bossShielded));
    }

    if (state.mechanic === 'flashlight') {
      this.drawFlashlightMask(ctx, state.sleeper, state.mosquitoes, state.props, state.timeSec);
    }

    this.drawTracers(ctx, state.tracers);
    this.drawCasings(ctx, state.casings);
    this.drawParticles(ctx, state.particles);
    this.drawImpactEffects(ctx, state.impacts);
    this.drawSpeechBubble(ctx, state.sleeper);
    this.drawFloatingTexts(ctx, state.texts);
    if (state.coachText) this.drawCoachHint(ctx, state.coachText, state.timeSec);

    if (state.feverActive && !state.racketActive) {
      this.drawFeverAura(ctx, state.timeSec);
    }

    if (state.racketActive) {
      this.drawElectricAura(ctx, state.timeSec);
    }

    if (state.dangerLevel > 0.25) {
      const dangerPulse = (0.35 + 0.35 * Math.sin(state.timeSec * 14)) * state.dangerLevel;
      ctx.save();
      ctx.strokeStyle = '#ff4d6d';
      ctx.lineWidth = 8;
      ctx.globalAlpha = Math.min(0.5, dangerPulse);
      ctx.strokeRect(4, 4, WORLD_WIDTH - 8, WORLD_HEIGHT - 8);
      ctx.restore();
    }

    if (state.screenFlashMs > 0) {
      ctx.fillStyle = state.screenFlashColor;
      ctx.globalAlpha = Math.min(0.35, state.screenFlashMs / 350);
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
    return { scale, offsetX, offsetY };
  }

  private drawBedroom(
    ctx: CanvasRenderingContext2D,
    timeSec: number,
    coilActive: boolean,
    theme: NightThemeConfig,
    props?: InteractivePropsState,
    mechanic?: LevelMechanic
  ): void {
    const wallGrad = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    wallGrad.addColorStop(0, theme.wallTop);
    wallGrad.addColorStop(0.68, theme.wallMid);
    wallGrad.addColorStop(1, theme.wallBottom);
    // Walls and floor bleed past the world edges so wide phones never show empty side bands.
    const bleed = 600;
    const floorY = LAYOUT.floorY;
    ctx.fillStyle = wallGrad;
    ctx.fillRect(-bleed, 0, WORLD_WIDTH + bleed * 2, WORLD_HEIGHT);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    for (let x = 20 - bleed; x < WORLD_WIDTH + bleed; x += 44) {
      ctx.fillRect(x, 0, 14, floorY);
    }

    ctx.fillStyle = '#1d162b';
    ctx.fillRect(-bleed, floorY, WORLD_WIDTH + bleed * 2, WORLD_HEIGHT - floorY + bleed);
    ctx.fillStyle = '#33294a';
    ctx.fillRect(-bleed, floorY - 8, WORLD_WIDTH + bleed * 2, 12);

    // Moonlit window (portrait-authored, placed via LAYOUT.window)
    ctx.save();
    ctx.translate(LAYOUT.window.dx, LAYOUT.window.dy);
    const wx = 34;
    const wy = 62;
    const ww = 136;
    const wh = 160;
    ctx.fillStyle = theme.skyColor;
    this.roundRect(ctx, wx, wy, ww, wh, 10);
    ctx.fill();

    if (theme.weather === 'aurora') {
      const aurGrad = ctx.createLinearGradient(wx, wy + 20, wx + ww, wy + wh - 20);
      aurGrad.addColorStop(0, 'rgba(20, 184, 166, 0.08)');
      aurGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.28)');
      aurGrad.addColorStop(1, 'rgba(167, 139, 250, 0.14)');
      ctx.fillStyle = aurGrad;
      ctx.fillRect(wx + 4, wy + 16 + Math.sin(timeSec * 1.3) * 6, ww - 8, 56);
    } else if (theme.weather === 'dawn') {
      const dawnGrad = ctx.createLinearGradient(wx, wy + 50, wx, wy + wh);
      dawnGrad.addColorStop(0, 'rgba(251, 191, 36, 0)');
      dawnGrad.addColorStop(1, 'rgba(249, 115, 22, 0.34)');
      ctx.fillStyle = dawnGrad;
      ctx.fillRect(wx + 4, wy + 40, ww - 8, wh - 44);
    }

    for (const s of this.stars) {
      const alpha = 0.45 + 0.5 * Math.sin(timeSec * 2.5 + s.twinkle);
      ctx.fillStyle = `rgba(255, 248, 210, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = theme.moonColor;
    ctx.beginPath();
    ctx.arc(wx + 95, wy + 44, 21, 0, Math.PI * 2);
    ctx.fill();
    if (!theme.fullMoon) {
      ctx.fillStyle = theme.skyColor;
      ctx.beginPath();
      ctx.arc(wx + 104, wy + 39, 17, 0, Math.PI * 2);
      ctx.fill();
    }

    if (theme.weather === 'rain' || theme.weather === 'storm') {
      ctx.save();
      ctx.strokeStyle = theme.weather === 'storm' ? 'rgba(251, 113, 133, 0.36)' : 'rgba(186, 230, 253, 0.42)';
      ctx.lineWidth = 1.6;
      for (let r = 0; r < 14; r++) {
        const rx = wx + 10 + ((r * 23 + timeSec * 40) % (ww - 20));
        const ry = wy + 10 + ((r * 37 + timeSec * 190) % (wh - 28));
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 5, ry + 14);
        ctx.stroke();
      }
      ctx.restore();
    }

    const beamGrad = ctx.createLinearGradient(wx, wy, wx + 220, wy + 420);
    beamGrad.addColorStop(0, theme.id === 'crimson' ? 'rgba(251, 113, 133, 0.11)' : 'rgba(180, 210, 255, 0.11)');
    beamGrad.addColorStop(1, 'rgba(180, 210, 255, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(wx + 6, wy + wh);
    ctx.lineTo(wx + ww - 6, wy + wh);
    ctx.lineTo(wx + ww + 125, floorY + 30 - LAYOUT.window.dy);
    ctx.lineTo(wx - 10, floorY + 30 - LAYOUT.window.dy);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#3c4a75';
    ctx.lineWidth = 6;
    this.roundRect(ctx, wx, wy, ww, wh, 10);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(wx + ww / 2, wy);
    ctx.lineTo(wx + ww / 2, wy + wh);
    ctx.moveTo(wx, wy + wh / 2);
    ctx.lineTo(wx + ww, wy + wh / 2);
    ctx.stroke();

    const sway = Math.sin(timeSec * 1.4) * 4;
    ctx.fillStyle = theme.curtainColor;
    ctx.beginPath();
    ctx.moveTo(wx - 10, wy - 6);
    ctx.lineTo(wx + 32, wy - 6);
    ctx.quadraticCurveTo(wx + 18 + sway, wy + 82, wx + 28 + sway, wy + wh + 14);
    ctx.lineTo(wx - 10, wy + wh + 14);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(wx + ww + 10, wy - 6);
    ctx.lineTo(wx + ww - 32, wy - 6);
    ctx.quadraticCurveTo(wx + ww - 18 - sway, wy + 82, wx + ww - 28 - sway, wy + wh + 14);
    ctx.lineTo(wx + ww + 10, wy + wh + 14);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Wall picture frame
    ctx.save();
    ctx.translate(LAYOUT.frame.dx, LAYOUT.frame.dy);
    ctx.fillStyle = '#2d375e';
    this.roundRect(ctx, 310, 88, 118, 86, 8);
    ctx.fill();
    ctx.strokeStyle = '#60527d';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#4f6299';
    ctx.fillRect(322, 100, 94, 62);
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(386, 122, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#233159';
    ctx.beginPath();
    ctx.moveTo(322, 162);
    ctx.lineTo(354, 128);
    ctx.lineTo(384, 152);
    ctx.lineTo(400, 138);
    ctx.lineTo(416, 162);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Nightstand + lamp + clock (part of the bed group)
    ctx.save();
    ctx.translate(LAYOUT.bed.dx, LAYOUT.bed.dy);
    ctx.fillStyle = '#4f352f';
    this.roundRect(ctx, 376, 515, 86, 118, 8);
    ctx.fill();
    ctx.fillStyle = '#69463d';
    ctx.fillRect(372, 510, 94, 12);
    ctx.fillStyle = '#3c2824';
    ctx.fillRect(386, 534, 66, 26);
    ctx.fillStyle = '#e2b87b';
    ctx.beginPath();
    ctx.arc(419, 547, 4, 0, Math.PI * 2);
    ctx.fill();

    const lampLit = mechanic === 'flashlight' ? (props?.emergencyLightMs ?? 0) > 0 : !props?.lampOff;
    if (lampLit) {
      const lampGlow = ctx.createRadialGradient(418, 456, 8, 418, 456, 115);
      lampGlow.addColorStop(0, 'rgba(255, 214, 120, 0.34)');
      lampGlow.addColorStop(1, 'rgba(255, 214, 120, 0)');
      ctx.fillStyle = lampGlow;
      ctx.beginPath();
      ctx.arc(418, 456, 115, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#d4a373';
    ctx.fillRect(414, 472, 8, 38);
    ctx.fillRect(402, 505, 32, 6);
    ctx.fillStyle = lampLit ? '#ffd166' : '#475569';
    ctx.beginPath();
    ctx.moveTo(398, 434);
    ctx.lineTo(438, 434);
    ctx.lineTo(448, 474);
    ctx.lineTo(388, 474);
    ctx.closePath();
    ctx.fill();

    const clockRinging = (props?.alarmRingingMs ?? 0) > 0;
    const cx = clockRinging ? 392 + Math.sin(timeSec * 42) * 3 : 392;
    const cy = 496;
    if (clockRinging) {
      ctx.strokeStyle = 'rgba(255, 77, 109, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 18 + Math.sin(timeSec * 20) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = clockRinging ? '#ff2a55' : '#ef476f';
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff9eb';
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2b2d42';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy - 6);
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 5, cy + 2);
    ctx.stroke();
    ctx.restore();

    // Night 4 Monsoon crosswind streaks
    if (props?.windX) {
      const dir = props.windX > 0 ? 1 : -1;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (let i = 0; i < 8; i++) {
        const y = 60 + i * 36;
        const offset = ((timeSec * 340 * dir + i * 95) % (WORLD_WIDTH + 100) + (WORLD_WIDTH + 100)) % (WORLD_WIDTH + 100) - 50;
        ctx.beginPath();
        ctx.moveTo(offset, y);
        ctx.lineTo(offset + dir * 48, y + 6);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Interactive Ceiling Fan (top center)
    const fanAngle = props?.fanAngle ?? timeSec * 2.2;
    const fanTurbo = (props?.fanTurboMs ?? 0) > 0;
    ctx.save();
    ctx.translate(LAYOUT.fan.x, LAYOUT.fan.y);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-3, -LAYOUT.fan.y - 4, 6, LAYOUT.fan.y + 2); // down-rod from the ceiling
    ctx.fillStyle = '#475569';
    ctx.fillRect(-7, -12, 14, 8); // motor housing
    if (fanTurbo) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
      ctx.beginPath();
      ctx.moveTo(-45, 8);
      ctx.lineTo(45, 8);
      ctx.lineTo(115, 190);
      ctx.lineTo(-115, 190);
      ctx.closePath();
      ctx.fill();
    }
    const bladeSpan = Math.cos(fanAngle) * 48;
    ctx.fillStyle = fanTurbo ? '#38bdf8' : '#64748b';
    this.roundRect(ctx, -Math.abs(bladeSpan) - 8, -4, Math.abs(bladeSpan) * 2 + 16, 8, 4);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (mechanic === 'disco_swarm') {
      ctx.save();
      const colors = ['rgba(244, 114, 182, 0.13)', 'rgba(56, 189, 248, 0.13)', 'rgba(250, 204, 21, 0.11)'];
      for (let i = 0; i < 3; i++) {
        const sx = LAYOUT.fan.x + Math.sin(timeSec * 2.1 + i * 2.1) * 360;
        ctx.fillStyle = colors[i];
        ctx.beginPath();
        ctx.moveTo(LAYOUT.fan.x, LAYOUT.fan.y);
        ctx.lineTo(sx - 65, floorY);
        ctx.lineTo(sx + 65, floorY);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    if (coilActive) {
      const mistAlpha = 0.14 + 0.05 * Math.sin(timeSec * 4);
      ctx.fillStyle = `rgba(167, 139, 250, ${mistAlpha.toFixed(2)})`;
      ctx.fillRect(-bleed, 0, WORLD_WIDTH + bleed * 2, WORLD_HEIGHT);
    }
  }

  /**
   * Draws the visible dotted aiming trajectory line from the sleeping uncle's gun muzzle
   * to the player's aim target, with a lock-on crosshair when hovering over a mosquito.
   */
  private drawDottedAimLine(
    ctx: CanvasRenderingContext2D,
    sleeper: SleeperState,
    timeSec: number,
    racketActive: boolean
  ): void {
    if (!sleeper.isAiming) return;

    const muzzleDist = RIFLE_MUZZLE_DIST;
    const startX = sleeper.gunPivotX + Math.cos(sleeper.gunAngle) * muzzleDist;
    const startY = sleeper.gunPivotY + Math.sin(sleeper.gunAngle) * muzzleDist;

    const endX = sleeper.rayEndX;
    const endY = sleeper.rayEndY;
    const dx = endX - startX;
    const dy = endY - startY;
    const dist = Math.hypot(dx, dy);
    if (dist < 10) return;

    const dotColor = sleeper.aimLockedOn
      ? '#4ade80'
      : racketActive
        ? '#38bdf8'
        : '#ffd166';

    ctx.save();
    // Animated marching dots from gun barrel all the way to locked mosquito / room boundary
    const step = 16;
    const marchOffset = (timeSec * 48) % step;
    for (let d = marchOffset; d <= dist; d += step) {
      const t = d / dist;
      const px = startX + dx * t;
      const py = startY + dy * t;
      const radius = sleeper.aimLockedOn ? 3.8 : 3.0;
      ctx.globalAlpha = 0.45 + 0.5 * (1 - t * 0.3);
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Target reticle circle at rayEnd (snaps onto locked mosquito when lined up!)
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = dotColor;
    ctx.lineWidth = sleeper.aimLockedOn ? 3.2 : 2.2;
    const retR = sleeper.aimLockedOn ? 22 + Math.sin(timeSec * 14) * 3 : 14;
    ctx.beginPath();
    ctx.arc(endX, endY, retR, 0, Math.PI * 2);
    ctx.stroke();

    // Crosshair ticks
    ctx.beginPath();
    ctx.moveTo(endX - retR - 6, endY);
    ctx.lineTo(endX - retR + 4, endY);
    ctx.moveTo(endX + retR - 4, endY);
    ctx.lineTo(endX + retR + 6, endY);
    ctx.moveTo(endX, endY - retR - 6);
    ctx.lineTo(endX, endY - retR + 4);
    ctx.moveTo(endX, endY + retR - 4);
    ctx.lineTo(endX, endY + retR + 6);
    ctx.stroke();

    ctx.restore();
  }

  private drawBedAndSleeper(
    ctx: CanvasRenderingContext2D,
    sleeper: SleeperState,
    timeSec: number,
    theme: NightThemeConfig
  ): void {
    // Drawn inside translate(LAYOUT.bed): Grandpa's absolute anchor -> group-local.
    const localX = sleeper.targetX - LAYOUT.bed.dx;
    const localY = sleeper.targetY - LAYOUT.bed.dy;
    const bedX = 48;
    const bedY = 536;
    const bedW = 326;
    const breath = Math.sin(sleeper.breathPhase) * 3.5;

    // Bed shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(bedX + bedW / 2, 716, 175, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Headboard
    ctx.fillStyle = '#5c3b32';
    this.roundRect(ctx, bedX + 10, bedY - 54, bedW - 20, 92, 16);
    ctx.fill();
    ctx.fillStyle = '#754b40';
    this.roundRect(ctx, bedX + 24, bedY - 40, bedW - 48, 66, 10);
    ctx.fill();

    // Mattress
    ctx.fillStyle = '#edf2f4';
    this.roundRect(ctx, bedX + 8, bedY + 26, bedW - 16, 118, 22);
    ctx.fill();

    // Pillow
    ctx.save();
    ctx.translate(localX, localY + 8);
    ctx.fillStyle = '#f8f9fa';
    this.roundRect(ctx, -78, -36, 156, 72, 26);
    ctx.fill();
    ctx.strokeStyle = '#d8e2dc';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // Expressive Original Bearded Sleepy Uncle
    const hx = localX;
    const hy = localY + breath * 0.4;
    ctx.save();
    ctx.translate(hx, hy);

    // Ears
    ctx.fillStyle = '#eab38c';
    ctx.beginPath();
    ctx.arc(-44, 2, 11, 0, Math.PI * 2);
    ctx.arc(44, 2, 11, 0, Math.PI * 2);
    ctx.fill();

    // Face
    ctx.fillStyle = '#f5c29b';
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.fill();

    // Iconic salt-and-pepper / silver swept hair
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(0, -14, 46, Math.PI - 0.15, Math.PI * 2 + 0.15);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.ellipse(-18, -36, 22, 12, -0.25, 0, Math.PI * 2);
    ctx.ellipse(16, -37, 20, 11, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Groomed snowy-white French beard + sideburns
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.moveTo(-42, 4);
    ctx.quadraticCurveTo(-40, 48, 0, 50);
    ctx.quadraticCurveTo(40, 48, 42, 4);
    ctx.quadraticCurveTo(28, 16, 14, 15);
    ctx.quadraticCurveTo(0, 12, -14, 15);
    ctx.quadraticCurveTo(-28, 16, -42, 4);
    ctx.closePath();
    ctx.fill();

    // Thick silver eyebrows
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-28, -11);
    ctx.lineTo(-9, -9);
    ctx.moveTo(9, -9);
    ctx.lineTo(28, -11);
    ctx.stroke();

    // Round retro glasses sitting slightly down on nose (crooked during comedic wake-up!)
    ctx.save();
    if (sleeper.mood === 'awake') {
      ctx.rotate(-0.18);
      ctx.translate(-2, 4);
    }
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(-16, 4, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(16, 4, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4, 4);
    ctx.lineTo(4, 4);
    ctx.stroke();
    ctx.restore();

    // Expressions by mood
    if (sleeper.mood === 'sleeping') {
      // One sleepy half-closed eye aiming, other closed peaceful!
      ctx.strokeStyle = '#3b2522';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-16, 5, 7, 0.2, Math.PI - 0.2);
      ctx.stroke();
      if (sleeper.isAiming) {
        // Focused squint eye while aiming gun!
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(16, 4, 4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(16, 5, 7, 0.2, Math.PI - 0.2);
        ctx.stroke();
      }

      // Snoring mouth behind mustache
      const mouthR = 4 + Math.max(0, Math.sin(sleeper.breathPhase)) * 3;
      ctx.fillStyle = '#7f2f2f';
      ctx.beginPath();
      ctx.ellipse(0, 26, mouthR * 0.9, mouthR, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (sleeper.mood === 'annoyed' || sleeper.mood === 'bitten') {
      ctx.strokeStyle = '#3b2522';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-22, -1);
      ctx.lineTo(-11, 4);
      ctx.lineTo(-22, 9);
      ctx.moveTo(22, -1);
      ctx.lineTo(11, 4);
      ctx.lineTo(22, 9);
      ctx.stroke();

      if (sleeper.mood === 'bitten') {
        ctx.fillStyle = '#ff4d6d';
        ctx.beginPath();
        ctx.arc(26, 15, 6.5 + Math.sin(timeSec * 20) * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#7f2f2f';
      ctx.beginPath();
      ctx.ellipse(0, 27, 10, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Awake grumpy eyes + comedic red swollen bump + selfie-snapping mosquito gag!
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-16, 4, 8, 0, Math.PI * 2);
      ctx.arc(16, 4, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(-15, 4, 4, 0, Math.PI * 2);
      ctx.arc(15, 4, 4, 0, Math.PI * 2);
      ctx.fill();
      // Cartoon swollen red bump on nose/cheek
      ctx.fillStyle = '#fb7185';
      ctx.strokeStyle = '#9f1239';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(4, 11, 7 + Math.sin(timeSec * 16) * 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#7f2f2f';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 32, 11, Math.PI + 0.3, -0.3);
      ctx.stroke();

      // Victory mosquito flashing a tiny selfie camera beside startled Uncle
      ctx.save();
      ctx.translate(64, -26 + Math.sin(timeSec * 6) * 4);
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.globalAlpha = 0.45 + 0.45 * Math.sin(timeSec * 22);
      ctx.beginPath();
      ctx.arc(-10, -2, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText('📸 CLICK!', -14, -14);
      ctx.restore();
    }

    // Thick snowy mustache
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-11, 18, 13, 5.5, -0.18, 0, Math.PI * 2);
    ctx.ellipse(11, 18, 13, 5.5, 0.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Cozy Blanket (themed per night biome)
    const blanketY = bedY + 74 - breath * 0.8;
    const blanketGrad = ctx.createLinearGradient(0, blanketY, 0, bedY + 170);
    blanketGrad.addColorStop(0, theme.blanketTop);
    blanketGrad.addColorStop(1, theme.blanketBottom);
    ctx.fillStyle = blanketGrad;
    this.roundRect(ctx, bedX + 4, blanketY, bedW - 8, 104 + breath * 0.8, 22);
    ctx.fill();

    ctx.fillStyle = '#90e0ef';
    this.roundRect(ctx, bedX + 4, blanketY, bedW - 8, 18, 12);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(bedX + 45 + i * 58, blanketY + 52 + (i % 2) * 18, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Footboard & legs
    ctx.fillStyle = '#5c3b32';
    this.roundRect(ctx, bedX + 6, bedY + 148, bedW - 12, 24, 8);
    ctx.fill();
    ctx.fillRect(bedX + 18, bedY + 168, 20, 24);
    ctx.fillRect(bedX + bedW - 38, bedY + 168, 20, 24);

  }

  /**
   * Chhotu, the grandson, stands at the bedside (in front of the nightstand) with a
   * suppressed sniper rifle. Body is static; arms + rifle rotate around the shoulder pivot.
   */
  private drawGrandsonSniper(
    ctx: CanvasRenderingContext2D,
    sleeper: SleeperState,
    timeSec: number,
    reloadProgress = 0
  ): void {
    const px = sleeper.gunPivotX;
    const py = sleeper.gunPivotY;
    const idle = Math.sin(timeSec * 2.4) * 1.2;
    const ink = '#1e1b2e';

    ctx.save();
    ctx.lineJoin = 'round';

    // Floor shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(px + 12, py + 106, 38, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Legs + chappals
    ctx.fillStyle = '#e0a57a';
    this.roundRect(ctx, px - 2, py + 60, 11, 40, 5);
    ctx.fill();
    this.roundRect(ctx, px + 16, py + 60, 11, 40, 5);
    ctx.fill();
    ctx.fillStyle = '#3b2a20';
    this.roundRect(ctx, px - 6, py + 97, 19, 7, 3);
    ctx.fill();
    this.roundRect(ctx, px + 12, py + 97, 19, 7, 3);
    ctx.fill();

    // Khaki shorts
    ctx.fillStyle = '#a16207';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    this.roundRect(ctx, px - 6, py + 42 + idle * 0.3, 38, 26, 7);
    ctx.fill();
    ctx.stroke();

    // Striped night T-shirt
    const shirtTop = py - 4 + idle;
    ctx.fillStyle = '#f97316';
    this.roundRect(ctx, px - 10, shirtTop, 46, 52, 14);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    this.roundRect(ctx, px - 10, shirtTop, 46, 52, 14);
    ctx.clip();
    ctx.fillStyle = '#fbbf24';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(px - 10, shirtTop + 10 + i * 12, 46, 5);
    }
    ctx.restore();

    // ---- Arms + rifle (rotating group) ----
    const kick = sleeper.recoilTimerMs > 0 ? sleeper.recoilTimerMs / 130 : 0;
    const recoil = -kick * 10;
    const facingLeft = Math.cos(sleeper.gunAngle) < 0;
    ctx.save();
    ctx.translate(px, py + idle);
    // Muzzle climbs a little on each shot (upwards on screen whichever way Chhotu faces).
    ctx.rotate(sleeper.gunAngle + (facingLeft ? 1 : -1) * kick * 0.07);
    ctx.translate(recoil, 0);
    if (facingLeft) ctx.scale(1, -1);

    // Back arm (to trigger)
    ctx.strokeStyle = '#e0a57a';
    ctx.lineCap = 'round';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(-4, 6);
    ctx.lineTo(10, 8);
    ctx.stroke();

    // Wooden stock
    ctx.fillStyle = '#7c4a24';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-16, -3);
    ctx.lineTo(8, -5);
    ctx.lineTo(8, 6);
    ctx.lineTo(-14, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Receiver
    ctx.fillStyle = '#334155';
    this.roundRect(ctx, 6, -6, 30, 11, 3);
    ctx.fill();
    ctx.stroke();
    // Grip + trigger guard
    ctx.fillStyle = '#7c4a24';
    this.roundRect(ctx, 12, 3, 7, 11, 2);
    ctx.fill();
    ctx.stroke();

    // Long barrel
    ctx.fillStyle = '#475569';
    this.roundRect(ctx, 34, -3.5, 26, 6, 2);
    ctx.fill();
    ctx.stroke();

    // Suppressor (fat matte cylinder = quiet shots)
    ctx.fillStyle = '#111827';
    this.roundRect(ctx, 56, -6, RIFLE_MUZZLE_DIST - 56, 11, 4);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    for (let x = 60; x < RIFLE_MUZZLE_DIST - 2; x += 4) {
      ctx.beginPath();
      ctx.moveTo(x, -4);
      ctx.lineTo(x, 3);
      ctx.stroke();
    }

    // Scope on top
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.fillStyle = '#0f172a';
    this.roundRect(ctx, 12, -15, 24, 8, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(36, -11, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.arc(35, -12.2, 1.1, 0, Math.PI * 2);
    ctx.fill();

    // Front arm supporting the barrel
    ctx.strokeStyle = '#e0a57a';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(6, 12);
    ctx.lineTo(40, 5);
    ctx.stroke();
    ctx.fillStyle = '#e0a57a';
    ctx.beginPath();
    ctx.arc(41, 3, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Silenced shot: a tiny spark at the very start, then a soft grey puff (no big bright flash).
    if (sleeper.muzzleFlashMs > 0) {
      const k = sleeper.muzzleFlashMs / 100;
      if (k > 0.6) {
        ctx.fillStyle = `rgba(255, 226, 140, ${(k - 0.6) * 2.2})`;
        ctx.beginPath();
        ctx.moveTo(RIFLE_MUZZLE_DIST, -4);
        ctx.lineTo(RIFLE_MUZZLE_DIST + 13, 0);
        ctx.lineTo(RIFLE_MUZZLE_DIST, 4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = `rgba(203, 213, 225, ${0.7 * k})`;
      ctx.beginPath();
      ctx.arc(RIFLE_MUZZLE_DIST + 6, 0, 6 + (1 - k) * 11, 0, Math.PI * 2);
      ctx.arc(RIFLE_MUZZLE_DIST + 16, -4, 4 + (1 - k) * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // ---- Head (drawn last: cheek resting near the stock) ----
    const hx = px + 20;
    const hy = py - 28 + idle;
    const lookLeft = Math.cos(sleeper.gunAngle) < 0;
    const dir = lookLeft ? -1 : 1;
    ctx.fillStyle = '#e0a57a';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Ear
    ctx.beginPath();
    ctx.arc(hx - dir * 16, hy + 3, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Messy black hair with a tuft
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(hx, hy - 4, 19, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(hx + 8, hy - 14, hx - 2, hy - 12);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(hx + 2, hy - 22);
    ctx.quadraticCurveTo(hx + 10, hy - 34, hx + 14, hy - 26);
    ctx.quadraticCurveTo(hx + 8, hy - 26, hx + 6, hy - 20);
    ctx.fill();
    // Aiming face: one eye squinting along the scope
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(hx + dir * 8, hy + 1, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hx + dir * 0, hy + 1);
    ctx.lineTo(hx - dir * 5, hy);
    ctx.stroke();
    // Focused little mouth
    ctx.beginPath();
    ctx.moveTo(hx + dir * 4, hy + 10);
    ctx.lineTo(hx + dir * 9, hy + 9);
    ctx.stroke();
    // Rosy cheek
    ctx.fillStyle = 'rgba(244, 114, 182, 0.35)';
    ctx.beginPath();
    ctx.arc(hx + dir * 10, hy + 7, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    if (reloadProgress > 0 && reloadProgress < 1) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(
        sleeper.gunPivotX + 18,
        sleeper.gunPivotY - 74,
        15,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * reloadProgress
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawCoins(ctx: CanvasRenderingContext2D, coins: CoinTarget[], timeSec: number): void {
    for (const c of coins) {
      const fade = Math.min(1, c.lifeMs / 900);
      const blink = c.lifeMs < 1500 ? (Math.sin(timeSec * 22) > 0 ? 1 : 0.45) : 1;
      const spin = Math.abs(Math.cos(timeSec * 3 + c.bobPhase)) * 0.65 + 0.35;
      const gold = c.kind === 'gold';
      ctx.save();
      ctx.globalAlpha = fade * blink;
      ctx.translate(c.x, c.y);

      // Soft glow so coins read against the dark room
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, c.radius * 2.2);
      glow.addColorStop(0, gold ? 'rgba(253, 224, 71, 0.55)' : 'rgba(226, 232, 240, 0.45)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, c.radius * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(spin, 1);
      const face = ctx.createLinearGradient(0, -c.radius, 0, c.radius);
      face.addColorStop(0, gold ? '#fef08a' : '#f8fafc');
      face.addColorStop(1, gold ? '#ca8a04' : '#94a3b8');
      ctx.fillStyle = face;
      ctx.strokeStyle = gold ? '#854d0e' : '#475569';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, c.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, c.radius - 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = gold ? '#713f12' : '#334155';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(gold ? '+3' : '+2', 0, 0.5);
      ctx.restore();
    }
  }

  private drawSpeechBubble(ctx: CanvasRenderingContext2D, sleeper: SleeperState): void {
    const bubble = sleeper.speechBubble;
    if (!bubble) return;

    const alpha = Math.min(1, bubble.lifeMs / 250);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '900 15px system-ui, sans-serif';
    const textW = ctx.measureText(bubble.text).width;
    const boxW = Math.max(110, textW + 28);
    const boxH = 34;
    const bx = Math.max(16, Math.min(WORLD_WIDTH - boxW - 16, sleeper.targetX - boxW / 2 + 24));
    const by = sleeper.targetY - 96;

    // Bubble tail
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(bx + boxW * 0.35, by + boxH - 2);
    ctx.lineTo(sleeper.targetX + 8, sleeper.targetY - 50);
    ctx.lineTo(bx + boxW * 0.55, by + boxH - 2);
    ctx.closePath();
    ctx.fill();

    // Bubble pill
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    this.roundRect(ctx, bx, by, boxW, boxH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#be123c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bubble.text, bx + boxW / 2, by + boxH / 2 + 1);
    ctx.restore();
  }

  private drawMosquito(
    ctx: CanvasRenderingContext2D,
    m: Mosquito,
    timeSec: number,
    bossShielded = false
  ): void {
    ctx.save();
    ctx.translate(m.x, m.y);
    if (m.isDecoy) {
      ctx.globalAlpha = 0.45 + 0.18 * Math.sin(timeSec * 16);
    }

    if (m.kind === 'singer' && (m.chargeTimerMs ?? 0) > 400) {
      const chargePct = Math.min(1, (m.chargeTimerMs ?? 0) / 2400);
      ctx.strokeStyle = `rgba(244, 114, 182, ${(0.25 + chargePct * 0.65).toFixed(2)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius + 8 + chargePct * 16, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (m.kind === 'boss' && bossShielded) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius + 13, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (m.state === 'diving') {
      const pulse = 0.75 + 0.25 * Math.sin(timeSec * 18);
      ctx.strokeStyle = `rgba(255, 77, 109, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, m.radius + 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (m.state === 'stunned') {
      ctx.fillStyle = '#ffd166';
      for (let i = 0; i < 3; i++) {
        const a = timeSec * 8 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (m.radius + 8), -m.radius - 6 + Math.sin(a) * 4, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const scaleFactor = m.radius / 18;
    ctx.scale(scaleFactor, scaleFactor);
    if (m.vx < -4) ctx.scale(-1, 1);

    const wingAngle = Math.sin(m.wingPhase) * 0.55;
    ctx.fillStyle = 'rgba(215, 240, 255, 0.78)';
    ctx.strokeStyle = 'rgba(130, 180, 230, 0.85)';
    ctx.lineWidth = 1.4;

    ctx.save();
    ctx.translate(-3, -6);
    ctx.rotate(-0.55 + wingAngle);
    ctx.beginPath();
    ctx.ellipse(0, -12, 6, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(4, -6);
    ctx.rotate(0.45 - wingAngle);
    ctx.beginPath();
    ctx.ellipse(0, -11, 5.5, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#1b1f2b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4, 6);
    ctx.lineTo(-11, 18);
    ctx.lineTo(-7, 24);
    ctx.moveTo(2, 7);
    ctx.lineTo(1, 20);
    ctx.lineTo(6, 25);
    ctx.stroke();

    let bodyColor = '#2e3448';
    let stripeColor = '#a3b1cc';
    let eyeColor = '#ff4d6d';

    if (m.kind === 'ninja') {
      bodyColor = '#1c1b29';
      stripeColor = '#38bdf8';
      eyeColor = '#facc15';
    } else if (m.kind === 'tank') {
      bodyColor = '#582f4e';
      stripeColor = '#fb923c';
      eyeColor = '#ff595e';
    } else if (m.kind === 'singer') {
      bodyColor = '#701a75';
      stripeColor = '#f472b6';
      eyeColor = '#22d3ee';
    } else if (m.kind === 'boss') {
      bodyColor = '#4a0e2e';
      stripeColor = '#ffd166';
      eyeColor = '#ff2a55';
    } else if (m.kind === 'splitter' || m.kind === 'mini') {
      bodyColor = '#14532d';
      stripeColor = '#4ade80';
      eyeColor = '#bef264';
    } else if (m.kind === 'guard') {
      bodyColor = '#1e3a8a';
      stripeColor = '#38bdf8';
      eyeColor = '#fde047';
    }

    if (m.flashTimer > 0) {
      bodyColor = '#ffffff';
      stripeColor = '#ffd166';
    }

    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(-8, 3, 12, 7.5, -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = stripeColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12, -2);
    ctx.lineTo(-10, 8);
    ctx.moveTo(-6, -3);
    ctx.lineTo(-4, 9);
    ctx.stroke();

    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.arc(5, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(13, -1, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(17, 0);
    ctx.lineTo(29, 3);
    ctx.stroke();

    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(14, -3, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(15, -3, 1.3, 0, Math.PI * 2);
    ctx.fill();

    if (m.kind === 'tank' && m.hp >= 2) {
      ctx.fillStyle = '#94a3b8';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(12, -4, 7.5, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (m.kind === 'boss') {
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.moveTo(6, -8);
      ctx.lineTo(8, -16);
      ctx.lineTo(12, -11);
      ctx.lineTo(15, -18);
      ctx.lineTo(18, -11);
      ctx.lineTo(21, -15);
      ctx.lineTo(20, -8);
      ctx.closePath();
      ctx.fill();
    }

    if (m.kind === 'singer') {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(12, -2, 8.5, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(8, -1, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(11, -6, 9, 4.5);
    }

    if (m.comedyRole === 'neta') {
      // VIP Neta Mosquito: sunglasses + shiny gold necklace!
      ctx.fillStyle = '#090d16';
      ctx.fillRect(10, -6, 10, 4.5);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(4, 6, 6, 0.2, Math.PI - 0.2);
      ctx.stroke();
    } else if (m.comedyRole === 'chor') {
      // Chor Thief: classic domino bandit mask
      ctx.fillStyle = '#111827';
      ctx.fillRect(9, -6, 10, 5.5);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(14, -3.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    if (m.state === 'diving') {
      const pulse = 0.5 + 0.45 * Math.sin(timeSec * 18 + m.id);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = '#ff4d6d';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius + 9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = '900 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff4d6d';
      ctx.fillText('!', m.x, m.y - m.radius - 10);
      ctx.restore();
    }

    if (m.kind === 'singer') {
      const notes = ['♪', '♫'];
      for (let n = 0; n < 2; n++) {
        const phase = timeSec * 3.5 + n * 1.7 + m.id;
        const ny = m.y - m.radius - 10 - ((phase * 14) % 24);
        const nx = m.x + (n === 0 ? -12 : 12) + Math.sin(phase * 2) * 5;
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.fillStyle = n === 0 ? '#f472b6' : '#38bdf8';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        ctx.strokeText(notes[n], nx, ny);
        ctx.fillText(notes[n], nx, ny);
        ctx.restore();
      }
    }

    if (m.maxHp > 1 && m.hp < m.maxHp) {
      const barW = m.kind === 'boss' ? 54 : 32;
      const barH = 6;
      const bx = m.x - barW / 2;
      const by = m.y - m.radius - 16;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      this.roundRect(ctx, bx - 1, by - 1, barW + 2, barH + 2, 4);
      ctx.fill();
      ctx.fillStyle = m.kind === 'boss' ? '#ff4d6d' : '#fb923c';
      this.roundRect(ctx, bx, by, (barW * m.hp) / m.maxHp, barH, 3);
      ctx.fill();
    }
  }

  private drawPowerUps(ctx: CanvasRenderingContext2D, powerUps: FloatingPowerUp[], timeSec: number): void {
    for (const p of powerUps) {
      const meta = POWER_UP_META[p.kind];
      const bobY = Math.sin(timeSec * 4 + p.bobPhase) * 5;
      ctx.save();
      ctx.translate(p.x, p.y + bobY);

      ctx.fillStyle = meta.color;
      ctx.globalAlpha = 0.25 + 0.1 * Math.sin(timeSec * 6);
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#151f3b';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 3.5;
      ctx.stroke();

      ctx.fillStyle = meta.color;
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const icon = p.kind === 'racket' ? '⚡' : p.kind === 'coil' ? '🌀' : '💖';
      ctx.fillText(icon, 0, 1);

      ctx.restore();
    }
  }

  private drawTracers(ctx: CanvasRenderingContext2D, tracers: BulletTracer[]): void {
    for (const tr of tracers) {
      const alpha = Math.max(0, tr.lifeMs / tr.maxLifeMs);
      const skinColor = tr.skinId ? getBlasterSkin(tr.skinId).tracerColor : '#fde047';
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = tr.isZap ? '#38bdf8' : skinColor;
      ctx.lineWidth = tr.isZap ? 5 : 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tr.x1, tr.y1);
      ctx.lineTo(tr.x2, tr.y2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(tr.x1, tr.y1);
      ctx.lineTo(tr.x2, tr.y2);
      ctx.stroke();

      if (tr.skinId === 'chappal' && !tr.isZap) {
        const p = 1 - alpha;
        const cx = tr.x1 + (tr.x2 - tr.x1) * Math.min(1, p * 1.4);
        const cy = tr.y1 + (tr.y2 - tr.y1) * Math.min(1, p * 1.4);
        ctx.translate(cx, cy);
        ctx.rotate(p * 12);
        ctx.fillStyle = '#fb7185';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        this.roundRect(ctx, -7, -12, 14, 24, 6);
        ctx.fill();
        ctx.stroke();
      } else if (tr.skinId === 'belan' && !tr.isZap) {
        const p = 1 - alpha;
        const cx = tr.x1 + (tr.x2 - tr.x1) * Math.min(1, p * 1.35);
        const cy = tr.y1 + (tr.y2 - tr.y1) * Math.min(1, p * 1.35);
        ctx.translate(cx, cy);
        ctx.rotate(p * 16);
        ctx.fillStyle = '#d97706';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 2;
        this.roundRect(ctx, -15, -5, 30, 10, 4);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawSoundWaves(ctx: CanvasRenderingContext2D, waves: SoundWaveRing[]): void {
    for (const w of waves) {
      const alpha = Math.max(0, w.lifeMs / w.maxLifeMs) * 0.55;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawGecko(ctx: CanvasRenderingContext2D, gecko: GeckoHelper, timeSec: number): void {
    ctx.save();
    ctx.translate(gecko.x, gecko.y);
    if (gecko.dir < 0) ctx.scale(-1, 1);
    const wiggle = Math.sin(timeSec * 12) * 3;
    ctx.strokeStyle = gecko.scaredTimerMs > 0 ? '#fb7185' : '#4ade80';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.quadraticCurveTo(-24, wiggle, -32, -3);
    ctx.stroke();

    ctx.fillStyle = gecko.scaredTimerMs > 0 ? '#fda4af' : '#22c55e';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(14, -1, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(16, -3, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawFlashlightMask(
    ctx: CanvasRenderingContext2D,
    sleeper: SleeperState,
    mosquitoes: Mosquito[],
    props: InteractivePropsState | undefined,
    timeSec: number
  ): void {
    const emergencyOn = (props?.emergencyLightMs ?? 0) > 0;
    ctx.save();
    ctx.fillStyle = emergencyOn ? 'rgba(4, 7, 18, 0.25)' : 'rgba(3, 6, 16, 0.58)';
    ctx.beginPath();
    ctx.rect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    // Cut out flashlight cone from Uncle's gun using even-odd fill rule!
    const spread = emergencyOn ? 0.42 : 0.25;
    const len = 760;
    const gx = sleeper.gunPivotX;
    const gy = sleeper.gunPivotY;
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(sleeper.gunAngle - spread) * len, gy + Math.sin(sleeper.gunAngle - spread) * len);
    ctx.lineTo(gx + Math.cos(sleeper.gunAngle + spread) * len, gy + Math.sin(sleeper.gunAngle + spread) * len);
    ctx.closePath();
    ctx.fill('evenodd');

    // Faint blinking glowing eyes in darkness + lamp switch hint so darkness feels fair & eerie!
    if (!emergencyOn) {
      const blinkAlpha = Math.max(0.15, 0.45 + 0.45 * Math.sin(timeSec * 5.5));
      ctx.globalAlpha = blinkAlpha;
      for (const m of mosquitoes) {
        if (m.y < 520) {
          ctx.fillStyle = m.kind === 'ninja' ? '#facc15' : '#ff4d6d';
          ctx.beginPath();
          ctx.arc(m.x - 4, m.y - 2, 2.3, 0, Math.PI * 2);
          ctx.arc(m.x + 4, m.y - 2, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(LAYOUT.lamp.x, LAYOUT.lamp.y, 18, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCasings(ctx: CanvasRenderingContext2D, casings: ShellCasing[]): void {
    for (const c of casings) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.globalAlpha = Math.min(1, c.lifeMs / 250);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-4, -2, 8, 4);
      ctx.restore();
    }
  }

  private drawImpactEffects(ctx: CanvasRenderingContext2D, impacts: ImpactEffect[]): void {
    for (const s of impacts) {
      const t = 1 - s.lifeMs / s.maxLifeMs;
      const alpha = Math.max(0, 1 - t);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.globalAlpha = alpha;

      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.isZap ? 5 : 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, s.radius * (0.4 + t * 0.75), 0, Math.PI * 2);
      ctx.stroke();

      if (s.label) {
        ctx.font = '900 18px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#0f172a';
        ctx.strokeText(s.label, 0, -18 - t * 14);
        ctx.fillStyle = s.color;
        ctx.fillText(s.label, 0, -18 - t * 14);
      }

      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
    for (const p of particles) {
      const alpha = Math.max(0, p.lifeMs / p.maxLifeMs);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha + 1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, texts: FloatingText[]): void {
    for (const ft of texts) {
      const progress = 1 - ft.lifeMs / ft.maxLifeMs;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.translate(ft.x, ft.y - Ease.outCubic(progress) * 34);
      // Pop in with a slight overshoot during the first ~18% of its life.
      const pop = progress < 0.18 ? 0.4 + 0.6 * Ease.outBack(progress / 0.18) : 1;
      ctx.scale(ft.scale * pop, ft.scale * pop);
      ctx.font = '800 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }
  }

  /** First-run hint pill: dark, readable, gently breathing so the eye finds it. */
  private drawCoachHint(ctx: CanvasRenderingContext2D, text: string, timeSec: number): void {
    ctx.save();
    ctx.font = '800 17px system-ui, sans-serif';
    const w = Math.min(WORLD_WIDTH - 24, ctx.measureText(text).width + 40);
    const h = 44;
    const x = (WORLD_WIDTH - w) / 2;
    const y = 140;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.55 + 0.45 * pulse})`;
    ctx.lineWidth = 2.5;
    this.roundRect(ctx, x, y, w, h, 22);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef9c3';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, WORLD_WIDTH / 2, y + h / 2 + 1, w - 24);
    ctx.restore();
  }

  private drawZzzBubbles(ctx: CanvasRenderingContext2D, zzzs: ZzzBubble[]): void {
    ctx.save();
    ctx.textAlign = 'center';
    for (const z of zzzs) {
      ctx.globalAlpha = z.alpha;
      ctx.font = `900 ${Math.round(z.size)}px system-ui, sans-serif`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#1e293b';
      ctx.strokeText('Z', z.x, z.y);
      ctx.fillStyle = '#bae6fd';
      ctx.fillText('Z', z.x, z.y);
    }
    ctx.restore();
  }

  private drawMoonlightMotes(ctx: CanvasRenderingContext2D, timeSec: number): void {
    ctx.save();
    for (let i = 0; i < 14; i++) {
      const mx = LAYOUT.window.dx + 55 + ((i * 53 + Math.sin(timeSec * 0.7 + i) * 14) % 300);
      const my = 150 + ((i * 39 + timeSec * (7 + (i % 3) * 3)) % (LAYOUT.floorY - 130));
      const alpha = 0.14 + 0.14 * Math.sin(timeSec * 2.1 + i * 1.3);
      ctx.fillStyle = `rgba(224, 242, 254, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(mx, my, 1.3 + (i % 2) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFeverAura(ctx: CanvasRenderingContext2D, timeSec: number): void {
    ctx.save();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.3 + 0.2 * Math.sin(timeSec * 11);
    ctx.strokeRect(4, 4, WORLD_WIDTH - 8, WORLD_HEIGHT - 8);
    ctx.restore();
  }

  private drawElectricAura(ctx: CanvasRenderingContext2D, timeSec: number): void {
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.globalAlpha = 0.45 + 0.25 * Math.sin(timeSec * 16);
    ctx.strokeRect(4, 4, WORLD_WIDTH - 8, WORLD_HEIGHT - 8);
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
}
