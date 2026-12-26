import * as THREE from 'three';
import { CHAPTER_THEMES, ChapterTheme, NIGHT_BLIZZARD_THEME } from './levels';
import { ProceduralTexturePack } from './textures';
import { AlpineChapter, WeatherState } from './types';

export interface EnvironmentAssets {
  pineTree: THREE.Group;
  lanternPost: THREE.Group;
}

interface WeatherVisualTarget {
  skyTop: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  auroraStrength: number;
  auroraRibbonAlpha: number;
  starOpacity: number;
  snowIntensity: number; // 0.18 (aurora motes) .. 0.42 (gentle snow) .. 1.0 (heavy blizzard)
  blizzardFactor: number; // 0..1 for swirl, wind audio boost, flake size
  lanternBase: number;
}

export class AlpineEnvironment {
  private scene: THREE.Scene;
  private textures: ProceduralTexturePack;

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimFillLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private skyMat: THREE.ShaderMaterial;
  private auroraRibbonMats: THREE.ShaderMaterial[] = [];
  private starsPoints: THREE.Points;
  private starsMat!: THREE.ShaderMaterial;

  private snowPoints: THREE.Points;
  private snowPositions: Float32Array;
  private snowSpeeds: Float32Array;
  private snowMat!: THREE.ShaderMaterial;
  private readonly maxSnowCount = 3200;
  private blizzardMode = false;
  private currentChapter: AlpineChapter = 'Dawn Frost';
  private weather: WeatherState = 'gentle_snow';
  private auroraLateGameFactor = 0;
  private auroraBossActive = false;
  private auroraPulse = 1.0;
  private auroraHueShift = 0.0;
  private readonly tmpAuroraRimCol = new THREE.Color();

  private curVis: WeatherVisualTarget;
  private tgtVis: WeatherVisualTarget;

  private breathPoints: THREE.Points;
  private breathMat!: THREE.ShaderMaterial;
  private readonly maxBreathParticles = 64;
  private breathCursor = 0;
  private breathExhaleTimer = 1.1;
  private breathBurstRemaining = 0;
  private breathBurstEmitAccum = 0;
  private breathActiveCount = 0;
  private breathData: {
    active: boolean;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    sizeStart: number;
    sizeEnd: number;
    peakAlpha: number;
    rot: number;
    vRot: number;
    life: number;
    maxLife: number;
  }[] = [];
  private tmpCamForward = new THREE.Vector3();
  private tmpCamRight = new THREE.Vector3();
  private tmpCamUp = new THREE.Vector3();

  // Low-altitude drifting alpine frost mist skimming the snowfield
  private groundMistPoints!: THREE.Points;
  private groundMistPositions!: Float32Array;
  private groundMistPhases!: Float32Array;
  private readonly groundMistCount = 140;

  // Suspended glittering diamond-dust frost motes catching sunlight & lantern glow
  private frostMotesPoints!: THREE.Points;
  private frostMotesMat!: THREE.ShaderMaterial;

  // Soft volumetric alpine sunbeams / moonbeams slanting through the pine valley
  private lightShaftMats: THREE.ShaderMaterial[] = [];

  // Wind-reactive pine trees
  private pineTrees: { obj: THREE.Group; baseYaw: number; phase: number; flex: number }[] = [];

  private lanternLights: {
    light: THREE.PointLight | null;
    baseIntensity: number;
    phase: number;
    halo: THREE.Sprite;
    baseHaloX: number;
    poolMat: THREE.MeshBasicMaterial;
    glassMat: THREE.MeshStandardMaterial;
  }[] = [];
  private readonly lanternWarmColA = new THREE.Color(0xffb454);
  private readonly lanternWarmColB = new THREE.Color(0xff8a2c);
  private readonly tmpLanternCol = new THREE.Color();
  // Dynamic uniforms for physical snow micro-glitter responding to sun/moon & warm lanterns
  private snowSparkleUniforms = {
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
    uSunColor: { value: new THREE.Color(0xfff0dd) },
    uLanternBoost: { value: 1.0 },
  };
  private time = 0;

  constructor(scene: THREE.Scene, textures: ProceduralTexturePack, assets: EnvironmentAssets, maxTextureSize = 4096) {
    this.scene = scene;
    this.textures = textures;

    // 1. Lighting & Fog
    const initTheme = CHAPTER_THEMES['Dawn Frost'];
    this.curVis = this.computeTargetVisuals('Dawn Frost', 'gentle_snow', false);
    this.tgtVis = this.cloneVisuals(this.curVis);

    this.fog = new THREE.FogExp2(initTheme.fogColor, initTheme.fogDensity);
    this.scene.fog = this.fog;

    this.hemiLight = new THREE.HemisphereLight(initTheme.hemiSky, initTheme.hemiGround, initTheme.hemiIntensity);
    this.scene.add(this.hemiLight);

    const isCoarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const shadowRes = isCoarsePointer ? 1024 : Math.min(4096, maxTextureSize);

    this.sunLight = new THREE.DirectionalLight(initTheme.sunColor, initTheme.sunIntensity);
    this.sunLight.position.set(...initTheme.sunPos);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.radius = 1.5;
    this.sunLight.shadow.camera.near = 8;
    this.sunLight.shadow.camera.far = 98;
    // Tightly frame the playable archery range (x: -22..22, z: -48..4) for razor-sharp shadows
    this.sunLight.shadow.camera.left = -22;
    this.sunLight.shadow.camera.right = 22;
    this.sunLight.shadow.camera.top = 24;
    this.sunLight.shadow.camera.bottom = -18;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.sunLight.shadow.bias = -0.00022;
    this.sunLight.shadow.normalBias = 0.015;
    this.sunLight.target.position.set(0, 0, -22);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Opposite-side cool alpine rim/fill light so shaded snow, bark, targets, and leather retain crisp sculptural form
    this.rimFillLight = new THREE.DirectionalLight(0xaad6ff, 0.72);
    this.rimFillLight.position.set(-28, 18, 24);
    this.rimFillLight.castShadow = false;
    this.scene.add(this.rimFillLight);

    // 2. Sky Dome, Shimmering 3D Aurora Borealis Curtain Ribbons, & Twinkling Starfield
    this.skyMat = this.buildSkyDome(initTheme);
    this.auroraRibbonMats = this.buildAuroraRibbons();
    this.starsPoints = this.buildStars();

    // 3. Sculpted snowy valley floor
    this.buildSnowTerrain();

    // 4. Layered 3D alpine mountain amphitheater
    this.buildMountains();

    // 5. Snow-dusted pine forest framing left, right, and far treeline (keeping center sightline clear)
    this.buildPineForest(assets.pineTree);

    // 6. Wooden split-rail fences + cozy shooting bench rail
    this.buildFences();

    // 7. Warm glowing timber lantern posts
    this.buildLanterns(assets.lanternPost);

    // 8. 3D Falling Snow, Drifting Ground Frost Mist, Diamond Dust Motes, Volumetric Light Shafts & Breath Ambiance
    const snow = this.buildFallingSnow();
    this.snowPoints = snow.points;
    this.snowPositions = snow.positions;
    this.snowSpeeds = snow.speeds;

    this.buildGroundFrostMist();
    this.buildDiamondDustMotes();
    this.lightShaftMats = this.buildLightShafts(initTheme);
    this.breathPoints = this.buildBreathMist();
  }

  private cloneVisuals(v: WeatherVisualTarget): WeatherVisualTarget {
    return {
      skyTop: v.skyTop.clone(),
      skyMid: v.skyMid.clone(),
      skyHorizon: v.skyHorizon.clone(),
      fogColor: v.fogColor.clone(),
      fogDensity: v.fogDensity,
      hemiSky: v.hemiSky.clone(),
      hemiGround: v.hemiGround.clone(),
      hemiIntensity: v.hemiIntensity,
      sunColor: v.sunColor.clone(),
      sunIntensity: v.sunIntensity,
      rimColor: v.rimColor.clone(),
      rimIntensity: v.rimIntensity,
      auroraStrength: v.auroraStrength,
      auroraRibbonAlpha: v.auroraRibbonAlpha,
      starOpacity: v.starOpacity,
      snowIntensity: v.snowIntensity,
      blizzardFactor: v.blizzardFactor,
      lanternBase: v.lanternBase,
    };
  }

