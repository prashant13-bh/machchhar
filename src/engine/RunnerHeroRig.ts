import * as THREE from 'three';
import { getRunnerCharacter, type RunnerCharacterId } from '../config/profile';

export interface HeroPoseInput {
  /** 'sleep': lying still with arms at the sides (Guard Dadaji); lateralLean = how restless (0..1). */
  mode: 'idle' | 'sprint' | 'jump' | 'sleep';
  elapsedSec: number;
  jumpY: number;
  jumpVelY: number;
  lateralLean: number;
  swingProgress: number; // 0 when idle, 0..1 during slash
  shootRecoil: number; // 0..1 decays smoothly after firing
  aimYaw: number; // horizontal aim offset (radians)
  aimPitch: number; // vertical aim offset (radians)
  shockwaveReady: boolean;
}

/**
 * 16-Joint Hierarchical Articulated 3D Human Rig.
 * Supports true hip/knee/ankle & shoulder/elbow/wrist biomechanics,
 * distinct outfits for all 8 heroes, Left-Hand Plasma Blaster aiming, and Right-Hand Electric Bat slashes.
 */
export class RunnerHeroRig {
  readonly group = new THREE.Group();
  readonly slashArcMesh: THREE.Mesh;
  readonly targetRingMesh: THREE.Mesh;
  readonly batGlowLight: THREE.PointLight;
  readonly muzzleLight: THREE.PointLight;
  private readonly muzzleFlash: THREE.Group;
  private blasterGroup: THREE.Group | null = null;

  private hips = new THREE.Group();
  private chest = new THREE.Group();
  private headGroup = new THREE.Group();
  private capeMesh: THREE.Mesh | null = null;

  private hipL = new THREE.Group();
  private kneeL = new THREE.Group();
  private ankleL = new THREE.Group();

  private hipR = new THREE.Group();
  private kneeR = new THREE.Group();
  private ankleR = new THREE.Group();

  private shoulderL = new THREE.Group();
  private elbowL = new THREE.Group();
  private muzzleAnchor = new THREE.Object3D();

  private shoulderR = new THREE.Group();
  private elbowR = new THREE.Group();
  private batGroup = new THREE.Group();

  private curAimYaw = 0;
  private curAimPitch = 0;

