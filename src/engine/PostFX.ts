import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * "Real-look" finishing for the 3D games: bloom (lamps, neon, glowing eyes, muzzle flashes glow
 * for real), then a light film grade (contrast, saturation, warm/cool split, vignette).
 *
 * Phones that can't keep up drop to plain rendering by themselves: the first few seconds of play
 * are timed, and if the frame rate is too low the effects switch off and stay off on that phone.
 */

export type GfxQuality = 'high' | 'low';

const QUALITY_KEY = 'machchhar_gfx_quality';
/** Below this average frame rate (over the sample window) the effects switch off. */
export const MIN_FPS_FOR_EFFECTS = 42;
const SAMPLE_FRAMES = 150;
/** Frames skipped before timing starts: the first seconds compile shaders and are slow on every phone. */
const WARMUP_FRAMES = 150;

/** True when the timed frames (seconds each) average below the minimum frame rate. */
export function shouldDowngrade(frameSeconds: readonly number[], minFps = MIN_FPS_FOR_EFFECTS): boolean {
  const usable = frameSeconds.filter((s) => s > 0 && s < 0.25); // skip pauses and tab switches
  if (usable.length < 60) return false;
  const avg = usable.reduce((a, b) => a + b, 0) / usable.length;
  return 1 / avg < minFps;
}

export function loadSavedQuality(): GfxQuality {
  try {
    return localStorage.getItem(QUALITY_KEY) === 'low' ? 'low' : 'high';
  } catch {
    return 'high';
  }
}

/** Pixel density for the 3D games: sharp (up to 2x) on phones that keep up, 1.25x on slow ones. */
export function qualityPixelRatio(quality: GfxQuality = loadSavedQuality()): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(dpr, quality === 'high' ? 2 : 1.25);
}

function saveQuality(q: GfxQuality): void {
  try {
    localStorage.setItem(QUALITY_KEY, q);
  } catch {
    // Storage blocked: the choice just lasts for this session.
  }
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    contrast: { value: 1.07 },
    saturation: { value: 1.1 },
    vignette: { value: 0.34 },
    split: { value: 0.035 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float contrast;
    uniform float saturation;
    uniform float vignette;
    uniform float split;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(luma), c, saturation);
      c = (c - 0.5) * contrast + 0.5;
      // Film-like split tone: cool shadows, warm highlights.
      c += mix(vec3(-0.6, 0.1, 0.9), vec3(0.9, 0.35, -0.5), smoothstep(0.15, 0.85, luma)) * split * 0.5;
      vec2 d = vUv - 0.5;
      c *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }
  `,
};

export class PostFX {
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private quality: GfxQuality;
  private frameSamples: number[] = [];
  private lastRenderAt = 0;
  private watching = true;
  private warmupLeft = WARMUP_FRAMES;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    private readonly bloomStrength = 0.55
  ) {
    this.quality = loadSavedQuality();
    if (this.quality === 'high') this.build();
  }

  getQuality(): GfxQuality {
    return this.quality;
  }

  private build(): void {
    try {
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
        type: THREE.HalfFloatType,
        samples: 4, // keep edges smooth: the screen's own antialiasing is skipped when rendering to a target
      });
      const composer = new EffectComposer(this.renderer, target);
      composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), this.bloomStrength, 0.38, 0.86);
      composer.addPass(this.bloom);
      composer.addPass(new OutputPass()); // tone mapping + colour space, as the screen would
      composer.addPass(new ShaderPass(GradeShader));
      this.composer = composer;
    } catch {
      this.composer = null; // No float targets on this phone: plain rendering.
      this.quality = 'low';
    }
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    if (!this.composer) return;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloom?.resolution.set((width * pixelRatio) / 2, (height * pixelRatio) / 2);
  }

  render(): void {
    const now = performance.now();
    if (this.composer && this.watching) {
      if (this.warmupLeft > 0) this.warmupLeft -= 1;
      else if (this.lastRenderAt > 0) this.frameSamples.push((now - this.lastRenderAt) / 1000);
      if (this.frameSamples.length >= SAMPLE_FRAMES) {
        this.watching = false;
        if (shouldDowngrade(this.frameSamples)) {
          this.setQuality('low');
          saveQuality('low');
        }
        this.frameSamples = [];
      }
    }
    this.lastRenderAt = now;
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Restart the frame-rate check (e.g. when a level starts, after menus). */
  rewatch(): void {
    this.frameSamples = [];
    this.lastRenderAt = 0;
    this.warmupLeft = WARMUP_FRAMES;
    this.watching = this.quality === 'high';
  }

  setQuality(q: GfxQuality): void {
    if (q === this.quality) return;
    this.quality = q;
    // Slow phone: fewer pixels as well as no effects.
    const cssSize = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setPixelRatio(qualityPixelRatio(q));
    this.renderer.setSize(cssSize.x, cssSize.y, false);
    if (q === 'low') {
      this.disposeComposer();
    } else {
      this.build();
      const size = this.renderer.getSize(new THREE.Vector2());
      this.setSize(size.x, size.y, this.renderer.getPixelRatio());
    }
  }

  private disposeComposer(): void {
    this.composer?.renderTarget1.dispose();
    this.composer?.renderTarget2.dispose();
    this.bloom?.dispose();
    this.composer = null;
    this.bloom = null;
  }

  dispose(): void {
    this.disposeComposer();
  }
}

/**
 * Soft night sky reflections for metal, glass and wet surfaces: a dim blue-grey dome with a warm
 * top, baked once into an environment map.
 */
export function applyNightEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene, intensity = 0.45, domeColor = 0xfef3c7): void {
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x283548);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(8, 12, 8),
      new THREE.MeshBasicMaterial({ color: domeColor, side: THREE.BackSide })
    );
    envScene.add(dome);
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = intensity;
    dome.geometry.dispose();
    (dome.material as THREE.Material).dispose();
    pmrem.dispose();
  } catch {
    // No PMREM support: materials keep their plain lighting.
  }
}
