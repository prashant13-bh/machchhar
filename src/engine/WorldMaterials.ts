import * as THREE from 'three';

export interface WorldMaterialPalette {
  floorWood: THREE.MeshStandardMaterial;
  floorTile: THREE.MeshStandardMaterial;
  floorKitchen: THREE.MeshStandardMaterial;
  floorBalcony: THREE.MeshStandardMaterial;
  wallExterior: THREE.MeshStandardMaterial;
  wallBedroom: THREE.MeshStandardMaterial;
  wallHall: THREE.MeshStandardMaterial;
  wallCeiling: THREE.MeshStandardMaterial;
  wallPlasterTrim: THREE.MeshStandardMaterial;
  darkTeakWood: THREE.MeshStandardMaterial;
  warmOakWood: THREE.MeshStandardMaterial;
  bedsheetPattern: THREE.MeshStandardMaterial;
  rugBedroom: THREE.MeshStandardMaterial;
  rugHall: THREE.MeshStandardMaterial;
  sofaFabric: THREE.MeshStandardMaterial;
  leatherPillow: THREE.MeshStandardMaterial;
  curtainFabric: THREE.MeshStandardMaterial;
  graniteCounter: THREE.MeshStandardMaterial;
  brushedSteel: THREE.MeshStandardMaterial;
  glassWindow: THREE.MeshStandardMaterial;
  glassTable: THREE.MeshStandardMaterial;
  concreteCurb: THREE.MeshStandardMaterial;
  facadeRepeats: THREE.MeshStandardMaterial[];
  rooftopConcrete: THREE.MeshStandardMaterial;
  roofTerracotta: THREE.MeshStandardMaterial;
  crateWood: THREE.MeshStandardMaterial;
  sandbagMat: THREE.MeshStandardMaterial;
  compoundDirt: THREE.MeshStandardMaterial;
  militaryOlive: THREE.MeshStandardMaterial;
  weatheredWall: THREE.MeshStandardMaterial;
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
  maxAniso = 4
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.fillRect !== 'function') return null;

  draw(ctx, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  return tex;
}