  constructor(charId: RunnerCharacterId) {
    const char = getRunnerCharacter(charId);
    const scaleFactor = char.style === 'kid' ? 0.87 : char.style === 'lady' ? 0.96 : 1.0;
    this.group.scale.setScalar(scaleFactor);

    const skinMat = new THREE.MeshStandardMaterial({ color: char.skinColor, roughness: 0.62, metalness: 0.04 });
    const outfitMat = new THREE.MeshStandardMaterial({ color: char.outfitColor, roughness: 0.58, metalness: 0.08 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: char.accentColor, roughness: 0.68, metalness: 0.06 });
    const hairMat = new THREE.MeshStandardMaterial({ color: char.hairColor, roughness: 0.55 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.15 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
    const shoeSoleMat = new THREE.MeshStandardMaterial({ color: char.batColor, emissive: char.batColor, emissiveIntensity: 0.28, roughness: 0.5 });
    // Lighter metal than the night scenes so the blaster reads against dark streets.
    const blasterMetalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.32, metalness: 0.55 });
    const blasterAccentMat = new THREE.MeshStandardMaterial({ color: 0xff8a65, roughness: 0.4, metalness: 0.2 });
    const blasterGlowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: char.batColor,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });

    // --- Pelvis Root (y = 0.92 above ground floor) ---
    this.hips.position.set(0, 0.92, 0);
    const pelvisMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.14, 6, 12), pantsMat);
    pelvisMesh.rotation.z = Math.PI / 2;
    this.hips.add(pelvisMesh);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.21, 0.07, 14), darkMat);
    belt.scale.set(1.06, 1, 0.78);
    belt.position.y = 0.08;
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.05), blasterGlowMat);
    buckle.position.set(0, 0.08, -0.17);
    this.hips.add(belt, buckle);

    // --- Spine & Sculpted Upper Torso / Chest ---
    this.chest.position.set(0, 0.12, 0);
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.26, 14), outfitMat);
    waist.scale.set(1.08, 1, 0.72);
    waist.position.y = 0.14;

    const chestCore = new THREE.Mesh(
      new THREE.CylinderGeometry(char.style === 'lady' ? 0.22 : 0.26, 0.19, 0.36, 16),
      outfitMat
    );
    chestCore.scale.set(1.12, 1, 0.74);
    chestCore.position.y = 0.42;

    // Collar / jacket lapel accent for clean silhouette depth
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.032, 8, 16), darkMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.6, 0);
    this.chest.add(waist, chestCore, collar);

    // Hero-specific torso tailoring
    if (char.style === 'lady') {
      const kurtiFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.32, 0.34, 16, 1, true), outfitMat);
      kurtiFlare.material.side = THREE.DoubleSide;
      kurtiFlare.position.y = -0.02;
      const sash = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.36), pantsMat);
      sash.position.y = 0.34;
      sash.rotation.z = 0.24;
      this.chest.add(kurtiFlare, sash);
    } else if (char.style === 'hero' || char.style === 'ninja') {
      const cape = new THREE.Mesh(
        new THREE.BoxGeometry(0.54, char.style === 'hero' ? 0.96 : 0.72, 0.04),
        new THREE.MeshStandardMaterial({ color: char.accentColor, roughness: 0.55 })
      );
      cape.position.set(0, 0.14, 0.2);
      cape.rotation.x = 0.22;
      this.capeMesh = cape;
      this.chest.add(cape);
    } else if (char.style === 'grandpa' || char.style === 'disco') {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.54, 0.34), pantsMat);
      stripe.position.set(0, 0.32, 0);
      this.chest.add(stripe);
    }

    // --- Neck & Sculpted Realistic Head ---
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.095, 0.14, 12), skinMat);
    neck.position.set(0, 0.64, 0);
    this.chest.add(neck);

    this.headGroup.position.set(0, 0.84, -0.01);
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 16), skinMat);
    cranium.scale.set(0.95, 1.08, 1.02);
    const earL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), skinMat);
    earL.position.set(-0.2, -0.01, 0.02);
    earL.scale.set(0.45, 0.9, 0.65);
    const earR = earL.clone();
    earR.position.x = 0.2;
    const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.04, 4, 8), skinMat);
    nose.position.set(0, -0.02, -0.2);
    nose.rotation.x = -0.3;

    // Expressive eyes on front face (-Z faces downrange toward mosquitoes!)
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyeScleraL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), whiteMat);
    eyeScleraL.position.set(-0.072, 0.025, -0.185);
    const eyeScleraR = eyeScleraL.clone();
    eyeScleraR.position.x = 0.072;
    const pupilL = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), darkMat);
    pupilL.position.set(-0.072, 0.025, -0.212);
    const pupilR = pupilL.clone();
    pupilR.position.x = 0.072;

    this.headGroup.add(cranium, earL, earR, nose, eyeScleraL, eyeScleraR, pupilL, pupilR);
    this.decorateHeroHead(this.headGroup, char.style, hairMat, pantsMat, outfitMat, darkMat);
    this.chest.add(this.headGroup);

    // --- Left Arm: Shoulder -> UpperArm -> Elbow -> Forearm -> Hand + Cyber Plasma Blaster ---
    this.shoulderL.position.set(-0.31, 0.51, 0);
    const shoulderJointL = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 10), outfitMat);
    const upperArmL = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.2, 6, 10), outfitMat);
    upperArmL.position.y = -0.14;
    this.elbowL.position.set(0, -0.27, 0);
    const forearmL = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.18, 6, 10), skinMat);
    forearmL.position.y = -0.13;
    const handL = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), skinMat);
    handL.position.set(0, -0.25, 0);

    // Cyber Mosquito Plasma Blaster mounted cleanly in Left Hand
    const blaster = new THREE.Group();
    blaster.position.set(0, -0.27, -0.05);
    // Barrel (-Z) runs along the forearm (-Y), so it points where the raised arm points.
    blaster.rotation.x = -Math.PI * 0.45;
    const blasterBody = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.34), blasterMetalMat);
    blasterBody.position.set(0, 0.06, -0.1);
    const blasterCore = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.32, 10), blasterGlowMat);
    blasterCore.rotation.x = Math.PI / 2;
    blasterCore.position.set(0, 0.1, -0.14);
    const blasterTip = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.015, 6, 12), blasterGlowMat);
    blasterTip.position.set(0, 0.1, -0.31);
    const blasterStripe = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.035, 0.22), blasterAccentMat);
    blasterStripe.position.set(0, 0.145, -0.1);
    const blasterGrip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.15, 0.08), blasterAccentMat);
    blasterGrip.position.set(0, -0.04, 0.02);
    blasterGrip.rotation.x = -0.35;
    this.muzzleAnchor.position.set(0, 0.1, -0.36);
    this.muzzleLight = new THREE.PointLight(char.batColor, 0, 6);
    this.muzzleLight.position.copy(this.muzzleAnchor.position);
    // Muzzle flash: a bright cone pointing out of the barrel plus a hot core, shown for a few frames per shot.
    this.muzzleFlash = new THREE.Group();
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flashCone = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.3, 7, 1, true), flashMat);
    flashCone.rotation.x = -Math.PI / 2; // tip points out of the barrel (-Z)
    flashCone.position.z = -0.15;
    const flashCore = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), flashMat);
    this.muzzleFlash.add(flashCone, flashCore);
    this.muzzleFlash.position.copy(this.muzzleAnchor.position);
    this.muzzleFlash.visible = false;
    blaster.add(blasterBody, blasterCore, blasterTip, blasterStripe, blasterGrip, this.muzzleAnchor, this.muzzleLight, this.muzzleFlash);
    // Bigger than life so it reads from the chase camera behind the hero.
    blaster.scale.setScalar(1.9);
    this.blasterGroup = blaster;

    this.elbowL.add(forearmL, handL, blaster);
    this.shoulderL.add(shoulderJointL, upperArmL, this.elbowL);
    this.chest.add(this.shoulderL);

    // --- Right Arm: Shoulder -> UpperArm -> Elbow -> Forearm -> Hand + Electrified Mosquito Bat ---
    this.shoulderR.position.set(0.31, 0.51, 0);
    const shoulderJointR = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 10), outfitMat);
    const upperArmR = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.2, 6, 10), outfitMat);
    upperArmR.position.y = -0.14;
    this.elbowR.position.set(0, -0.27, 0);
    const forearmR = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.18, 6, 10), skinMat);
    forearmR.position.y = -0.13;
    const handR = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), skinMat);
    handR.position.set(0, -0.25, 0);

    this.batGroup.position.set(0, -0.26, -0.02);
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.036, 0.36, 8),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
    );
    grip.rotation.x = Math.PI * 0.45;
    grip.position.set(0, 0.02, -0.18);

    const batFrameMat = new THREE.MeshStandardMaterial({
      color: char.batColor,
      emissive: char.batColor,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.036, 8, 22), batFrameMat);
    rim.scale.set(0.84, 1.15, 1);
    rim.rotation.x = Math.PI * 0.42;
    rim.position.set(0, 0.1, -0.58);

    const meshCore = new THREE.Mesh(
      new THREE.CircleGeometry(0.26, 16),
      new THREE.MeshBasicMaterial({
        color: char.batColor,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      })
    );
    meshCore.scale.set(0.84, 1.15, 1);
    meshCore.rotation.x = Math.PI * 0.42;
    meshCore.position.set(0, 0.1, -0.58);

    this.batGlowLight = new THREE.PointLight(char.batColor, 1.4, 6);
    this.batGlowLight.position.set(0, 0.22, -0.58);
    this.batGroup.add(grip, rim, meshCore, this.batGlowLight);

    this.elbowR.add(forearmR, handR, this.batGroup);
    this.shoulderR.add(shoulderJointR, upperArmR, this.elbowR);
    this.chest.add(this.shoulderR);

    this.hips.add(this.chest);

    // --- Left & Right Legs (Hip -> Thigh -> Knee -> Shin -> Ankle -> Articulated Shoe) ---
    this.buildLeg(this.hipL, this.kneeL, this.ankleL, -0.13, pantsMat, shoeMat, shoeSoleMat);
    this.buildLeg(this.hipR, this.kneeR, this.ankleR, 0.13, pantsMat, shoeMat, shoeSoleMat);
    this.hips.add(this.hipL, this.hipR);

    this.group.add(this.hips);

    // --- 360° Electric Bat Slash Arc & Mega Shockwave Ground Ring ---
    this.slashArcMesh = new THREE.Mesh(
      new THREE.TorusGeometry(2.15, 0.11, 8, 28, Math.PI * 1.55),
      new THREE.MeshBasicMaterial({
        color: char.batColor,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      })
    );
    this.slashArcMesh.rotation.x = Math.PI / 2;
    this.slashArcMesh.position.y = 1.25;
    this.group.add(this.slashArcMesh);

    this.targetRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.78, 1.16, 32),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    this.targetRingMesh.rotation.x = -Math.PI / 2;
    this.targetRingMesh.position.y = 0.06;
    this.group.add(this.targetRingMesh);
  }

  private buildLeg(
    hip: THREE.Group,
    knee: THREE.Group,
    ankle: THREE.Group,
    offsetX: number,
    pantsMat: THREE.Material,
    shoeMat: THREE.Material,
    soleMat: THREE.Material
  ): void {
    hip.position.set(offsetX, -0.02, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.24, 6, 10), pantsMat);
    thigh.position.y = -0.19;

    knee.position.set(0, -0.39, 0);
    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 8), pantsMat);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.24, 6, 10), pantsMat);
    shin.position.y = -0.18;

    ankle.position.set(0, -0.38, 0);
    const shoeUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.14, 6, 8), shoeMat);
    shoeUpper.rotation.x = Math.PI / 2;
    shoeUpper.position.set(0, -0.04, -0.05);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.05, 0.28), soleMat);
    sole.position.set(0, -0.09, -0.05);
    ankle.add(shoeUpper, sole);

    knee.add(kneeCap, shin, ankle);
    hip.add(thigh, knee);
  }

  private decorateHeroHead(
    head: THREE.Group,
    style: RunnerCharacterId,
    hairMat: THREE.Material,
    accentMat: THREE.Material,
    outfitMat: THREE.Material,
    darkMat: THREE.Material
  ): void {
    if (style === 'grandpa') {
      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.222, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        hairMat
      );
      hair.position.y = 0.05;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.065, 0.05), darkMat);
      frame.position.set(0, 0.02, -0.21);
      const mustache = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.16, 4, 8), hairMat);
      mustache.rotation.z = Math.PI / 2;
      mustache.position.set(0, -0.07, -0.21);
      head.add(hair, frame, mustache);
    } else if (style === 'kid') {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.226, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
        accentMat
      );
      dome.position.y = 0.05;
      // Backwards cap brim facing camera (+Z)
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.045, 0.2), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      brim.position.set(0, 0.07, 0.18);
      head.add(dome, brim);
    } else if (style === 'young') {
      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.224, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
        hairMat
      );
      hair.position.y = 0.05;
      const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.045, 0.2), outfitMat);
      capBrim.position.set(0, 0.11, -0.17);
      head.add(hair, capBrim);
    } else if (style === 'lady') {
      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.228, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
        hairMat
      );
      hair.position.y = 0.04;
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), hairMat);
      bun.position.set(0, 0.13, 0.2);
      const bindi = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2a55 }));
      bindi.position.set(0, 0.06, -0.21);
      head.add(hair, bun, bindi);
    } else if (style === 'cyber') {
      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 16, 14),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.28, metalness: 0.78 })
      );
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.095, 0.1), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
      visor.position.set(0, 0.02, -0.2);
      head.add(helmet, visor);
    } else if (style === 'ninja') {
      const hood = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 12), outfitMat);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.06, 14), accentMat);
      band.position.y = 0.09;
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.07), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
      slit.position.set(0, 0.025, -0.21);
      head.add(hood, band, slit);
    } else if (style === 'disco') {
      const afro = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), hairMat);
      afro.position.set(0, 0.11, 0.02);
      const shades = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.07), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      shades.position.set(0, 0.02, -0.21);
      head.add(afro, shades);
    } else {
      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.224, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
        hairMat
      );
      hair.position.y = 0.05;
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 16), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      crown.rotation.x = Math.PI * 0.45;
      crown.position.set(0, 0.12, -0.02);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      visor.position.set(0, 0.02, -0.2);
      head.add(hair, crown, visor);
    }
  }

  /** Hide the blaster, the bat and their glows (a sleeping Dadaji carries neither). */
  setPropsVisible(visible: boolean): void {
    if (this.blasterGroup) this.blasterGroup.visible = visible;
    this.batGroup.visible = visible;
    this.muzzleLight.visible = visible;
    this.slashArcMesh.visible = visible;
    this.targetRingMesh.visible = visible;
  }

  getMuzzleWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.muzzleAnchor.getWorldPosition(out);
  }

  updatePose(dt: number, state: HeroPoseInput): void {
    if (state.mode === 'sleep') {
      this.updateSleepPose(state);
      return;
    }
    this.curAimYaw += (state.aimYaw - this.curAimYaw) * Math.min(1, dt * 18);
    this.curAimPitch += (state.aimPitch - this.curAimPitch) * Math.min(1, dt * 18);

    const stride = state.elapsedSec * 13.5;

    if (state.mode === 'idle') {
      const breath = Math.sin(state.elapsedSec * 2.4);
      this.hips.position.y = 0.92 + breath * 0.015;
      this.hips.rotation.y = Math.sin(state.elapsedSec * 0.9) * 0.08;
      this.chest.rotation.set(0.04, Math.sin(state.elapsedSec * 0.7) * 0.06, 0);
      this.headGroup.rotation.set(breath * 0.04, Math.sin(state.elapsedSec * 1.1) * 0.1, 0);

      // Stand ready athletic stance
      this.hipL.rotation.x = 0.08;
      this.kneeL.rotation.x = 0.14;
      this.ankleL.rotation.x = -0.08;
      this.hipR.rotation.x = -0.08;
      this.kneeR.rotation.x = 0.16;
      this.ankleR.rotation.x = -0.06;
      if (this.capeMesh) this.capeMesh.rotation.x = 0.18 + breath * 0.05;
    } else if (state.mode === 'jump') {
      // Mid-air athletic tuck
      const tuck = THREE.MathUtils.clamp(0.85 - Math.abs(state.jumpVelY) * 0.04, 0.35, 1.05);
      this.hips.position.y = 0.92 + state.jumpY;
      this.hips.rotation.y = 0;
      this.chest.rotation.set(-0.08 + state.jumpVelY * 0.02, 0, state.lateralLean * 0.4);
      this.headGroup.rotation.set(0.06, 0, 0);

      this.hipL.rotation.x = tuck * 0.78;
      this.kneeL.rotation.x = tuck * 1.25;
      this.ankleL.rotation.x = -0.25;

      this.hipR.rotation.x = -0.22;
      this.kneeR.rotation.x = tuck * 0.95;
      this.ankleR.rotation.x = -0.3;
    } else {
      // Realistic biomechanical sprint cycle (hips bounce, knees bend on recovery sweep)
      const sL = Math.sin(stride);
      const sR = Math.sin(stride + Math.PI);
      const bounce = Math.abs(sL) * 0.095;

      this.hips.position.y = 0.89 + bounce;
      this.hips.rotation.y = sL * 0.14;
      this.chest.rotation.set(0.18, -sL * 0.16, state.lateralLean * 0.35);
      this.headGroup.rotation.set(-0.08, sL * 0.06, -state.lateralLean * 0.25);

      // Left leg kinematics
      this.hipL.rotation.x = sL * 0.88;
      this.kneeL.rotation.x = sL < 0 ? 0.25 + (-sL) * 1.18 : 0.22 + (1 - sL) * 0.25;
      this.ankleL.rotation.x = sL > 0.3 ? -0.28 : 0.18;

      // Right leg kinematics
      this.hipR.rotation.x = sR * 0.88;
      this.kneeR.rotation.x = sR < 0 ? 0.25 + (-sR) * 1.18 : 0.22 + (1 - sR) * 0.25;
      this.ankleR.rotation.x = sR > 0.3 ? -0.28 : 0.18;

      if (this.capeMesh) {
        this.capeMesh.rotation.x = 0.35 + Math.sin(stride * 1.4) * 0.16;
      }
    }

    // Left Arm: Aimed Cyber Plasma Blaster + crisp firing recoil! (Works in idle, sprint, and jump!)
    const recoilLift = state.shootRecoil * 0.38;
    const recoilBack = state.shootRecoil * 0.22;
    // Arm angled out from the body (negative z) and the blaster turned a little outward (yaw), so the chase
    // camera behind the hero sees its side. Cosmetic only: shots fly from the muzzle to the aim point.
    this.shoulderL.rotation.set(Math.PI * 0.44 + this.curAimPitch + recoilLift, this.curAimYaw + 0.15, -0.4);
    this.elbowL.rotation.set(0.32 + recoilBack, 0, 0);
    this.muzzleLight.intensity = state.shootRecoil > 0.45 ? 5.5 * state.shootRecoil : 0;
    const flashOn = state.shootRecoil > 0.35;
    this.muzzleFlash.visible = flashOn;
    if (flashOn) {
      this.muzzleFlash.scale.setScalar(0.45 + state.shootRecoil * 0.35);
      this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    }

    // Right Arm: Electric Bat Slash Twist OR Idle/Sprint Pose (Never skipped while standing!)
    if (state.swingProgress > 0) {
      const p = state.swingProgress;
      this.chest.rotation.y += Math.sin(p * Math.PI) * 0.88;
      this.shoulderR.rotation.set(1.45, -Math.PI * 0.78 + p * Math.PI * 1.95, -0.45);
      this.elbowR.rotation.set(0.35 + Math.sin(p * Math.PI) * 0.45, 0, 0);
      this.batGlowLight.intensity = 7.5;
      (this.slashArcMesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(p * Math.PI) * 0.96;
      this.slashArcMesh.rotation.z = p * Math.PI * 2.2;
    } else if (state.mode === 'idle') {
      const breath = Math.sin(state.elapsedSec * 2.4);
      this.shoulderR.rotation.set(0.24, -0.15, -0.14);
      this.elbowR.rotation.set(0.65, 0, 0);
      this.batGlowLight.intensity = (state.shockwaveReady ? 3.5 : 1.6) + breath * 0.35;
      (this.slashArcMesh.material as THREE.MeshBasicMaterial).opacity = 0;
    } else {
      const pump = state.mode === 'jump' ? 0.55 : Math.sin(stride);
      this.shoulderR.rotation.set(0.18 + pump * 0.52, -0.1, -0.18);
      this.elbowR.rotation.set(0.72 + Math.max(0, pump) * 0.32, 0, 0);
      this.batGlowLight.intensity = state.shockwaveReady ? 3.5 : 1.5;
      (this.slashArcMesh.material as THREE.MeshBasicMaterial).opacity = 0;
    }
  }

  /** Lying asleep: slow breathing, arms at the sides, legs straight; tosses and turns when restless. */
  private updateSleepPose(state: HeroPoseInput): void {
    const t = state.elapsedSec;
    const breath = Math.sin(t * 1.6);
    const restless = THREE.MathUtils.clamp(state.lateralLean, 0, 1);
    const toss = Math.sin(t * 7) * restless;
    this.hips.position.y = 0.92;
    this.hips.rotation.set(0, toss * 0.12, 0);
    this.chest.rotation.set(0.02 + breath * 0.025, toss * 0.18, 0);
    this.chest.scale.set(1 + breath * 0.012, 1, 1 + breath * 0.03);
    this.headGroup.rotation.set(-0.1, 0.35 + toss * 0.4, 0.05);
    this.hipL.rotation.set(0, 0, 0.04);
    this.kneeL.rotation.set(0.05, 0, 0);
    this.ankleL.rotation.set(0, 0, 0);
    this.hipR.rotation.set(0, 0, -0.04);
    this.kneeR.rotation.set(0.05 + restless * Math.max(0, toss) * 0.5, 0, 0);
    this.ankleR.rotation.set(0, 0, 0);
    this.shoulderL.rotation.set(0.05, 0, -0.12);
    this.elbowL.rotation.set(0.25, 0, 0);
    this.shoulderR.rotation.set(0.05, 0, 0.12);
    this.elbowR.rotation.set(0.25, 0, 0);
    this.muzzleFlash.visible = false;
    this.muzzleLight.intensity = 0;
    this.batGlowLight.intensity = 0;
  }}
