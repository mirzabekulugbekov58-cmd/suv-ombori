import * as THREE from 'three';

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2D(xi, yi);
  const b = hash2D(xi + 1, yi);
  const c = hash2D(xi, yi + 1);
  const d = hash2D(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

export interface ProceduralTextureSet {
  sandMap: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  rockMap: THREE.CanvasTexture;
  woodPlankMap: THREE.CanvasTexture;
  marbleMap: THREE.CanvasTexture;
  waterNormalMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  dropletSprite: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAniso: number,
  srgb = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeNoiseCanvas(
  size: number,
  painter: (
    u: number,
    v: number,
    px: number,
    py: number,
  ) => [number, number, number, number?],
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, a = 255] = painter(x / size, y / size, x, y);
      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, r));
      data[idx + 1] = Math.max(0, Math.min(255, g));
      data[idx + 2] = Math.max(0, Math.min(255, b));
      data[idx + 3] = Math.max(0, Math.min(255, a));
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function createProceduralTextures(maxAniso: number): ProceduralTextureSet {
  const sandCanvas = makeNoiseCanvas(256, (u, v) => {
    const n = fbm(u * 14, v * 14, 4);
    const grain = hash2D(u * 256, v * 256) * 14;
    const ripple = Math.sin(u * Math.PI * 12 + n * 3) * 8;
    return [214 + n * 24 + ripple - grain * 0.4, 192 + n * 22 + ripple - grain * 0.4, 148 + n * 18 - grain * 0.3];
  });

  const grassCanvas = makeNoiseCanvas(256, (u, v) => {
    const n = fbm(u * 10, v * 10, 4);
    const blade = hash2D(u * 256, v * 256) * 20;
    return [46 + n * 38 + blade * 0.4, 96 + n * 52 + blade * 0.7, 44 + n * 22];
  });

  const rockCanvas = makeNoiseCanvas(256, (u, v) => {
    const n = fbm(u * 9, v * 9, 5);
    const crack = Math.abs(fbm(u * 22, v * 22, 3) - 0.5) * 45;
    const val = 86 + n * 68 - crack * 0.5;
    return [val + 4, val + 6, val + 10];
  });

  const woodCanvas = makeNoiseCanvas(256, (u, v) => {
    const plank = Math.floor(v * 6);
    const seam = Math.abs(v * 6 - plank - 0.5) > 0.47 ? -42 : 0;
    const grain = fbm(u * 18 + plank * 3.1, v * 6, 4) * 32;
    return [122 + grain + seam, 84 + grain * 0.75 + seam, 52 + grain * 0.5 + seam];
  });

  const marbleCanvas = makeNoiseCanvas(256, (u, v) => {
    const n = fbm(u * 6, v * 6, 4);
    const vein = Math.pow(Math.abs(Math.sin((u + v + n * 0.8) * Math.PI * 3)), 0.25);
    const base = 198 + vein * 36;
    return [base, base + 4, base + 9];
  });

  const barkCanvas = makeNoiseCanvas(256, (u, v) => {
    const groove = Math.sin(u * Math.PI * 16 + fbm(u * 8, v * 16, 3) * 4) * 18;
    const n = fbm(u * 12, v * 20, 4) * 30;
    return [78 + n + groove, 54 + n * 0.7 + groove * 0.7, 38 + n * 0.5 + groove * 0.5];
  });

  // Normal map for water ripples
  const normalSize = 256;
  const heights = new Float32Array(normalSize * normalSize);
  for (let y = 0; y < normalSize; y++) {
    for (let x = 0; x < normalSize; x++) {
      const u = x / normalSize;
      const v = y / normalSize;
      // Seamless periodic ripple frequencies
      const h =
        Math.sin(u * Math.PI * 4 + v * Math.PI * 2) * 0.35 +
        Math.cos(v * Math.PI * 6 - u * Math.PI * 4) * 0.25 +
        Math.sin((u + v) * Math.PI * 10) * 0.15 +
        fbm(u * 8, v * 8, 3) * 0.25;
      heights[y * normalSize + x] = h;
    }
  }
  const waterNormalCanvas = makeNoiseCanvas(normalSize, (_u, _v, px, py) => {
    const xm = (px - 1 + normalSize) % normalSize;
    const xp = (px + 1) % normalSize;
    const ym = (py - 1 + normalSize) % normalSize;
    const yp = (py + 1) % normalSize;
    const dx = (heights[py * normalSize + xp] - heights[py * normalSize + xm]) * 2.2;
    const dy = (heights[yp * normalSize + px] - heights[ym * normalSize + px]) * 2.2;
    const nx = -dx;
    const ny = -dy;
    const nz = 1.0;
    const len = Math.hypot(nx, ny, nz) || 1;
    return [
      ((nx / len) * 0.5 + 0.5) * 255,
      ((ny / len) * 0.5 + 0.5) * 255,
      ((nz / len) * 0.5 + 0.5) * 255,
    ];
  });

  // Radial soft particle sprite for water splash, rain, & bubbles
  const dropletCanvas = document.createElement('canvas');
  dropletCanvas.width = 64;
  dropletCanvas.height = 64;
  const dCtx = dropletCanvas.getContext('2d')!;
  const grad = dCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.45, 'rgba(210, 245, 255, 0.85)');
  grad.addColorStop(1, 'rgba(180, 230, 255, 0)');
  dCtx.fillStyle = grad;
  dCtx.fillRect(0, 0, 64, 64);
  const dropletSprite = new THREE.CanvasTexture(dropletCanvas);
  dropletSprite.colorSpace = THREE.SRGBColorSpace;
  dropletSprite.needsUpdate = true;

  const sandMap = configureTexture(sandCanvas, 6, 6, maxAniso, true);
  const grassMap = configureTexture(grassCanvas, 6, 6, maxAniso, true);
  const rockMap = configureTexture(rockCanvas, 4, 4, maxAniso, true);
  const woodPlankMap = configureTexture(woodCanvas, 2, 4, maxAniso, true);
  const marbleMap = configureTexture(marbleCanvas, 2, 2, maxAniso, true);
  const barkMap = configureTexture(barkCanvas, 1, 3, maxAniso, true);
  const waterNormalMap = configureTexture(waterNormalCanvas, 36, 36, maxAniso, false);

  return {
    sandMap,
    grassMap,
    rockMap,
    woodPlankMap,
    marbleMap,
    waterNormalMap,
    barkMap,
    dropletSprite,
    dispose: () => {
      sandMap.dispose();
      grassMap.dispose();
      rockMap.dispose();
      woodPlankMap.dispose();
      marbleMap.dispose();
      waterNormalMap.dispose();
      barkMap.dispose();
      dropletSprite.dispose();
    },
  };
}
