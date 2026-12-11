import * as THREE from 'three';
import type { GraphicsQuality, TimeMode, WeatherMode } from '../shared/catalog.ts';
import type { ProceduralTextureSet } from './textures.ts';

export const LAKE_AREA_KM2 = 2000;
export const LAKE_RADIUS_M = 25231; // pi * r^2 ~= 2000 km^2
export const MAX_LAKE_DEPTH_M = 100;
export const WATER_LEVEL_Y = 0;

function seededRand(seed: number): number {
  const s = Math.sin(seed * 91.3458) * 47453.5453;
  return s - Math.floor(s);
}

/**
 * Continuous analytical bathymetry & coastal elevation across the 2000 km^2 basin.
 * Returns elevation in meters relative to WATER_LEVEL_Y (0).
 * South of z ~ 4 rises onto golden sand beach, plaza (z = 12..34), hills, & alpine ridges.
 * North of z ~ 4 descends smoothly down coastal shelves to -100m abyssal lake floor.
 */
export function getTerrainHeight(x: number, z: number): number {
  const coveWave =
    Math.sin(x * 0.045) * 4.2 +
    Math.cos(x * 0.017) * 6.5 +
    Math.sin((x + z) * 0.03) * 1.6;
  const shoreZ = 4.0 + coveWave;

  // Flatten the Aquarium Tycoon Plaza around (x: -24..24, z: 10..36)
  const plazaDistX = Math.max(0, Math.abs(x) - 22);
  const plazaDistZ = Math.max(0, Math.abs(z - 22) - 12);
  const plazaBlend = Math.min(1, Math.hypot(plazaDistX, plazaDistZ) / 14);

  if (z >= shoreZ) {
    // Landward slope: beach -> coastal meadow -> rolling forested hills -> mountains
    const distLand = z - shoreZ;
    let naturalH = 0;
    if (distLand < 12) {
      naturalH = (distLand / 12) * 1.45;
    } else if (distLand < 46) {
      naturalH =
        1.45 +
        (distLand - 12) * 0.065 +
        Math.sin(x * 0.05) * Math.cos(z * 0.05) * 0.9;
    } else {
      const m = distLand - 46;
      const ridge =
        Math.abs(Math.sin(x * 0.022 + 0.6)) * 18 +
        Math.abs(Math.cos(x * 0.041 - z * 0.015)) * 12;
      naturalH = 3.6 + m * 0.42 + ridge * Math.min(1, m / 65);
    }
    const plazaH = 1.4;
    return plazaH * (1 - plazaBlend) + naturalH * plazaBlend;
  }

  // Waterward bathymetry: sandy shallows -> shelf -> 100m deep lake basin
  const distSea = shoreZ - z;
  const undulation =
    Math.sin(x * 0.06 + z * 0.05) * 1.4 + Math.cos(x * 0.024 - z * 0.02) * 2.6;
  let depth = 0;
  if (distSea < 18) {
    depth = -(distSea / 18) * 3.8;
  } else if (distSea < 80) {
    depth = -3.8 - ((distSea - 18) / 62) * 26.2;
  } else {
    const deepT = Math.min(1, (distSea - 80) / 190);
    const smoothDeep = deepT * deepT * (3 - 2 * deepT);
    depth = -30 - smoothDeep * (MAX_LAKE_DEPTH_M - 30);
  }
  return Math.max(-MAX_LAKE_DEPTH_M, depth + undulation * Math.min(1, distSea / 25));
}

interface TerrainChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  disposables: THREE.BufferGeometry[];
}

export class WorldEnvironment {
  public readonly root = new THREE.Group();
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly ambientLight: THREE.AmbientLight;
  public readonly waterMesh: THREE.Mesh;
  public readonly pierGroup = new THREE.Group();

  private scene: THREE.Scene;
  private textures: ProceduralTextureSet;
  private isSoftwareGl: boolean;
  private quality: GraphicsQuality = 'high';
  private weather: WeatherMode = 'clear';
  private timeMode: TimeMode = 'auto';

