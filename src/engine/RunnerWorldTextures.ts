import * as THREE from 'three';

export interface RunnerWorldTextureSet {
  roadMap: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  buildingMaps: THREE.CanvasTexture[];
  glowMap: THREE.CanvasTexture;
}

/**
 * Generates crisp procedural CanvasTextures offline with sRGB color space & tiling
 * so the 3D road, sidewalks, facades, and light pools look rich at 60 FPS with zero network assets.
 */
export function createRunnerWorldTextures(maxAnisotropy = 4): RunnerWorldTextureSet {
  return {
    roadMap: createAsphaltRoadTexture(maxAnisotropy),
    sidewalkMap: createSidewalkTexture(maxAnisotropy),
    buildingMaps: [
      createBuildingFacadeTexture(0, '#fbbf24', '#162039'), // Warm Hostel / Terrace
      createBuildingFacadeTexture(1, '#38bdf8', '#0e1e36'), // Glass Skyscraper / Flyover
      createBuildingFacadeTexture(2, '#f472b6', '#1e1638'), // Neon Bazaar / Disco
      createBuildingFacadeTexture(3, '#fb7185', '#231024'), // Royal Crimson Citadel
    ],
    glowMap: createRadialGlowTexture(),
  };
}

function createAsphaltRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base damp asphalt gradient (darker edges, slightly lighter sheen down tire tracks)
  const bg = ctx.createLinearGradient(0, 0, w, 0);
  bg.addColorStop(0, '#101726');
  bg.addColorStop(0.18, '#1a2335');
  bg.addColorStop(0.5, '#1f293d');
  bg.addColorStop(0.82, '#1a2335');
  bg.addColorStop(1, '#101726');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle asphalt aggregate noise (deterministic pseudo-random so crisp & consistent)
  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4200; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const lum = rand() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${lum}, ${lum}, ${lum}, ${0.025 + rand() * 0.045})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle longitudinal tire wear bands across 3 main running lanes
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.fillRect(w * 0.22, 0, 26, h);
  ctx.fillRect(w * 0.48, 0, 26, h);
  ctx.fillRect(w * 0.74, 0, 26, h);

  // Warm yellow road shoulder lines
  ctx.fillStyle = '#eab308';
  ctx.fillRect(18, 0, 10, h);
  ctx.fillRect(w - 28, 0, 10, h);

  // Double dashed lane dividers (separating Left / Center / Right lanes)
  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  for (const lx of [w * 0.34, w * 0.66]) {
    for (let y = 18; y < h; y += 128) {
      ctx.fillRect(lx - 4, y, 8, 68);
    }
  }

  // Subtle top crosswalk / street seam line
  ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
  ctx.fillRect(36, 0, w - 72, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  return tex;
}

function createSidewalkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#253147';
  ctx.fillRect(0, 0, size, size);

  // Paver stone grid
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.lineWidth = 3;
  const step = 64;
  for (let y = 0; y < size; y += step) {
    const offset = ((y / step) % 2) * (step * 0.5);
    for (let x = -step; x < size + step; x += step) {
      ctx.fillStyle = (Math.floor(x / step) + Math.floor(y / step)) % 2 === 0 ? '#2b3952' : '#232f45';
      ctx.fillRect(x + offset + 2, y + 2, step - 4, step - 4);
      ctx.strokeRect(x + offset, y, step, step);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 22);
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  return tex;
}

function createBuildingFacadeTexture(
  variant: number,
  glowColor: string,
  wallHex: string
): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, w, h);

  // Horizontal concrete slab ledges
  ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
  for (let y = 0; y < h; y += 64) {
    ctx.fillRect(0, y, w, 6);
  }

  // Ground-floor warm shopfront band
  ctx.fillStyle = variant === 1 ? '#0e7490' : '#78350f';
  ctx.fillRect(10, h - 68, w - 20, 56);
  ctx.fillStyle = glowColor;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(16, h - 74, w - 32, 7);
  ctx.globalAlpha = 1;

  // Multi-story apartment windows (deterministic lit vs dark)
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 4; col++) {
      const lit = (row * 5 + col * 3 + variant) % 3 !== 0;
      const wx = 18 + col * 58;
      const wy = 24 + row * 64;
      ctx.fillStyle = '#090d16';
      ctx.fillRect(wx - 2, wy - 2, 42, 42);
      if (lit) {
        const grad = ctx.createLinearGradient(wx, wy, wx, wy + 38);
        grad.addColorStop(0, glowColor);
        grad.addColorStop(1, '#ffffff');
        ctx.fillStyle = grad;
        ctx.globalAlpha = 0.82;
        ctx.fillRect(wx, wy, 38, 38);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(wx, wy, 38, 38);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRadialGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 240, 190, 0.72)');
  grad.addColorStop(0.45, 'rgba(255, 214, 110, 0.25)');
  grad.addColorStop(1, 'rgba(255, 214, 110, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}