  private computeTargetVisuals(
    chapter: AlpineChapter,
    weather: WeatherState,
    blizzardMode: boolean
  ): WeatherVisualTarget {
    const base = blizzardMode ? NIGHT_BLIZZARD_THEME : CHAPTER_THEMES[chapter];
    const chapterRimHex =
      chapter === 'Alpenglow Dusk'
        ? 0xffb8d4
        : chapter === 'Starlit Aurora'
        ? 0x6ef5d8
        : chapter === 'Glacier Noon'
        ? 0xbce4ff
        : chapter === 'Blizzard Summit'
        ? 0x8ec8ff
        : 0xaad6ff;
    const v: WeatherVisualTarget = {
      skyTop: new THREE.Color(base.skyTop),
      skyMid: new THREE.Color(base.skyMid),
      skyHorizon: new THREE.Color(base.skyHorizon),
      fogColor: new THREE.Color(base.fogColor),
      fogDensity: base.fogDensity,
      hemiSky: new THREE.Color(base.hemiSky),
      hemiGround: new THREE.Color(base.hemiGround),
      hemiIntensity: base.hemiIntensity,
      sunColor: new THREE.Color(base.sunColor),
      sunIntensity: base.sunIntensity,
      rimColor: new THREE.Color(blizzardMode ? 0x5cc8ff : chapterRimHex),
      rimIntensity: blizzardMode ? 0.95 : chapter === 'Starlit Aurora' ? 0.88 : 0.72,
      auroraStrength: base.auroraStrength,
      auroraRibbonAlpha: 0.0,
      starOpacity: base.starOpacity,
      snowIntensity: 0.42,
      blizzardFactor: 0.0,
      lanternBase: 18,
    };

    if (blizzardMode) {
      v.snowIntensity = 1.0;
      v.blizzardFactor = 1.0;
      v.lanternBase = 24;
      const lateAura = this.auroraLateGameFactor;
      v.auroraRibbonAlpha = weather === 'frosty_aurora' ? 0.96 : lateAura > 0.05 ? 0.72 * lateAura : 0.0;
      if (weather === 'frosty_aurora' || lateAura > 0.05) {
        v.auroraStrength = Math.max(0.75 * lateAura, weather === 'frosty_aurora' ? 1.15 : 0.0);
        v.starOpacity = Math.max(0.65 * lateAura, weather === 'frosty_aurora' ? 0.85 : 0.30);
        v.fogDensity = Math.max(0.013, base.fogDensity * 0.74);
        v.rimColor.setHex(0x64ffe0);
        v.rimIntensity = 1.05;
      } else {
        v.auroraStrength = 0.08;
      }
      return v;
    }

    if (weather === 'heavy_blizzard') {
      v.skyTop.lerp(new THREE.Color(0x132036), 0.65);
      v.skyMid.lerp(new THREE.Color(0x2c425e), 0.65);
      v.skyHorizon.lerp(new THREE.Color(0x7d98b5), 0.65);
      v.fogColor.lerp(new THREE.Color(0x6d8aa8), 0.7);
      v.fogDensity = Math.max(base.fogDensity + 0.0095, 0.0175);
      v.hemiSky.lerp(new THREE.Color(0x98b9de), 0.55);
      v.hemiIntensity = base.hemiIntensity * 0.84;
      v.sunIntensity = base.sunIntensity * 0.62;
      v.rimColor.lerp(new THREE.Color(0x88c4ff), 0.65);
      v.rimIntensity = 0.85;
      v.auroraStrength = 0.0;
      v.auroraRibbonAlpha = 0.0;
      v.starOpacity = base.starOpacity * 0.15;
      v.snowIntensity = 1.0;
      v.blizzardFactor = 0.92;
      v.lanternBase = 23;
    } else if (weather === 'frosty_aurora') {
      v.skyTop.lerp(new THREE.Color(0x030817), 0.88);
      v.skyMid.lerp(new THREE.Color(0x081933), 0.85);
      v.skyHorizon.lerp(new THREE.Color(0x163854), 0.80);
      v.fogColor.lerp(new THREE.Color(0x132c48), 0.78);
      v.fogDensity = Math.max(0.0048, base.fogDensity * 0.65);
      v.hemiSky.lerp(new THREE.Color(0x64d6cc), 0.58);
      v.hemiGround.lerp(new THREE.Color(0x1f334f), 0.58);
      v.hemiIntensity = Math.max(1.32, base.hemiIntensity * 0.88);
      v.sunColor.lerp(new THREE.Color(0x9ad8ff), 0.65);
      v.sunIntensity = Math.max(1.75, base.sunIntensity * 0.74);
      v.rimColor.lerp(new THREE.Color(0x5ef8dc), 0.72);
      v.rimIntensity = 0.96;
      v.auroraStrength = 0.88;
      v.auroraRibbonAlpha = 1.0;
      v.starOpacity = 1.0;
      v.snowIntensity = 0.22;
      v.blizzardFactor = 0.0;
      v.lanternBase = 22;
    } else {
      // gentle_snow
      v.auroraStrength = base.auroraStrength * 0.42;
      v.auroraRibbonAlpha = chapter === 'Starlit Aurora' ? 0.75 : 0.0;
      v.snowIntensity = 0.42;
      v.blizzardFactor = 0.0;
      v.lanternBase = 18;
    }

    // Late-game levels (35+), Frost Golem boss battles, & Weekly Tournament:
    // Elevate into a dramatic dynamic night sky with overhead pulsing & hue-shifting aurora borealis
    if (this.auroraLateGameFactor > 0.05) {
      const f = this.auroraLateGameFactor;
      const nightBlend = Math.min(0.92, f * 0.88);
      v.skyTop.lerp(new THREE.Color(0x020614), nightBlend);
      v.skyMid.lerp(new THREE.Color(0x071734), nightBlend * 0.92);
      v.skyHorizon.lerp(new THREE.Color(0x143558), nightBlend * 0.84);
      v.fogColor.lerp(new THREE.Color(0x122a4a), nightBlend * 0.80);
      v.fogDensity = Math.min(v.fogDensity, Math.max(0.0052, v.fogDensity * (1 - f * 0.26)));
      v.hemiSky.lerp(new THREE.Color(0x6ce4d8), f * 0.55);
      v.hemiGround.lerp(new THREE.Color(0x203454), f * 0.52);
      v.hemiIntensity = Math.max(1.34, v.hemiIntensity);
      v.sunColor.lerp(new THREE.Color(0xa2dcff), f * 0.58);
      v.sunIntensity = Math.max(1.82, v.sunIntensity);
      v.rimColor.lerp(new THREE.Color(0x5effde), f * 0.68);
      v.rimIntensity = Math.max(v.rimIntensity, 0.98 + f * 0.16);
      v.auroraStrength = Math.max(v.auroraStrength, 0.86 + f * 0.36);
      v.auroraRibbonAlpha = Math.max(v.auroraRibbonAlpha, 0.86 + f * 0.28);
      v.starOpacity = Math.max(v.starOpacity, 0.86 + f * 0.14);
      v.lanternBase = Math.max(v.lanternBase, 22);
    }

    return v;
  }

  private buildSkyDome(theme: ChapterTheme): THREE.ShaderMaterial {
    const geo = new THREE.SphereGeometry(320, 48, 28);
    const sunDir = new THREE.Vector3(...theme.sunPos).normalize();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(theme.skyTop) },
        uMid: { value: new THREE.Color(theme.skyMid) },
        uHorizon: { value: new THREE.Color(theme.skyHorizon) },
        uSunDir: { value: sunDir },
        uSunColor: { value: new THREE.Color(theme.sunColor) },
        uTime: { value: 0 },
        uAurora: { value: theme.auroraStrength },
        uPulse: { value: 1.0 },
        uHueShift: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uTime;
        uniform float uAurora;
        uniform float uPulse;
        uniform float uHueShift;
        varying vec3 vWorldDir;

