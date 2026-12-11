import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  CharacterAppearance,
  GameSettings,
  PlayerProgress,
} from '../shared/catalog.ts';
import {
  DEFAULT_APPEARANCE,
  computeCollectMultiplier,
  computeMoveMultiplier,
  createInitialProgress,
  getBucketById,
} from '../shared/catalog.ts';
import type { RemotePlayerState } from '../shared/protocol.ts';
import { AquariumComplex } from './aquarium.ts';
import type { GameAudio } from './audio.ts';
import type { CharacterAnimState } from './character.ts';
import { HumanCharacter } from './character.ts';
import { createProceduralTextures } from './textures.ts';
import {
  WATER_LEVEL_Y,
  WorldEnvironment,
  getTerrainHeight,
} from './world.ts';

export type EngineViewMode = 'menu' | 'customizer' | 'trailer' | 'play';

export interface HudLiveTelemetry {
  bucketLiters: number;
  bucketCapacity: number;
  nearWater: boolean;
  nearAquarium: boolean;
  nearBucketRack: boolean;
  isSwimming: boolean;
  waterDepthMeters: number;
  distanceKmFromOrigin: number;
  trailerChapterIndex: number;
  trailerChapterTitle: string;
  trailerProgress: number;
  contextAction: 'collect' | 'pour' | 'shop' | null;
}

