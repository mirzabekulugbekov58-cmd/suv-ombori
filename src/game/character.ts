import * as THREE from 'three';
import type { CharacterAppearance } from '../shared/catalog.ts';

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'swim'
  | 'collect'
  | 'pour';

export class HumanCharacter {
  public readonly root = new THREE.Group();
  private bodyGroup = new THREE.Group();
  private pelvis = new THREE.Group();
  private torso = new THREE.Group();
  private headGroup = new THREE.Group();
  private hairGroup = new THREE.Group();
  private accessoryGroup = new THREE.Group();

  private leftShoulder = new THREE.Group();
  private leftElbow = new THREE.Group();
  private rightShoulder = new THREE.Group();
  private rightElbow = new THREE.Group();

  private leftHip = new THREE.Group();
  private leftKnee = new THREE.Group();
  private rightHip = new THREE.Group();
  private rightKnee = new THREE.Group();

  private bucketGroup = new THREE.Group();
  private bucketOuterMesh: THREE.Mesh;
  private bucketWaterMesh: THREE.Mesh;
  private bucketHandleMesh: THREE.Mesh;
  private bucketMat: THREE.MeshStandardMaterial;

  private skinMat: THREE.MeshStandardMaterial;
  private hairMat: THREE.MeshStandardMaterial;
  private shirtMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private pantsMat: THREE.MeshStandardMaterial;
  private shoeMat: THREE.MeshStandardMaterial;
  private eyeIrisMat: THREE.MeshStandardMaterial;

  private appearance: CharacterAppearance;
  private animPhase = 0;
  private nameplateSprite: THREE.Sprite | null = null;
  private castShadowEnabled: boolean;