  private skyUniforms = {
    uTopColor: { value: new THREE.Color(0x1f6fb2) },
    uHorizonColor: { value: new THREE.Color(0x9bd7f2) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.5).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1c9) },
    uNightAmount: { value: 0 },
  };
  private waterShaderRef: { uniforms: Record<string, { value: unknown }> } | null = null;
  private waterMat: THREE.MeshStandardMaterial;
  private terrainMat: THREE.MeshStandardMaterial;
  private trunkMat: THREE.MeshStandardMaterial;
  private crownMat: THREE.MeshStandardMaterial;
  private rockMat: THREE.MeshStandardMaterial;
  private grassMat: THREE.MeshStandardMaterial;
  private kelpMat: THREE.MeshStandardMaterial;

  private chunks = new Map<string, TerrainChunk>();
  private lastChunkX = Number.NaN;
  private lastChunkZ = Number.NaN;
  private readonly chunkSize = 56;

  private godRaysGroup = new THREE.Group();
  private rainPoints: THREE.Points;
  private rainGeo: THREE.BufferGeometry;
  private rainPositions: Float32Array;
  private readonly rainCount = 1200;

  private plazaMesh: THREE.Mesh;
  private cloudsGroup = new THREE.Group();
  private birdsGroup = new THREE.Group();
  private distantHorizonGroup = new THREE.Group();
  private pumpStationGroup = new THREE.Group();

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureSet,
    isSoftwareGl: boolean,
  ) {
    this.scene = scene;
    this.textures = textures;
    this.isSoftwareGl = isSoftwareGl;
    scene.add(this.root);

    // Fog matched dynamically to horizon color
    scene.fog = new THREE.FogExp2(0x9bd7f2, 0.0022);

    // Sky dome with smooth gradient, sun corona & twilight star shimmer
    const skyGeo = new THREE.SphereGeometry(28000, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vWorldDir;
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightAmount;

        float starHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y * 1.4, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.58));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * (pow(sunDot, 220.0) * 1.4 + pow(sunDot, 14.0) * 0.25);

          if (uNightAmount > 0.05 && dir.y > 0.04) {
            float st = starHash(floor(dir * 260.0));
            if (st > 0.992) {
              col += vec3(0.85, 0.92, 1.0) * uNightAmount * smoothstep(0.04, 0.28, dir.y);
            }
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.frustumCulled = false;
    this.root.add(skyMesh);

    // Three-part outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x9bd7f2, 0x73634a, 0.72);
    this.root.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0xdbeafe, 0.24);
    this.root.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1cf, 2.2);
    this.sunLight.position.set(55, 78, -62);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 230;
    const sd = 64;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.bias = -0.0003;
    this.sunLight.shadow.normalBias = 0.025;
    this.root.add(this.sunLight);
    this.root.add(this.sunLight.target);

    // Shared terrain & foliage materials
    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.sandMap,
      roughness: 0.88,
      metalness: 0.04,
    });
    this.trunkMat = new THREE.MeshStandardMaterial({
      map: textures.barkMap,
      color: 0x6b4c35,
      roughness: 0.92,
    });
    this.crownMat = new THREE.MeshStandardMaterial({
      color: 0x265934,
      roughness: 0.82,
    });
    this.rockMat = new THREE.MeshStandardMaterial({
      map: textures.rockMap,
      color: 0x808b94,
      roughness: 0.9,
      metalness: 0.05,
    });
    this.grassMat = new THREE.MeshStandardMaterial({
      color: 0x3b7a3e,
      roughness: 0.84,
      side: THREE.DoubleSide,
    });
    this.kelpMat = new THREE.MeshStandardMaterial({
      color: 0x166534,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });

    // Huge 2000 km² animated water surface (covering basin with high-detail inner zone + vast ocean sheet)
    const waterGeo = new THREE.PlaneGeometry(50400, 50400, 140, 140);
    waterGeo.rotateX(-Math.PI / 2);

    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x0d5c82,
      roughness: 0.14,
      metalness: 0.18,
      normalMap: textures.waterNormalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      envMapIntensity: 1.45,
      transparent: true,
      opacity: 0.86,
    });
    this.waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      shader.uniforms.uWaveAmp = { value: 1.0 };
      this.waterShaderRef = shader;

      shader.vertexShader =
        'uniform float uTime;\nuniform float uWaveAmp;\nvarying vec3 vWorldPosW;\n' +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 wPosTmp = modelMatrix * vec4(transformed, 1.0);
        float nearShore = smoothstep(5.0, -35.0, wPosTmp.z);
        float w1 = sin(wPosTmp.x * 0.16 + uTime * 1.45) * 0.14;
        float w2 = cos(wPosTmp.z * 0.19 - uTime * 1.18) * 0.11;
        float w3 = sin((wPosTmp.x + wPosTmp.z) * 0.34 + uTime * 2.1) * 0.05;
        transformed.y += (w1 + w2 + w3) * uWaveAmp * (0.25 + 0.75 * nearShore);
        vWorldPosW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `,
      );

      shader.fragmentShader =
        'uniform float uTime;\nvarying vec3 vWorldPosW;\n' +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        float distFromShore = clamp((-vWorldPosW.z + 6.0) / 140.0, 0.0, 1.0);
        vec3 shallowAqua = vec3(0.08, 0.58, 0.68);
        vec3 deepCobalt = vec3(0.02, 0.18, 0.36);
        diffuseColor.rgb = mix(shallowAqua, deepCobalt, pow(distFromShore, 0.65));
        float foamBand = smoothstep(7.0, 2.0, vWorldPosW.z) * smoothstep(-4.0, 3.0, vWorldPosW.z);
        float foamWave = sin(vWorldPosW.x * 0.55 + uTime * 2.2) * 0.5 + 0.5;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.96, 1.0), foamBand * foamWave * 0.38);
        `,
      );
    };

    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.set(0, WATER_LEVEL_Y, -12000);
    this.waterMesh.receiveShadow = true;
    this.root.add(this.waterMesh);

    // Aquarium stone terrace & plaza
    const plazaGeo = new THREE.BoxGeometry(46, 0.42, 26);
    const plazaMat = new THREE.MeshStandardMaterial({
      map: textures.marbleMap,
      color: 0xe6eef4,
      roughness: 0.42,
      metalness: 0.08,
    });
    this.plazaMesh = new THREE.Mesh(plazaGeo, plazaMat);
    this.plazaMesh.position.set(0, 1.24, 22);
    this.plazaMesh.receiveShadow = true;
    this.plazaMesh.castShadow = true;
    this.root.add(this.plazaMesh);

    // Decorative boardwalk trim around plaza
    const borderMat = new THREE.MeshStandardMaterial({
      map: textures.woodPlankMap,
      color: 0x8b6240,
      roughness: 0.78,
    });
    const borderFront = new THREE.Mesh(new THREE.BoxGeometry(46.8, 0.5, 0.8), borderMat);
    borderFront.position.set(0, 1.26, 9.1);
    borderFront.receiveShadow = true;
    this.root.add(borderFront);

    this.buildPierAndPumpStation();
    this.buildDistantBasinRim();
    this.buildSkyCloudsAndBirds();
    this.buildVolumetricGodRays();

    // Weather rain particle system
    this.rainGeo = new THREE.BufferGeometry();
    this.rainPositions = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 90;
      this.rainPositions[i * 3 + 1] = Math.random() * 32;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    this.rainGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.rainPositions, 3),
    );
    const rainMat = new THREE.PointsMaterial({
      color: 0xcbe9ff,
      size: 0.24,
      map: textures.dropletSprite,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(this.rainGeo, rainMat);
    this.rainPoints.visible = false;
    this.root.add(this.rainPoints);

    // Initial chunks centered at aquarium bay
    this.updateChunks(0, 10);
  }

  private buildPierAndPumpStation(): void {
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodPlankMap,
      color: 0x9b6d46,
      roughness: 0.82,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.42,
      metalness: 0.72,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.32,
      metalness: 0.85,
    });

    // Main pier deck running from z = 10 out over the water to z = -14
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.34, 24), woodMat);
    deck.position.set(0, 1.32, -2);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.pierGroup.add(deck);

    // Support pilings
    const postGeo = new THREE.CylinderGeometry(0.22, 0.25, 5.2, 10);
    for (let pz = 8; pz >= -13; pz -= 4.2) {
      for (const px of [-2.4, 2.4]) {
        const post = new THREE.Mesh(postGeo, woodMat);
        post.position.set(px, -0.4, pz);
        post.castShadow = true;
        this.pierGroup.add(post);

        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.24, 0.14, 10), brassMat);
        cap.position.set(px, 2.24, pz);
        this.pierGroup.add(cap);
      }
    }

    // Pier water intake lantern posts
    const lanternGeo = new THREE.SphereGeometry(0.22, 12, 10);
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffb74d,
      emissiveIntensity: 1.6,
    });
    for (const px of [-2.4, 2.4]) {
      const lamp = new THREE.Mesh(lanternGeo, lanternMat);
      lamp.position.set(px, 2.5, -13);
      this.pierGroup.add(lamp);
    }

    // Pump manifold visual on side of pier (x = -12, z = 4..18)
    const pumpBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 2.6), metalMat);
    pumpBase.position.set(-14, 1.55, 11);
    pumpBase.castShadow = true;
    this.pumpStationGroup.add(pumpBase);

    const pipeMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.35,
      metalness: 0.65,
    });
    const pipeRun = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 16, 12), pipeMat);
    pipeRun.rotation.x = Math.PI / 2;
    pipeRun.position.set(-14, 1.85, 3);
    this.pumpStationGroup.add(pipeRun);

    const pipeToTank = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 14, 12), pipeMat);
    pipeToTank.rotation.z = Math.PI / 2;
    pipeToTank.position.set(-7, 1.85, 11);
    this.pumpStationGroup.add(pipeToTank);

    this.pumpStationGroup.visible = false;
    this.root.add(this.pumpStationGroup);
    this.root.add(this.pierGroup);
  }

  public setHasPumps(active: boolean): void {
    this.pumpStationGroup.visible = active;
  }

  private buildDistantBasinRim(): void {
    // Ring of distant alpine mountain peaks circling the 2000 km^2 lake horizon
    const peakGeo = new THREE.ConeGeometry(1, 1, 7);
    const count = 48;
    const mtnMat = new THREE.MeshStandardMaterial({
      color: 0x526b7a,
      roughness: 0.94,
      flatShading: true,
    });
    const inst = new THREE.InstancedMesh(peakGeo, mtnMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const radius = 1400 + seededRand(i * 13.7) * 1800;
      const height = 140 + seededRand(i * 7.3) * 280;
      const width = 280 + seededRand(i * 3.1) * 360;
      dummy.position.set(
        Math.cos(ang) * radius,
        height * 0.45 - 8,
        Math.sin(ang) * radius - 350,
      );
      dummy.rotation.y = seededRand(i) * Math.PI;
      dummy.scale.set(width, height, width * 0.85);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    this.distantHorizonGroup.add(inst);
    this.root.add(this.distantHorizonGroup);
  }

  private buildSkyCloudsAndBirds(): void {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xf8fcff,
      roughness: 0.95,
      transparent: true,
      opacity: 0.82,
    });
    const puffGeo = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < 16; i++) {
      const cluster = new THREE.Group();
      const ang = (i / 16) * Math.PI * 2;
      const rad = 180 + seededRand(i * 4.2) * 380;
      cluster.position.set(
        Math.cos(ang) * rad,
        75 + seededRand(i * 9.1) * 35,
        Math.sin(ang) * rad - 80,
      );
      for (let p = 0; p < 4; p++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set((p - 1.5) * 9, seededRand(i + p) * 2.5, (p % 2) * 4);
        puff.scale.set(12 + p * 2, 5.5, 9);
        cluster.add(puff);
      }
      this.cloudsGroup.add(cluster);
    }
    this.root.add(this.cloudsGroup);

    // Soaring lakeside gulls
    const wingGeo = new THREE.BoxGeometry(0.75, 0.05, 0.22);
    const birdMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    for (let i = 0; i < 8; i++) {
      const bird = new THREE.Group();
      const leftWing = new THREE.Mesh(wingGeo, birdMat);
      leftWing.position.x = -0.35;
      const rightWing = new THREE.Mesh(wingGeo, birdMat);
      rightWing.position.x = 0.35;
      bird.add(leftWing, rightWing);
      bird.userData = {
        angle: (i / 8) * Math.PI * 2,
        radius: 26 + i * 5,
        height: 16 + (i % 3) * 4,
        speed: 0.28 + (i % 4) * 0.05,
      };
      this.birdsGroup.add(bird);
    }
    this.root.add(this.birdsGroup);
  }

  private buildVolumetricGodRays(): void {
    const rayGeo = new THREE.CylinderGeometry(2.5, 16, 65, 14, 1, true);
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0xfff5d6,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 4; i++) {
      const ray = new THREE.Mesh(rayGeo, rayMat);
      ray.position.set(-22 + i * 16, 26, -12 - i * 10);
      ray.rotation.z = -0.36;
      ray.rotation.x = 0.22;
      this.godRaysGroup.add(ray);
    }
    this.root.add(this.godRaysGroup);
  }

  public setSettings(
    quality: GraphicsQuality,
    weather: WeatherMode,
    timeMode: TimeMode,
  ): void {
    const qualityChanged = this.quality !== quality;
    this.quality = quality;
    this.weather = weather;
    this.timeMode = timeMode;

    this.rainPoints.visible = weather === 'rain' && !this.isSoftwareGl;
    this.godRaysGroup.visible =
      quality !== 'low' && weather !== 'rain' && weather !== 'overcast';

    if (qualityChanged) {
      this.rebuildChunksAroundLast();
    }
  }

  private rebuildChunksAroundLast(): void {
    const cx = Number.isNaN(this.lastChunkX) ? 0 : this.lastChunkX;
    const cz = Number.isNaN(this.lastChunkZ) ? 0 : this.lastChunkZ;
    for (const chunk of this.chunks.values()) {
      this.disposeChunk(chunk);
    }
    this.chunks.clear();
    this.lastChunkX = Number.NaN;
    this.lastChunkZ = Number.NaN;
    this.updateChunks(cx * this.chunkSize, cz * this.chunkSize);
  }

  private disposeChunk(chunk: TerrainChunk): void {
    this.root.remove(chunk.group);
    for (const geo of chunk.disposables) geo.dispose();
  }

  public updateChunks(playerX: number, playerZ: number): void {
    const cx = Math.floor(playerX / this.chunkSize);
    const cz = Math.floor(playerZ / this.chunkSize);
    if (cx === this.lastChunkX && cz === this.lastChunkZ) return;
    this.lastChunkX = cx;
    this.lastChunkZ = cz;

    const radius =
      this.quality === 'low' ? 2 : this.quality === 'medium' ? 3 : 4;
    const needed = new Set<string>();

    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const ncx = cx + dx;
        const ncz = cz + dz;
        const key = `${ncx},${ncz}`;
        needed.add(key);
        if (!this.chunks.has(key)) {
          const chunk = this.createChunk(ncx, ncz);
          this.chunks.set(key, chunk);
          this.root.add(chunk.group);
        }
      }
    }

    for (const [key, chunk] of this.chunks.entries()) {
      if (!needed.has(key)) {
        this.disposeChunk(chunk);
        this.chunks.delete(key);
      }
    }
  }

  private createChunk(cx: number, cz: number): TerrainChunk {
    const group = new THREE.Group();
    const disposables: THREE.BufferGeometry[] = [];
    const size = this.chunkSize;
    const segs = this.quality === 'low' ? 14 : 22;

    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const worldX0 = cx * size;
    const worldZ0 = cz * size;

    const colSand = new THREE.Color(0xdcc293);
    const colGrass = new THREE.Color(0x417a3d);
    const colRock = new THREE.Color(0x6e7880);
    const colSeabed = new THREE.Color(0x284e60);
    const colDeep = new THREE.Color(0x0c2438);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i);
      const lz = posAttr.getZ(i);
      const wx = worldX0 + lx;
      const wz = worldZ0 + lz;
      const h = getTerrainHeight(wx, wz);
      posAttr.setY(i, h);

      if (h < -18) {
        tmpCol.copy(colSeabed).lerp(colDeep, Math.min(1, (-h - 18) / 70));
      } else if (h < 0.25) {
        tmpCol.copy(colSand).lerp(colSeabed, Math.min(1, Math.max(0, -h / 18)));
      } else if (h < 2.2) {
        tmpCol.copy(colSand).lerp(colGrass, Math.min(1, (h - 0.25) / 1.95));
      } else if (h < 14) {
        tmpCol.copy(colGrass).lerp(colRock, Math.min(1, (h - 5) / 12));
      } else {
        tmpCol.copy(colRock);
      }
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    disposables.push(geo);

    const terrainMesh = new THREE.Mesh(geo, this.terrainMat);
    terrainMesh.position.set(worldX0, 0, worldZ0);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    // Populate InstancedMesh trees, rocks, grass & underwater kelp on this chunk
    const treeTransforms: THREE.Matrix4[] = [];
    const rockTransforms: THREE.Matrix4[] = [];
    const grassTransforms: THREE.Matrix4[] = [];
    const kelpTransforms: THREE.Matrix4[] = [];

    const density =
      this.quality === 'low' ? 6 : this.quality === 'medium' ? 12 : 18;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < density; i++) {
      const rx = seededRand(cx * 313 + cz * 71 + i * 19.3) - 0.5;
      const rz = seededRand(cx * 197 + cz * 439 + i * 29.1) - 0.5;
      const wx = worldX0 + rx * size;
      const wz = worldZ0 + rz * size;
      // Keep aquarium plaza & pier clear
      if (Math.abs(wx) < 25 && wz > -16 && wz < 38) continue;

      const h = getTerrainHeight(wx, wz);
      if (h > 2.4 && h < 34) {
        const s = 0.8 + seededRand(i * 7.7 + cx) * 0.75;
        dummy.position.set(wx, h, wz);
        dummy.rotation.set(0, seededRand(i * 3.3) * Math.PI * 2, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        treeTransforms.push(dummy.matrix.clone());
      } else if (h > 0.6 && h < 2.6) {
        dummy.position.set(wx, h, wz);
        dummy.rotation.set(0, seededRand(i * 5.2) * Math.PI, 0);
        dummy.scale.setScalar(0.8 + seededRand(i * 9.3) * 0.6);
        dummy.updateMatrix();
        grassTransforms.push(dummy.matrix.clone());
      } else if (h < -2.2 && h > -38) {
        dummy.position.set(wx, h, wz);
        dummy.rotation.set(0, seededRand(i * 2.1) * Math.PI, 0);
        dummy.scale.setScalar(0.8 + seededRand(i * 6.4) * 1.1);
        dummy.updateMatrix();
        kelpTransforms.push(dummy.matrix.clone());
      }

      if (i % 3 === 0 && h > -10 && h < 26) {
        dummy.position.set(wx + 1.8, h - 0.15, wz - 1.4);
        dummy.rotation.set(
          seededRand(i) * 0.5,
          seededRand(i * 2) * Math.PI,
          seededRand(i * 3) * 0.4,
        );
        const rs = 0.6 + seededRand(i * 11.4) * 1.4;
        dummy.scale.set(rs * 1.2, rs * 0.8, rs);
        dummy.updateMatrix();
        rockTransforms.push(dummy.matrix.clone());
      }
    }

    if (treeTransforms.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 3.2, 7);
      trunkGeo.translate(0, 1.6, 0);
      const crownGeo = new THREE.ConeGeometry(1.7, 4.8, 8);
      crownGeo.translate(0, 4.9, 0);
      disposables.push(trunkGeo, crownGeo);

      const trunks = new THREE.InstancedMesh(
        trunkGeo,
        this.trunkMat,
        treeTransforms.length,
      );
      const crowns = new THREE.InstancedMesh(
        crownGeo,
        this.crownMat,
        treeTransforms.length,
      );
      trunks.castShadow = !this.isSoftwareGl;
      crowns.castShadow = !this.isSoftwareGl;
      treeTransforms.forEach((m, idx) => {
        trunks.setMatrixAt(idx, m);
        crowns.setMatrixAt(idx, m);
      });
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      group.add(trunks, crowns);
    }

    if (rockTransforms.length > 0) {
      const rGeo = new THREE.DodecahedronGeometry(0.85, 0);
      disposables.push(rGeo);
      const rocks = new THREE.InstancedMesh(
        rGeo,
        this.rockMat,
        rockTransforms.length,
      );
      rocks.castShadow = !this.isSoftwareGl;
      rocks.receiveShadow = true;
      rockTransforms.forEach((m, idx) => rocks.setMatrixAt(idx, m));
      rocks.instanceMatrix.needsUpdate = true;
      rocks.computeBoundingSphere();
      group.add(rocks);
    }

    if (grassTransforms.length > 0) {
      const gGeo = new THREE.ConeGeometry(0.28, 0.75, 4);
      gGeo.translate(0, 0.37, 0);
      disposables.push(gGeo);
      const grass = new THREE.InstancedMesh(
        gGeo,
        this.grassMat,
        grassTransforms.length,
      );
      grassTransforms.forEach((m, idx) => grass.setMatrixAt(idx, m));
      grass.instanceMatrix.needsUpdate = true;
      grass.computeBoundingSphere();
      group.add(grass);
    }

    if (kelpTransforms.length > 0) {
      const kGeo = new THREE.CylinderGeometry(0.06, 0.14, 2.8, 5);
      kGeo.translate(0, 1.4, 0);
      disposables.push(kGeo);
      const kelp = new THREE.InstancedMesh(
        kGeo,
        this.kelpMat,
        kelpTransforms.length,
      );
      kelpTransforms.forEach((m, idx) => kelp.setMatrixAt(idx, m));
      kelp.instanceMatrix.needsUpdate = true;
      kelp.computeBoundingSphere();
      group.add(kelp);
    }

    return { key: `${cx},${cz}`, cx, cz, group, disposables };
  }

  public update(elapsed: number, dt: number, playerX: number, playerZ: number): void {
    this.updateChunks(playerX, playerZ);

    // Determine normalized solar cycle (0..1 -> dawn -> noon -> golden -> night)
    let cycle = (elapsed * 0.008 + 0.28) % 1;
    if (this.timeMode === 'dawn') cycle = 0.08;
    else if (this.timeMode === 'noon') cycle = 0.35;
    else if (this.timeMode === 'golden') cycle = 0.62;
    else if (this.timeMode === 'night') cycle = 0.85;

    const sunAngle = cycle * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const sunDir = this.skyUniforms.uSunDir.value;
    sunDir.set(sunX * 0.75, Math.max(-0.25, sunY), -0.55).normalize();

    this.sunLight.position.set(
      playerX + sunDir.x * 85,
      Math.max(12, sunDir.y * 95),
      playerZ + sunDir.z * 85,
    );
    this.sunLight.target.position.set(playerX, 0, playerZ);
    this.sunLight.target.updateMatrixWorld();

    const dayFactor = THREE.MathUtils.clamp((sunY + 0.15) / 0.55, 0, 1);
    const goldenFactor = THREE.MathUtils.clamp(1 - Math.abs(sunY - 0.16) * 4.5, 0, 1);
    const overcastDim =
      this.weather === 'rain' ? 0.52 : this.weather === 'overcast' ? 0.7 : 1.0;

    this.sunLight.intensity = (0.35 + 2.0 * dayFactor) * overcastDim;
    this.hemiLight.intensity = (0.28 + 0.52 * dayFactor) * overcastDim;

    // Interpolate sky, sun, and horizon fog colors
    const nightTop = new THREE.Color(0x050e1c);
    const dayTop = new THREE.Color(0x1f6fb2);
    const rainTop = new THREE.Color(0x3a4d5c);
    const nightHorizon = new THREE.Color(0x0c1c30);
    const dayHorizon = new THREE.Color(0x9bd7f2);
    const goldenHorizon = new THREE.Color(0xf6b37f);
    const rainHorizon = new THREE.Color(0x697d8a);

    this.skyUniforms.uTopColor.value
      .copy(nightTop)
      .lerp(dayTop, dayFactor)
      .lerp(rainTop, this.weather === 'rain' ? 0.75 : this.weather === 'overcast' ? 0.45 : 0);

    this.skyUniforms.uHorizonColor.value
      .copy(nightHorizon)
      .lerp(dayHorizon, dayFactor)
      .lerp(goldenHorizon, goldenFactor * 0.65)
      .lerp(rainHorizon, this.weather === 'rain' ? 0.78 : this.weather === 'overcast' ? 0.45 : 0);

    this.skyUniforms.uSunColor.value
      .setHex(0xfff1c9)
      .lerp(new THREE.Color(0xff9b54), goldenFactor * 0.8);
    this.skyUniforms.uNightAmount.value = 1 - dayFactor;

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.skyUniforms.uHorizonColor.value);
      this.scene.fog.density =
        this.weather === 'rain' ? 0.0046 : this.weather === 'overcast' ? 0.0032 : 0.002;
    }

    // Animate water shader & normal offset
    this.textures.waterNormalMap.offset.set(
      (elapsed * 0.018) % 1,
      (elapsed * 0.012) % 1,
    );
    if (this.waterShaderRef) {
      this.waterShaderRef.uniforms.uTime.value = elapsed;
      this.waterShaderRef.uniforms.uWaveAmp.value =
        this.weather === 'rain' ? 1.55 : this.weather === 'breeze' ? 1.25 : 0.95;
    }

    // Drift clouds & fly gulls
    this.cloudsGroup.rotation.y = elapsed * 0.003;
    for (const child of this.birdsGroup.children) {
      const d = child.userData as {
        angle: number;
        radius: number;
        height: number;
        speed: number;
      };
      const a = d.angle + elapsed * d.speed;
      child.position.set(
        Math.cos(a) * d.radius,
        d.height + Math.sin(elapsed * 1.4 + d.angle) * 1.2,
        Math.sin(a) * d.radius - 18,
      );
      child.rotation.y = -a;
      const flap = Math.sin(elapsed * 8.5 + d.angle) * 0.35;
      if (child.children[0]) child.children[0].rotation.z = flap;
      if (child.children[1]) child.children[1].rotation.z = -flap;
    }

    // Update rain particles around player
    if (this.rainPoints.visible) {
      this.rainPoints.position.set(playerX, 0, playerZ);
      for (let i = 0; i < this.rainCount; i++) {
        let ry = this.rainPositions[i * 3 + 1] - dt * 26;
        if (ry < 0) ry = 30 + Math.random() * 4;
        this.rainPositions[i * 3 + 1] = ry;
      }
      (this.rainGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }
}
