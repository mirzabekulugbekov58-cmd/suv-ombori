import * as THREE from 'three';
import type { FishSpecies, PlayerProgress } from '../shared/catalog.ts';
import {
  FISH_CATALOG,
  getTankTier,
} from '../shared/catalog.ts';
import type { ProceduralTextureSet } from './textures.ts';

interface SwimmingFish {
  species: FishSpecies;
  group: THREE.Group;
  tail: THREE.Object3D;
  leftWing?: THREE.Object3D;
  rightWing?: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  target: THREE.Vector3;
  phase: number;
}

interface SplashParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class AquariumComplex {
  public readonly root = new THREE.Group();
  public readonly center = new THREE.Vector3(0, 1.45, 22);

  private textures: ProceduralTextureSet;
  private isSoftwareGl: boolean;

  private structureGroup = new THREE.Group();
  private decorGroup = new THREE.Group();
  private fishGroup = new THREE.Group();
  private droneGroup = new THREE.Group();
  private bucketStandGroup = new THREE.Group();

  private waterVolumeMesh: THREE.Mesh;
  private waterTopMesh: THREE.Mesh;
  private waterVolumeMat: THREE.MeshStandardMaterial;
  private tankLight: THREE.PointLight;

  private currentTankLevel = -1;
  private currentDecorSig = '';
  private currentFishSig = '';

  private fishes: SwimmingFish[] = [];
  private tankDims: [number, number, number] = [6.4, 3.6, 4.4];
  private waterFillRatio = 0;

  // Pouring stream & splash particles
  private pourStreamMesh: THREE.Mesh;
  private pourActiveUntil = 0;
  private pourOrigin = new THREE.Vector3();

  private particles: SplashParticle[] = [];
  private particlePoints: THREE.Points;
  private particleGeo: THREE.BufferGeometry;
  private particlePositions: Float32Array;
  private readonly maxParticles = 240;

  private bubbleGeo: THREE.BufferGeometry;
  private bubblePositions: Float32Array;
  private readonly bubbleCount = 70;
  private bubblesPoints: THREE.Points;