  constructor(
    initialAppearance: CharacterAppearance,
    castShadow = true,
    nicknameLabel?: string,
  ) {
    this.appearance = { ...initialAppearance };
    this.castShadowEnabled = castShadow;

    this.skinMat = new THREE.MeshStandardMaterial({
      color: this.appearance.skinTone,
      roughness: 0.62,
      metalness: 0.02,
    });
    this.hairMat = new THREE.MeshStandardMaterial({
      color: this.appearance.hairColor,
      roughness: 0.56,
      metalness: 0.06,
    });
    this.shirtMat = new THREE.MeshStandardMaterial({
      color: this.appearance.shirtColor,
      roughness: 0.72,
      metalness: 0.04,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: this.appearance.accentColor,
      roughness: 0.45,
      metalness: 0.2,
    });
    this.pantsMat = new THREE.MeshStandardMaterial({
      color: this.appearance.pantsColor,
      roughness: 0.78,
      metalness: 0.03,
    });
    this.shoeMat = new THREE.MeshStandardMaterial({
      color: this.appearance.shoeColor,
      roughness: 0.52,
      metalness: 0.12,
    });
    this.eyeIrisMat = new THREE.MeshStandardMaterial({
      color: this.appearance.eyeColor,
      roughness: 0.25,
    });

    this.bucketMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      roughness: 0.36,
      metalness: 0.55,
    });
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.82,
    });

    this.bucketOuterMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.16, 0.38, 16, 1, false),
      this.bucketMat,
    );
    this.bucketWaterMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.185, 0.15, 0.32, 14),
      waterMat,
    );
    this.bucketWaterMesh.position.y = -0.14;
    this.bucketHandleMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.19, 0.018, 8, 18, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.25 }),
    );
    this.bucketHandleMesh.position.y = 0.18;
    this.bucketGroup.add(
      this.bucketOuterMesh,
      this.bucketWaterMesh,
      this.bucketHandleMesh,
    );

    this.root.add(this.bodyGroup);
    this.rebuildSkeleton();

    if (nicknameLabel) {
      this.setNameplate(nicknameLabel);
    }
  }

  public setNameplate(name: string): void {
    if (this.nameplateSprite) {
      this.root.remove(this.nameplateSprite);
      (this.nameplateSprite.material as THREE.SpriteMaterial).map?.dispose();
      this.nameplateSprite.material.dispose();
      this.nameplateSprite = null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(7, 21, 32, 0.78)';
    ctx.beginPath();
    ctx.roundRect(12, 12, 232, 40, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.slice(0, 18), 128, 33);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(0, 2.25, 0);
    sprite.scale.set(1.65, 0.41, 1);
    this.nameplateSprite = sprite;
    this.root.add(sprite);
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const c = g.children[0];
      g.remove(c);
      if ((c as THREE.Mesh).geometry) (c as THREE.Mesh).geometry.dispose();
    }
  }

  private addMesh(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1],
  ): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    m.castShadow = this.castShadowEnabled;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  public updateAppearance(next: CharacterAppearance): void {
    const prev = this.appearance;
    this.appearance = { ...next };
    this.skinMat.color.set(next.skinTone);
    this.hairMat.color.set(next.hairColor);
    this.shirtMat.color.set(next.shirtColor);
    this.accentMat.color.set(next.accentColor);
    this.pantsMat.color.set(next.pantsColor);
    this.shoeMat.color.set(next.shoeColor);
    this.eyeIrisMat.color.set(next.eyeColor);

    if (
      prev.gender !== next.gender ||
      prev.hairStyle !== next.hairStyle ||
      prev.faceVariant !== next.faceVariant ||
      prev.shirtStyle !== next.shirtStyle ||
      prev.accessory !== next.accessory
    ) {
      this.rebuildSkeleton();
    }
  }

  private rebuildSkeleton(): void {
    this.clearGroup(this.bodyGroup);
    this.clearGroup(this.pelvis);
    this.clearGroup(this.torso);
    this.clearGroup(this.headGroup);
    this.clearGroup(this.hairGroup);
    this.clearGroup(this.accessoryGroup);
    this.clearGroup(this.leftShoulder);
    this.clearGroup(this.leftElbow);
    this.clearGroup(this.rightShoulder);
    this.clearGroup(this.rightElbow);
    this.clearGroup(this.leftHip);
    this.clearGroup(this.leftKnee);
    this.clearGroup(this.rightHip);
    this.clearGroup(this.rightKnee);

    const isFemale = this.appearance.gender === 'female';
    const shoulderHalf = isFemale ? 0.215 : 0.248;
    const hipHalf = isFemale ? 0.115 : 0.105;
    const chestScaleX = isFemale ? 0.88 : 1.03;
    const waistScaleX = isFemale ? 0.78 : 0.92;

    // Pelvis centered at y = 0.96m (bottom of feet at y = 0)
    this.pelvis.position.set(0, 0.96, 0);
    this.bodyGroup.add(this.pelvis);
    this.addMesh(
      this.pelvis,
      new THREE.CapsuleGeometry(0.115, 0.12, 6, 12),
      this.pantsMat,
      [0, 0, 0],
      [0, 0, Math.PI / 2],
      [1, isFemale ? 1.06 : 0.96, 0.85],
    );

    // Torso
    this.torso.position.set(0, 0.06, 0);
    this.pelvis.add(this.torso);

    // Lower waist + upper ribcage sculpted profile
    this.addMesh(
      this.torso,
      new THREE.CylinderGeometry(0.175 * chestScaleX, 0.145 * waistScaleX, 0.34, 14),
      this.shirtMat,
      [0, 0.19, 0],
      [0, 0, 0],
      [1, 1, 0.74],
    );
    this.addMesh(
      this.torso,
      new THREE.CapsuleGeometry(0.145, 0.22 * chestScaleX, 8, 14),
      this.shirtMat,
      [0, 0.38, 0],
      [0, 0, Math.PI / 2],
      [0.85, 1, 0.78],
    );

    // Shirt styling details
    if (this.appearance.shirtStyle === 'field_jacket') {
      this.addMesh(
        this.torso,
        new THREE.BoxGeometry(0.03, 0.42, 0.04),
        this.accentMat,
        [0, 0.25, 0.125],
      );
      this.addMesh(
        this.torso,
        new THREE.TorusGeometry(0.09, 0.025, 8, 16),
        this.accentMat,
        [0, 0.48, 0.01],
        [Math.PI / 2, 0, 0],
      );
    } else if (this.appearance.shirtStyle === 'diver_vest') {
      this.addMesh(
        this.torso,
        new THREE.CylinderGeometry(0.182 * chestScaleX, 0.15 * waistScaleX, 0.28, 14, 1, true),
        this.accentMat,
        [0, 0.28, 0],
        [0, 0, 0],
        [1, 1, 0.76],
      );
    } else if (this.appearance.shirtStyle === 'coastal_hoodie') {
      this.addMesh(
        this.torso,
        new THREE.TorusGeometry(0.11, 0.045, 8, 16),
        this.shirtMat,
        [0, 0.47, -0.05],
        [Math.PI / 2.4, 0, 0],
      );
    }

    // Neck & Head
    this.addMesh(
      this.torso,
      new THREE.CylinderGeometry(0.052, 0.06, 0.11, 12),
      this.skinMat,
      [0, 0.53, 0.01],
    );

    this.headGroup.position.set(0, 0.67, 0.015);
    this.torso.add(this.headGroup);

    const jawSharp = this.appearance.faceVariant === 'sharp' ? 0.94 : 1.0;
    const faceWidth =
      this.appearance.faceVariant === 'athletic'
        ? 1.04
        : isFemale
          ? 0.94
          : 0.98;

    // Cranium + sculpted jaw
    this.addMesh(
      this.headGroup,
      new THREE.SphereGeometry(0.122, 20, 16),
      this.skinMat,
      [0, 0.015, 0],
      [0, 0, 0],
      [faceWidth, 1.09, 1.02],
    );
    this.addMesh(
      this.headGroup,
      new THREE.SphereGeometry(0.088, 16, 12),
      this.skinMat,
      [0, -0.052, 0.02],
      [0, 0, 0],
      [0.88 * jawSharp, 0.85, 0.88],
    );

    // Ears
    for (const side of [-1, 1]) {
      this.addMesh(
        this.headGroup,
        new THREE.SphereGeometry(0.025, 8, 8),
        this.skinMat,
        [side * 0.118 * faceWidth, 0.0, -0.01],
        [0, 0, 0],
        [0.45, 1.1, 0.7],
      );
    }

    // Nose
    this.addMesh(
      this.headGroup,
      new THREE.ConeGeometry(0.016, 0.044, 8),
      this.skinMat,
      [0, -0.005, 0.126],
      [Math.PI / 2.2, 0, 0],
      [0.9, 1, 0.85],
    );

    // Lips
    const lipMat = new THREE.MeshStandardMaterial({
      color: isFemale ? 0xb85c63 : 0xa36459,
      roughness: 0.45,
    });
    this.addMesh(
      this.headGroup,
      new THREE.CapsuleGeometry(0.009, 0.032, 4, 8),
      lipMat,
      [0, -0.058, 0.11],
      [0, 0, Math.PI / 2],
    );

    // Realistic multi-layer Eyes + Brows
    const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.15 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.1 });
    for (const side of [-1, 1]) {
      const ex = side * 0.042;
      const ey = 0.024;
      const ez = 0.106;
      this.addMesh(
        this.headGroup,
        new THREE.SphereGeometry(0.018, 10, 8),
        scleraMat,
        [ex, ey, ez],
        [0, 0, 0],
        [1.1, 0.78, 0.55],
      );
      this.addMesh(
        this.headGroup,
        new THREE.SphereGeometry(0.0105, 10, 8),
        this.eyeIrisMat,
        [ex, ey, ez + 0.006],
        [0, 0, 0],
        [1, 1, 0.5],
      );
      this.addMesh(
        this.headGroup,
        new THREE.SphereGeometry(0.0055, 8, 8),
        pupilMat,
        [ex, ey, ez + 0.009],
        [0, 0, 0],
        [1, 1, 0.5],
      );
      this.addMesh(
        this.headGroup,
        new THREE.CapsuleGeometry(0.0055, 0.028, 4, 6),
        this.hairMat,
        [ex, ey + 0.025, ez + 0.005],
        [0, 0, Math.PI / 2 + side * (this.appearance.faceVariant === 'sharp' ? -0.14 : -0.05)],
      );
    }

    // Hairstyles
    this.headGroup.add(this.hairGroup);
    this.buildHairstyle();

    // Accessories
    this.torso.add(this.accessoryGroup);
    this.buildAccessory();

    // Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand)
    this.leftShoulder.position.set(-shoulderHalf, 0.44, 0);
    this.rightShoulder.position.set(shoulderHalf, 0.44, 0);
    this.torso.add(this.leftShoulder, this.rightShoulder);

    for (const [shoulder, elbow] of [
      [this.leftShoulder, this.leftElbow],
      [this.rightShoulder, this.rightElbow],
    ] as const) {
      const upperArmMat =
        this.appearance.shirtStyle === 'diver_vest' ? this.skinMat : this.shirtMat;
      this.addMesh(
        shoulder,
        new THREE.CapsuleGeometry(0.048, 0.21, 6, 10),
        upperArmMat,
        [0, -0.13, 0],
      );
      elbow.position.set(0, -0.27, 0);
      shoulder.add(elbow);
      const forearmMat =
        this.appearance.shirtStyle === 'field_jacket' ||
        this.appearance.shirtStyle === 'coastal_hoodie'
          ? this.shirtMat
          : this.skinMat;
      this.addMesh(
        elbow,
        new THREE.CapsuleGeometry(0.041, 0.19, 6, 10),
        forearmMat,
        [0, -0.12, 0],
      );
      this.addMesh(
        elbow,
        new THREE.SphereGeometry(0.042, 10, 8),
        this.skinMat,
        [0, -0.25, 0.01],
        [0, 0, 0],
        [0.82, 1.12, 0.72],
      );
    }

    // Attach bucket to right hand area when active
    this.rightElbow.add(this.bucketGroup);
    this.bucketGroup.position.set(-0.04, -0.35, 0.08);
    this.bucketGroup.visible = false;

    // Legs (Hip -> Thigh -> Knee -> Calf -> Shoe)
    this.leftHip.position.set(-hipHalf, -0.04, 0);
    this.rightHip.position.set(hipHalf, -0.04, 0);
    this.pelvis.add(this.leftHip, this.rightHip);

    const soleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 });
    for (const [hip, knee] of [
      [this.leftHip, this.leftKnee],
      [this.rightHip, this.rightKnee],
    ] as const) {
      this.addMesh(
        hip,
        new THREE.CapsuleGeometry(0.072, 0.34, 6, 12),
        this.pantsMat,
        [0, -0.22, 0],
      );
      knee.position.set(0, -0.44, 0);
      hip.add(knee);
      this.addMesh(
        knee,
        new THREE.CapsuleGeometry(0.058, 0.34, 6, 12),
        this.pantsMat,
        [0, -0.21, 0],
      );
      // Detailed shoe + outsole
      this.addMesh(
        knee,
        new THREE.CapsuleGeometry(0.056, 0.12, 6, 10),
        this.shoeMat,
        [0, -0.42, 0.045],
        [Math.PI / 2, 0, 0],
        [0.95, 1, 0.76],
      );
      this.addMesh(
        knee,
        new THREE.BoxGeometry(0.115, 0.028, 0.24),
        soleMat,
        [0, -0.465, 0.045],
      );
    }
  }

  private buildHairstyle(): void {
    const style = this.appearance.hairStyle;
    // Base hair cap
    this.addMesh(
      this.hairGroup,
      new THREE.SphereGeometry(0.129, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
      this.hairMat,
      [0, 0.025, -0.008],
      [-0.18, 0, 0],
    );

    if (style === 'short_wave') {
      for (let i = -2; i <= 2; i++) {
        this.addMesh(
          this.hairGroup,
          new THREE.SphereGeometry(0.045, 10, 8),
          this.hairMat,
          [i * 0.035, 0.125, 0.03 - Math.abs(i) * 0.01],
          [0, 0, 0],
          [1.1, 0.65, 1.3],
        );
      }
    } else if (style === 'slick_back') {
      this.addMesh(
        this.hairGroup,
        new THREE.CapsuleGeometry(0.075, 0.1, 6, 10),
        this.hairMat,
        [0, 0.095, -0.02],
        [Math.PI / 2.2, 0, 0],
        [1.2, 1, 0.72],
      );
    } else if (style === 'side_part') {
      this.addMesh(
        this.hairGroup,
        new THREE.SphereGeometry(0.078, 12, 10),
        this.hairMat,
        [0.035, 0.11, 0.025],
        [0, 0, -0.25],
        [1.3, 0.65, 1.2],
      );
    } else if (style === 'ponytail') {
      this.addMesh(
        this.hairGroup,
        new THREE.CapsuleGeometry(0.045, 0.22, 6, 10),
        this.hairMat,
        [0, -0.02, -0.155],
        [0.35, 0, 0],
      );
    } else if (style === 'long_flow') {
      this.addMesh(
        this.hairGroup,
        new THREE.CylinderGeometry(0.12, 0.145, 0.34, 14, 1, false, Math.PI * 0.65, Math.PI * 1.7),
        this.hairMat,
        [0, -0.12, -0.02],
      );
    } else if (style === 'bob_cut') {
      this.addMesh(
        this.hairGroup,
        new THREE.CylinderGeometry(0.132, 0.138, 0.19, 14, 1, false, Math.PI * 0.62, Math.PI * 1.76),
        this.hairMat,
        [0, -0.04, -0.01],
      );
    }
  }

  private buildAccessory(): void {
    const acc = this.appearance.accessory;
    if (acc === 'none') return;

    if (acc === 'cap') {
      this.addMesh(
        this.headGroup,
        new THREE.SphereGeometry(0.134, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        this.accentMat,
        [0, 0.04, 0],
      );
      this.addMesh(
        this.headGroup,
        new THREE.CylinderGeometry(0.12, 0.12, 0.014, 16, 1, false, -Math.PI * 0.4, Math.PI * 0.8),
        this.accentMat,
        [0, 0.045, 0.075],
        [0.12, 0, 0],
      );
    } else if (acc === 'sunglasses') {
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.1,
        metalness: 0.85,
      });
      for (const side of [-1, 1]) {
        this.addMesh(
          this.headGroup,
          new THREE.BoxGeometry(0.052, 0.032, 0.016),
          glassMat,
          [side * 0.042, 0.024, 0.124],
        );
      }
      this.addMesh(
        this.headGroup,
        new THREE.BoxGeometry(0.03, 0.008, 0.012),
        this.accentMat,
        [0, 0.028, 0.124],
      );
    } else if (acc === 'aquapack') {
      const tankMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.35,
        metalness: 0.7,
      });
      this.addMesh(
        this.accessoryGroup,
        new THREE.BoxGeometry(0.24, 0.34, 0.11),
        this.accentMat,
        [0, 0.29, -0.155],
      );
      for (const side of [-0.06, 0.06]) {
        this.addMesh(
          this.accessoryGroup,
          new THREE.CylinderGeometry(0.038, 0.038, 0.28, 10),
          tankMat,
          [side, 0.29, -0.215],
        );
      }
    } else if (acc === 'visor') {
      const visorMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.12,
        metalness: 0.6,
        transparent: true,
        opacity: 0.72,
      });
      this.addMesh(
        this.headGroup,
        new THREE.CylinderGeometry(0.132, 0.132, 0.055, 16, 1, true, -Math.PI * 0.45, Math.PI * 0.9),
        visorMat,
        [0, 0.025, 0.01],
      );
    }
  }

  public updateAnimation(
    dt: number,
    state: CharacterAnimState,
    bucketFillRatio: number,
    bucketColor: string,
    showBucket: boolean,
  ): void {
    this.bucketMat.color.set(bucketColor);
    this.bucketGroup.visible = showBucket && state !== 'swim';

    const clampedFill = THREE.MathUtils.clamp(bucketFillRatio, 0, 1);
    this.bucketWaterMesh.visible = clampedFill > 0.01;
    this.bucketWaterMesh.scale.set(1, Math.max(0.02, clampedFill), 1);
    this.bucketWaterMesh.position.y = -0.15 + clampedFill * 0.15;

    const rate =
      state === 'run'
        ? 11.5
        : state === 'walk'
          ? 7.2
          : state === 'swim'
            ? 5.6
            : state === 'collect' || state === 'pour'
              ? 6.5
              : 2.0;
    this.animPhase += dt * rate;
    const t = this.animPhase;
    const lerpAlpha = Math.min(1, dt * 12);

    let pelvisY = 0.96;
    let bodyPitch = 0;
    let torsoPitch = 0;
    let lHipX = 0;
    let rHipX = 0;
    let lKneeX = 0;
    let rKneeX = 0;
    let lShX = 0;
    let rShX = 0;
    let lShZ = 0.08;
    let rShZ = -0.08;
    let lElbX = -0.18;
    let rElbX = -0.18;
    let bucketRotX = 0;

    if (state === 'idle') {
      pelvisY = 0.96 + Math.sin(t) * 0.012;
      lShX = Math.sin(t * 0.7) * 0.03;
      rShX = showBucket ? -0.35 : -Math.sin(t * 0.7) * 0.03;
      rElbX = showBucket ? -0.55 : -0.16;
    } else if (state === 'walk') {
      const s = Math.sin(t);
      const c = Math.cos(t);
      pelvisY = 0.96 + Math.abs(c) * 0.035;
      lHipX = s * 0.52;
      rHipX = -s * 0.52;
      lKneeX = Math.max(0, -c * 0.55);
      rKneeX = Math.max(0, c * 0.55);
      lShX = -s * 0.42;
      rShX = showBucket ? -0.45 + s * 0.12 : s * 0.42;
      rElbX = showBucket ? -0.62 : -0.25;
      torsoPitch = 0.04;
    } else if (state === 'run') {
      const s = Math.sin(t);
      const c = Math.cos(t);
      pelvisY = 0.95 + Math.abs(c) * 0.065;
      lHipX = s * 0.85;
      rHipX = -s * 0.85;
      lKneeX = Math.max(0.08, -c * 0.95);
      rKneeX = Math.max(0.08, c * 0.95);
      lShX = -s * 0.72;
      rShX = showBucket ? -0.52 + s * 0.16 : s * 0.72;
      lElbX = -0.95;
      rElbX = showBucket ? -0.68 : -0.95;
      torsoPitch = 0.18;
    } else if (state === 'jump') {
      pelvisY = 1.02;
      lHipX = -0.35;
      rHipX = 0.25;
      lKneeX = 0.65;
      rKneeX = 0.4;
      lShX = -0.7;
      rShX = showBucket ? -0.65 : -0.45;
      lShZ = 0.35;
      rShZ = -0.35;
    } else if (state === 'swim') {
      bodyPitch = 1.18;
      pelvisY = 0.45 + Math.sin(t) * 0.05;
      const stroke = Math.sin(t);
      lShX = -1.6 + stroke * 0.75;
      rShX = -1.6 - stroke * 0.75;
      lShZ = 0.45 + Math.cos(t) * 0.25;
      rShZ = -0.45 - Math.cos(t) * 0.25;
      lHipX = Math.sin(t * 2) * 0.38;
      rHipX = -Math.sin(t * 2) * 0.38;
    } else if (state === 'collect') {
      pelvisY = 0.76;
      torsoPitch = 0.48;
      lHipX = -0.55;
      rHipX = -0.55;
      lKneeX = 0.88;
      rKneeX = 0.88;
      rShX = -0.95 + Math.sin(t) * 0.22;
      rElbX = -0.32;
      bucketRotX = -0.45;
    } else if (state === 'pour') {
      torsoPitch = 0.26;
      lShX = -0.85;
      rShX = -1.25;
      lElbX = -0.65;
      rElbX = -0.45;
      bucketRotX = 1.05; // tilt forward so water streams out!
    }

    this.bodyGroup.rotation.x = THREE.MathUtils.lerp(
      this.bodyGroup.rotation.x,
      bodyPitch,
      lerpAlpha,
    );
    this.pelvis.position.y = THREE.MathUtils.lerp(
      this.pelvis.position.y,
      pelvisY,
      lerpAlpha,
    );
    this.torso.rotation.x = THREE.MathUtils.lerp(
      this.torso.rotation.x,
      torsoPitch,
      lerpAlpha,
    );
    this.leftHip.rotation.x = THREE.MathUtils.lerp(
      this.leftHip.rotation.x,
      lHipX,
      lerpAlpha,
    );
    this.rightHip.rotation.x = THREE.MathUtils.lerp(
      this.rightHip.rotation.x,
      rHipX,
      lerpAlpha,
    );
    this.leftKnee.rotation.x = THREE.MathUtils.lerp(
      this.leftKnee.rotation.x,
      lKneeX,
      lerpAlpha,
    );
    this.rightKnee.rotation.x = THREE.MathUtils.lerp(
      this.rightKnee.rotation.x,
      rKneeX,
      lerpAlpha,
    );
    this.leftShoulder.rotation.x = THREE.MathUtils.lerp(
      this.leftShoulder.rotation.x,
      lShX,
      lerpAlpha,
    );
    this.rightShoulder.rotation.x = THREE.MathUtils.lerp(
      this.rightShoulder.rotation.x,
      rShX,
      lerpAlpha,
    );
    this.leftShoulder.rotation.z = THREE.MathUtils.lerp(
      this.leftShoulder.rotation.z,
      lShZ,
      lerpAlpha,
    );
    this.rightShoulder.rotation.z = THREE.MathUtils.lerp(
      this.rightShoulder.rotation.z,
      rShZ,
      lerpAlpha,
    );
    this.leftElbow.rotation.x = THREE.MathUtils.lerp(
      this.leftElbow.rotation.x,
      lElbX,
      lerpAlpha,
    );
    this.rightElbow.rotation.x = THREE.MathUtils.lerp(
      this.rightElbow.rotation.x,
      rElbX,
      lerpAlpha,
    );
    this.bucketGroup.rotation.x = THREE.MathUtils.lerp(
      this.bucketGroup.rotation.x,
      bucketRotX,
      lerpAlpha,
    );
  }

  public dispose(): void {
    this.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    this.skinMat.dispose();
    this.hairMat.dispose();
    this.shirtMat.dispose();
    this.accentMat.dispose();
    this.pantsMat.dispose();
    this.shoeMat.dispose();
    this.eyeIrisMat.dispose();
    this.bucketMat.dispose();
  }
}
