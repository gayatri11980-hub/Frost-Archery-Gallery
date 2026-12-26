import * as THREE from 'three';

export interface ProceduralTexturePack {
  snowColor: THREE.CanvasTexture;
  snowNormal: THREE.CanvasTexture;
  snowRoughness: THREE.CanvasTexture;
  woodColor: THREE.CanvasTexture;
  woodNormal: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  bullseyeColor: THREE.CanvasTexture;
  bullseyeNormal: THREE.CanvasTexture;
  bullseyeRoughness: THREE.CanvasTexture;
  mountainColor: THREE.CanvasTexture;
  mountainNormal: THREE.CanvasTexture;
  mountainRoughness: THREE.CanvasTexture;
  pineBarkColor: THREE.CanvasTexture;
  pineBarkNormal: THREE.CanvasTexture;
  pineBarkRoughness: THREE.CanvasTexture;
  pineNeedleColor: THREE.CanvasTexture;
  pineNeedleNormal: THREE.CanvasTexture;
  pineNeedleRoughness: THREE.CanvasTexture;
  iceNormal: THREE.CanvasTexture;
  iceRoughness: THREE.CanvasTexture;
  leatherColor: THREE.CanvasTexture;
  leatherNormal: THREE.CanvasTexture;
  leatherRoughness: THREE.CanvasTexture;
  parkaColor: THREE.CanvasTexture;
  parkaNormal: THREE.CanvasTexture;
  parkaRoughness: THREE.CanvasTexture;
  furColor: THREE.CanvasTexture;
  furNormal: THREE.CanvasTexture;
  furRoughness: THREE.CanvasTexture;
  envEquirect: THREE.CanvasTexture;
  snowflakeSprite: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  sparkleSprite: THREE.CanvasTexture;
  snowDustSprite: THREE.CanvasTexture;
  lanternPoolSprite: THREE.CanvasTexture;
  contactShadowSprite: THREE.CanvasTexture;
  frostRuneSprite: THREE.CanvasTexture;
}

function hash2i(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileableValueNoise(u: number, v: number, freq: number): number {
  const x = u * freq;
  const y = v * freq;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % freq) + freq) % freq;
  const y0 = ((yi % freq) + freq) % freq;
  const x1 = x0 + 1 === freq ? 0 : x0 + 1;
  const y1 = y0 + 1 === freq ? 0 : y0 + 1;

  const a = hash2i(x0, y0);
  const b = hash2i(x1, y0);
  const c = hash2i(x0, y1);
  const d = hash2i(x1, y1);

  return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
}