        float skyHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
            mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float skyFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * skyNoise(p);
            p = p * 2.05 + vec2(11.3, 7.1);
            a *= 0.5;
          }
          return v;
        }

        vec3 auroraPalette(float t) {
          vec3 emerald = vec3(0.06, 0.74, 0.46);
          vec3 cyan    = vec3(0.08, 0.68, 0.88);
          vec3 violet  = vec3(0.46, 0.22, 0.88);
          vec3 magenta = vec3(0.84, 0.20, 0.66);
          float p = fract(t) * 4.0;
          if (p < 1.0) return mix(emerald, cyan, p);
          if (p < 2.0) return mix(cyan, violet, p - 1.0);
          if (p < 3.0) return mix(violet, magenta, p - 2.0);
          return mix(magenta, emerald, p - 3.0);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
          col = mix(col, uTop, smoothstep(0.24, 0.84, h));

          // Soft alpine atmospheric horizon band & Mie forward-scatter around sun/moon
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float sunGlow = pow(sunDot, 10.0) * 0.24 + pow(sunDot, 96.0) * 0.55;
          col += uSunColor * sunGlow * smoothstep(-0.05, 0.16, dir.y);

          // Delicate high-altitude alpine cirrus wisps drifting slowly with wind
          if (h > 0.04) {
            vec2 cloudUv = dir.xz / (h + 0.24) * 0.65;
            cloudUv.x += uTime * 0.0045;
            cloudUv.y -= uTime * 0.0018;
            float c1 = skyFbm(cloudUv * 2.2);
            float c2 = skyFbm(cloudUv * 4.6 + vec2(c1 * 1.4, -c1 * 0.9));
            float wisp = smoothstep(0.56, 0.84, c1 * 0.62 + c2 * 0.38);
            float cloudFade = smoothstep(0.04, 0.22, h) * (1.0 - smoothstep(0.62, 0.96, h));
            vec3 cloudTint = mix(uHorizon * 1.18, uSunColor * 1.12, 0.35 + 0.45 * pow(sunDot, 3.0));
            col = mix(col, cloudTint, wisp * cloudFade * 0.28);
          }

          // Dynamic pulsing & hue-shifting northern-lights dome glow across upper sky
          if (uAurora > 0.01 && dir.z < 0.45 && h > 0.06 && h < 0.88) {
            float foldA = sin(dir.x * 4.5 + uTime * 0.38 + sin(dir.z * 3.0 - uTime * 0.18) * 0.72) * 0.5 + 0.5;
            float foldB = sin(dir.x * 8.8 - uTime * 0.28 + dir.z * 2.6) * 0.5 + 0.5;
            float band = smoothstep(0.08, 0.26, h) * (1.0 - smoothstep(0.46, 0.84, h));
            float glow = pow(foldA * 0.58 + foldB * 0.42, 2.0) * band;
            float hueT = fract(uHueShift + smoothstep(0.14, 0.70, h) * 0.42 + dir.x * 0.12);
            vec3 skyAura = auroraPalette(hueT);
            col += skyAura * glow * 0.32 * uAurora * uPulse;
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    this.scene.add(mesh);
    return mat;
  }

  private buildAuroraRibbons(): THREE.ShaderMaterial[] {
    const ribbonConfigs = [
      // Foreground sweeping emerald-green to turquoise-cyan curtain
      {
        width: 235,
        height: 46,
        y: 44,
        z: -134,
        tiltX: 0.18,
        speed: 0.54,
        phase: 0.4,
        waveAmp: 10.5,
        intensity: 0.62,
        hueOffset: 0.0,
        colorLow: new THREE.Color(0x0ee882),
        colorMid: new THREE.Color(0x14b8e8),
        colorHigh: new THREE.Color(0x8836e8),
      },
      // Mid-sky counter-flowing cyan-emerald to vivid violet-magenta curtain
      {
        width: 265,
        height: 54,
        y: 58,
        z: -162,
        tiltX: 0.24,
        speed: 0.42,
        phase: 2.3,
        waveAmp: 13.0,
        intensity: 0.56,
        hueOffset: 0.22,
        colorLow: new THREE.Color(0x18e0a4),
        colorMid: new THREE.Color(0x2d8cff),
        colorHigh: new THREE.Color(0xd632a8),
      },
      // High zenith ethereal violet-magenta & emerald veil
      {
        width: 285,
        height: 46,
        y: 72,
        z: -188,
        tiltX: 0.30,
        speed: 0.66,
        phase: 4.5,
        waveAmp: 11.5,
        intensity: 0.48,
        hueOffset: 0.48,
        colorLow: new THREE.Color(0x12d890),
        colorMid: new THREE.Color(0x6e44f5),
        colorHigh: new THREE.Color(0xe63eb6),
      },
      // Overhead dramatic crown ribbon arching high above the winter valley
      {
        width: 250,
        height: 40,
        y: 54,
        z: -108,
        tiltX: 0.36,
        speed: 0.72,
        phase: 1.4,
        waveAmp: 9.5,
        intensity: 0.46,
        hueOffset: 0.72,
        colorLow: new THREE.Color(0x1ef2a8),
        colorMid: new THREE.Color(0x40b8ff),
        colorHigh: new THREE.Color(0xf044c2),
      },
    ];

    const mats: THREE.ShaderMaterial[] = [];

    for (const cfg of ribbonConfigs) {
      const geo = new THREE.PlaneGeometry(cfg.width, cfg.height, 84, 16);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const normX = x / (cfg.width * 0.5); // -1..1
        // Curve gently into a grand northern amphitheater arc wrapping above the peaks
        const arcZ = normX * normX * 44 + Math.sin(normX * Math.PI * 1.6 + cfg.phase) * 9.5;
        const arcY = y + Math.cos(normX * Math.PI * 0.75) * 7.5 + Math.sin(normX * Math.PI * 2.1 + cfg.phase) * 3.0;
        pos.setXYZ(i, x, arcY, arcZ);
      }
      geo.computeVertexNormals();

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        fog: false,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0 },
          uSpeed: { value: cfg.speed },
          uPhase: { value: cfg.phase },
          uWaveAmp: { value: cfg.waveAmp },
          uIntensity: { value: cfg.intensity },
          uPulse: { value: 1.0 },
          uHueShift: { value: 0.0 },
          uHueOffset: { value: cfg.hueOffset },
          uColorLow: { value: cfg.colorLow },
          uColorMid: { value: cfg.colorMid },
          uColorHigh: { value: cfg.colorHigh },
        },
        vertexShader: `
          uniform float uTime;
          uniform float uSpeed;
          uniform float uPhase;
          uniform float uWaveAmp;
          varying vec2 vUv;
          varying float vWave;
          void main() {
            vUv = uv;
            vec3 p = position;
            float t = uTime * uSpeed + uPhase;
            float w1 = sin(uv.x * 10.5 + t * 1.15);
            float w2 = cos(uv.x * 19.0 - t * 0.82 + uv.y * 1.6);
            float w3 = sin(uv.x * 5.2 - t * 0.48);
            float disp = (w1 * 0.55 + w2 * 0.25 + w3 * 0.20) * uWaveAmp;
            p.z += disp * (0.45 + uv.y * 0.85);
            p.y += sin(uv.x * 7.5 + t * 0.7) * 3.2 * (0.35 + uv.y * 0.65);
            vWave = w1 * 0.5 + 0.5;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uOpacity;
          uniform float uSpeed;
          uniform float uPhase;
          uniform float uIntensity;
          uniform float uPulse;
          uniform float uHueShift;
          uniform float uHueOffset;
          uniform vec3 uColorLow;
          uniform vec3 uColorMid;
          uniform vec3 uColorHigh;
          varying vec2 vUv;
          varying float vWave;

          vec3 auroraSpectrum(float t) {
            vec3 emerald = vec3(0.06, 0.92, 0.52);
            vec3 cyan    = vec3(0.10, 0.78, 0.98);
            vec3 violet  = vec3(0.56, 0.24, 0.96);
            vec3 magenta = vec3(0.94, 0.24, 0.74);
            float p = fract(t) * 4.0;
            if (p < 1.0) return mix(emerald, cyan, p);
            if (p < 2.0) return mix(cyan, violet, p - 1.0);
            if (p < 3.0) return mix(violet, magenta, p - 2.0);
            return mix(magenta, emerald, p - 3.0);
          }

          void main() {
            if (uOpacity <= 0.004) discard;
            float t = uTime * uSpeed + uPhase;

            // Crisp vertical magnetic curtain rays & rippling folds
            float fold = sin(vUv.x * 11.0 + t * 0.75) * 0.5 + 0.5;
            float ray1 = sin(vUv.x * 42.0 + t * 1.35 + sin(vUv.x * 9.0 - t * 0.6) * 2.4) * 0.5 + 0.5;
            float ray2 = sin(vUv.x * 86.0 - t * 2.15 + vUv.y * 2.6) * 0.5 + 0.5;
            float curtain = pow(ray1 * 0.62 + ray2 * 0.38, 2.0) * (0.38 + 0.62 * fold);

            // Soft horizontal edge feathering & luminous emerald lower fringe fading upward
            float edgeX = smoothstep(0.0, 0.15, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));
            float lowerFringe = smoothstep(0.0, 0.14, vUv.y);
            float upperFade = pow(max(0.0, 1.0 - smoothstep(0.16, 1.0, vUv.y)), 1.42);
            float verticalProfile = lowerFringe * upperFade;

            // Base emerald -> cyan -> violet-magenta gradient blended with smooth dynamic hue-shift
            float lowerRim = exp(-pow((vUv.y - 0.14) / 0.09, 2.0)) * 0.45;
            vec3 baseGrad = mix(uColorLow, uColorMid, smoothstep(0.12, 0.48, vUv.y));
            baseGrad = mix(baseGrad, uColorHigh, smoothstep(0.42, 0.86, vUv.y));
            vec3 shiftedGrad = auroraSpectrum(uHueShift + uHueOffset + vUv.y * 0.46 + vUv.x * 0.22);
            vec3 grad = mix(baseGrad, shiftedGrad, 0.62);
            grad = mix(grad, uColorLow, vWave * 0.14 * (1.0 - vUv.y));

            float shimmer = 0.74 + 0.26 * sin(t * 2.5 + vUv.x * 16.0);
            float alpha = (verticalProfile * (0.20 + 0.94 * curtain) + lowerRim * (0.28 + 0.72 * ray1))
              * edgeX * shimmer * uOpacity * uIntensity * uPulse;

            // Keep color intensity saturated and below bloom blowout threshold
            gl_FragColor = vec4(grad * (0.60 + 0.36 * curtain), clamp(alpha, 0.0, 0.62));
          }
        `,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, cfg.y, cfg.z);
      mesh.rotation.x = cfg.tiltX;
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      mats.push(mat);
    }

    return mats;
  }

  private buildStars(): THREE.Points {
    const count = 880;
    const pos = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color(0xd8f0ff),
      new THREE.Color(0xffffff),
      new THREE.Color(0xffe9c4),
      new THREE.Color(0xaed8ff),
    ];

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.45;
      const r = 285;
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.cos(phi) * r;
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
      sizes[i] = 1.1 + Math.pow(Math.random(), 2.2) * 3.4;
      phases[i] = Math.random() * Math.PI * 2;
      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    this.starsMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.25 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        attribute vec3 aColor;
        uniform float uTime;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vColor = aColor;
          vTwinkle = 0.65 + 0.35 * sin(uTime * 2.2 + aPhase * 3.1);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (260.0 / max(1.0, -mv.z)) * (0.85 + 0.25 * vTwinkle), 1.2, 7.5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 5.2);
          float halo = (1.0 - smoothstep(0.15, 1.0, d)) * 0.35;
          float alpha = (core + halo) * vTwinkle * uOpacity;
          gl_FragColor = vec4(vColor * (1.0 + core * 0.45), alpha);
        }
      `,
    });

    const pts = new THREE.Points(geo, this.starsMat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    return pts;
  }

  private buildSnowTerrain(): void {
    const geo = new THREE.PlaneGeometry(210, 210, 128, 128);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);

      // Flat, clean shooting range in the middle (|x| < 14, z in [-54, 8])
      // Rising gently into rolling snowy embankments along the flanks and back
      const flankDist = Math.max(0, Math.abs(x) - 14);
      const bankRise = Math.min(9.2, Math.pow(flankDist * 0.065, 1.32) * 1.18);
      const farRise = z < -58 ? Math.min(9.8, Math.pow((-58 - z) * 0.06, 1.3) * 1.32) : 0;
      const gentleDrift =
        Math.sin(x * 0.08 + z * 0.05) * 0.34 +
        Math.cos(x * 0.17 - z * 0.12) * 0.18 +
        Math.sin(x * 0.34 + z * 0.28) * 0.05;

      // Flatten right around player stand (x~0, z~0) and main target lanes
      const rangeWeight = Math.min(1, Math.max(0, (Math.abs(x) - 10) / 10));
      const y = bankRise + farRise + gentleDrift * (0.24 + 0.76 * rangeWeight);
      pos.setY(i, y);
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.snowColor,
      normalMap: this.textures.snowNormal,
      normalScale: new THREE.Vector2(1.75, 1.75),
      roughnessMap: this.textures.snowRoughness,
      roughness: 0.62,
      metalness: 0.05,
      envMapIntensity: 1.12,
    });
    // Physical dual-scale snow micro-glitter catching sun/moon half-vector & warm flank lanterns
    mat.customProgramCacheKey = () => 'alpine-snow-sparkle-v4';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = this.snowSparkleUniforms.uSunDir;
      shader.uniforms.uSunColor = this.snowSparkleUniforms.uSunColor;
      shader.uniforms.uLanternBoost = this.snowSparkleUniforms.uLanternBoost;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vSnowWorldPos;
           varying vec3 vSnowWorldNormal;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vSnowWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vSnowWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform vec3 uSunDir;
           uniform vec3 uSunColor;
           uniform float uLanternBoost;
           varying vec3 vSnowWorldPos;
           varying vec3 vSnowWorldNormal;
           float snowGlintHash(vec2 p) {
             return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
           }
           vec3 snowFacetNormal(vec2 cell) {
             float a = snowGlintHash(cell + 3.1) * 6.2831853;
             float t = snowGlintHash(cell + 17.7) * 0.62;
             return normalize(vec3(cos(a) * t, 1.0, sin(a) * t));
           }`
        )
        .replace(
          '#include <dithering_fragment>',
          `vec3 viewDirW = normalize(cameraPosition - vSnowWorldPos);
           vec3 sunDirW = normalize(uSunDir);
           vec3 halfSun = normalize(sunDirW + viewDirW);
           float distToCam = length(cameraPosition - vSnowWorldPos);
           float distFade = 1.0 - smoothstep(4.0, 56.0, distToCam);

           // Fine micro-diamond ice-crystal facets aligned with sun/moon half-vector
           vec2 spUvA = vSnowWorldPos.xz * 54.0;
           vec2 cellA = floor(spUvA);
           float dotA = 1.0 - smoothstep(0.04, 0.30, length(fract(spUvA) - 0.5));
           float rndA = snowGlintHash(cellA);
           vec3 fNormA = snowFacetNormal(cellA);
           float specA = pow(max(dot(fNormA, halfSun), 0.0), 42.0);
           float glintA = step(0.90, rndA) * dotA * specA * distFade * 1.45;

           // Medium wind-glazed snow crust glints
           vec2 spUvB = vSnowWorldPos.xz * 22.0 + vec2(7.3, 13.1);
           vec2 cellB = floor(spUvB);
           float dotB = 1.0 - smoothstep(0.04, 0.28, length(fract(spUvB) - 0.5));
           float rndB = snowGlintHash(cellB);
           vec3 fNormB = snowFacetNormal(cellB + 29.4);
           float specB = pow(max(dot(fNormB, halfSun), 0.0), 28.0);
           float glintB = step(0.92, rndB) * dotB * specB * distFade * 0.92;

           // Warm golden micro-glints catching the 6 flank timber lanterns along the range
           float lx = abs(vSnowWorldPos.x) - 10.55;
           float lz0 = vSnowWorldPos.z + 9.5;
           float lz1 = vSnowWorldPos.z + 24.0;
           float lz2 = vSnowWorldPos.z + 40.0;
           float lProx =
             exp(-(lx * lx + lz0 * lz0) * 0.048) +
             exp(-(lx * lx + lz1 * lz1) * 0.048) +
             exp(-(lx * lx + lz2 * lz2) * 0.048);
           float lGlint = step(0.86, rndA) * dotA * pow(max(dot(fNormA, viewDirW), 0.0), 10.0) * lProx * uLanternBoost * 1.35;

           // Crisp grazing-angle alpine frost rim sheen
           float fresnel = pow(1.0 - max(dot(normalize(vSnowWorldNormal), viewDirW), 0.0), 3.4);
           vec3 sunGlintCol = mix(vec3(0.90, 0.97, 1.0), uSunColor * 1.15, 0.45);
           gl_FragColor.rgb += vec3(0.76, 0.91, 1.0) * fresnel * 0.095 * distFade;
           gl_FragColor.rgb += sunGlintCol * (glintA + glintB);
           gl_FragColor.rgb += vec3(1.0, 0.78, 0.42) * lGlint;
           #include <dithering_fragment>`
        );
    };

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 0, -45);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private buildMountains(): void {
    // Organic panoramic alpine ridge ranges with irregular peaks, craggy rock/snow PBR, and slope shading
    const createRidgeRange = (
      width: number,
      depth: number,
      zCenter: number,
      maxHeight: number,
      seed: number,
      snowLine: number,
      segX = 152,
      segZ = 40
    ) => {
      const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position as THREE.BufferAttribute;

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const u = x / (width * 0.5); // -1..1
        const v = (z + depth * 0.5) / depth; // 0 (back) .. 1 (front)

        // Subtle amphitheater curve around the alpine valley
        const arcZ = z + u * u * 30;

        // Smooth front-to-back mountain silhouette envelope
        const edgeEnv = Math.sin(Math.max(0, Math.min(1, v)) * Math.PI);
        const ridgeProfile = Math.pow(edgeEnv, 1.42);

        // Domain-warped organic multi-frequency ridged noise (crisp alpine peaks & gullies)
        const wx = x * 0.023 + Math.sin(z * 0.031 + seed) * 1.85;
        const wz = z * 0.029 + Math.cos(x * 0.019 - seed) * 1.55;

        const n1 = 1 - Math.abs(Math.sin(wx * 1.13 + wz * 0.71 + seed));
        const n2 = 1 - Math.abs(Math.sin(wx * 2.37 - wz * 1.89 + seed * 2.1));
        const n3 = 1 - Math.abs(Math.cos(wx * 4.73 + wz * 3.41 - seed * 1.3));
        const n4 = 0.5 + 0.5 * Math.sin(wx * 8.4 - wz * 6.9 + seed * 3.7);

        const massifShape = 0.50 + 0.50 * Math.pow(Math.sin(u * 2.4 + seed * 0.8) * 0.5 + 0.5, 0.82);
        const h =
          maxHeight *
          ridgeProfile *
          massifShape *
          (Math.pow(n1, 1.68) * 0.48 + Math.pow(n2, 1.92) * 0.30 + Math.pow(n3, 1.85) * 0.15 + n4 * 0.07);

        pos.setXYZ(i, x, Math.max(-1.2, h - 1.2), arcZ);
      }

      geo.computeVertexNormals();

      // Slope & elevation vertex coloring: crisp alpine granite cliffs + snow-draped upper ridges
      const norm = geo.attributes.normal as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const ny = norm.getY(i);
        const hNorm = Math.max(0, Math.min(1, y / (maxHeight * 0.74)));

        const snowWeight = Math.max(0, Math.min(1, (ny - 0.52) * 2.9 + (hNorm - snowLine) * 1.9));
        const rockR = 0.20 + hNorm * 0.07;
        const rockG = 0.25 + hNorm * 0.09;
        const rockB = 0.36 + hNorm * 0.12;

        const snowR = 0.88 + hNorm * 0.11;
        const snowG = 0.92 + hNorm * 0.07;
        const snowB = 0.99;

        colors[i * 3] = rockR + (snowR - rockR) * snowWeight;
        colors[i * 3 + 1] = rockG + (snowG - rockG) * snowWeight;
        colors[i * 3 + 2] = rockB + (snowB - rockB) * snowWeight;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: this.textures.mountainColor,
        normalMap: this.textures.mountainNormal,
        normalScale: new THREE.Vector2(1.72, 1.72),
        roughnessMap: this.textures.mountainRoughness,
        roughness: 0.84,
        metalness: 0.04,
        envMapIntensity: 0.78,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, 0, zCenter);
      this.scene.add(mesh);
    };

    // Mid-distance alpine foothills ridge
    createRidgeRange(270, 56, -108, 35, 1.3, 0.42, 144, 36);
    // Towering snow-draped mid massif behind it
    createRidgeRange(360, 82, -162, 68, 4.9, 0.28, 160, 42);
    // Vast distant glacial horizon peaks for deep atmospheric parallax
    createRidgeRange(440, 96, -222, 96, 8.7, 0.20, 144, 34);
  }

  private buildPineForest(template: THREE.Group): void {
    // Upgrade pine tree template materials once with furrowed bark, layered pine needles & sparkling snow PBR
    const barkMat = new THREE.MeshStandardMaterial({
      color: 0xd8c8b8,
      map: this.textures.pineBarkColor,
      normalMap: this.textures.pineBarkNormal,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: this.textures.pineBarkRoughness,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.55,
    });
    const needleMat = new THREE.MeshStandardMaterial({
      color: 0xcbe2d4,
      map: this.textures.pineNeedleColor,
      normalMap: this.textures.pineNeedleNormal,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: this.textures.pineNeedleRoughness,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.65,
    });
    const pineSnowMat = new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      map: this.textures.snowColor,
      normalMap: this.textures.snowNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.textures.snowRoughness,
      roughness: 0.68,
      metalness: 0.03,
      envMapIntensity: 0.9,
    });

    const styledTemplate = template.clone(true);
    styledTemplate.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mName = (mesh.material as THREE.Material | undefined)?.name || '';
      if (mName === 'PineBark' || mesh.name.includes('Trunk')) {
        mesh.material = barkMat;
      } else if (mName === 'PineSnow' || mesh.name.includes('Snow')) {
        mesh.material = pineSnowMat;
      } else {
        mesh.material = needleMat;
      }
    });

    const placements: [number, number, number][] = [];
    // Left flank treeline
    for (let i = 0; i < 16; i++) {
      const z = -6 - i * 4.4 + Math.sin(i * 2.1) * 1.6;
      const x = -15.5 - (i % 3) * 4.8 - Math.abs(Math.sin(i * 1.7)) * 4.5;
      const s = 0.85 + (i % 4) * 0.22;
      placements.push([x, z, s]);
    }
    // Right flank treeline
    for (let i = 0; i < 16; i++) {
      const z = -7 - i * 4.4 + Math.cos(i * 1.9) * 1.6;
      const x = 15.5 + (i % 3) * 4.8 + Math.abs(Math.cos(i * 1.3)) * 4.5;
      const s = 0.88 + ((i + 1) % 4) * 0.21;
      placements.push([x, z, s]);
    }
    // Far back valley treeline (behind targets at z = -60..-74)
    for (let i = -7; i <= 7; i++) {
      const x = i * 4.6 + Math.sin(i * 2.5) * 1.2;
      const z = -62 - Math.abs(Math.cos(i * 1.4)) * 10;
      const s = 1.05 + (Math.abs(i) % 3) * 0.24;
      placements.push([x, z, s]);
    }

    for (let i = 0; i < placements.length; i++) {
      const [x, z, s] = placements[i];
      const tree = styledTemplate.clone(true);
      tree.position.set(x, -0.1, z);
      tree.scale.setScalar(s);
      const baseYaw = (i * 1.618) % (Math.PI * 2);
      tree.rotation.y = baseYaw;
      tree.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = Math.abs(z) < 55;
          obj.receiveShadow = true;
        }
      });
      this.scene.add(tree);
      this.pineTrees.push({
        obj: tree,
        baseYaw,
        phase: i * 0.93 + x * 0.17 + z * 0.11,
        flex: 0.72 + (s - 0.8) * 0.48,
      });
    }
  }

  private buildFences(): void {
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodColor,
      normalMap: this.textures.woodNormal,
      normalScale: new THREE.Vector2(1.38, 1.38),
      roughnessMap: this.textures.woodRoughness,
      roughness: 0.78,
      metalness: 0.03,
      envMapIntensity: 0.75,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x262d38,
      roughness: 0.36,
      metalness: 0.84,
      envMapIntensity: 1.25,
    });
    const snowCapMat = new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      map: this.textures.snowColor,
      normalMap: this.textures.snowNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.textures.snowRoughness,
      roughness: 0.64,
      envMapIntensity: 0.94,
    });

    // Sculpted octagonal chamfered timber posts, rounded split-rail logs, wrought-iron bands & pillow snow caps
    const postGeo = new THREE.CylinderGeometry(0.105, 0.13, 1.38, 8);
    const collarGeo = new THREE.CylinderGeometry(0.118, 0.118, 0.08, 8);
    const railGeo = new THREE.CylinderGeometry(0.052, 0.058, 5.15, 8);
    railGeo.rotateX(Math.PI / 2);
    const capGeo = new THREE.SphereGeometry(0.145, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
    capGeo.scale(1.05, 0.58, 1.05);

    const railSnowGeo = new THREE.CylinderGeometry(0.042, 0.048, 4.9, 6);
    railSnowGeo.rotateX(Math.PI / 2);
    railSnowGeo.scale(1.1, 0.45, 1.0);

    for (const side of [-1, 1]) {
      const x = side * 12.6;
      for (let z = -4; z >= -52; z -= 5.0) {
        const post = new THREE.Mesh(postGeo, woodMat);
        post.position.set(x, 0.64, z);
        post.rotation.y = ((z * 0.37) % Math.PI);
        post.castShadow = Math.abs(z) < 42;
        post.receiveShadow = true;
        this.scene.add(post);

        const collar = new THREE.Mesh(collarGeo, ironMat);
        collar.position.set(x, 1.18, z);
        this.scene.add(collar);

        const cap = new THREE.Mesh(capGeo, snowCapMat);
        cap.position.set(x, 1.31, z);
        this.scene.add(cap);

        if (z > -52) {
          for (const ry of [0.46, 0.96]) {
            const rail = new THREE.Mesh(railGeo, woodMat);
            rail.position.set(x, ry, z - 2.5);
            rail.castShadow = Math.abs(z) < 42;
            rail.receiveShadow = true;
            this.scene.add(rail);
          }
          // Soft snow drift resting along the upper fence rail
          const rSnow = new THREE.Mesh(railSnowGeo, snowCapMat);
          rSnow.position.set(x, 1.015, z - 2.5);
          this.scene.add(rSnow);
        }
      }
    }

    // Cozy sculpted timber shooting bench rail right in front of the archer (below sightline)
    const frontBeamGeo = new THREE.CylinderGeometry(0.095, 0.105, 8.6, 10);
    frontBeamGeo.rotateZ(Math.PI / 2);
    const frontRail = new THREE.Mesh(frontBeamGeo, woodMat);
    frontRail.position.set(0, 0.54, -3.2);
    frontRail.receiveShadow = true;
    frontRail.castShadow = true;
    this.scene.add(frontRail);

    // Support timber posts & wrought-iron straps under the front shooting rail
    const supportGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.68, 8);
    const strapGeo = new THREE.CylinderGeometry(0.108, 0.108, 0.10, 10);
    strapGeo.rotateZ(Math.PI / 2);
    for (const sx of [-3.4, -1.6, 1.6, 3.4]) {
      const sup = new THREE.Mesh(supportGeo, woodMat);
      sup.position.set(sx, 0.25, -3.2);
      sup.castShadow = true;
      sup.receiveShadow = true;
      this.scene.add(sup);

      const strap = new THREE.Mesh(strapGeo, ironMat);
      strap.position.set(sx, 0.54, -3.2);
      this.scene.add(strap);
    }

    // Pillowy snow patches perched along the front shooting rail
    const frontSnowGeo = new THREE.SphereGeometry(0.11, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    frontSnowGeo.scale(7.5, 0.42, 0.95);
    for (const bx of [-2.4, 0.1, 2.5]) {
      const patch = new THREE.Mesh(frontSnowGeo, snowCapMat);
      patch.position.set(bx, 0.615, -3.2);
      this.scene.add(patch);
    }

    // Snow-dusted alpine granite boulders flanking the range embankments for rich foreground/midground depth
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x5c6b7e,
      map: this.textures.mountainColor,
      normalMap: this.textures.mountainNormal,
      normalScale: new THREE.Vector2(1.6, 1.6),
      roughnessMap: this.textures.mountainRoughness,
      roughness: 0.86,
      metalness: 0.05,
      envMapIntensity: 0.72,
    });
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 2);
    const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rPos.count; i++) {
      const vx = rPos.getX(i);
      const vy = rPos.getY(i);
      const vz = rPos.getZ(i);
      const n = 1.0 + 0.18 * Math.sin(vx * 3.7 + vy * 2.9) + 0.12 * Math.cos(vz * 4.3 - vx * 2.1);
      rPos.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
    }
    rockGeo.computeVertexNormals();

    const boulderCapGeo = new THREE.SphereGeometry(0.88, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48);
    boulderCapGeo.scale(1.05, 0.52, 1.05);

    const boulderSpots: [number, number, number, number][] = [
      [-13.8, -7.2, 0.95, 0.4],
      [14.2, -8.8, 1.15, 1.8],
      [-14.6, -18.5, 1.35, 2.5],
      [13.9, -20.2, 1.05, 0.9],
      [-15.2, -33.0, 1.55, 3.1],
      [15.0, -35.5, 1.45, 4.2],
      [-13.6, -47.0, 1.25, 1.2],
      [14.4, -49.0, 1.35, 5.1],
    ];
    for (const [bx, bz, bs, byaw] of boulderSpots) {
      const grp = new THREE.Group();
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.castShadow = Math.abs(bz) < 40;
      rock.receiveShadow = true;
      grp.add(rock);

      const bCap = new THREE.Mesh(boulderCapGeo, snowCapMat);
      bCap.position.set(0, 0.34, 0);
      grp.add(bCap);

      grp.position.set(bx, 0.18 * bs, bz);
      grp.scale.setScalar(bs);
      grp.rotation.y = byaw;
      this.scene.add(grp);
    }
  }

  private buildLanterns(template: THREE.Group): void {
    const postWoodMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodColor,
      normalMap: this.textures.woodNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: this.textures.woodRoughness,
      roughness: 0.76,
      envMapIntensity: 0.78,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x262c36,
      roughness: 0.28,
      metalness: 0.88,
      envMapIntensity: 1.4,
    });
    const postSnowMat = new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      map: this.textures.snowColor,
      normalMap: this.textures.snowNormal,
      roughnessMap: this.textures.snowRoughness,
      roughness: 0.64,
    });
    const baseGlassMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c8,
      emissive: 0xffae42,
      emissiveIntensity: 2.15,
      roughness: 0.16,
      metalness: 0.05,
    });

    const styledPost = template.clone(true);
    styledPost.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mName = (mesh.material as THREE.Material | undefined)?.name || '';
      if (mName === 'PostTimber') mesh.material = postWoodMat;
      else if (mName === 'LanternIron') mesh.material = ironMat;
      else if (mName === 'PostSnow') mesh.material = postSnowMat;
      else if (mName === 'LanternGlow' || mesh.name.includes('Glass')) mesh.material = baseGlassMat;
    });

    const spots: { x: number; z: number; rotY: number; hasLight: boolean }[] = [
      { x: -11.4, z: -9.5, rotY: 0, hasLight: true },
      { x: 11.4, z: -9.5, rotY: Math.PI, hasLight: true },
      { x: -12.0, z: -24.0, rotY: 0, hasLight: false },
      { x: 12.0, z: -24.0, rotY: Math.PI, hasLight: false },
      { x: -12.4, z: -40.0, rotY: 0, hasLight: false },
      { x: 12.4, z: -40.0, rotY: Math.PI, hasLight: false },
    ];

    const poolGeo = new THREE.PlaneGeometry(7.2, 7.2);
    poolGeo.rotateX(-Math.PI / 2);

    spots.forEach((s, idx) => {
      const post = styledPost.clone(true);
      const glassMat = baseGlassMat.clone();
      post.position.set(s.x, 0, s.z);
      post.rotation.y = s.rotY;
      post.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (mesh.material === baseGlassMat) {
            mesh.material = glassMat;
          }
          mesh.castShadow = Math.abs(s.z) < 35;
          mesh.receiveShadow = true;
        }
      });
      this.scene.add(post);

      // Hanging lantern bulb world coordinate
      const lx = s.x + (s.rotY === 0 ? 0.85 : -0.85);
      const ly = 2.62;
      const lz = s.z;

      let light: THREE.PointLight | null = null;
      if (s.hasLight) {
        light = new THREE.PointLight(0xffb454, 18, 28, 1.6);
        light.position.set(lx, ly, lz);
        this.scene.add(light);
      }

      const haloMat = new THREE.SpriteMaterial({
        map: this.textures.glowSprite,
        color: 0xffc86e,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(lx, ly, lz);
      halo.scale.set(2.5, 2.5, 1);
      this.scene.add(halo);

      // Warm golden light-pool decal cast onto the snow below every lantern
      const poolMat = new THREE.MeshBasicMaterial({
        map: this.textures.lanternPoolSprite,
        color: 0xffbe66,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.position.set(lx, 0.05, lz);
      this.scene.add(pool);

      this.lanternLights.push({
        light,
        baseIntensity: 18,
        phase: idx * 1.37,
        halo,
        baseHaloX: lx,
        poolMat,
        glassMat,
      });
    });
  }

  private buildFallingSnow(): {
    points: THREE.Points;
    positions: Float32Array;
    speeds: Float32Array;
  } {
    const positions = new Float32Array(this.maxSnowCount * 3);
    const speeds = new Float32Array(this.maxSnowCount);
    const sizes = new Float32Array(this.maxSnowCount);
    const phases = new Float32Array(this.maxSnowCount);
    const initialCount = Math.round(this.maxSnowCount * 0.42);

    for (let i = 0; i < this.maxSnowCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 66;
      positions[i * 3 + 1] = i < initialCount ? Math.random() * 28 : -999;
      positions[i * 3 + 2] = 4 - Math.random() * 68;
      speeds[i] = 1.6 + Math.random() * 2.6;
      sizes[i] = 0.65 + Math.pow(Math.random(), 1.6) * 1.15;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.snowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uMap: { value: this.textures.snowflakeSprite },
        uColor: { value: new THREE.Color(0xf2f8ff) },
        uOpacity: { value: 0.82 },
        uSizeScale: { value: 1.0 },
        uTime: { value: 0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        uniform float uSizeScale;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mv.z);
          float nearFade = smoothstep(1.2, 4.0, dist);
          float farFade = 1.0 - smoothstep(46.0, 68.0, dist);
          float shimmer = 0.86 + 0.14 * sin(uTime * 2.6 + aPhase);
          vAlpha = nearFade * farFade * shimmer;
          gl_PointSize = clamp(aSize * uSizeScale * (115.0 / dist), 1.5, 16.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float a = tex.a * uOpacity * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor * tex.rgb, a);
        }
      `,
    });

    const points = new THREE.Points(geo, this.snowMat);
    points.frustumCulled = false;
    this.scene.add(points);
    return { points, positions, speeds };
  }

  private buildGroundFrostMist(): void {
    const count = this.groundMistCount;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 52;
      positions[i * 3 + 1] = 0.35 + Math.random() * 2.1;
      positions[i * 3 + 2] = -3 - Math.random() * 54;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: 0xdcf0ff,
      size: 4.4,
      map: this.textures.snowDustSprite,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.groundMistPositions = positions;
    this.groundMistPhases = phases;
    this.groundMistPoints = new THREE.Points(geo, mat);
    this.groundMistPoints.frustumCulled = false;
    this.scene.add(this.groundMistPoints);
  }

  private buildDiamondDustMotes(): void {
    const count = 160;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 34;
      positions[i * 3 + 1] = 0.8 + Math.random() * 11.5;
      positions[i * 3 + 2] = -4 - Math.random() * 44;
      phases[i] = Math.random() * Math.PI * 2;
      sizes[i] = 0.9 + Math.random() * 1.8;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    this.frostMotesMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uWind: { value: 0.4 },
        uColor: { value: new THREE.Color(0xcff4ff) },
        uOpacity: { value: 0.52 },
      },
      vertexShader: `
        attribute float aPhase;
        attribute float aSize;
        uniform float uTime;
        uniform float uWind;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.55 + aPhase) * 1.2 + mod(uTime * uWind * 0.35 + aPhase * 5.0, 34.0) - 17.0;
          p.x = mod(p.x + 17.0, 34.0) - 17.0;
          p.y += cos(uTime * 0.72 + aPhase * 1.7) * 0.45;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float dist = max(1.0, -mv.z);
          float pulse = pow(0.5 + 0.5 * sin(uTime * 3.4 + aPhase * 4.3), 2.6);
          vTwinkle = pulse * smoothstep(2.0, 7.0, dist) * (1.0 - smoothstep(32.0, 48.0, dist));
          gl_PointSize = clamp(aSize * (80.0 / dist) * (0.7 + 0.5 * pulse), 1.5, 8.5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vTwinkle;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float core = exp(-d * d * 5.5);
          float crossGlow = max(exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 4.0), exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 4.0)) * 0.55;
          float alpha = (core + crossGlow) * vTwinkle * uOpacity;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(uColor * (1.1 + core * 0.4), alpha);
        }
      `,
    });

    this.frostMotesPoints = new THREE.Points(geo, this.frostMotesMat);
    this.frostMotesPoints.frustumCulled = false;
    this.scene.add(this.frostMotesPoints);
  }

  private buildBreathMist(): THREE.Points {
    const count = this.maxBreathParticles;
    const pos = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const rots = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      pos[i * 3 + 1] = -999;
      sizes[i] = 0.01;
      alphas[i] = 0;
      rots[i] = Math.random() * Math.PI * 2;
      this.breathData.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        sizeStart: 0.24,
        sizeEnd: 0.85,
        peakAlpha: 0.22,
        rot: rots[i],
        vRot: (Math.random() - 0.5) * 0.9,
        life: 0,
        maxLife: 1.8,
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aRot', new THREE.BufferAttribute(rots, 1));

    this.breathMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: false,
      uniforms: {
        uMap: { value: this.textures.snowDustSprite },
        uColor: { value: new THREE.Color(0xe6f5ff) },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aRot;
        varying float vAlpha;
        varying float vRot;
        void main() {
          vAlpha = aAlpha;
          vRot = aRot;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(0.35, -mv.z);
          gl_PointSize = clamp(aSize * (250.0 / dist), 0.0, 210.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying float vAlpha;
        varying float vRot;
        void main() {
          if (vAlpha <= 0.004) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float c = cos(vRot);
          float s = sin(vRot);
          vec2 rUv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + 0.5;
          vec4 tex = texture2D(uMap, rUv);
          float radial = 1.0 - smoothstep(0.18, 0.5, length(uv));
          float alpha = tex.a * radial * vAlpha;
          if (alpha <= 0.004) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });

    const pts = new THREE.Points(geo, this.breathMat);
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    this.scene.add(pts);
    return pts;
  }

  private spawnBreathPuff(windX: number, bf: number, camera?: THREE.Camera): void {
    const b = this.breathData[this.breathCursor];
    this.breathCursor = (this.breathCursor + 1) % this.maxBreathParticles;

    const coldIntensity = this.blizzardMode ? 1.0 : Math.max(bf, this.weather === 'frosty_aurora' ? 0.55 : 0.32);

    if (camera) {
      camera.getWorldDirection(this.tmpCamForward);
      this.tmpCamRight.crossVectors(this.tmpCamForward, THREE.Object3D.DEFAULT_UP).normalize();
      this.tmpCamUp.crossVectors(this.tmpCamRight, this.tmpCamForward).normalize();

      const origin = camera.position;
      const fwdDist = 0.56 + Math.random() * 0.16;
      const downOff = -0.28 - Math.random() * 0.08;
      const sideOff = (Math.random() - 0.5) * 0.14;

      b.x = origin.x + this.tmpCamForward.x * fwdDist + this.tmpCamRight.x * sideOff + this.tmpCamUp.x * downOff;
      b.y = origin.y + this.tmpCamForward.y * fwdDist + this.tmpCamRight.y * sideOff + this.tmpCamUp.y * downOff;
      b.z = origin.z + this.tmpCamForward.z * fwdDist + this.tmpCamRight.z * sideOff + this.tmpCamUp.z * downOff;

      const fwdSpeed = 0.52 + Math.random() * 0.34 + coldIntensity * 0.18;
      const upSpeed = 0.18 + Math.random() * 0.14;
      const sideJitter = (Math.random() - 0.5) * 0.16;
      b.vx = this.tmpCamForward.x * fwdSpeed + this.tmpCamRight.x * sideJitter + windX * 0.08;
      b.vy = this.tmpCamForward.y * fwdSpeed + upSpeed;
      b.vz = this.tmpCamForward.z * fwdSpeed + this.tmpCamRight.z * sideJitter;
    } else {
      b.x = (Math.random() - 0.5) * 0.16;
      b.y = 1.40 + (Math.random() - 0.5) * 0.06;
      b.z = -0.35 - Math.random() * 0.16;
      b.vx = (Math.random() - 0.5) * 0.16 + windX * 0.08;
      b.vy = 0.22 + Math.random() * 0.12;
      b.vz = -(0.55 + Math.random() * 0.32);
    }

    b.active = true;
    b.life = 0;
    b.maxLife = 1.55 + Math.random() * 0.75 + coldIntensity * 0.35;
    b.sizeStart = 0.20 + Math.random() * 0.10 + coldIntensity * 0.06;
    b.sizeEnd = 0.72 + Math.random() * 0.34 + coldIntensity * 0.28;
    // Soft translucent mist that stays clearly visible in cold weather without obstructing aim
    b.peakAlpha = (0.13 + coldIntensity * 0.14) * (0.85 + Math.random() * 0.3);
    b.rot = Math.random() * Math.PI * 2;
    b.vRot = (Math.random() - 0.5) * 0.85;
  }

  public getBreathActivePuffs(): number {
    return this.breathActiveCount;
  }

  public getBlizzardFactor(): number {
    return this.curVis.blizzardFactor;
  }

  public getAuroraRibbonOpacity(): number {
    return Math.round(this.curVis.auroraRibbonAlpha * 1000) / 1000;
  }

  public getAuroraPulse(): number {
    return Math.round(this.auroraPulse * 1000) / 1000;
  }

  public getAuroraHueShift(): number {
    return Math.round((this.auroraHueShift % 1) * 1000) / 1000;
  }

  public setAuroraContext(level: number, isBoss: boolean, forceNightAurora = false, instant = false): void {
    const lateGame = level >= 35 ? Math.min(1.0, 0.55 + ((level - 35) / 25) * 0.45) : 0;
    this.auroraBossActive = isBoss;
    this.auroraLateGameFactor = Math.max(lateGame, isBoss ? 1.0 : 0, forceNightAurora ? 0.92 : 0);
    this.tgtVis = this.computeTargetVisuals(this.currentChapter, this.weather, this.blizzardMode);
    if (instant) {
      this.curVis = this.cloneVisuals(this.tgtVis);
      this.applyCurrentVisualsToScene();
    }
  }

  public setWeather(weather: WeatherState, instant = false): void {
    this.weather = weather;
    this.tgtVis = this.computeTargetVisuals(this.currentChapter, this.weather, this.blizzardMode);
    if (instant) {
      this.curVis = this.cloneVisuals(this.tgtVis);
      this.applyCurrentVisualsToScene();
    }
  }

  public applyChapterTheme(
    chapter: AlpineChapter,
    blizzardMode = false,
    weather?: WeatherState,
    instant = true
  ): void {
    this.currentChapter = chapter;
    this.blizzardMode = blizzardMode;
    if (weather) {
      this.weather = weather;
    }
    const baseTheme = blizzardMode ? NIGHT_BLIZZARD_THEME : CHAPTER_THEMES[chapter];
    this.sunLight.position.set(...baseTheme.sunPos);
    (this.skyMat.uniforms.uSunDir.value as THREE.Vector3).set(...baseTheme.sunPos).normalize();
    this.snowSparkleUniforms.uSunDir.value.set(...baseTheme.sunPos).normalize();
    this.tgtVis = this.computeTargetVisuals(this.currentChapter, this.weather, this.blizzardMode);
    if (instant) {
      this.curVis = this.cloneVisuals(this.tgtVis);
      this.applyCurrentVisualsToScene();
    }
  }

  private buildLightShafts(theme: ChapterTheme): THREE.ShaderMaterial[] {
    const configs = [
      { x: -11.5, y: 12.5, z: -24, w: 9.5, h: 30, rz: -0.26, ry: 0.14, phase: 0.2 },
      { x: -3.5, y: 14.0, z: -34, w: 11.5, h: 34, rz: -0.24, ry: 0.06, phase: 1.7 },
      { x: 6.5, y: 13.5, z: -29, w: 10.2, h: 32, rz: -0.27, ry: -0.08, phase: 3.1 },
      { x: 14.5, y: 12.0, z: -22, w: 8.8, h: 28, rz: -0.29, ry: -0.18, phase: 4.4 },
      { x: 0.5, y: 15.5, z: -46, w: 14.0, h: 38, rz: -0.25, ry: 0.02, phase: 5.2 },
    ];
    const mats: THREE.ShaderMaterial[] = [];
    for (const c of configs) {
      const geo = new THREE.PlaneGeometry(c.w, c.h, 1, 1);
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        fog: false,
        uniforms: {
          uColor: { value: new THREE.Color(theme.sunColor) },
          uOpacity: { value: 0.12 },
          uTime: { value: 0 },
          uPhase: { value: c.phase },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          uniform float uTime;
          uniform float uPhase;
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewDir;
          void main() {
            if (uOpacity <= 0.002) discard;
            // Soft horizontal beam core + vertical top-to-ground attenuation
            float edgeX = sin(vUv.x * 3.14159265);
            float beamX = pow(max(0.0, edgeX), 2.1);
            float fadeTop = smoothstep(1.0, 0.72, vUv.y);
            float fadeBot = smoothstep(0.0, 0.32, vUv.y);
            // Gentle shimmering atmospheric dust rays inside the shaft
            float streak = 0.78 + 0.22 * sin(vUv.x * 16.0 + uTime * 0.35 + uPhase);
            float shimmer = 0.86 + 0.14 * sin(uTime * 0.65 + uPhase * 2.1 + vUv.y * 4.5);
            // Fade softly when viewed nearly edge-on
            float facing = pow(abs(dot(normalize(vNormalW), normalize(vViewDir))), 0.65);
            float alpha = beamX * fadeTop * fadeBot * streak * shimmer * facing * uOpacity;
            gl_FragColor = vec4(uColor * 0.92, clamp(alpha, 0.0, 0.24));
          }
        `,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(c.x, c.y, c.z);
      mesh.rotation.set(0, c.ry, c.rz);
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      mats.push(mat);
    }
    return mats;
  }

  private applyCurrentVisualsToScene(): void {
    const v = this.curVis;
    this.skyMat.uniforms.uTop.value.copy(v.skyTop);
    this.skyMat.uniforms.uMid.value.copy(v.skyMid);
    this.skyMat.uniforms.uHorizon.value.copy(v.skyHorizon);
    this.skyMat.uniforms.uSunColor.value.copy(v.sunColor);
    this.skyMat.uniforms.uAurora.value = v.auroraStrength;

    for (const mat of this.auroraRibbonMats) {
      mat.uniforms.uOpacity.value = v.auroraRibbonAlpha;
    }

    const bf = v.blizzardFactor;
    const shaftBaseOp =
      bf > 0.6
        ? 0.035
        : v.auroraStrength > 0.65
        ? 0.095
        : this.currentChapter === 'Alpenglow Dusk' || this.currentChapter === 'Dawn Frost'
        ? 0.135
        : 0.105;
    for (const mat of this.lightShaftMats) {
      (mat.uniforms.uColor.value as THREE.Color).copy(v.sunColor);
      if (v.auroraStrength > 0.65) {
        (mat.uniforms.uColor.value as THREE.Color).lerp(v.rimColor, 0.45);
      }
      mat.uniforms.uOpacity.value = shaftBaseOp;
    }

    this.fog.color.copy(v.fogColor);
    this.fog.density = v.fogDensity;

    this.hemiLight.color.copy(v.hemiSky);
    this.hemiLight.groundColor.copy(v.hemiGround);
    this.hemiLight.intensity = v.hemiIntensity;

    this.sunLight.color.copy(v.sunColor);
    this.sunLight.intensity = v.sunIntensity;
    this.snowSparkleUniforms.uSunColor.value.copy(v.sunColor);
    this.snowSparkleUniforms.uLanternBoost.value = v.lanternBase / 18;

    this.rimFillLight.color.copy(v.rimColor);
    this.rimFillLight.intensity = v.rimIntensity;

    this.starsMat.uniforms.uOpacity.value = v.starOpacity;

    this.snowMat.uniforms.uSizeScale.value = 0.96 + bf * 0.36 + (v.auroraStrength > 0.7 ? 0.12 : 0);
    this.snowMat.uniforms.uOpacity.value = 0.72 + bf * 0.22;
    (this.snowMat.uniforms.uColor.value as THREE.Color).setHex(
      bf > 0.5 ? 0xd8f0ff : v.auroraStrength > 0.7 ? 0xc2fff2 : 0xf2f8ff
    );

    const mistMat = this.groundMistPoints.material as THREE.PointsMaterial;
    mistMat.opacity = 0.11 + bf * 0.16;
    mistMat.color.copy(v.fogColor).lerp(new THREE.Color(0xeef7ff), 0.55);

    (this.frostMotesMat.uniforms.uColor.value as THREE.Color).setHex(
      v.auroraStrength > 0.6 ? 0x98ffe8 : bf > 0.5 ? 0xb8e6ff : 0xdff6ff
    );
    this.frostMotesMat.uniforms.uOpacity.value = 0.44 + (v.auroraStrength > 0.6 ? 0.24 : 0) - bf * 0.12;

    for (const item of this.lanternLights) {
      item.baseIntensity = v.lanternBase;
    }
  }

  public update(dt: number, windX: number, camera?: THREE.Camera, windIntensityMult = 1.0): void {
    this.time += dt;
    this.skyMat.uniforms.uTime.value = this.time;
    this.starsMat.uniforms.uTime.value = this.time;
    this.snowMat.uniforms.uTime.value = this.time;
    this.frostMotesMat.uniforms.uTime.value = this.time;
    this.frostMotesMat.uniforms.uWind.value = windX;

    // Dynamic pulsing & hue-shifting aurora borealis (intensifies during levels 35+ & Frost Golem boss battles)
    const lateBoost = this.auroraLateGameFactor;
    const bossBoost = this.auroraBossActive ? 0.14 : 0.0;
    const pulseRate = 0.85 + lateBoost * 0.55 + bossBoost * 1.4;
    const pulseAmp = 0.16 + lateBoost * 0.20 + bossBoost;
    const waveA = Math.sin(this.time * pulseRate);
    const waveB = Math.sin(this.time * pulseRate * 1.73 + 1.4) * 0.45;
    this.auroraPulse = Math.max(0.68, 1.0 + (waveA * 0.65 + waveB * 0.35) * pulseAmp);
    this.auroraHueShift = (this.auroraHueShift + dt * (0.042 + lateBoost * 0.055 + bossBoost * 0.16)) % 1.0;

    this.skyMat.uniforms.uPulse.value = this.auroraPulse;
    this.skyMat.uniforms.uHueShift.value = this.auroraHueShift;
    for (const mat of this.auroraRibbonMats) {
      mat.uniforms.uTime.value = this.time;
      mat.uniforms.uPulse.value = this.auroraPulse;
      mat.uniforms.uHueShift.value = this.auroraHueShift;
    }
    for (const mat of this.lightShaftMats) {
      mat.uniforms.uTime.value = this.time;
    }

    // Smoothly interpolate all weather & atmosphere parameters (~3.5s seamless blend)
    const alpha = 1 - Math.exp(-dt * 0.85);
    this.curVis.skyTop.lerp(this.tgtVis.skyTop, alpha);
    this.curVis.skyMid.lerp(this.tgtVis.skyMid, alpha);
    this.curVis.skyHorizon.lerp(this.tgtVis.skyHorizon, alpha);
    this.curVis.fogColor.lerp(this.tgtVis.fogColor, alpha);
    this.curVis.fogDensity += (this.tgtVis.fogDensity - this.curVis.fogDensity) * alpha;
    this.curVis.hemiSky.lerp(this.tgtVis.hemiSky, alpha);
    this.curVis.hemiGround.lerp(this.tgtVis.hemiGround, alpha);
    this.curVis.hemiIntensity += (this.tgtVis.hemiIntensity - this.curVis.hemiIntensity) * alpha;
    this.curVis.sunColor.lerp(this.tgtVis.sunColor, alpha);
    this.curVis.sunIntensity += (this.tgtVis.sunIntensity - this.curVis.sunIntensity) * alpha;
    this.curVis.rimColor.lerp(this.tgtVis.rimColor, alpha);
    this.curVis.rimIntensity += (this.tgtVis.rimIntensity - this.curVis.rimIntensity) * alpha;
    this.curVis.auroraStrength += (this.tgtVis.auroraStrength - this.curVis.auroraStrength) * alpha;
    this.curVis.auroraRibbonAlpha += (this.tgtVis.auroraRibbonAlpha - this.curVis.auroraRibbonAlpha) * alpha;
    if (this.curVis.auroraRibbonAlpha < 0.002 && this.tgtVis.auroraRibbonAlpha === 0) {
      this.curVis.auroraRibbonAlpha = 0;
    }
    this.curVis.starOpacity += (this.tgtVis.starOpacity - this.curVis.starOpacity) * alpha;
    this.curVis.snowIntensity += (this.tgtVis.snowIntensity - this.curVis.snowIntensity) * alpha;
    this.curVis.blizzardFactor += (this.tgtVis.blizzardFactor - this.curVis.blizzardFactor) * alpha;
    this.curVis.lanternBase += (this.tgtVis.lanternBase - this.curVis.lanternBase) * alpha;
    this.applyCurrentVisualsToScene();

    // Blend user wind intensity preset into visual blizzard swirl & snow density
    const windPresetBoost = Math.max(0, (windIntensityMult - 1.0) * 0.55);
    const bf = Math.min(1.0, Math.max(this.curVis.blizzardFactor, windPresetBoost));

    // Gentle organic wind sway on snow-dusted pine trees
    const windLean = Math.max(-0.11, Math.min(0.11, windX * 0.012));
    const gustStrength = (0.012 + Math.min(0.044, Math.abs(windX) * 0.0055) + bf * 0.02) * Math.min(1.5, 0.7 + windIntensityMult * 0.35);
    for (const tree of this.pineTrees) {
      const gustA = Math.sin(this.time * 1.45 + tree.phase);
      const gustB = Math.sin(this.time * 3.1 + tree.phase * 1.7) * 0.35;
      const cross = Math.cos(this.time * 1.15 + tree.phase * 1.3);
      tree.obj.rotation.z = -(windLean + (gustA + gustB) * gustStrength) * tree.flex;
      tree.obj.rotation.x = cross * gustStrength * 0.42 * tree.flex;
    }

    // Warm organic lantern flame flicker (PointLights + glass emissive + color temperature + halos + snow pools)
    for (const item of this.lanternLights) {
      const waveA = Math.sin(this.time * 4.8 + item.phase);
      const waveB = Math.sin(this.time * 11.7 + item.phase * 2.1);
      const waveC = Math.sin(this.time * 19.3 + item.phase * 0.7);
      const flick = 0.88 + waveA * 0.065 + waveB * 0.04 + waveC * 0.025;
      const warmth = 0.5 + 0.5 * waveA;
      this.tmpLanternCol.copy(this.lanternWarmColB).lerp(this.lanternWarmColA, warmth);

      if (item.light) {
        item.light.intensity = item.baseIntensity * flick;
        item.light.color.copy(this.tmpLanternCol);
      }
      item.glassMat.emissive.copy(this.tmpLanternCol);
      item.glassMat.emissiveIntensity = (1.85 + bf * 0.45) * flick;

      const haloSway = Math.sin(this.time * 2.1 + item.phase) * (0.025 + Math.abs(windX) * 0.006);
      item.halo.position.x = item.baseHaloX + haloSway;
      const haloScale = 2.35 + bf * 0.55 + flick * 0.32;
      item.halo.scale.set(haloScale, haloScale, 1);
      item.poolMat.opacity = (0.48 + bf * 0.24) * flick;
    }

    // Wind-reactive 3D falling snow / frost motes smoothly scaled by current snowIntensity & wind preset
    const effectiveSnowIntensity = Math.min(
      1.0,
      Math.max(0.24, this.curVis.snowIntensity * (windIntensityMult > 1.2 ? 1.38 : windIntensityMult < 0.7 ? 0.82 : 1.0))
    );
    const activeCount = Math.max(400, Math.min(this.maxSnowCount, Math.round(this.maxSnowCount * effectiveSnowIntensity)));
    const posAttr = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
    const gustSurge = 1.0 + bf * 0.38 * Math.sin(this.time * 1.8);
    const isAuroraCalm = this.curVis.auroraStrength > 0.7 && bf < 0.2;

    for (let i = 0; i < this.maxSnowCount; i++) {
      const idx = i * 3;
      if (i >= activeCount) {
        if (this.snowPositions[idx + 1] > -100) {
          this.snowPositions[idx + 1] = -999;
        }
        continue;
      }

      let x = this.snowPositions[idx];
      let y = this.snowPositions[idx + 1];
      let z = this.snowPositions[idx + 2];

      if (y < -100) {
        x = (Math.random() - 0.5) * 66;
        y = Math.random() * 26;
        z = 4 - Math.random() * 64;
      }

      if (bf > 0.05) {
        const swirl = Math.sin(this.time * 3.1 + i * 0.37) * (0.45 + bf * 1.45);
        const minWind = Math.abs(windX) < 1.2 ? Math.sign(windX || 1) * (1.2 + bf * 0.8) : windX;
        const windPush = minWind * (1.55 + bf * 2.15) * gustSurge;
        x += (windPush + swirl) * dt;
        y -= (this.snowSpeeds[i] * (1.0 + bf * 0.55) + Math.cos(this.time * 2.4 + i) * 0.75 * bf) * dt;
        z += Math.sin(this.time * 2.1 + i * 0.19) * (0.2 + bf * 0.95) * dt;
      } else if (isAuroraCalm) {
        // Gentle sparkling frost motes drifting lazily under the aurora
        x += (windX * 0.9 + Math.sin(this.time * 1.1 + i * 0.7) * 0.6) * dt;
        y -= this.snowSpeeds[i] * 0.52 * dt;
      } else {
        x += (windX * 1.5 + Math.sin(this.time * 1.4 + i) * 0.45) * dt;
        y -= this.snowSpeeds[i] * dt;
      }

      if (y < 0.05) {
        y = 24 + Math.random() * 6;
        x = (Math.random() - 0.5) * 66;
      }
      if (x > 33) x -= 66;
      if (x < -33) x += 66;
      if (z > 4.5) z = -64;
      if (z < -66) z = 3.5;

      this.snowPositions[idx] = x;
      this.snowPositions[idx + 1] = y;
      this.snowPositions[idx + 2] = z;
    }
    posAttr.needsUpdate = true;

    // Low-altitude drifting alpine frost mist skimming across the snowfield
    const mistAttr = this.groundMistPoints.geometry.attributes.position as THREE.BufferAttribute;
    const mistDriftX = (windX * (1.15 + bf * 1.45) + (Math.abs(windX) < 0.3 ? 0.35 * windIntensityMult : 0)) * dt;
    for (let i = 0; i < this.groundMistCount; i++) {
      const idx = i * 3;
      let mx = this.groundMistPositions[idx] + mistDriftX + Math.sin(this.time * 0.8 + this.groundMistPhases[i]) * 0.18 * dt;
      let my = this.groundMistPositions[idx + 1] + Math.cos(this.time * 0.95 + this.groundMistPhases[i]) * 0.12 * dt;
      if (mx > 26) mx -= 52;
      if (mx < -26) mx += 52;
      if (my < 0.28) my = 0.28;
      if (my > 2.6) my = 2.6;
      this.groundMistPositions[idx] = mx;
      this.groundMistPositions[idx + 1] = my;
    }
    mistAttr.needsUpdate = true;

    // Periodic visible frosty breath fog puffs exhaling from the archer's first-person view
    const coldIntensity = this.blizzardMode ? 1.0 : Math.max(bf, this.weather === 'frosty_aurora' ? 0.55 : 0.35);
    const breathTint = this.blizzardMode ? 0xd2ecff : this.weather === 'frosty_aurora' ? 0xd4fff6 : 0xebf6ff;
    (this.breathMat.uniforms.uColor.value as THREE.Color).setHex(breathTint);

    this.breathExhaleTimer -= dt;
    if (this.breathExhaleTimer <= 0) {
      // More frequent & denser exhales in heavy blizzards and Night Blizzard mode
      const baseInterval = 3.55 - coldIntensity * 1.55; // ~3.0s gentle snow -> ~2.0s blizzard
      this.breathExhaleTimer = baseInterval * (0.85 + Math.random() * 0.32);
      this.breathBurstRemaining = Math.round(7 + coldIntensity * 11); // 9-18 puffs per exhale
      this.breathBurstEmitAccum = 0.06;
    }

    if (this.breathBurstRemaining > 0) {
      this.breathBurstEmitAccum += dt;
      const emitStep = 0.048 - coldIntensity * 0.016;
      while (this.breathBurstRemaining > 0 && this.breathBurstEmitAccum >= emitStep) {
        this.breathBurstEmitAccum -= emitStep;
        this.breathBurstRemaining--;
        this.spawnBreathPuff(windX, bf, camera);
      }
    }

    const bPos = this.breathPoints.geometry.attributes.position as THREE.BufferAttribute;
    const bSize = this.breathPoints.geometry.attributes.aSize as THREE.BufferAttribute;
    const bAlpha = this.breathPoints.geometry.attributes.aAlpha as THREE.BufferAttribute;
    const bRot = this.breathPoints.geometry.attributes.aRot as THREE.BufferAttribute;
    let activeBreath = 0;

    for (let i = 0; i < this.maxBreathParticles; i++) {
      const b = this.breathData[i];
      if (!b.active) {
        bPos.setXYZ(i, 0, -999, 0);
        bAlpha.setX(i, 0);
        continue;
      }

      b.life += dt;
      if (b.life >= b.maxLife) {
        b.active = false;
        bPos.setXYZ(i, 0, -999, 0);
        bAlpha.setX(i, 0);
        continue;
      }

      activeBreath++;
      const t = b.life / b.maxLife;
      // Soft drag on forward impulse + continuous wind drift & gentle upward curl
      const drag = Math.exp(-dt * 1.55);
      b.vx *= drag;
      b.vz *= drag;
      b.vy = b.vy * drag + 0.14 * dt;

      const curl = Math.sin(this.time * 2.4 + i * 1.1) * 0.08;
      b.x += (b.vx + windX * (0.14 + t * 0.16) + curl) * dt;
      b.y += (b.vy + 0.12) * dt;
      b.z += b.vz * dt;
      b.rot += b.vRot * dt;

      const fadeIn = Math.min(1, t / 0.16);
      const fadeOut = Math.pow(Math.max(0, 1 - Math.max(0, t - 0.16) / 0.84), 1.45);
      const alphaNow = b.peakAlpha * fadeIn * fadeOut;
      const sizeNow = b.sizeStart + (b.sizeEnd - b.sizeStart) * Math.pow(t, 0.72);

      bPos.setXYZ(i, b.x, b.y, b.z);
      bSize.setX(i, sizeNow);
      bAlpha.setX(i, alphaNow);
      bRot.setX(i, b.rot);
    }

    this.breathActiveCount = activeBreath;
    bPos.needsUpdate = true;
    bSize.needsUpdate = true;
    bAlpha.needsUpdate = true;
    bRot.needsUpdate = true;
  }
}
