import { getStrings } from '../config/i18n';
import type { PowerUpKind } from '../config/levels';
import { storage } from './Storage';

export type MemeClipKey =
  | 'memeChalo'
  | 'memeAayein'
  | 'memeYehKyaHai'
  | 'memeKyaRe'
  | 'memeBaingan'
  | 'memeBaapRe'
  | 'memeBachaLo'
  | 'memeEkSecond'
  | 'memeYeLe';

type BufferKey =
  | 'buzz1'
  | 'buzz2'
  | 'gunshot'
  | 'scream'
  | 'miss'
  | 'singer1'
  | 'singer2'
  | 'singer3'
  | 'singer4'
  | 'knPack'
  | MemeClipKey;

/** Millisecond-analyzed phrase slices inside public/audio/kn/kn-pack.mp3 (16.22s total). */
const KN_SPRITES: Record<MemeClipKey | 'scream' | 'miss', { offset: number; duration: number }> = {
  memeChalo: { offset: 0.04, duration: 1.25 },
  scream: { offset: 2.22, duration: 0.78 },
  memeYehKyaHai: { offset: 3.05, duration: 3.7 },
  memeKyaRe: { offset: 8.45, duration: 1.15 },
  memeEkSecond: { offset: 10.8, duration: 1.75 },
  memeBachaLo: { offset: 12.82, duration: 1.78 },
  memeYeLe: { offset: 14.32, duration: 1.2 },
  memeAayein: { offset: 7.78, duration: 0.42 },
  memeBaapRe: { offset: 2.22, duration: 0.78 },
  memeBaingan: { offset: 14.7, duration: 1.45 },
  miss: { offset: 14.7, duration: 1.45 },
};