function seeded(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

/**
 * Generates procedural PBR CanvasTextures & physically calibrated materials
 * for PUBG-style architectural homes & urban compounds with zero network requests.
 */
export function createWorldMaterialPalette(maxAniso = 4): WorldMaterialPalette {
  // 1. Warm Hardwood Planks (Bedroom & Living Hall)
  const woodFloorTex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rand = seeded(41);
      ctx.fillStyle = '#6f4e37';
      ctx.fillRect(0, 0, w, h);
      const planksY = 8;
      const plankH = h / planksY;
      for (let r = 0; r < planksY; r++) {
        const shade = 92 + Math.floor(rand() * 26);
        const rCol = shade + 18;
        const gCol = Math.round(shade * 0.72);
        const bCol = Math.round(shade * 0.45);
        ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
        ctx.fillRect(0, r * plankH + 1, w, plankH - 2);
        // Fine wood grain lines
        ctx.strokeStyle = 'rgba(42,24,12,0.18)';
        ctx.lineWidth = 1;
        for (let g = 0; g < 6; g++) {
          const gy = r * plankH + 4 + rand() * (plankH - 8);
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy + (rand() - 0.5) * 4);
          ctx.stroke();
        }
        // Staggered plank seam
        const splitX = ((r * 190 + 90) % w);
        ctx.fillStyle = '#2b190d';
        ctx.fillRect(splitX, r * plankH, 3, plankH);
        ctx.fillRect(0, r * plankH, w, 2);
      }
    },
    6,
    4.5,
    maxAniso
  );

  // 2. Polished Porcelain / Marble Grid Floor (Kitchen & Patio)
  const kitchenTileTex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rand = seeded(72);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(0, 0, w, h);
      const cells = 4;
      const cs = w / cells;
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          const alt = (x + y) % 2 === 0;
          const v = alt ? 226 + Math.floor(rand() * 14) : 186 + Math.floor(rand() * 16);
          ctx.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
          ctx.fillRect(x * cs + 3, y * cs + 3, cs - 6, cs - 6);
        }
      }
    },
    5,
    4,
    maxAniso
  );

  // 3. Aged Stucco Plaster Wall with Bottom Dirt / Top AO Gradient (huge PUBG realism gain!)
  const makePlasterWallTex = (baseHex: string, tintBottom: string, seedVal: number) =>
    makeCanvasTex(
      512,
      512,
      (ctx, w, h) => {
        const rand = seeded(seedVal);
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, tintBottom);
        grad.addColorStop(0.14, baseHex);
        grad.addColorStop(0.86, baseHex);
        grad.addColorStop(1, tintBottom);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 3200; i++) {
          const px = rand() * w;
          const py = rand() * h;
          const dark = rand() > 0.5;
          ctx.fillStyle = dark ? 'rgba(15,23,42,0.035)' : 'rgba(255,255,255,0.04)';
          ctx.fillRect(px, py, 3, 2);
        }
        // Subtle dado horizontal chair-rail line
        ctx.fillStyle = 'rgba(30,41,59,0.16)';
        ctx.fillRect(0, Math.round(h * 0.72), w, 6);
      },
      2,
      1,
      maxAniso
    );

  // 4. Exterior Weathered Stucco & Exposed Brick Lower Band
  const extWallTex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rand = seeded(119);
      ctx.fillStyle = '#948b7e';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2400; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,250,240,0.05)';
        ctx.fillRect(rand() * w, rand() * h, 4, 3);
      }
      // Brick dado lower band
      const bandTop = Math.round(h * 0.74);
      ctx.fillStyle = '#5c3428';
      ctx.fillRect(0, bandTop, w, h - bandTop);
      ctx.fillStyle = '#47281e';
      for (let y = bandTop; y < h; y += 16) {
        ctx.fillRect(0, y, w, 2);
        const off = ((y / 16) % 2) * 24;
        for (let x = off; x < w; x += 48) {
          ctx.fillRect(x, y, 2, 16);
        }
      }
    },
    3,
    1,
    maxAniso
  );

  // 5. Persian-Style Woven Area Rug
  const makeRugTex = (primary: string, border: string, motif: string) =>
    makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = primary;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = border;
        ctx.lineWidth = 18;
        ctx.strokeRect(14, 14, w - 28, h - 28);
        ctx.strokeStyle = motif;
        ctx.lineWidth = 4;
        ctx.strokeRect(30, 30, w - 60, h - 60);
        // Center medallion diamond
        ctx.fillStyle = border;
        ctx.beginPath();
        ctx.moveTo(w / 2, 54);
        ctx.lineTo(w - 54, h / 2);
        ctx.lineTo(w / 2, h - 54);
        ctx.lineTo(54, h / 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = motif;
        ctx.lineWidth = 3;
        ctx.stroke();
      },
      1,
      1,
      maxAniso
    );

  // 6. Quilted Bed Blanket Texture
  const bedsheetTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#1e40af';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      for (let d = -h; d < w + h; d += 32) {
        ctx.beginPath();
        ctx.moveTo(d, 0);
        ctx.lineTo(d + h, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(d, h);
        ctx.lineTo(d + h, 0);
        ctx.stroke();
      }
    },
    2,
    2,
    maxAniso
  );

  // 7. Lit Concrete Urban Building Facade (Repeating Multi-Floor Windows + Mullions)
  const makeUrbanFacadeTex = (wallHex: string, glowHex: string, seedVal: number) =>
    makeCanvasTex(
      256,
      512,
      (ctx, w, h) => {
        const rand = seeded(seedVal);
        ctx.fillStyle = wallHex;
        ctx.fillRect(0, 0, w, h);
        // Concrete slab ledges
        const floors = 6;
        const fh = h / floors;
        for (let f = 0; f < floors; f++) {
          const y0 = f * fh;
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.fillRect(0, y0, w, 6);
          for (let c = 0; c < 4; c++) {
            const x0 = 16 + c * 58;
            const lit = rand() > 0.36;
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(x0 - 3, y0 + 14, 42, fh - 26);
            ctx.fillStyle = lit ? glowHex : '#1e293b';
            ctx.fillRect(x0, y0 + 17, 36, fh - 32);
            // Mullion frame
            ctx.fillStyle = '#334155';
            ctx.fillRect(x0 + 17, y0 + 17, 2, fh - 32);
          }
        }
      },
      1,
      1,
      maxAniso
    );

  const bedWallTex = makePlasterWallTex('#d6cfc2', '#9b9182', 11);
  const hallWallTex = makePlasterWallTex('#dfd7c8', '#a39887', 22);
  const ceilTex = makePlasterWallTex('#e5e0d5', '#bcb4a4', 33);
  const rugBedTex = makeRugTex('#1e3a8a', '#d97706', '#fde68a');
  const rugHallTex = makeRugTex('#7f1d1d', '#ca8a04', '#fef3c7');
  const tileTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      for (let x = 0; x <= w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    },
    6,
    6,
    maxAniso
  );

  const facadeA = makeUrbanFacadeTex('#2c3446', '#fde68a', 51);
  const facadeB = makeUrbanFacadeTex('#37302d', '#fb923c', 62);
  const facadeC = makeUrbanFacadeTex('#1f2d3d', '#38bdf8', 73);
  for (const fTex of [facadeA, facadeB, facadeC]) {
    if (fTex) {
      fTex.repeat.set(0.085, 0.085);
    }
  }

  // 8. PUBG Pochinki Ribbed Terracotta Roof Tiles
  const terracottaTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      const rand = seeded(211);
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(0, 0, w, h);
      const rows = 8;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < 8; c++) {
          const x = c * 32 + (r % 2) * 16;
          const v = 105 + Math.floor(rand() * 32);
          ctx.fillStyle = `rgb(${v + 26}, ${Math.round(v * 0.45)}, ${Math.round(v * 0.25)})`;
          ctx.fillRect(x, r * rh + 2, 30, rh - 4);
        }
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.fillRect(0, r * rh, w, 3);
      }
    },
    4,
    3,
    maxAniso
  );

  // 9. PUBG Military Cargo Crate Slats
  const crateTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#855830';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#4a2e16';
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, w - 14, h - 14);
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(16, 16);
      ctx.lineTo(w - 16, h - 16);
      ctx.moveTo(w - 16, 16);
      ctx.lineTo(16, h - 16);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(14, 14, w - 28, 12);
    },
    1,
    1,
    maxAniso
  );

  // 10. Compound Yard Gravel & Dirt Path
  const dirtTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      const rand = seeded(314);
      ctx.fillStyle = '#3f3b32';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2800; i++) {
        const lum = rand() > 0.55 ? 85 : 42;
        ctx.fillStyle = `rgba(${lum + 14},${lum + 8},${lum - 4},0.22)`;
        ctx.fillRect(rand() * w, rand() * h, 3, 3);
      }
    },
    12,
    12,
    maxAniso
  );

  // 11. Weathered PUBG Plaster Wall with Exposed Brick Damage Patches
  const weatheredTex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rand = seeded(409);
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#78716c');
      grad.addColorStop(0.25, '#a8a29e');
      grad.addColorStop(0.85, '#8c857d');
      grad.addColorStop(1, '#57534e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      // Exposed brick patches like Erangel farmhouses
      for (const [bx, by] of [[80, 320], [320, 260], [190, 120]]) {
        ctx.fillStyle = '#6d392b';
        ctx.fillRect(bx, by, 72, 54);
        ctx.fillStyle = '#47251b';
        for (let py = by; py < by + 54; py += 12) {
          ctx.fillRect(bx, py, 72, 2);
        }
      }
      for (let i = 0; i < 2600; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)';
        ctx.fillRect(rand() * w, rand() * h, 3, 3);
      }
    },
    3,
    1,
    maxAniso
  );

  return {
    floorWood: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: woodFloorTex,
      roughness: 0.42,
      metalness: 0.05,
    }),
    floorTile: new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      map: kitchenTileTex,
      roughness: 0.34,
      metalness: 0.08,
    }),
    floorKitchen: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: kitchenTileTex,
      roughness: 0.32,
      metalness: 0.1,
    }),
    floorBalcony: new THREE.MeshStandardMaterial({
      color: 0xb0a99f,
      map: tileTex,
      roughness: 0.78,
      metalness: 0.04,
    }),
    wallExterior: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: extWallTex,
      bumpMap: extWallTex,
      bumpScale: 0.035,
      roughness: 0.88,
    }),
    wallBedroom: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bedWallTex,
      bumpMap: bedWallTex,
      bumpScale: 0.015,
      roughness: 0.84,
    }),
    wallHall: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: hallWallTex,
      roughness: 0.82,
    }),
    wallCeiling: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ceilTex,
      roughness: 0.9,
    }),
    wallPlasterTrim: new THREE.MeshStandardMaterial({
      color: 0x3f2e21,
      roughness: 0.56,
      metalness: 0.06,
    }),
    darkTeakWood: new THREE.MeshStandardMaterial({
      color: 0x5c361d,
      roughness: 0.48,
      metalness: 0.08,
    }),
    warmOakWood: new THREE.MeshStandardMaterial({
      color: 0x9c6b3b,
      roughness: 0.52,
      metalness: 0.05,
    }),
    bedsheetPattern: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bedsheetTex,
      roughness: 0.78,
    }),
    rugBedroom: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rugBedTex,
      roughness: 0.92,
    }),
    rugHall: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rugHallTex,
      roughness: 0.92,
    }),
    sofaFabric: new THREE.MeshStandardMaterial({
      color: 0x7c2d12,
      roughness: 0.84,
    }),
    leatherPillow: new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.65,
    }),
    curtainFabric: new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.88,
    }),
    graniteCounter: new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.25,
      metalness: 0.22,
    }),
    brushedSteel: new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.28,
      metalness: 0.82,
    }),
    glassWindow: new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.26,
      roughness: 0.08,
      metalness: 0.35,
      side: THREE.DoubleSide,
    }),
    glassTable: new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.38,
      roughness: 0.06,
      metalness: 0.3,
    }),
    concreteCurb: new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.86,
    }),
    facadeRepeats: [
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: facadeA, roughness: 0.76 }),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: facadeB, roughness: 0.78 }),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: facadeC, roughness: 0.72 }),
    ],
    rooftopConcrete: new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.88,
    }),
    roofTerracotta: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: terracottaTex,
      bumpMap: terracottaTex,
      bumpScale: 0.055,
      roughness: 0.72,
    }),
    crateWood: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: crateTex,
      bumpMap: crateTex,
      bumpScale: 0.04,
      roughness: 0.78,
    }),
    sandbagMat: new THREE.MeshStandardMaterial({
      color: 0x857557,
      roughness: 0.94,
    }),
    compoundDirt: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: dirtTex,
      roughness: 0.95,
    }),
    militaryOlive: new THREE.MeshStandardMaterial({
      color: 0x3f4d36,
      roughness: 0.62,
      metalness: 0.25,
    }),
    weatheredWall: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: weatheredTex,
      bumpMap: weatheredTex,
      bumpScale: 0.04,
      roughness: 0.88,
    }),
  };
}
