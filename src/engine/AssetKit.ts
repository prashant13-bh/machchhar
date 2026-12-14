import * as THREE from 'three';

/**
 * Loads the Blender-made "Mohalla kit" (public/models/mohalla-kit.glb, built by
 * blender/generate_mohalla_kit.py) once and hands out cheap clones by object name.
 *
 * Clones share geometry and materials with the template, so placing many copies costs
 * almost nothing. Until the file has loaded (or if it fails, or in Node tests) `clone`
 * returns null and callers keep their procedural fallback.
 */
export type KitAssetName =
  | 'mosq_body'
  | 'mosq_eyes'
  | 'mosq_wing'
  | 'auto_rickshaw'
  | 'charpai'
  | 'desert_cooler'
  | 'water_tank'
  | 'tulsi_planter'
  | 'chai_tapri'
  | 'cow'
  | 'barricade'
  | 'open_manhole';

export const KIT_URL = 'models/mohalla-kit.glb';

class AssetKit {
  private templates = new Map<string, THREE.Object3D>();
  private loading: Promise<boolean> | null = null;

  isReady(): boolean {
    return this.templates.size > 0;
  }

  /** Starts loading once; resolves true when the kit is usable. Safe to call repeatedly. */
  load(): Promise<boolean> {
    if (this.loading) return this.loading;
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      this.loading = Promise.resolve(false);
      return this.loading;
    }
    this.loading = (async () => {
      try {
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
        const url = new URL(KIT_URL, document.baseURI).href;
        const gltf = await new GLTFLoader().loadAsync(url);
        this.adopt(gltf.scene);
        return this.isReady();
      } catch (err) {
        console.warn('[AssetKit] Mohalla kit unavailable, using built-in shapes.', err);
        return false;
      }
    })();
    return this.loading;
  }

  /** Registers the top-level objects of a loaded scene as templates (also used by tests). */
  adopt(scene: THREE.Object3D): void {
    for (const child of scene.children) {
      child.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          const m = mesh.material as THREE.MeshStandardMaterial;
          const transparent = Boolean(m?.transparent);
          mesh.castShadow = !transparent;
          mesh.receiveShadow = !transparent;
        }
      });
      this.templates.set(child.name, child);
    }
  }

  clone(name: KitAssetName): THREE.Object3D | null {
    const t = this.templates.get(name);
    if (!t) return null;
    const c = t.clone(true);
    c.position.set(0, 0, 0);
    c.rotation.set(0, 0, 0);
    c.scale.set(1, 1, 1);
    return c;
  }
}

export const assetKit = new AssetKit();

export type KitMosquitoKind = 'normal' | 'singer' | 'tank' | 'boss';

const KIND_TINT: Partial<Record<KitMosquitoKind, number>> = { singer: 0x9d2bb5, tank: 0xb5541f, boss: 0x7a0f1f };
const tintedBodies = new Map<KitMosquitoKind, THREE.Material>();

/**
 * Blender-kit mosquito shared by the Hunt and the Runner: striped body, glowing eyes and two
 * translucent wings (hinged at the body, flap them with rotation.z). Head points along +Z.
 * Returns null until the kit has loaded, so callers keep their built-in mosquito.
 */
export function createKitMosquito(
  kind: KitMosquitoKind,
  scale: number,
  bossEyeMaterial?: THREE.Material
): { root: THREE.Group; wingL: THREE.Object3D; wingR: THREE.Object3D } | null {
  const body = assetKit.clone('mosq_body');
  const eyes = assetKit.clone('mosq_eyes');
  const wingL = assetKit.clone('mosq_wing');
  const wingR = assetKit.clone('mosq_wing');
  if (!body || !eyes || !wingL || !wingR) return null;

  const tint = KIND_TINT[kind];
  if (tint !== undefined) {
    body.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const m = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!mesh.isMesh || !m || m.name !== 'mosq_body') return;
      let tinted = tintedBodies.get(kind);
      if (!tinted) {
        const c = m.clone();
        c.color.setHex(tint);
        if (kind === 'tank') c.metalness = 0.55;
        tinted = c;
        tintedBodies.set(kind, c);
      }
      mesh.material = tinted;
    });
  }
  if (kind === 'boss' && bossEyeMaterial) {
    eyes.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.material = bossEyeMaterial;
    });
  }

  const root = new THREE.Group();
  root.scale.setScalar(scale * 1.15);
  wingL.position.set(0.05, 0.14, -0.04);
  wingR.position.set(-0.05, 0.14, -0.04);
  wingR.scale.x = -1;
  root.add(body, eyes, wingL, wingR);
  root.traverse((o) => {
    o.userData.kitShared = true;
  });
  return { root, wingL, wingR };
}