/**
 * Audio Engine powered exclusively by the user's trimmed audio clips:
 * - Mosquito buzz loops: buzz-1.mp3, buzz-2.mp3
 * - Singing mosquitoes: singer-1.mp3 .. singer-4.mp3
 * - Combat & reactions: gunshot.mp3, scream.mp3, miss.mp3, and 9 meme-*.mp3 clips
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = storage.isMuted();

  private buffers: Partial<Record<BufferKey, AudioBuffer>> = {};
  private rawBuffers: Partial<Record<BufferKey, ArrayBuffer>> = {};
  private loadingStarted = false;
  private prefetchPromise: Promise<void> | null = null;

  private buzz1Gain: GainNode | null = null;
  private buzz2Gain: GainNode | null = null;
  private buzz1Source: AudioBufferSourceNode | null = null;
  private buzz2Source: AudioBufferSourceNode | null = null;

  private activeSongIndex: number | null = null;
  private singerSampleSource: AudioBufferSourceNode | null = null;
  private singerSampleGain: GainNode | null = null;

  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private voiceCompressor: DynamicsCompressorNode | null = null;
  private voiceDuckUntilMs = 0;
  private lastMemeAt = 0;
  private lastOuchAt = 0;

  private static readonly VOICE_MIN_GAP_MS = 4500;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    storage.setMuted(muted);
    if (muted) {
      this.silenceAllLoops();
      this.stopSinging();
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  handleVisibility(hidden: boolean): void {
    if (!this.ctx) return;
    if (hidden) {
      this.silenceAllLoops();
      this.stopSinging();
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (!this.muted && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -22;
      comp.knee.value = 12;
      comp.ratio.value = 10;
      comp.attack.value = 0.003;
      comp.release.value = 0.14;
      comp.connect(this.ctx.destination);
      this.voiceCompressor = comp;
      void this.preloadClips();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private static readonly CLIP_ENTRIES: Array<[BufferKey, string]> = [
    ['buzz1', './audio/buzz-1.mp3'],
    ['buzz2', './audio/buzz-2.mp3'],
    ['gunshot', './audio/gunshot.mp3'],
    ['scream', './audio/scream.mp3'],
    ['miss', './audio/miss.mp3'],
    ['singer1', './audio/singer-1.mp3'],
    ['singer2', './audio/singer-2.mp3'],
    ['singer3', './audio/singer-3.mp3'],
    ['singer4', './audio/singer-4.mp3'],
    ['knPack', './audio/kn/kn-pack.mp3'],
    ['memeChalo', './audio/meme-chalo.mp3'],
    ['memeAayein', './audio/meme-aayein.mp3'],
    ['memeYehKyaHai', './audio/meme-yeh-kya-hai.mp3'],
    ['memeKyaRe', './audio/meme-kya-re.mp3'],
    ['memeBaingan', './audio/meme-baingan.mp3'],
    ['memeBaapRe', './audio/meme-baap-re.mp3'],
    ['memeBachaLo', './audio/meme-bacha-lo.mp3'],
    ['memeEkSecond', './audio/meme-ek-second.mp3'],
    ['memeYeLe', './audio/meme-ye-le.mp3'],
  ];

  /** Pre-fetches audio clips during boot so first-tap audio decoding is instant. */
  async preloadAssets(onProgress?: (ratio: number) => void): Promise<void> {
    if (this.prefetchPromise) {
      await this.prefetchPromise;
      onProgress?.(1);
      return;
    }
    const entries = AudioEngine.CLIP_ENTRIES;
    let done = 0;
    this.prefetchPromise = Promise.all(
      entries.map(async ([key, url]) => {
        try {
          if (!this.rawBuffers[key]) {
            const res = await fetch(url);
            if (res.ok) {
              this.rawBuffers[key] = await res.arrayBuffer();
            }
          }
        } catch {
          // Ignore fetch failure gracefully
        } finally {
          done += 1;
          onProgress?.(done / entries.length);
        }
      })
    ).then(() => undefined);
    await this.prefetchPromise;
  }

  private async preloadClips(): Promise<void> {
    if (!this.ctx || this.loadingStarted) return;
    this.loadingStarted = true;

    await this.preloadAssets();
    await Promise.all(
      AudioEngine.CLIP_ENTRIES.map(async ([key, url]) => {
        if (!this.ctx || this.buffers[key]) return;
        try {
          let arr = this.rawBuffers[key];
          if (!arr) {
            const res = await fetch(url);
            if (!res.ok) return;
            arr = await res.arrayBuffer();
            this.rawBuffers[key] = arr;
          }
          this.buffers[key] = await this.ctx.decodeAudioData(arr.slice(0));
          delete this.rawBuffers[key];
        } catch {
          // Ignore decode failure gracefully
        }
      })
    );

    this.ensureBuzzLoopsStarted();
  }

  private ensureBuzzLoopsStarted(): void {
    if (!this.ctx) return;
    if (this.buffers.buzz1 && !this.buzz1Source) {
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers.buzz1;
      src.loop = true;
      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start();
      this.buzz1Gain = gain;
      this.buzz1Source = src;
    }
    if (this.buffers.buzz2 && !this.buzz2Source) {
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers.buzz2;
      src.loop = true;
      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start();
      this.buzz2Gain = gain;
      this.buzz2Source = src;
    }
  }

  /**
   * Plays one of the user meme clips cleanly on a single voice channel (no overlap/noise),
   * and defers chatter to later in a night unless forced on major events.
   */
  playMeme(
    key: MemeClipKey,
    force = false,
    minGapMs = AudioEngine.VOICE_MIN_GAP_MS,
    progressRatio = 1,
    consecutiveMisses = 0
  ): string | null {
    const now = performance.now();
    const effectiveGap = Math.max(minGapMs, AudioEngine.VOICE_MIN_GAP_MS);
    if (!force && now - this.lastMemeAt < effectiveGap) {
      return null;
    }
    if (!force && progressRatio < 0.2 && consecutiveMisses < 2) {
      return null;
    }
    this.lastMemeAt = now;
    const lang = storage.getLang();
    this.playLocalizedVoice(key, 0.95, 1);
    return getStrings(lang).memes[key];
  }

  /**
   * Plays either the Kannada singing mosquito sprite loop or Hindi singer tracks (singer-1..4.mp3)
   * whenever at least one Singing Mosquito is flying.
   */
  updateSinging(activeSongIndices: number[]): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || activeSongIndices.length === 0) {
      this.stopSinging();
      return;
    }

    const lang = storage.getLang();
    if (lang === 'kn' && this.buffers.knPack) {
      if (this.activeSongIndex === 99) return;
      this.stopSinging();
      this.activeSongIndex = 99;
      this.startSingerSample(this.buffers.knPack, 3.05, 12.6, 0.44);
      return;
    }

    const desired = activeSongIndices[0] % 4;
    if (this.activeSongIndex === desired) return;

    const map: Array<'singer1' | 'singer2' | 'singer3' | 'singer4'> = [
      'singer1',
      'singer2',
      'singer3',
      'singer4',
    ];
    const buf = this.buffers[map[desired]];
    if (!buf) return;

    this.stopSinging();
    this.activeSongIndex = desired;
    this.startSingerSample(buf);
  }

  stopSinging(): void {
    this.activeSongIndex = null;
    if (this.singerSampleSource) {
      try {
        this.singerSampleSource.stop();
      } catch {
        // Ignore already stopped
      }
      this.singerSampleSource.disconnect();
      this.singerSampleSource = null;
    }
    if (this.singerSampleGain) {
      this.singerSampleGain.disconnect();
      this.singerSampleGain = null;
    }
  }

  private startSingerSample(
    buffer: AudioBuffer,
    loopStart = 0,
    loopEnd?: number,
    volume = 0.42
  ): void {
    if (!this.ctx) return;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    if (loopEnd && loopEnd > loopStart) {
      src.loopStart = loopStart;
      src.loopEnd = loopEnd;
    }
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(0, loopStart);
    this.singerSampleSource = src;
    this.singerSampleGain = gain;
  }

  playSingerStopScratch(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1150, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.24);
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  playReloadClick(finished = false): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(finished ? 960 : 420, t);
    osc.frequency.exponentialRampToValueAtTime(finished ? 1280 : 280, t + 0.055);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  private silenceAllLoops(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.buzz1Gain?.gain.setTargetAtTime(0, now, 0.04);
    this.buzz2Gain?.gain.setTargetAtTime(0, now, 0.04);
  }

  updateBuzz(activeCount: number, closestProximity: number, hasFastOrBoss: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.muted || activeCount <= 0 || this.ctx.state !== 'running') {
      this.silenceAllLoops();
      return;
    }

    const voiceDuck = performance.now() < this.voiceDuckUntilMs ? 0.12 : 1;
    const singerDuck = (this.activeSongIndex !== null ? 0.52 : 1) * voiceDuck;

    if (this.singerSampleGain) {
      const targetGain = this.activeSongIndex === 99 ? 0.44 : 0.32;
      this.singerSampleGain.gain.setTargetAtTime(targetGain * voiceDuck, now, 0.08);
    }

    if (this.buzz1Gain && this.buzz1Source) {
      const baseVol = Math.min(0.26, 0.06 + activeCount * 0.02 + closestProximity * 0.14) * singerDuck;
      this.buzz1Gain.gain.setTargetAtTime(baseVol, now, 0.07);
      this.buzz1Source.playbackRate.setTargetAtTime(0.95 + closestProximity * 0.24, now, 0.08);
    }

    if (this.buzz2Gain && this.buzz2Source) {
      const layerVol =
        (hasFastOrBoss || activeCount >= 3 ? Math.min(0.22, 0.08 + closestProximity * 0.15) : 0) * singerDuck;
      this.buzz2Gain.gain.setTargetAtTime(layerVol, now, 0.08);
      this.buzz2Source.playbackRate.setTargetAtTime(hasFastOrBoss ? 1.12 : 1.0, now, 0.08);
    }
  }

  stopBuzz(): void {
    this.silenceAllLoops();
    this.stopSinging();
  }

  maybePlaySnore(_nowMs: number): void {
    // Removed synthesized voice/snore so only user-provided audio clips & clean SFX play
  }

  playGunshot(isHit: boolean, combo: number, zapMode = false): void {
    if (this.muted || !this.ctx) return;

    if (this.buffers.gunshot) {
      this.playSample(this.buffers.gunshot, 0.42, zapMode ? 1.24 : 0.94 + Math.random() * 0.14);
    }

    const t = this.ctx.currentTime;
    if (isHit && combo >= 2) {
      const chime = this.ctx.createOscillator();
      const chimeGain = this.ctx.createGain();
      const note = 523.25 * Math.pow(1.06, Math.min(combo, 12));
      chime.type = 'triangle';
      chime.frequency.setValueAtTime(note, t + 0.04);
      chime.frequency.exponentialRampToValueAtTime(note * 1.25, t + 0.17);
      chimeGain.gain.setValueAtTime(0.11, t + 0.04);
      chimeGain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      chime.connect(chimeGain);
      chimeGain.connect(this.ctx.destination);
      chime.start(t + 0.04);
      chime.stop(t + 0.21);
    }
  }

  /** Suppressed rifle: muffled sample through a low-pass, plus the combo chime on kills. */
  playSilencedShot(combo: number): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.buffers.gunshot) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers.gunshot;
      src.playbackRate.value = 1.45 + Math.random() * 0.1;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      src.connect(lp);
      lp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.2);
    }
    // Short airy "pfft"
    const len = Math.floor(this.ctx.sampleRate * 0.08);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400;
    bp.Q.value = 0.8;
    const ng = this.ctx.createGain();
    ng.gain.value = 0.18;
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.ctx.destination);
    noise.start(t);

    if (combo >= 2) {
      const chime = this.ctx.createOscillator();
      const chimeGain = this.ctx.createGain();
      const note = 523.25 * Math.pow(1.06, Math.min(combo, 12));
      chime.type = 'triangle';
      chime.frequency.setValueAtTime(note, t + 0.04);
      chime.frequency.exponentialRampToValueAtTime(note * 1.25, t + 0.17);
      chimeGain.gain.setValueAtTime(0.1, t + 0.04);
      chimeGain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      chime.connect(chimeGain);
      chimeGain.connect(this.ctx.destination);
      chime.start(t + 0.04);
      chime.stop(t + 0.21);
    }
  }

  /** Dull thud of a stray round hitting the wall. */
  playWallThud(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime + 0.06;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.14);
    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  /** Bright two-note clink when a coin is shot or grabbed. */
  playCoinClink(gold: boolean): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = gold ? [1318.5, 1975.5] : [1174.7, 1568];
    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      const start = t + i * 0.07;
      gain.gain.setValueAtTime(0.07, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
      osc.start(start);
      osc.stop(start + 0.13);
    });
  }

  playArmorBonk(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, t);
    osc.frequency.exponentialRampToValueAtTime(125, t + 0.11);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  playSleeperOuch(): void {
    const now = performance.now();
    if (now - this.lastOuchAt < 2500) return;
    this.lastOuchAt = now;
    this.playLocalizedVoice('scream', 0.68, 0.96 + Math.random() * 0.08);
  }

  /**
   * Miss voice triggers only rarely and later in a Night (or after 3+ consecutive misses),
   * preventing repetitive noise during fast shooting.
   */
  playMissVoice(allowBaingan: boolean, progressRatio = 0, consecutiveMisses = 0): string | null {
    const now = performance.now();
    if (consecutiveMisses < 2 && progressRatio < 0.28) {
      return null;
    }
    if (now - this.lastMemeAt < AudioEngine.VOICE_MIN_GAP_MS) {
      return null;
    }
    this.lastMemeAt = now;
    const t = getStrings(storage.getLang());
    if (allowBaingan && Math.random() < 0.45) {
      this.playLocalizedVoice('memeBaingan', 0.95, 1);
      return t.bainganVoiceText;
    }
    this.playLocalizedVoice('miss', 0.95, 0.97 + Math.random() * 0.06);
    return t.missVoiceText;
  }

  playElectricBatZap(combo = 1, isShockwave = false): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isShockwave ? 'sawtooth' : 'square';
    const base = isShockwave ? 980 : 620 + Math.min(combo, 10) * 45;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + (isShockwave ? 0.28 : 0.11));
    gain.gain.setValueAtTime(isShockwave ? 0.24 : 0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (isShockwave ? 0.29 : 0.12));
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + (isShockwave ? 0.3 : 0.13));
  }

  playPowerUp(kind: PowerUpKind): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const notes =
      kind === 'racket' ? [523, 659, 987] : kind === 'coil' ? [392, 494, 587] : [440, 554, 659];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.055);
      gain.gain.setValueAtTime(0.14, t + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.055 + 0.16);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t + idx * 0.055);
      osc.stop(t + idx * 0.055 + 0.17);
    });
  }

  playLevelClear(): void {
    if (this.muted || !this.ctx) return;
    this.stopBuzz();
    const t = this.ctx.currentTime;
    const melody = [523.25, 659.25, 783.99, 1046.5];
    melody.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.09);
      gain.gain.setValueAtTime(0.18, t + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t + i * 0.09);
      osc.stop(t + i * 0.09 + 0.3);
    });
  }

  playGameOverAlarm(): void {
    if (this.muted || !this.ctx) return;
    this.stopBuzz();
    this.playLocalizedVoice('scream', 0.8, 0.92);
    const t = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const start = t + i * 0.14;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i % 2 === 0 ? 880 : 740, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.11);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.12);
    }
  }

  playUiClick(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.045);
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  private playLocalizedVoice(
    key: MemeClipKey | 'scream' | 'miss',
    volume: number,
    playbackRate = 1
  ): void {
    if (this.muted || !this.ctx) return;
    if (storage.getLang() === 'kn' && this.buffers.knPack) {
      const sprite = KN_SPRITES[key];
      const boosted = Math.min(3.0, volume * 2.6);
      this.playVoiceClip(this.buffers.knPack, boosted, playbackRate, sprite.offset, sprite.duration);
      return;
    }
    const buf = this.buffers[key];
    if (buf) {
      this.playVoiceClip(buf, Math.min(1.4, volume * 1.25), playbackRate);
    }
  }

  private playVoiceClip(
    buffer: AudioBuffer,
    volume: number,
    playbackRate = 1,
    offset = 0,
    duration?: number
  ): void {
    if (!this.ctx) return;
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
      } catch {
        // Ignore already finished
      }
      this.activeVoiceSource.disconnect();
      this.activeVoiceSource = null;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRate;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(this.voiceCompressor ?? this.ctx.destination);
    const playDurMs = Math.round((duration ?? buffer.duration) * 1000);
    this.voiceDuckUntilMs = performance.now() + Math.min(2600, playDurMs);
    this.activeVoiceSource = src;
    src.onended = () => {
      if (this.activeVoiceSource === src) {
        this.activeVoiceSource = null;
      }
    };
    if (typeof duration === 'number') {
      src.start(0, offset, duration);
    } else {
      src.start(0, offset);
    }
  }

  private playSample(buffer: AudioBuffer, volume: number, playbackRate = 1): void {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRate;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }
}

export const audioEngine = new AudioEngine();