  private tmpVec = new THREE.Vector3();
  private tmpMat = new THREE.Matrix4();

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureSet,
    isSoftwareGl: boolean,
  ) {
    this.textures = textures;
    this.isSoftwareGl = isSoftwareGl;
    this.root.position.copy(this.center);
    scene.add(this.root);

    this.root.add(this.structureGroup);
    this.root.add(this.decorGroup);
    this.root.add(this.fishGroup);
    this.root.add(this.droneGroup);
    this.root.add(this.bucketStandGroup);

    this.waterVolumeMat = new THREE.MeshStandardMaterial({
      color: 0x168aad,
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.waterVolumeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      this.waterVolumeMat,
    );
    this.waterTopMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        normalMap: textures.waterNormalMap,
        roughness: 0.12,
        metalness: 0.25,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      }),
    );
    this.waterTopMesh.rotation.x = -Math.PI / 2;
    this.root.add(this.waterVolumeMesh, this.waterTopMesh);

    this.tankLight = new THREE.PointLight(0x5eead4, 0, 26, 1.5);
    this.tankLight.position.set(0, 4.5, 0);
    this.root.add(this.tankLight);

    // Pouring stream arc mesh
    const streamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.45, -0.55),
      new THREE.Vector3(0, -1.35, -0.85),
    ]);
    this.pourStreamMesh = new THREE.Mesh(
      new THREE.TubeGeometry(streamCurve, 12, 0.075, 8, false),
      new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.86,
        roughness: 0.1,
      }),
    );
    this.pourStreamMesh.visible = false;
    scene.add(this.pourStreamMesh);

    // Splash particle cloud (world space)
    this.particleGeo = new THREE.BufferGeometry();
    this.particlePositions = new Float32Array(this.maxParticles * 3);
    this.particleGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.particlePositions, 3),
    );
    this.particlePoints = new THREE.Points(
      this.particleGeo,
      new THREE.PointsMaterial({
        color: 0xe0f2fe,
        size: 0.26,
        map: textures.dropletSprite,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    this.particlePoints.frustumCulled = false;
    scene.add(this.particlePoints);

    // Rising interior tank bubbles (local space)
    this.bubbleGeo = new THREE.BufferGeometry();
    this.bubblePositions = new Float32Array(this.bubbleCount * 3);
    for (let i = 0; i < this.bubbleCount; i++) {
      this.bubblePositions[i * 3] = (Math.random() - 0.5) * 4;
      this.bubblePositions[i * 3 + 1] = 0.6 + Math.random() * 2;
      this.bubblePositions[i * 3 + 2] = (Math.random() - 0.5) * 3;
    }
    this.bubbleGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.bubblePositions, 3),
    );
    this.bubblesPoints = new THREE.Points(
      this.bubbleGeo,
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.12,
        map: textures.dropletSprite,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
    );
    this.root.add(this.bubblesPoints);

    this.buildBucketStand();
    this.buildDroneVisual();
  }

  private buildBucketStand(): void {
    // Pier-side bucket rack at world (4.2, 1.4, 9.2)
    this.bucketStandGroup.position.set(4.5, 0, -12.6);
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodPlankMap,
      color: 0x8b6240,
      roughness: 0.78,
    });
    const standTop = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.9), woodMat);
    standTop.position.y = 0.95;
    standTop.castShadow = !this.isSoftwareGl;
    const legGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.95, 8);
    for (const lx of [-1.0, 1.0]) {
      for (const lz of [-0.32, 0.32]) {
        const leg = new THREE.Mesh(legGeo, woodMat);
        leg.position.set(lx, 0.47, lz);
        this.bucketStandGroup.add(leg);
      }
    }
    // Display pails on rack
    const pMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      metalness: 0.65,
      roughness: 0.32,
    });
    for (let i = 0; i < 3; i++) {
      const pail = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.14, 0.34, 12),
        pMat,
      );
      pail.position.set(-0.65 + i * 0.65, 1.19, 0);
      this.bucketStandGroup.add(pail);
    }
    this.bucketStandGroup.add(standTop);
  }

  private buildDroneVisual(): void {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      metalness: 0.65,
      roughness: 0.28,
    });
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), bodyMat);
    hull.scale.set(1.2, 0.65, 1.5);
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.65, 12),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
      }),
    );
    tank.position.y = -0.45;
    this.droneGroup.add(hull, tank);
    this.droneGroup.visible = false;
  }

  public getPourTargetPos(): THREE.Vector3 {
    return this.center;
  }

  public getTankBoundsHalf(): { x: number; y: number; z: number } {
    return {
      x: this.tankDims[0] * 0.5,
      y: this.tankDims[1],
      z: this.tankDims[2] * 0.5,
    };
  }

  public syncProgress(progress: PlayerProgress): void {
    const tier = getTankTier(progress.tankLevel);
    this.tankDims = tier.dimensions;
    this.waterFillRatio = THREE.MathUtils.clamp(
      progress.aquariumLiters / Math.max(1, tier.maxLiters),
      0,
      1,
    );

    if (this.currentTankLevel !== tier.level) {
      this.currentTankLevel = tier.level;
      this.rebuildTankStructure(tier.dimensions);
    }

    const decorSig = progress.ownedDecor.slice().sort().join(',');
    if (decorSig !== this.currentDecorSig) {
      this.currentDecorSig = decorSig;
      this.rebuildDecor(progress.ownedDecor);
    }

    const fishSig = Object.entries(progress.fishCounts)
      .filter(([, c]) => c > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
    if (fishSig !== this.currentFishSig) {
      this.currentFishSig = fishSig;
      this.rebuildFish(progress.fishCounts);
    }

    this.droneGroup.visible = progress.ownedTransports.includes('trans_drone');

    // Update water column geometry scale & position
    const [w, h, d] = this.tankDims;
    const innerW = w - 0.36;
    const innerD = d - 0.36;
    const waterH = Math.max(0.04, (h - 0.55) * this.waterFillRatio);

    this.waterVolumeMesh.visible = this.waterFillRatio > 0.002;
    this.waterTopMesh.visible = this.waterFillRatio > 0.002;
    this.bubblesPoints.visible = this.waterFillRatio > 0.08;

    this.waterVolumeMesh.scale.set(innerW, waterH, innerD);
    this.waterVolumeMesh.position.set(0, 0.45 + waterH * 0.5, 0);
    this.waterTopMesh.scale.set(innerW, innerD, 1);
    this.waterTopMesh.position.set(0, 0.45 + waterH, 0);

    // Tank underwater lighting intensity
    const hasAurora = progress.ownedDecor.includes('light_aurora');
    const hasLagoon = progress.ownedDecor.includes('light_lagoon');
    if (hasAurora) {
      this.tankLight.color.setHex(0x2dd4bf);
      this.tankLight.intensity = 6.5;
    } else if (hasLagoon) {
      this.tankLight.color.setHex(0x38bdf8);
      this.tankLight.intensity = 4.2;
    } else {
      this.tankLight.color.setHex(0x93c5fd);
      this.tankLight.intensity = 1.6;
    }
    this.tankLight.position.set(0, h + 0.6, 0);
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const c = g.children[0];
      g.remove(c);
      c.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    }
  }

  private rebuildTankStructure([w, h, d]: [number, number, number]): void {
    this.clearGroup(this.structureGroup);

    const baseMat = new THREE.MeshStandardMaterial({
      map: this.textures.marbleMap,
      color: 0x1e293b,
      roughness: 0.38,
      metalness: 0.18,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.28,
      metalness: 0.85,
    });
    const sandMat = new THREE.MeshStandardMaterial({
      map: this.textures.sandMap,
      color: 0xe6d2aa,
      roughness: 0.9,
    });

    const glassMat = this.isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0xd8f3ff,
          roughness: 0.1,
          metalness: 0.1,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xe0f7ff,
          roughness: 0.06,
          metalness: 0.02,
          transmission: 0.55,
          ior: 1.5,
          thickness: 0.15,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        });

    // Marble pedestal base
    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.52, d + 0.5), baseMat);
    base.position.y = 0.26;
    base.castShadow = !this.isSoftwareGl;
    base.receiveShadow = true;
    this.structureGroup.add(base);

    // Interior reef sand floor
    const sand = new THREE.Mesh(new THREE.BoxGeometry(w - 0.32, 0.24, d - 0.32), sandMat);
    sand.position.y = 0.54;
    sand.receiveShadow = true;
    this.structureGroup.add(sand);

    // Corner brass pillars & upper rim frame
    const pillarGeo = new THREE.BoxGeometry(0.24, h, 0.24);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pillar = new THREE.Mesh(pillarGeo, brassMat);
        pillar.position.set(sx * (w * 0.5), 0.45 + h * 0.5, sz * (d * 0.5));
        pillar.castShadow = !this.isSoftwareGl;
        this.structureGroup.add(pillar);
      }
    }

    // Top collar beams
    const beamFBGeo = new THREE.BoxGeometry(w + 0.24, 0.22, 0.24);
    const beamLRGeo = new THREE.BoxGeometry(0.24, 0.22, d + 0.24);
    for (const s of [-1, 1]) {
      const bFB = new THREE.Mesh(beamFBGeo, brassMat);
      bFB.position.set(0, 0.45 + h, s * (d * 0.5));
      const bLR = new THREE.Mesh(beamLRGeo, brassMat);
      bLR.position.set(s * (w * 0.5), 0.45 + h, 0);
      this.structureGroup.add(bFB, bLR);
    }

    // 4 crystal glass walls
    const frontBackGeo = new THREE.PlaneGeometry(w - 0.12, h - 0.1);
    const leftRightGeo = new THREE.PlaneGeometry(d - 0.12, h - 0.1);
    for (const s of [-1, 1]) {
      const fb = new THREE.Mesh(frontBackGeo, glassMat);
      fb.position.set(0, 0.45 + h * 0.5, s * (d * 0.5));
      if (s < 0) fb.rotation.y = Math.PI;
      const lr = new THREE.Mesh(leftRightGeo, glassMat);
      lr.position.set(s * (w * 0.5), 0.45 + h * 0.5, 0);
      lr.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.structureGroup.add(fb, lr);
    }
  }

  private rebuildDecor(ownedDecor: string[]): void {
    this.clearGroup(this.decorGroup);
    const [w, , d] = this.tankDims;
    const hw = w * 0.36;
    const hd = d * 0.34;

    if (ownedDecor.includes('plant_sword')) {
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.72, side: THREE.DoubleSide });
      for (let i = 0; i < 6; i++) {
        const cluster = new THREE.Group();
        cluster.position.set(-hw * 0.8 + i * (hw * 0.3), 0.65, -hd * 0.55 + (i % 2) * 0.4);
        for (let b = 0; b < 5; b++) {
          const blade = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.95, 4), leafMat);
          blade.position.y = 0.45;
          blade.rotation.set((b - 2) * 0.12, b * 1.1, (b % 2 === 0 ? 1 : -1) * 0.18);
          cluster.add(blade);
        }
        this.decorGroup.add(cluster);
      }
    }

    if (ownedDecor.includes('plant_kelp')) {
      const kelpMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.68 });
      for (let i = 0; i < 5; i++) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.09, 2.2, 7), kelpMat);
        stalk.position.set(hw * 0.75 - i * 0.45, 1.7, hd * 0.55 - (i % 2) * 0.4);
        this.decorGroup.add(stalk);
      }
    }

    if (ownedDecor.includes('coral_staghorn')) {
      const coralMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.65 });
      for (let i = 0; i < 4; i++) {
        const base = new THREE.Group();
        base.position.set(-hw * 0.45 + i * (hw * 0.32), 0.65, 0.2 - (i % 2) * 0.6);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 0.75, 7), coralMat);
        stem.position.y = 0.35;
        base.add(stem);
        for (const s of [-1, 1]) {
          const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.55, 6), coralMat);
          branch.position.set(s * 0.18, 0.6, 0);
          branch.rotation.z = -s * 0.6;
          base.add(branch);
        }
        this.decorGroup.add(base);
      }
    }

    if (ownedDecor.includes('coral_anemone')) {
      const anemMat = new THREE.MeshStandardMaterial({
        color: 0xa855f7,
        emissive: 0x7e22ce,
        emissiveIntensity: 0.5,
        roughness: 0.45,
      });
      for (let i = 0; i < 3; i++) {
        const mound = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), anemMat);
        mound.position.set(hw * 0.35 - i * 0.9, 0.75, -hd * 0.25);
        mound.scale.set(1.2, 0.7, 1.2);
        this.decorGroup.add(mound);
      }
    }

    if (ownedDecor.includes('stone_basalt')) {
      const rockMat = new THREE.MeshStandardMaterial({
        map: this.textures.rockMap,
        color: 0x475569,
        roughness: 0.88,
      });
      for (let i = 0; i < 4; i++) {
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.4 + (i % 2) * 0.6, 6), rockMat);
        spire.position.set(-hw * 0.6 + i * (hw * 0.4), 1.2, -hd * 0.6);
        this.decorGroup.add(spire);
      }
    }

    if (ownedDecor.includes('stone_arch')) {
      const marbleMat = new THREE.MeshStandardMaterial({
        map: this.textures.marbleMap,
        color: 0xdbeafe,
        roughness: 0.55,
      });
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(1.15, 0.22, 8, 18, Math.PI),
        marbleMat,
      );
      arch.position.set(0, 0.7, 0);
      this.decorGroup.add(arch);
    }
  }

  private createFishMesh(species: FishSpecies): {
    group: THREE.Group;
    tail: THREE.Object3D;
    leftWing?: THREE.Object3D;
    rightWing?: THREE.Object3D;
  } {
    const g = new THREE.Group();
    const isLegendary = species.rarity === 'legendary';
    const bodyMat = new THREE.MeshStandardMaterial({
      color: species.bodyColor,
      roughness: 0.28,
      metalness: isLegendary ? 0.35 : 0.08,
      emissive: isLegendary ? species.finColor : '#000000',
      emissiveIntensity: isLegendary ? 0.22 : 0,
    });
    const finMat = new THREE.MeshStandardMaterial({
      color: species.finColor,
      roughness: 0.35,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: species.stripeColor,
      roughness: 0.35,
    });

    if (species.id === 'fish_manta') {
      const centerBody = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), bodyMat);
      centerBody.scale.set(1.2, 0.35, 1.8);
      g.add(centerBody);

      const leftWing = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.78, 4), finMat);
      leftWing.rotation.z = Math.PI / 2;
      leftWing.position.x = -0.45;
      const rightWing = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.78, 4), finMat);
      rightWing.rotation.z = -Math.PI / 2;
      rightWing.position.x = 0.45;
      g.add(leftWing, rightWing);

      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.005, 0.65, 6), bodyMat);
      tail.rotation.x = Math.PI / 2;
      tail.position.z = -0.58;
      g.add(tail);
      g.scale.setScalar(species.scale);
      return { group: g, tail, leftWing, rightWing };
    }

    // Streamlined ellipsoid fish body
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), bodyMat);
    body.scale.set(0.55, 0.72, 1.55);
    g.add(body);

    // Accent stripe band
    const stripe = new THREE.Mesh(new THREE.SphereGeometry(0.205, 12, 10), stripeMat);
    stripe.scale.set(0.56, 0.73, 0.32);
    stripe.position.z = 0.04;
    g.add(stripe);

    // Dorsal fin
    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 4), finMat);
    dorsal.position.set(0, 0.16, -0.02);
    dorsal.rotation.x = -0.35;
    g.add(dorsal);

    // Eyes
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), eyeMat);
      eye.position.set(s * 0.085, 0.04, 0.19);
      g.add(eye);
    }

    // Articulated tail pivot
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0, -0.26);
    const tailFin = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.24, 4), finMat);
    tailFin.rotation.x = -Math.PI / 2;
    tailFin.scale.set(0.25, 1, 1.2);
    tailFin.position.z = -0.1;
    tailPivot.add(tailFin);
    g.add(tailPivot);

    g.scale.setScalar(species.scale);
    return { group: g, tail: tailPivot };
  }

  private rebuildFish(fishCounts: Record<string, number>): void {
    this.clearGroup(this.fishGroup);
    this.fishes = [];
    const [w, h, d] = this.tankDims;

    for (const [fishId, count] of Object.entries(fishCounts)) {
      const species = FISH_CATALOG.find((f) => f.id === fishId);
      if (!species || count <= 0) continue;
      // Cap individual rendered mesh count at 18 per species for high framerate while keeping count in UI exact
      const visualCount = Math.min(count, 18);
      for (let i = 0; i < visualCount; i++) {
        const built = this.createFishMesh(species);
        const startPos = new THREE.Vector3(
          (Math.random() - 0.5) * (w - 1.4),
          0.9 + Math.random() * Math.max(0.5, h * 0.55),
          (Math.random() - 0.5) * (d - 1.4),
        );
        built.group.position.copy(startPos);
        this.fishGroup.add(built.group);
        this.fishes.push({
          species,
          group: built.group,
          tail: built.tail,
          leftWing: built.leftWing,
          rightWing: built.rightWing,
          pos: startPos,
          vel: new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize(),
          target: startPos.clone(),
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
  }

  public triggerWaterSplash(worldPos: THREE.Vector3, count = 18): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) this.particles.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 2.8;
      this.particles.push({
        pos: worldPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.35, 0.1, (Math.random() - 0.5) * 0.35)),
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.2 + Math.random() * 2.6, Math.sin(ang) * spd),
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
      });
    }
  }

  public triggerPourStream(playerWorldPos: THREE.Vector3, playerRotY: number): void {
    this.pourActiveUntil = performance.now() + 260;
    this.pourOrigin.copy(playerWorldPos);
    this.pourOrigin.y += 1.35;
    this.pourStreamMesh.position.copy(this.pourOrigin);
    this.pourStreamMesh.rotation.y = playerRotY + Math.PI;
    this.pourStreamMesh.visible = true;

    const tankTop = this.center.clone();
    tankTop.y += 0.6 + (this.tankDims[1] - 0.55) * this.waterFillRatio;
    tankTop.x += (Math.random() - 0.5) * 0.6;
    tankTop.z += (Math.random() - 0.5) * 0.6;
    this.triggerWaterSplash(tankTop, 6);
  }

  public update(elapsed: number, dt: number): void {
    const [w, h, d] = this.tankDims;
    const waterTopLocalY = 0.45 + (h - 0.55) * this.waterFillRatio;

    // Gentle water meniscus ripple
    this.waterTopMesh.position.y =
      waterTopLocalY + Math.sin(elapsed * 2.4) * 0.02;

    if (this.pourStreamMesh.visible && performance.now() > this.pourActiveUntil) {
      this.pourStreamMesh.visible = false;
    }

    // Update tank bubbles
    if (this.bubblesPoints.visible) {
      for (let i = 0; i < this.bubbleCount; i++) {
        let by = this.bubblePositions[i * 3 + 1] + dt * (0.7 + (i % 4) * 0.25);
        if (by > waterTopLocalY) {
          by = 0.65;
          this.bubblePositions[i * 3] = (Math.random() - 0.5) * (w - 0.8);
          this.bubblePositions[i * 3 + 2] = (Math.random() - 0.5) * (d - 0.8);
        }
        this.bubblePositions[i * 3 + 1] = by;
      }
      (this.bubbleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // Update splash droplet particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 9.5 * dt;
      p.pos.addScaledVector(p.vel, dt);
    }
    for (let i = 0; i < this.maxParticles; i++) {
      if (i < this.particles.length) {
        const p = this.particles[i];
        this.particlePositions[i * 3] = p.pos.x;
        this.particlePositions[i * 3 + 1] = p.pos.y;
        this.particlePositions[i * 3 + 2] = p.pos.z;
      } else {
        this.particlePositions[i * 3] = 0;
        this.particlePositions[i * 3 + 1] = -500;
        this.particlePositions[i * 3 + 2] = 0;
      }
    }
    (this.particleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Swimming fish AI inside live water volume
    const maxY = Math.max(0.95, waterTopLocalY - 0.35);
    const hw = Math.max(0.8, w * 0.42);
    const hd = Math.max(0.8, d * 0.42);
    for (const f of this.fishes) {
      const visible = this.waterFillRatio > 0.04;
      f.group.visible = visible;
      if (!visible) continue;

      if (f.pos.distanceToSquared(f.target) < 0.65 || Math.random() < 0.008) {
        f.target.set(
          (Math.random() - 0.5) * hw * 2,
          0.75 + Math.random() * Math.max(0.2, maxY - 0.75),
          (Math.random() - 0.5) * hd * 2,
        );
      }

      this.tmpVec.subVectors(f.target, f.pos);
      if (this.tmpVec.lengthSq() > 0.0001) {
        this.tmpVec.normalize();
        f.vel.lerp(this.tmpVec, Math.min(1, dt * 2.2));
        f.vel.normalize();
      }
      f.pos.addScaledVector(f.vel, f.species.speed * dt);
      f.pos.x = THREE.MathUtils.clamp(f.pos.x, -hw, hw);
      f.pos.y = THREE.MathUtils.clamp(f.pos.y, 0.72, maxY);
      f.pos.z = THREE.MathUtils.clamp(f.pos.z, -hd, hd);

      f.group.position.copy(f.pos);
      this.tmpVec.copy(f.pos).add(f.vel);
      this.tmpMat.lookAt(this.tmpVec, f.pos, f.group.up);
      f.group.quaternion.setFromRotationMatrix(this.tmpMat);

      f.phase += dt * (4.5 + f.species.speed * 3);
      f.tail.rotation.y = Math.sin(f.phase) * 0.42;
      if (f.leftWing && f.rightWing) {
        const wingWave = Math.sin(f.phase * 0.55) * 0.28;
        f.leftWing.rotation.x = wingWave;
        f.rightWing.rotation.x = wingWave;
      }
    }

    // Orbit Aqua-Haul Sky Drone between lake pier and tank if owned
    if (this.droneGroup.visible) {
      const a = elapsed * 0.7;
      this.droneGroup.position.set(
        Math.sin(a) * 5.2,
        h + 1.8 + Math.sin(elapsed * 2.2) * 0.35,
        -6.5 + Math.cos(a) * 6.8,
      );
      this.droneGroup.rotation.y = a;
    }
  }
}