export const TRAILER_CHAPTERS = [
  '2000 km² Alpine Lake & Mountain Basin',
  'Collecting Crystal Water from the Pier',
  'Pouring Into Your Expanding Glass Aquarium',
  'Tropical, Rare & Legendary Aquatic Life',
  'Automated Pumps & Aquarium Upgrades',
  'Co-op & VS Competition With Friends',
];

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const unmasked = String(
      gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '',
    ).toLowerCase();
    return (
      unmasked.includes('swiftshader') ||
      unmasked.includes('llvmpipe') ||
      unmasked.includes('softpipe') ||
      unmasked.includes('mesa offscreen') ||
      unmasked.includes('microsoft basic render')
    );
  } catch {
    return false;
  }
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudLiveTelemetry) => void;
  onPourLiters: (liters: number) => void;
  onEmitPose: (pose: {
    x: number;
    y: number;
    z: number;
    rotY: number;
    animState: CharacterAnimState;
    bucketLiters: number;
  }) => void;
  onRequestShopOpen: () => void;
  onRequestMenuToggle: () => void;
  onWebglError: (msg: string) => void;
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private audio: GameAudio;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;
  private textures: ReturnType<typeof createProceduralTextures>;
  private world: WorldEnvironment;
  private aquarium: AquariumComplex;
  private isSoftwareGl: boolean;

  private playerChar: HumanCharacter;
  private trailerFriendChar: HumanCharacter;
  private remoteChars = new Map<
    string,
    {
      char: HumanCharacter;
      targetPos: THREE.Vector3;
      targetRotY: number;
      state: RemotePlayerState;
    }
  >();

  private viewMode: EngineViewMode = 'menu';
  private appearance: CharacterAppearance = { ...DEFAULT_APPEARANCE };
  private progress: PlayerProgress = createInitialProgress();
  private equippedBucketId = 'bucket_5';
  private settings: GameSettings;

  // Player physics & state
  private playerPos = new THREE.Vector3(0, 1.4, 9.6);
  private playerVelY = 0;
  private playerRotY = Math.PI;
  private onGround = true;
  private animState: CharacterAnimState = 'idle';
  private bucketLiters = 0;
  private hasBucketEquipped = true;

  // Camera orbit angles
  private camYaw = 0;
  private camPitch = 0.28;
  private camDist = 6.2;

  // Inputs
  private keys: Record<string, boolean> = {};
  private joyX = 0;
  private joyY = 0;
  private mouseActionHold = false;
  private touchActionHold: 'collect' | 'pour' | null = null;
  private isDraggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lookTouchId: number | null = null;

  // Timing & pacing
  private clock = new THREE.Clock();
  private elapsed = 0;
  private rafId = 0;
  private disposed = false;
  private lastHudPush = 0;
  private lastPoseEmit = 0;
  private pourAccumulator = 0;
  private pourSendTimer = 0;
  private trailerTime = 0;
  private trailerPaused = false;
  private trailerSavedProgress: PlayerProgress | null = null;
  private trailerRecorder: MediaRecorder | null = null;
  private trailerStream: MediaStream | null = null;
  private isRecordingTrailer = false;

  // Reusable zero-GC math objects
  private tmpForward = new THREE.Vector3();
  private tmpRight = new THREE.Vector3();
  private tmpMove = new THREE.Vector3();
  private tmpCamTarget = new THREE.Vector3();
  private tmpCamPos = new THREE.Vector3();

  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    audio: GameAudio,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.audio = audio;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      58,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.15,
      32000,
    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(
      Math.max(1, container.clientWidth),
      Math.max(1, container.clientHeight),
    );
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.isSoftwareGl = detectSoftwareWebGL(this.renderer);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.className = 'block w-full h-full outline-none';
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.callbacks.onWebglError(
        '3D graphics context was interrupted. Refresh or reduce Graphics Quality.',
      );
    });

    // PMREM metallic/glass reflections via RoomEnvironment
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = createProceduralTextures(maxAniso);

    this.world = new WorldEnvironment(
      this.scene,
      this.textures,
      this.isSoftwareGl,
    );
    this.aquarium = new AquariumComplex(
      this.scene,
      this.textures,
      this.isSoftwareGl,
    );

    this.playerChar = new HumanCharacter(
      this.appearance,
      !this.isSoftwareGl,
    );
    this.playerChar.root.position.copy(this.playerPos);
    this.scene.add(this.playerChar.root);

    // Second showcase actor shown during trailer scene 6
    this.trailerFriendChar = new HumanCharacter(
      {
        ...DEFAULT_APPEARANCE,
        gender: 'female',
        hairStyle: 'ponytail',
        hairColor: '#8b4513',
        shirtStyle: 'linen_shirt',
        shirtColor: '#e11d48',
        accentColor: '#facc15',
        accessory: 'sunglasses',
      },
      !this.isSoftwareGl,
      'Maya · Co-op',
    );
    this.trailerFriendChar.root.position.set(2.2, 1.4, 8.8);
    this.trailerFriendChar.root.visible = false;
    this.scene.add(this.trailerFriendChar.root);

    this.applySettings(this.settings);
    this.aquarium.syncProgress(this.progress);
    this.bindInputEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.loop();
  }

  private bindInputEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('touchstart', this.onTouchStart, { passive: false });
    dom.addEventListener('touchmove', this.onTouchMove, { passive: false });
    dom.addEventListener('touchend', this.onTouchEnd);
    dom.addEventListener('touchcancel', this.onTouchEnd);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    this.keys[e.code] = true;
    this.audio.unlock();

    if (this.viewMode === 'play') {
      if (e.code === 'Space' && this.onGround) {
        this.playerVelY = 7.4;
        this.onGround = false;
      } else if (e.code === 'KeyE') {
        this.triggerPrimaryInteract();
      } else if (e.code === 'KeyB') {
        this.callbacks.onRequestShopOpen();
      } else if (e.code === 'Escape') {
        this.callbacks.onRequestMenuToggle();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
  };

  private onMouseDown = (e: MouseEvent): void => {
    this.audio.unlock();
    if (e.button === 0) {
      this.isDraggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (this.viewMode === 'play') {
        this.mouseActionHold = true;
      }
    } else if (e.button === 2) {
      this.isDraggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.isDraggingLook) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const sens = 0.0055 * this.settings.mouseSensitivity;
    this.camYaw -= dx * sens;
    this.camPitch = THREE.MathUtils.clamp(
      this.camPitch + dy * sens,
      -0.35,
      1.15,
    );
  };

  private onMouseUp = (): void => {
    this.isDraggingLook = false;
    this.mouseActionHold = false;
  };

  private onWheel = (e: WheelEvent): void => {
    this.camDist = THREE.MathUtils.clamp(
      this.camDist + e.deltaY * 0.006,
      3.0,
      16.0,
    );
  };

  private onTouchStart = (e: TouchEvent): void => {
    this.audio.unlock();
    if (this.lookTouchId === null && e.changedTouches.length > 0) {
      const t = e.changedTouches[0];
      this.lookTouchId = t.identifier;
      this.lastPointerX = t.clientX;
      this.lastPointerY = t.clientY;
    }
  };

  private onTouchMove = (e: TouchEvent): void => {
    if (this.lookTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.lookTouchId) {
        e.preventDefault();
        const dx = t.clientX - this.lastPointerX;
        const dy = t.clientY - this.lastPointerY;
        this.lastPointerX = t.clientX;
        this.lastPointerY = t.clientY;
        const sens = 0.006 * this.settings.mouseSensitivity;
        this.camYaw -= dx * sens;
        this.camPitch = THREE.MathUtils.clamp(
          this.camPitch + dy * sens,
          -0.35,
          1.15,
        );
      }
    }
  };

  private onTouchEnd = (e: TouchEvent): void => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.lookTouchId) {
        this.lookTouchId = null;
      }
    }
  };

  public setJoystick(x: number, y: number): void {
    this.joyX = THREE.MathUtils.clamp(x, -1, 1);
    this.joyY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public triggerJump(): void {
    this.audio.unlock();
    if (this.onGround && this.viewMode === 'play') {
      this.playerVelY = 7.4;
      this.onGround = false;
    }
  }

  public setTouchHoldAction(action: 'collect' | 'pour' | null): void {
    this.audio.unlock();
    this.touchActionHold = action;
  }

  public triggerPrimaryInteract(): void {
    const near = this.computeProximity();
    if (near.nearBucketRack) {
      this.callbacks.onRequestShopOpen();
    } else if (near.nearWater) {
      this.touchActionHold = 'collect';
      setTimeout(() => {
        if (this.touchActionHold === 'collect') this.touchActionHold = null;
      }, 450);
    } else if (near.nearAquarium && this.bucketLiters > 0) {
      this.touchActionHold = 'pour';
      setTimeout(() => {
        if (this.touchActionHold === 'pour') this.touchActionHold = null;
      }, 450);
    } else {
      this.callbacks.onRequestShopOpen();
    }
  }

  public setViewMode(mode: EngineViewMode): void {
    if (this.viewMode === 'trailer' && mode !== 'trailer') {
      this.stopTrailerRecording();
      this.trailerFriendChar.root.visible = false;
      if (this.trailerSavedProgress) {
        this.aquarium.syncProgress(this.trailerSavedProgress);
        this.trailerSavedProgress = null;
      }
    }
    if (mode === 'trailer' && this.viewMode !== 'trailer') {
      this.trailerTime = 0;
      this.trailerPaused = false;
      this.trailerSavedProgress = structuredClone(this.progress);
      // Showcase a lush populated aquarium during trailer scenes 3-6
      this.aquarium.syncProgress({
        ...this.progress,
        tankLevel: 4,
        aquariumLiters: 38500,
        ownedDecor: [
          'plant_sword',
          'plant_kelp',
          'coral_staghorn',
          'coral_anemone',
          'stone_arch',
          'light_aurora',
        ],
        fishCounts: {
          fish_clown: 4,
          fish_tang: 3,
          fish_angel: 2,
          fish_arowana: 2,
          fish_manta: 1,
          fish_leviathan: 1,
        },
      });
    }
    this.viewMode = mode;

    if (mode === 'play') {
      this.playerPos.set(0, 1.4, 9.6);
      this.playerVelY = 0;
      this.playerRotY = Math.PI;
      this.camYaw = 0;
      this.camPitch = 0.28;
      this.camDist = 6.2;
    } else if (mode === 'menu' || mode === 'customizer') {
      this.playerPos.set(0, 1.4, 8.6);
      this.playerRotY = 0.2;
      this.animState = 'idle';
    }
  }

  public setTrailerPaused(paused: boolean): void {
    this.trailerPaused = paused;
  }

  public seekTrailerChapter(idx: number): void {
    const clamped = Math.max(0, Math.min(TRAILER_CHAPTERS.length - 1, idx));
    this.trailerTime = clamped * 4.5 + 0.05;
  }

  public startTrailerRecording(
    onFinished: (blob: Blob, mimeType: string) => void,
    onError: (message: string) => void,
  ): boolean {
    if (typeof MediaRecorder === 'undefined') {
      onError('Video recording is not supported in this browser.');
      return false;
    }
    const canvas = this.renderer.domElement as HTMLCanvasElement & {
      captureStream?: (fps?: number) => MediaStream;
    };
    if (typeof canvas.captureStream !== 'function') {
      onError('Canvas video capture is not supported on this device.');
      return false;
    }

    this.stopTrailerRecording();
    this.trailerTime = 0;
    this.trailerPaused = false;

    const candidates = [
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    const mimeType =
      candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

    try {
      const stream = canvas.captureStream(30);
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 })
        : new MediaRecorder(stream, { videoBitsPerSecond: 6_000_000 });
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => {
        this.isRecordingTrailer = false;
        this.cleanupTrailerStream();
        onError('Recording failed on this device.');
      };
      recorder.onstop = () => {
        this.isRecordingTrailer = false;
        const finalType = recorder.mimeType || mimeType || 'video/webm';
        this.cleanupTrailerStream();
        const blob = new Blob(chunks, { type: finalType });
        if (blob.size > 0) {
          onFinished(blob, finalType);
        } else {
          onError('Recorded video was empty.');
        }
      };

      this.trailerStream = stream;
      this.trailerRecorder = recorder;
      this.isRecordingTrailer = true;
      recorder.start(500);
      return true;
    } catch {
      this.cleanupTrailerStream();
      this.isRecordingTrailer = false;
      onError('Could not start video recording.');
      return false;
    }
  }

  public stopTrailerRecording(): void {
    this.isRecordingTrailer = false;
    const rec = this.trailerRecorder;
    this.trailerRecorder = null;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        this.cleanupTrailerStream();
      }
    } else {
      this.cleanupTrailerStream();
    }
  }

  private cleanupTrailerStream(): void {
    if (this.trailerStream) {
      for (const track of this.trailerStream.getTracks()) {
        track.stop();
      }
      this.trailerStream = null;
    }
  }

  public setAppearance(appearance: CharacterAppearance): void {
    this.appearance = { ...appearance };
    this.playerChar.updateAppearance(this.appearance);
  }

  public syncRoomProgress(
    progress: PlayerProgress,
    equippedBucketId: string,
  ): void {
    this.progress = progress;
    this.equippedBucketId = equippedBucketId;
    const bucket = getBucketById(equippedBucketId);
    if (this.bucketLiters > bucket.capacityLiters) {
      this.bucketLiters = bucket.capacityLiters;
    }
    if (this.viewMode !== 'trailer') {
      this.aquarium.syncProgress(progress);
    }
    this.world.setHasPumps(progress.ownedPumps.length > 0);
  }

  public syncRemotePlayers(
    players: RemotePlayerState[],
    localPlayerId: string,
  ): void {
    const keepIds = new Set<string>();
    for (const p of players) {
      if (p.id === localPlayerId) continue;
      keepIds.add(p.id);
      let entry = this.remoteChars.get(p.id);
      if (!entry) {
        const char = new HumanCharacter(
          p.appearance,
          !this.isSoftwareGl,
          p.nickname,
        );
        char.root.position.set(p.x, p.y, p.z);
        this.scene.add(char.root);
        entry = {
          char,
          targetPos: new THREE.Vector3(p.x, p.y, p.z),
          targetRotY: p.rotY,
          state: p,
        };
        this.remoteChars.set(p.id, entry);
      } else {
        entry.char.updateAppearance(p.appearance);
        entry.targetPos.set(p.x, p.y, p.z);
        entry.targetRotY = p.rotY;
        entry.state = p;
      }
    }
    for (const [id, entry] of this.remoteChars.entries()) {
      if (!keepIds.has(id)) {
        this.scene.remove(entry.char.root);
        entry.char.dispose();
        this.remoteChars.delete(id);
      }
    }
  }

  public triggerRemotePourFx(playerId: string): void {
    const entry = this.remoteChars.get(playerId);
    if (entry) {
      this.aquarium.triggerPourStream(entry.char.root.position, entry.targetRotY);
    }
  }

  public applySettings(next: GameSettings): void {
    this.settings = { ...next };
    const maxDpr =
      next.quality === 'low'
        ? 1.0
        : next.quality === 'medium'
          ? 1.35
          : next.quality === 'high'
            ? 1.75
            : 2.0;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.isSoftwareGl ? 1 : maxDpr),
    );
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && next.quality !== 'low';

    this.world.setSettings(next.quality, next.weather, next.timeMode);
    this.audio.setConfig(next.sfxEnabled, next.musicEnabled, next.masterVolume);
  }

  private getWalkableFloor(x: number, z: number): number {
    let floor = getTerrainHeight(x, z);
    // Pier surface (x: -2.9..2.9, z: -14.2..10.2)
    if (Math.abs(x) <= 2.95 && z >= -14.2 && z <= 10.4) {
      floor = Math.max(floor, 1.49);
    }
    // Plaza stone slab
    if (Math.abs(x) <= 23 && z >= 9 && z <= 35) {
      floor = Math.max(floor, 1.45);
    }
    return floor;
  }

  private computeProximity(): {
    nearWater: boolean;
    nearAquarium: boolean;
    nearBucketRack: boolean;
  } {
    const p = this.playerPos;
    const terrainY = getTerrainHeight(p.x, p.z);
    const inOrAtWaterEdge = terrainY < 0.85 && p.z < 12;
    const nearPierTip = Math.abs(p.x) < 3.4 && p.z < -7.5 && p.z > -15;
    const nearWater = inOrAtWaterEdge || nearPierTip;

    const half = this.aquarium.getTankBoundsHalf();
    const dx = Math.max(0, Math.abs(p.x - this.aquarium.center.x) - half.x);
    const dz = Math.max(0, Math.abs(p.z - this.aquarium.center.z) - half.z);
    const nearAquarium = Math.hypot(dx, dz) < 3.4;

    const rackX = this.aquarium.center.x + 4.5;
    const rackZ = this.aquarium.center.z - 12.6;
    const nearBucketRack = Math.hypot(p.x - rackX, p.z - rackZ) < 2.8;

    return { nearWater, nearAquarium, nearBucketRack };
  }

  private updateGameplay(dt: number): void {
    const moveMult = computeMoveMultiplier(this.progress);
    const collectMult = computeCollectMultiplier(this.progress);
    const bucket = getBucketById(this.equippedBucketId);

    // Input direction relative to camera yaw
    let ix = this.joyX;
    let iz = this.joyY;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) iz -= 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) iz += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) ix -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) ix += 1;

    const inputLen = Math.hypot(ix, iz);
    if (inputLen > 1) {
      ix /= inputLen;
      iz /= inputLen;
    }

    const sprinting = !!(this.keys['ShiftLeft'] || this.keys['ShiftRight']);
    const floorHere = this.getWalkableFloor(this.playerPos.x, this.playerPos.z);
    const isInDeepWater = floorHere < -0.75 && this.playerPos.y <= WATER_LEVEL_Y + 0.15;

    const speedBase = isInDeepWater ? 4.4 : sprinting ? 9.4 : 5.6;
    const speed = speedBase * moveMult;

    this.tmpForward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    this.tmpRight.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));

    this.tmpMove
      .set(0, 0, 0)
      .addScaledVector(this.tmpForward, -iz)
      .addScaledVector(this.tmpRight, ix);

    const moving = this.tmpMove.lengthSq() > 0.002;
    if (moving) {
      this.tmpMove.normalize();
      const nextX = THREE.MathUtils.clamp(
        this.playerPos.x + this.tmpMove.x * speed * dt,
        -24000,
        24000,
      );
      const nextZ = THREE.MathUtils.clamp(
        this.playerPos.z + this.tmpMove.z * speed * dt,
        -24000,
        320,
      );

      // Keep player outside solid aquarium pedestal bounds
      const half = this.aquarium.getTankBoundsHalf();
      const insideTankX = Math.abs(nextX - this.aquarium.center.x) < half.x + 0.55;
      const insideTankZ = Math.abs(nextZ - this.aquarium.center.z) < half.z + 0.55;
      if (!(insideTankX && insideTankZ)) {
        this.playerPos.x = nextX;
        this.playerPos.z = nextZ;
      }

      const targetAngle = Math.atan2(this.tmpMove.x, this.tmpMove.z);
      let diff = targetAngle - this.playerRotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerRotY += diff * Math.min(1, dt * 12);
    }

    // Vertical gravity & swimming buoyancy
    const updatedFloor = this.getWalkableFloor(this.playerPos.x, this.playerPos.z);
    if (updatedFloor < -0.75 && this.playerPos.y <= WATER_LEVEL_Y + 0.25) {
      // Swim smoothly at lake surface
      const targetSwimY = WATER_LEVEL_Y - 0.35;
      this.playerPos.y = THREE.MathUtils.lerp(
        this.playerPos.y,
        targetSwimY,
        Math.min(1, dt * 6),
      );
      this.playerVelY = 0;
      this.onGround = true;
    } else {
      this.playerVelY -= 20.5 * dt;
      this.playerPos.y += this.playerVelY * dt;
      if (this.playerPos.y <= updatedFloor) {
        this.playerPos.y = updatedFloor;
        this.playerVelY = 0;
        this.onGround = true;
      } else {
        this.onGround = false;
      }
    }

    // Collect / Pour actions
    const near = this.computeProximity();
    const holdingAction = this.mouseActionHold || this.touchActionHold !== null;
    let actionState: CharacterAnimState | null = null;

    if (
      (this.touchActionHold === 'collect' || (holdingAction && near.nearWater && !near.nearAquarium)) &&
      this.bucketLiters < bucket.capacityLiters
    ) {
      const gained = bucket.collectRateLps * collectMult * dt;
      this.bucketLiters = Math.min(bucket.capacityLiters, this.bucketLiters + gained);
      actionState = 'collect';
      if (Math.random() < dt * 8) {
        this.aquarium.triggerWaterSplash(
          this.tmpCamPos.set(
            this.playerPos.x + Math.sin(this.playerRotY) * 0.7,
            WATER_LEVEL_Y + 0.15,
            this.playerPos.z + Math.cos(this.playerRotY) * 0.7,
          ),
          5,
        );
        this.audio.playSplash();
      }
    } else if (
      (this.touchActionHold === 'pour' || (holdingAction && near.nearAquarium)) &&
      this.bucketLiters > 0.01
    ) {
      // Face the aquarium while pouring
      const dx = this.aquarium.center.x - this.playerPos.x;
      const dz = this.aquarium.center.z - this.playerPos.z;
      this.playerRotY = Math.atan2(dx, dz);

      const poured = Math.min(this.bucketLiters, bucket.pourRateLps * dt);
      this.bucketLiters = Math.max(0, this.bucketLiters - poured);
      this.pourAccumulator += poured;
      actionState = 'pour';
      this.aquarium.triggerPourStream(this.playerPos, this.playerRotY);
      this.audio.playSplash();
    }

    // Flush poured water to authoritative server cleanly every 220ms or when emptied
    this.pourSendTimer += dt;
    if (
      this.pourAccumulator >= 0.5 &&
      (this.pourSendTimer >= 0.22 || this.bucketLiters <= 0.01)
    ) {
      const amt = Number(this.pourAccumulator.toFixed(2));
      this.pourAccumulator = 0;
      this.pourSendTimer = 0;
      this.callbacks.onPourLiters(amt);
      this.audio.playCoinChime();
    }

    // Determine character animation state
    if (actionState) {
      this.animState = actionState;
    } else if (isInDeepWater) {
      this.animState = 'swim';
      if (moving) this.audio.playFootstep('water');
    } else if (!this.onGround) {
      this.animState = 'jump';
    } else if (moving) {
      this.animState = sprinting ? 'run' : 'walk';
      const isPier = Math.abs(this.playerPos.x) <= 2.95 && this.playerPos.z <= 10.4;
      this.audio.playFootstep(isPier ? 'wood' : 'sand');
    } else {
      this.animState = 'idle';
    }

    this.playerChar.root.position.copy(this.playerPos);
    this.playerChar.root.rotation.y = this.playerRotY;
    this.playerChar.updateAnimation(
      dt,
      this.animState,
      this.bucketLiters / Math.max(1, bucket.capacityLiters),
      bucket.color,
      this.hasBucketEquipped,
    );

    // Smooth third-person camera behind player
    this.tmpCamTarget.set(
      this.playerPos.x,
      this.playerPos.y + 1.45,
      this.playerPos.z,
    );
    const cosP = Math.cos(this.camPitch);
    const desiredCamX =
      this.tmpCamTarget.x + Math.sin(this.camYaw) * cosP * this.camDist;
    const desiredCamY =
      this.tmpCamTarget.y + Math.sin(this.camPitch) * this.camDist;
    const desiredCamZ =
      this.tmpCamTarget.z + Math.cos(this.camYaw) * cosP * this.camDist;

    const groundUnderCam = getTerrainHeight(desiredCamX, desiredCamZ) + 0.55;
    this.tmpCamPos.set(
      desiredCamX,
      Math.max(groundUnderCam, desiredCamY),
      desiredCamZ,
    );
    this.camera.position.lerp(this.tmpCamPos, Math.min(1, dt * 10));
    this.camera.lookAt(this.tmpCamTarget);

    // Emit network pose at ~14 Hz
    const now = performance.now();
    if (now - this.lastPoseEmit > 70) {
      this.lastPoseEmit = now;
      this.callbacks.onEmitPose({
        x: Number(this.playerPos.x.toFixed(2)),
        y: Number(this.playerPos.y.toFixed(2)),
        z: Number(this.playerPos.z.toFixed(2)),
        rotY: Number(this.playerRotY.toFixed(3)),
        animState: this.animState,
        bucketLiters: Number(this.bucketLiters.toFixed(2)),
      });
    }
  }

  private updateMenuOrTrailerCamera(dt: number): void {
    const t = this.elapsed;
    if (this.viewMode === 'menu') {
      this.playerChar.root.position.set(0, 1.48, 8.6);
      this.playerChar.root.rotation.y = 0.25;
      this.playerChar.updateAnimation(dt, 'idle', 0.65, '#d97706', true);
      const orbit = Math.sin(t * 0.25) * 0.35;
      this.camera.position.set(
        Math.sin(orbit) * 6.2 - 1.4,
        3.1 + Math.sin(t * 0.4) * 0.25,
        13.2,
      );
      this.camera.lookAt(0, 2.2, 6);
    } else if (this.viewMode === 'customizer') {
      this.playerChar.root.position.set(0, 1.48, 8.6);
      this.playerChar.root.rotation.y = this.camYaw + 0.15;
      this.playerChar.updateAnimation(dt, 'idle', 0.4, '#38bdf8', true);
      this.camera.position.set(-0.55, 2.72, 11.45);
      this.camera.lookAt(-0.4, 2.48, 8.6);
    } else if (this.viewMode === 'trailer') {
      if (!this.trailerPaused) {
        if (this.isRecordingTrailer && this.trailerTime + dt >= 27.0) {
          this.trailerTime = 26.99;
          this.stopTrailerRecording();
        } else {
          this.trailerTime = (this.trailerTime + dt) % 27.0;
        }
      }
      const tr = this.trailerTime;
      const chapter = Math.min(5, Math.floor(tr / 4.5));
      const localT = (tr % 4.5) / 4.5;
      this.trailerFriendChar.root.visible = chapter === 5;

      if (chapter === 0) {
        // 1. Vast 2000 km2 lake sweep
        this.camera.position.set(-18 + localT * 36, 12 - localT * 4, 26 - localT * 32);
        this.camera.lookAt(0, 0.5, -45);
      } else if (chapter === 1) {
        // 2. Collecting lake water at pier tip
        this.playerChar.root.position.set(0, 1.49, -12.2);
        this.playerChar.root.rotation.y = Math.PI;
        this.playerChar.updateAnimation(dt, 'collect', localT, '#0284c7', true);
        if (Math.random() < dt * 6) {
          this.aquarium.triggerWaterSplash(new THREE.Vector3(0, 0.1, -13.2), 4);
        }
        this.camera.position.set(3.2, 2.8, -8.5 - localT * 2.5);
        this.camera.lookAt(0, 1.6, -12.6);
      } else if (chapter === 2) {
        // 3. Pouring water into the aquarium
        this.playerChar.root.position.set(0, 1.45, 16.4);
        this.playerChar.root.rotation.y = 0;
        this.playerChar.updateAnimation(dt, 'pour', 1 - localT, '#0284c7', true);
        this.aquarium.triggerPourStream(this.playerChar.root.position, 0);
        this.camera.position.set(4.5 - localT * 1.5, 4.2, 13.8);
        this.camera.lookAt(0, 2.8, 20.5);
      } else if (chapter === 3) {
        // 4. Close-up orbiting exotic fish
        const a = localT * Math.PI * 0.9;
        this.camera.position.set(Math.sin(a) * 8.5, 4.2, 22 + Math.cos(a) * 7.2);
        this.camera.lookAt(0, 3.6, 22);
      } else if (chapter === 4) {
        // 5. Monumental aquarium + pump pipeline reveal
        this.world.setHasPumps(true);
        this.camera.position.set(-12 + localT * 24, 9.5, 4 + localT * 5);
        this.camera.lookAt(0, 3.5, 22);
      } else {
        // 6. Friends playing Co-op together on the plaza & pier
        this.playerChar.root.position.set(-1.4, 1.49, 7.6 - localT * 4);
        this.playerChar.root.rotation.y = Math.PI;
        this.playerChar.updateAnimation(dt, 'walk', 0.8, '#f59e0b', true);
        this.trailerFriendChar.root.position.set(1.4, 1.49, 4.2 + localT * 4);
        this.trailerFriendChar.root.rotation.y = 0;
        this.trailerFriendChar.updateAnimation(dt, 'run', 0.5, '#0ea5e9', true);
        this.camera.position.set(6.5, 3.8, 12.2);
        this.camera.lookAt(0, 2.2, 6);
      }
    }
  }

  private loop = (): void => {
    if (this.disposed) return;

    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;

    if (this.viewMode === 'play') {
      this.updateGameplay(dt);
    } else {
      this.updateMenuOrTrailerCamera(dt);
    }

    // Smoothly interpolate remote multiplayer teammates/opponents
    for (const entry of this.remoteChars.values()) {
      entry.char.root.position.lerp(entry.targetPos, Math.min(1, dt * 10));
      let dRot = entry.targetRotY - entry.char.root.rotation.y;
      while (dRot > Math.PI) dRot -= Math.PI * 2;
      while (dRot < -Math.PI) dRot += Math.PI * 2;
      entry.char.root.rotation.y += dRot * Math.min(1, dt * 10);
      entry.char.updateAnimation(
        dt,
        entry.state.animState,
        entry.state.bucketLiters / Math.max(1, entry.state.bucketCapacity),
        entry.state.bucketColor,
        true,
      );
    }

    const focusX = this.viewMode === 'play' ? this.playerPos.x : 0;
    const focusZ = this.viewMode === 'play' ? this.playerPos.z : 10;
    this.world.update(this.elapsed, dt, focusX, focusZ);
    this.aquarium.update(this.elapsed, dt);

    this.renderer.render(this.scene, this.camera);

    // Push live HUD telemetry ~12 times per second
    const now = performance.now();
    if (now - this.lastHudPush > 80) {
      this.lastHudPush = now;
      const bucket = getBucketById(this.equippedBucketId);
      const near = this.computeProximity();
      const terrainY = getTerrainHeight(this.playerPos.x, this.playerPos.z);
      const chapterIdx = Math.min(5, Math.floor(this.trailerTime / 4.5));
      this.callbacks.onHudUpdate({
        bucketLiters: Number(this.bucketLiters.toFixed(1)),
        bucketCapacity: bucket.capacityLiters,
        nearWater: near.nearWater,
        nearAquarium: near.nearAquarium,
        nearBucketRack: near.nearBucketRack,
        isSwimming: this.animState === 'swim',
        waterDepthMeters: Number(Math.max(0, -terrainY).toFixed(1)),
        distanceKmFromOrigin: Number(
          (Math.hypot(this.playerPos.x, this.playerPos.z) / 1000).toFixed(2),
        ),
        trailerChapterIndex: chapterIdx,
        trailerChapterTitle: TRAILER_CHAPTERS[chapterIdx] ?? TRAILER_CHAPTERS[0],
        trailerProgress: this.trailerTime / 27.0,
        contextAction: near.nearBucketRack
          ? 'shop'
          : near.nearAquarium && this.bucketLiters > 0.1
            ? 'pour'
            : near.nearWater
              ? 'collect'
              : null,
      });
    }

    if (this.isSoftwareGl) {
      setTimeout(() => {
        if (!this.disposed) this.rafId = requestAnimationFrame(this.loop);
      }, 33);
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public dispose(): void {
    this.disposed = true;
    this.stopTrailerRecording();
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    const dom = this.renderer.domElement;
    dom.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('touchstart', this.onTouchStart);
    dom.removeEventListener('touchmove', this.onTouchMove);
    dom.removeEventListener('touchend', this.onTouchEnd);
    dom.removeEventListener('touchcancel', this.onTouchEnd);

    this.playerChar.dispose();
    this.trailerFriendChar.dispose();
    for (const r of this.remoteChars.values()) r.char.dispose();
    this.textures.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