function fbmTile(u: number, v: number, baseFreq: number, octaves: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += tileableValueNoise(u, v, freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function heightToNormalCanvas(heights: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const mask = size - 1;
  const isPow2 = (size & mask) === 0;
  const scale = strength * 0.25;

  for (let y = 0; y < size; y++) {
    const ym = isPow2 ? (y - 1) & mask : (y - 1 + size) % size;
    const yp = isPow2 ? (y + 1) & mask : (y + 1) % size;
    const rowM = ym * size;
    const row0 = y * size;
    const rowP = yp * size;
    for (let x = 0; x < size; x++) {
      const xm = isPow2 ? (x - 1) & mask : (x - 1 + size) % size;
      const xp = isPow2 ? (x + 1) & mask : (x + 1) % size;

      // 3x3 Sobel kernel for crisp, artifact-free tangent-space normal relief
      const tl = heights[rowM + xm];
      const tc = heights[rowM + x];
      const tr = heights[rowM + xp];
      const ml = heights[row0 + xm];
      const mr = heights[row0 + xp];
      const bl = heights[rowP + xm];
      const bc = heights[rowP + x];
      const br = heights[rowP + xp];

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * scale;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * scale;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const idx = (row0 + x) * 4;
      d[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeTex(
  canvas: HTMLCanvasElement,
  srgb: boolean,
  aniso: number,
  repX = 1,
  repY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  tex.anisotropy = aniso;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSnowPBR(aniso: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const heights = new Float32Array(size * size);

  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const colCtx = colCanvas.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Wind-carved sastrugi drifts + crisp powder snow grain + micro ice-crystal facets
      const warp = fbmTile(u, v, 3, 2) * 0.13;
      const sastrugi = fbmTile(u + warp, v * 0.35, 5, 4);
      const ripples = Math.sin((v * 11 + warp * 8.5) * Math.PI * 2) * 0.5 + 0.5;
      const fine = fbmTile(u, v, 36, 3);
      const grain = hash2i(x, y);

      const h = sastrugi * 0.54 + ripples * 0.17 + fine * 0.22 + grain * 0.07;
      heights[row + x] = h;

      // Cool alpine blue bounce in snow troughs, warm crisp white on sun-kissed crests
      const r = Math.min(255, Math.round(198 + h * 57));
      const g = Math.min(255, Math.round(215 + h * 40));
      const b = Math.min(255, Math.round(239 + h * 16));

      // Micro ice-crystal diamond glints
      const spark = hash2i(x * 3 + 17, y * 5 + 31) > 0.985 ? 1 : 0;
      const idx = (row + x) * 4;
      colImg.data[idx] = spark ? 255 : r;
      colImg.data[idx + 1] = spark ? 255 : g;
      colImg.data[idx + 2] = 255;
      colImg.data[idx + 3] = 255;

      // Razor-sharp specular sparkles (ultra-low roughness) vs velvety snow powder
      const roughVal = spark ? 10 : Math.round(118 + (1 - h) * 96);
      roughImg.data[idx] = roughVal;
      roughImg.data[idx + 1] = roughVal;
      roughImg.data[idx + 2] = roughVal;
      roughImg.data[idx + 3] = 255;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const normCanvas = heightToNormalCanvas(heights, size, 6.0);
  return {
    color: makeTex(colCanvas, true, aniso, 16, 16),
    normal: makeTex(normCanvas, false, aniso, 16, 16),
    roughness: makeTex(roughCanvas, false, aniso, 16, 16),
  };
}

function createWoodPBR(aniso: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const heights = new Float32Array(size * size);

  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const colCtx = colCanvas.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = fbmTile(u, v, 4, 3) * 0.22;
      const ringWave = Math.sin((u * 18 + warp * 15) * Math.PI * 2) * 0.5 + 0.5;
      const rings = Math.pow(ringWave, 0.72);
      const fiber = fbmTile(u * 4, v * 0.5, 16, 3);
      const pore = hash2(x * 0.7, y * 0.15) > 0.96 ? -0.18 : 0;
      const h = Math.max(0, Math.min(1, rings * 0.56 + fiber * 0.44 + pore));
      heights[y * size + x] = h;

      // Rich alpine cedar/walnut wood tones with subtle cold-weather patina
      const frostCrevice = h < 0.22 ? (0.22 - h) * 1.4 : 0;
      const idx = (y * size + x) * 4;
      colImg.data[idx] = Math.min(255, Math.round(74 + h * 68 + frostCrevice * 80));
      colImg.data[idx + 1] = Math.min(255, Math.round(45 + h * 46 + frostCrevice * 92));
      colImg.data[idx + 2] = Math.min(255, Math.round(26 + h * 28 + frostCrevice * 110));
      colImg.data[idx + 3] = 255;

      const rv = Math.round(115 + (1 - h) * 95);
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = heightToNormalCanvas(heights, size, 4.4);

  return {
    color: makeTex(colCanvas, true, aniso),
    normal: makeTex(normCanvas, false, aniso),
    roughness: makeTex(roughCanvas, false, aniso),
  };
}

function createMountainPBR(aniso: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const heights = new Float32Array(size * size);

  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const colCtx = colCanvas.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Layered granite strata + craggy fracture ridges + wind-blown snow crevices
      const strata = fbmTile(u * 1.5, v * 4.5, 6, 4);
      const crag = 1 - Math.abs(fbmTile(u, v, 10, 4) * 2 - 1);
      const detail = fbmTile(u, v, 28, 3);
      const h = strata * 0.45 + crag * 0.38 + detail * 0.17;
      heights[row + x] = h;

      // Neutral-tinted rock/snow detail texture that multiplies cleanly with slope vertex colors
      const shade = 0.78 + h * 0.36;
      const snowStreak = crag > 0.72 && detail > 0.55 ? 0.16 : 0;
      const idx = (row + x) * 4;
      colImg.data[idx] = Math.min(255, Math.round((215 * shade) + snowStreak * 180));
      colImg.data[idx + 1] = Math.min(255, Math.round((222 * shade) + snowStreak * 185));
      colImg.data[idx + 2] = Math.min(255, Math.round((234 * shade) + snowStreak * 195));
      colImg.data[idx + 3] = 255;

      const rv = Math.round(155 + (1 - crag) * 75);
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = heightToNormalCanvas(heights, size, 6.0);

  return {
    color: makeTex(colCanvas, true, aniso, 8, 4),
    normal: makeTex(normCanvas, false, aniso, 8, 4),
    roughness: makeTex(roughCanvas, false, aniso, 8, 4),
  };
}

function createPineBarkPBR(aniso: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const heights = new Float32Array(size * size);

  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const colCtx = colCanvas.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const furrow = 1 - Math.abs(fbmTile(u * 3.4, v * 0.75, 8, 4) * 2 - 1);
      const plate = fbmTile(u * 2.2, v * 2.2, 14, 3);
      const micro = fbmTile(u, v, 44, 2);
      const h = furrow * 0.58 + plate * 0.30 + micro * 0.12;
      heights[row + x] = h;

      const frost = h < 0.27 ? (0.27 - h) * 1.25 : 0;
      const idx = (row + x) * 4;
      colImg.data[idx] = Math.min(255, Math.round(48 + h * 58 + frost * 130));
      colImg.data[idx + 1] = Math.min(255, Math.round(33 + h * 39 + frost * 140));
      colImg.data[idx + 2] = Math.min(255, Math.round(23 + h * 26 + frost * 155));
      colImg.data[idx + 3] = 255;

      const rv = Math.round(175 + (1 - h) * 72);
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = heightToNormalCanvas(heights, size, 6.2);

  return {
    color: makeTex(colCanvas, true, aniso, 2, 3),
    normal: makeTex(normCanvas, false, aniso, 2, 3),
    roughness: makeTex(roughCanvas, false, aniso, 2, 3),
  };
}

function createPineNeedlePBR(aniso: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const heights = new Float32Array(size * size);

  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const colCtx = colCanvas.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Layered radiating pine needle clusters + fine frost dusting
      const bough = fbmTile(u * 2.5, v * 1.4, 8, 3);
      const needleA = Math.sin((u * 56 + v * 32 + bough * 6.5) * Math.PI * 2) * 0.5 + 0.5;
      const needleB = Math.sin((u * 48 - v * 38 + bough * 5.5) * Math.PI * 2) * 0.5 + 0.5;
      const fine = fbmTile(u, v, 40, 2);
      const h = bough * 0.38 + Math.max(needleA, needleB) * 0.42 + fine * 0.20;
      heights[row + x] = h;

      const frostTip = h > 0.77 ? (h - 0.77) * 3.4 : 0;
      const idx = (row + x) * 4;
      colImg.data[idx] = Math.min(255, Math.round(20 + h * 36 + frostTip * 190));
      colImg.data[idx + 1] = Math.min(255, Math.round(56 + h * 56 + frostTip * 170));
      colImg.data[idx + 2] = Math.min(255, Math.round(42 + h * 42 + frostTip * 190));
      colImg.data[idx + 3] = 255;

      const rv = Math.round(135 + (1 - h) * 88);
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = heightToNormalCanvas(heights, size, 5.4);

  return {
    color: makeTex(colCanvas, true, aniso, 3, 2),
    normal: makeTex(normCanvas, false, aniso, 3, 2),
    roughness: makeTex(roughCanvas, false, aniso, 3, 2),
  };
}

function createBullseyePBR(aniso: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.485;

  ctx.fillStyle = '#e8f4ff';
  ctx.fillRect(0, 0, size, size);

  const rings: { r: number; fill: string; stroke: string }[] = [
    { r: 1.0, fill: '#f0f7ff', stroke: '#9cc2e6' },
    { r: 0.84, fill: '#1c3b6b', stroke: '#0f2345' },
    { r: 0.68, fill: '#2a7ec9', stroke: '#1b558c' },
    { r: 0.50, fill: '#e6f5ff', stroke: '#95c7eb' },
    { r: 0.34, fill: '#d63348', stroke: '#941c2c' },
    { r: 0.18, fill: '#ffd35c', stroke: '#c98e1a' },
    { r: 0.075, fill: '#fff5c4', stroke: '#e8a825' },
  ];

  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * ring.r, 0, Math.PI * 2);
    ctx.fillStyle = ring.fill;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = ring.stroke;
    ctx.stroke();
  }

  // Woven burlap/canvas cross-hatch & concentric stitched straw rings
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  for (let r = 20; r < R; r += 16) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(130, 70, 10, 0.25)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14);
    ctx.lineTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
    ctx.stroke();
  }

  // Matching woven canvas + concentric ring normal & roughness maps (1024x1024)
  const nSize = 1024;
  const heights = new Float32Array(nSize * nSize);
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = nSize;
  roughCanvas.height = nSize;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(nSize, nSize);

  for (let y = 0; y < nSize; y++) {
    const dy = (y - nSize * 0.5) / (nSize * 0.5);
    const row = y * nSize;
    for (let x = 0; x < nSize; x++) {
      const dx = (x - nSize * 0.5) / (nSize * 0.5);
      const dist = Math.sqrt(dx * dx + dy * dy);
      const weave = (Math.sin(x * 0.92) * 0.5 + 0.5) * 0.5 + (Math.sin(y * 0.92) * 0.5 + 0.5) * 0.5;
      const strawRing = Math.sin(dist * 88) * 0.5 + 0.5;
      const h = weave * 0.55 + strawRing * 0.45;
      heights[row + x] = h;

      const idx = (row + x) * 4;
      const rv = Math.round(dist < 0.18 ? 102 + h * 46 : 158 + (1 - h) * 72);
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = heightToNormalCanvas(heights, nSize, 2.8);

  const color = new THREE.CanvasTexture(canvas);
  color.colorSpace = THREE.SRGBColorSpace;
  color.anisotropy = aniso;

  const normal = new THREE.CanvasTexture(normCanvas);
  normal.anisotropy = aniso;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.anisotropy = aniso;

  return { color, normal, roughness };
}

function createIcePBR(aniso: number): {
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const heights = new Float32Array(size * size);
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const crackA = 1 - Math.abs(fbmTile(u, v, 6, 4) * 2 - 1);
      const crackB = 1 - Math.abs(fbmTile(u * 1.8 + 0.2, v * 1.8, 12, 3) * 2 - 1);
      const facet = fbmTile(u, v, 32, 2);
      const h = Math.pow(crackA, 2.3) * 0.58 + Math.pow(crackB, 2.1) * 0.30 + facet * 0.12;
      heights[row + x] = h;

      const idx = (row + x) * 4;
      const rv = Math.round(16 + h * 102);
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = heightToNormalCanvas(heights, size, 5.2);

  return {
    normal: makeTex(normCanvas, false, aniso, 2, 2),
    roughness: makeTex(roughCanvas, false, aniso, 2, 2),
  };
}

function createLeatherPBR(aniso: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const heights = new Float32Array(size * size);

  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const colCtx = colCanvas.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Ultra-crisp full-grain pebbled leather pores + warm natural wear creases
      const pebble = fbmTile(u, v, 34, 3);
      const finePore = tileableValueNoise(u, v, 96);
      const crease = 1 - Math.abs(fbmTile(u * 1.4, v * 0.9, 6, 3) * 2 - 1);
      const h = pebble * 0.56 + finePore * 0.16 + Math.pow(crease, 2.3) * 0.28;
      heights[row + x] = h;

      const idx = (row + x) * 4;
      colImg.data[idx] = Math.round(82 + h * 60);
      colImg.data[idx + 1] = Math.round(47 + h * 38);
      colImg.data[idx + 2] = Math.round(28 + h * 24);
      colImg.data[idx + 3] = 255;

      // Polished pebble tops (lower roughness) vs matte pores (higher roughness)
      const rv = Math.round(80 + (1 - h) * 126);
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = heightToNormalCanvas(heights, size, 4.6);

  return {
    color: makeTex(colCanvas, true, aniso, 3, 3),
    normal: makeTex(normCanvas, false, aniso, 3, 3),
    roughness: makeTex(roughCanvas, false, aniso, 3, 3),
  };
}

function createParkaWoolPBR(aniso: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const heights = new Float32Array(size * size);

  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const colCtx = colCanvas.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Heavy alpine twill wool weave + crisp quilted seam ribs
      const twill = Math.sin((x + y) * 0.62) * 0.5 + 0.5;
      const weft = Math.sin((x - y) * 0.62) * 0.5 + 0.5;
      const fiber = fbmTile(u, v, 24, 3);
      const seam = Math.abs(((v * 6) % 1) - 0.5) < 0.025 ? -0.38 : 0;
      const h = Math.max(0, Math.min(1, twill * 0.36 + weft * 0.24 + fiber * 0.40 + seam));
      heights[row + x] = h;

      // Rich winter navy-slate wool parka with subtle frosty weave highlights
      const idx = (row + x) * 4;
      colImg.data[idx] = Math.round(36 + h * 36);
      colImg.data[idx + 1] = Math.round(56 + h * 48);
      colImg.data[idx + 2] = Math.round(80 + h * 56);
      colImg.data[idx + 3] = 255;

      const rv = Math.round(180 + (1 - h) * 65);
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = heightToNormalCanvas(heights, size, 4.0);

  return {
    color: makeTex(colCanvas, true, aniso, 4, 4),
    normal: makeTex(normCanvas, false, aniso, 4, 4),
    roughness: makeTex(roughCanvas, false, aniso, 4, 4),
  };
}

function createFurPBR(aniso: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const heights = new Float32Array(size * size);

  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const colCtx = colCanvas.getContext('2d')!;
  const colImg = colCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Plush directional winter shearling / wolf-fur strands
      const clump = fbmTile(u * 2.0, v * 0.6, 8, 3);
      const strands = fbmTile(u * 10.0 + clump * 0.25, v * 1.5, 28, 3);
      const h = clump * 0.42 + strands * 0.58;
      heights[row + x] = h;

      // Warm cream-taupe shearling tips with deeper soft-brown undercoat
      const idx = (row + x) * 4;
      colImg.data[idx] = Math.round(136 + h * 106);
      colImg.data[idx + 1] = Math.round(124 + h * 108);
      colImg.data[idx + 2] = Math.round(110 + h * 112);
      colImg.data[idx + 3] = 255;

      const rv = Math.round(200 + (1 - h) * 50);
      roughImg.data[idx] = rv;
      roughImg.data[idx + 1] = rv;
      roughImg.data[idx + 2] = rv;
      roughImg.data[idx + 3] = 255;
    }
  }
  colCtx.putImageData(colImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  const normCanvas = heightToNormalCanvas(heights, size, 5.2);

  return {
    color: makeTex(colCanvas, true, aniso, 3, 2),
    normal: makeTex(normCanvas, false, aniso, 3, 2),
    roughness: makeTex(roughCanvas, false, aniso, 3, 2),
  };
}

function createAlpineEquirectEnv(): THREE.CanvasTexture {
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Crisp alpine sky dome + luminous sun band + snow ground bounce for PMREM reflections
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#0a1c3c');
  grad.addColorStop(0.22, '#2d629c');
  grad.addColorStop(0.42, '#9ed0f8');
  grad.addColorStop(0.49, '#fff0d8');
  grad.addColorStop(0.53, '#cbe2f6');
  grad.addColorStop(0.74, '#8aaac8');
  grad.addColorStop(1.0, '#4f6a87');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crisp snow-capped alpine ridge silhouette along the reflection horizon for authentic ice/gold speculars
  ctx.fillStyle = 'rgba(215, 236, 255, 0.42)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.52);
  for (let x = 0; x <= w; x += 16) {
    const ridge =
      Math.abs(Math.sin(x * 0.007)) * 48 +
      Math.abs(Math.cos(x * 0.0155 + 1.1)) * 24 +
      Math.sin(x * 0.0325) * 8;
    ctx.lineTo(x, h * 0.50 - ridge);
  }
  ctx.lineTo(w, h * 0.54);
  ctx.lineTo(0, h * 0.54);
  ctx.closePath();
  ctx.fill();

  // Subtle emerald-cyan upper-sky reflection band for glacial crystal sheen
  const auraG = ctx.createLinearGradient(0, h * 0.08, 0, h * 0.28);
  auraG.addColorStop(0, 'rgba(92, 240, 210, 0)');
  auraG.addColorStop(0.5, 'rgba(92, 240, 210, 0.16)');
  auraG.addColorStop(1, 'rgba(92, 240, 210, 0)');
  ctx.fillStyle = auraG;
  ctx.fillRect(0, h * 0.08, w, h * 0.20);

  // Bright crisp winter sun specular lobe + sharp hot core for razor-sharp metallic & ice highlights
  const sunX = w * 0.72;
  const sunY = h * 0.34;
  const sunG = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 260);
  sunG.addColorStop(0.0, 'rgba(255, 255, 250, 1.0)');
  sunG.addColorStop(0.08, 'rgba(255, 246, 220, 0.96)');
  sunG.addColorStop(0.24, 'rgba(255, 234, 192, 0.62)');
  sunG.addColorStop(0.58, 'rgba(215, 238, 255, 0.20)');
  sunG.addColorStop(1.0, 'rgba(200, 230, 255, 0.0)');
  ctx.fillStyle = sunG;
  ctx.fillRect(0, 0, w, h);

  // Subtle warm lantern bounce glow near the horizon flanks
  for (const lx of [w * 0.2, w * 0.8]) {
    const lg = ctx.createRadialGradient(lx, h * 0.52, 4, lx, h * 0.52, 152);
    lg.addColorStop(0, 'rgba(255, 198, 120, 0.42)');
    lg.addColorStop(1, 'rgba(255, 180, 90, 0)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRadialSprite(inner: string, mid: string, outer: string, size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, inner);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSparkleSprite(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const h = size / 2;

  const g = ctx.createRadialGradient(h, h, 0, h, h, h * 0.72);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.35, 'rgba(180, 238, 255, 0.85)');
  g.addColorStop(1, 'rgba(120, 200, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(h, 8);
  ctx.lineTo(h, size - 8);
  ctx.moveTo(8, h);
  ctx.lineTo(size - 8, h);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSnowDustSprite(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const h = size / 2;

  const puffs = [
    { x: h, y: h, r: h * 0.76, a: 0.72 },
    { x: h - size * 0.14, y: h - size * 0.08, r: h * 0.48, a: 0.48 },
    { x: h + size * 0.15, y: h + size * 0.07, r: h * 0.46, a: 0.45 },
    { x: h + size * 0.06, y: h - size * 0.15, r: h * 0.42, a: 0.42 },
  ];

  for (const p of puffs) {
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
    g.addColorStop(0, `rgba(255, 255, 255, ${p.a})`);
    g.addColorStop(0.55, `rgba(226, 243, 255, ${(p.a * 0.45).toFixed(2)})`);
    g.addColorStop(1, 'rgba(205, 234, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFrostRuneSprite(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const r = size * 0.42;

  ctx.clearRect(0, 0, size, size);

  // Soft arcane icy-cyan radial aura
  const aura = ctx.createRadialGradient(c, c, 0, c, c, size * 0.49);
  aura.addColorStop(0, 'rgba(200, 252, 255, 0.92)');
  aura.addColorStop(0.28, 'rgba(64, 224, 255, 0.56)');
  aura.addColorStop(0.65, 'rgba(18, 138, 255, 0.20)');
  aura.addColorStop(1, 'rgba(0, 90, 220, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(c, c);
  ctx.shadowColor = '#28dcff';
  ctx.shadowBlur = size * 0.055;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer double arcane ring
  ctx.strokeStyle = 'rgba(165, 248, 255, 0.96)';
  ctx.lineWidth = size * 0.022;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(92, 226, 255, 0.78)';
  ctx.lineWidth = size * 0.011;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  // Interlocking six-pointed frost-rune hexagram
  ctx.strokeStyle = 'rgba(225, 254, 255, 0.96)';
  ctx.lineWidth = size * 0.018;
  for (let tri = 0; tri < 2; tri++) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3 - Math.PI / 2 + (tri * Math.PI) / 3;
      const px = Math.cos(a) * r * 0.76;
      const py = Math.sin(a) * r * 0.76;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Six radial frost-rune glyphs & crystalline tips
  ctx.strokeStyle = 'rgba(235, 255, 255, 0.98)';
  ctx.lineWidth = size * 0.016;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    ctx.save();
    ctx.rotate(a);
    // Main crystal spoke
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.24);
    ctx.lineTo(0, -r * 1.04);
    ctx.stroke();
    // Chevron rune barbs
    ctx.beginPath();
    ctx.moveTo(-r * 0.14, -r * 0.62);
    ctx.lineTo(0, -r * 0.80);
    ctx.lineTo(r * 0.14, -r * 0.62);
    ctx.stroke();
    // Glowing dot node between rings
    ctx.fillStyle = '#e8ffff';
    ctx.beginPath();
    ctx.arc(0, -r * 0.86, size * 0.016, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Central luminous Nordic diamond sigil
  ctx.fillStyle = 'rgba(240, 255, 255, 0.98)';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.28);
  ctx.lineTo(r * 0.19, 0);
  ctx.lineTo(0, r * 0.28);
  ctx.lineTo(-r * 0.19, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function generateProceduralTextures(maxAnisotropy = 8): ProceduralTexturePack {
  const aniso = Math.max(1, Math.min(16, maxAnisotropy));
  const snow = createSnowPBR(aniso);
  const wood = createWoodPBR(aniso);
  const bullseye = createBullseyePBR(aniso);
  const mountain = createMountainPBR(aniso);
  const pineBark = createPineBarkPBR(aniso);
  const pineNeedle = createPineNeedlePBR(aniso);
  const ice = createIcePBR(aniso);
  const leather = createLeatherPBR(aniso);
  const parka = createParkaWoolPBR(aniso);
  const fur = createFurPBR(aniso);

  return {
    snowColor: snow.color,
    snowNormal: snow.normal,
    snowRoughness: snow.roughness,
    woodColor: wood.color,
    woodNormal: wood.normal,
    woodRoughness: wood.roughness,
    bullseyeColor: bullseye.color,
    bullseyeNormal: bullseye.normal,
    bullseyeRoughness: bullseye.roughness,
    mountainColor: mountain.color,
    mountainNormal: mountain.normal,
    mountainRoughness: mountain.roughness,
    pineBarkColor: pineBark.color,
    pineBarkNormal: pineBark.normal,
    pineBarkRoughness: pineBark.roughness,
    pineNeedleColor: pineNeedle.color,
    pineNeedleNormal: pineNeedle.normal,
    pineNeedleRoughness: pineNeedle.roughness,
    iceNormal: ice.normal,
    iceRoughness: ice.roughness,
    leatherColor: leather.color,
    leatherNormal: leather.normal,
    leatherRoughness: leather.roughness,
    parkaColor: parka.color,
    parkaNormal: parka.normal,
    parkaRoughness: parka.roughness,
    furColor: fur.color,
    furNormal: fur.normal,
    furRoughness: fur.roughness,
    envEquirect: createAlpineEquirectEnv(),
    snowflakeSprite: createRadialSprite('rgba(255,255,255,1)', 'rgba(220,242,255,0.75)', 'rgba(200,235,255,0)', 64),
    glowSprite: createRadialSprite('rgba(255,232,165,0.95)', 'rgba(255,175,78,0.42)', 'rgba(255,140,40,0)', 128),
    sparkleSprite: createSparkleSprite(128),
    snowDustSprite: createSnowDustSprite(128),
    lanternPoolSprite: createRadialSprite('rgba(255,212,130,0.52)', 'rgba(255,168,72,0.22)', 'rgba(255,140,40,0)', 128),
    contactShadowSprite: createRadialSprite('rgba(16,32,58,0.52)', 'rgba(22,42,74,0.22)', 'rgba(24,46,82,0)', 128),
    frostRuneSprite: createFrostRuneSprite(256),
  };
}
