import * as THREE from 'three';
import { TargetRigManager } from './targetRigs';
import { ProceduralTexturePack } from './textures';
import { ArrowType, LevelConfig, MovementPattern, TargetKind } from './types';

export interface TargetTemplates {
  bullseye: THREE.Group;
  snowman: THREE.Group;
  crystal: THREE.Group;
  golden: THREE.Group;
}

export interface TargetInstance {
  id: number;
  kind: TargetKind;
  root: THREE.Group;
  hitCenterOffsetY: number;
  hitRadius: number;
  pattern: MovementPattern;
  origin: THREE.Vector3;
  speed: number;
  direction: number;
  phase: number;
  amplitudeX: number;
  amplitudeY: number;
  vel?: THREE.Vector3;
  age: number;
  maxAge: number;
  hit: boolean;
  hitTimer: number;
  wobbleVel: number;
  wobbleAngle: number;
  hitYawVel: number;
  hitYawAngle: number;
  hitRollVel: number;
  hitRollAngle: number;
  hitFlash: number;
  isCriticalHit: boolean;
  prevX: number;
  shatterScale: number;
  scale: number;
  basePoints: number;
  hasFrostRune: boolean;
  frostRuneGroup?: THREE.Group;
  hasIceShield: boolean;
  iceShieldGroup?: THREE.Group;
  rigId?: number;
  rigOffsetY?: number;
}

export interface HitResult {
  target: TargetInstance;
  worldPoint: THREE.Vector3;
  isBullseye: boolean;
  points: number;
  sfxKind: 'wood' | 'bullseye' | 'crystal' | 'golden' | 'rareGoldenFrost' | 'crystalMultiplier' | 'splitter' | 'timefreeze';
  label: string;
  triggersTimeFreeze?: boolean;
  triggeredFrostRune?: boolean;
  shieldBroken?: boolean;
  shieldMelted?: boolean;
  shieldDeflected?: boolean;
  bonusCrystals?: number;
  activatesCrystalMultiplier?: boolean;
}

export class TargetManager {
  private scene: THREE.Scene;
  private templates: TargetTemplates;
  private splitterTemplate: THREE.Group;
  private splitterMiniTemplate: THREE.Group;
  private timefreezeTemplate: THREE.Group;
  private rareGoldenFrostTemplate: THREE.Group;
  private crystalMultiplierTemplate: THREE.Group;
  private textures: ProceduralTexturePack;
  private rigManager: TargetRigManager | null = null;
  public readonly targets: TargetInstance[] = [];
  private nextId = 1;
  private spawnTimer = 0;
  private goldenCooldown = 4.0;
  private timefreezeCooldown = 6.5;
  private rareGoldenCooldown = 7.5;
  private crystalMultCooldown = 9.0;
  private blizzardMode = false;
  public onTargetSpawn?: (worldPos: THREE.Vector3, kind: TargetKind) => void;

  // Shared bullseye materials (normal & neon-blizzard)
  private bullseyeNormalMat: THREE.MeshStandardMaterial;
  private bullseyeBlizzardMat: THREE.MeshStandardMaterial;

  // Shared glowing magical Frost Rune geometry & materials (zero shader recompiles)
  private runePlaneGeo = new THREE.PlaneGeometry(1.16, 1.16);
  private runeSigilMat: THREE.MeshBasicMaterial;
  private runeRingGeo = new THREE.TorusGeometry(0.62, 0.032, 8, 28);
  private runeRingMat: THREE.MeshStandardMaterial;
  private runeAuraMat: THREE.SpriteMaterial;

  // Shared crystalline Ice Shield geometry & materials (melts in one hit from Blazing Fire Arrows)
  private shieldShellGeo = new THREE.IcosahedronGeometry(1.22, 0);
  private shieldShellMat: THREE.MeshPhysicalMaterial;
  private shieldRimGeo = new THREE.TorusGeometry(1.18, 0.055, 6, 6);
  private shieldRimMat: THREE.MeshStandardMaterial;

  private applyAlpineRimLight(mat: THREE.MeshStandardMaterial, rimHex: number, strength: number, key: string): void {
    const rimCol = new THREE.Color(rimHex);
    mat.customProgramCacheKey = () => key;
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `{
           vec3 rimN = normalize(normal);
           vec3 rimV = normalize(vViewPosition);
           float fres = pow(max(1.0 - max(dot(rimN, rimV), 0.0), 1e-4), 3.0);
           gl_FragColor.rgb += vec3(${rimCol.r.toFixed(3)}, ${rimCol.g.toFixed(3)}, ${rimCol.b.toFixed(3)}) * fres * ${strength.toFixed(3)};
         }
         #include <dithering_fragment>`
      );
    };
  }

  constructor(scene: THREE.Scene, templates: TargetTemplates, textures: ProceduralTexturePack) {
    this.scene = scene;
    this.templates = templates;
    this.textures = textures;

    this.runeSigilMat = new THREE.MeshBasicMaterial({
      map: this.textures.frostRuneSprite,
      color: 0x8ef8ff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.runeRingMat = new THREE.MeshStandardMaterial({
      color: 0xbcfcff,
      emissive: 0x1ee6ff,
      emissiveIntensity: 1.65,
      roughness: 0.08,
      metalness: 0.35,
      transparent: true,
      opacity: 0.88,
    });
    this.runeAuraMat = new THREE.SpriteMaterial({
      map: this.textures.sparkleSprite,
      color: 0x36dcff,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.shieldShellMat = new THREE.MeshPhysicalMaterial({
      color: 0x8ef2ff,
      emissive: new THREE.Color(0x1cb4ff),
      emissiveIntensity: 0.52,
      roughness: 0.08,
      metalness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.36,
      flatShading: true,
      depthWrite: false,
    });
    this.shieldRimMat = new THREE.MeshStandardMaterial({
      color: 0xc2f8ff,
      emissive: new THREE.Color(0x4ae2ff),
      emissiveIntensity: 1.35,
      roughness: 0.12,
      metalness: 0.35,
      transparent: true,
      opacity: 0.82,
    });

    this.bullseyeNormalMat = new THREE.MeshStandardMaterial({
      map: this.textures.bullseyeColor,
      normalMap: this.textures.bullseyeNormal,
      normalScale: new THREE.Vector2(0.96, 0.96),
      roughnessMap: this.textures.bullseyeRoughness,
      roughness: 0.46,
      metalness: 0.04,
      envMapIntensity: 0.96,
    });
    this.applyAlpineRimLight(this.bullseyeNormalMat, 0xc8ebff, 0.24, 'target-rim-bullseye-v1');
    this.bullseyeBlizzardMat = new THREE.MeshStandardMaterial({
      map: this.textures.bullseyeColor,
      normalMap: this.textures.bullseyeNormal,
      normalScale: new THREE.Vector2(0.96, 0.96),
      emissive: new THREE.Color(0x7aeaff),
      emissiveMap: this.textures.bullseyeColor,
      emissiveIntensity: 0.95,
      roughness: 0.30,
      metalness: 0.08,
    });

    // Apply crisp 1024px bullseye PBR + timber & snow PBR to bullseye template
    this.templates.bullseye.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      if (mesh.name === 'TargetFace') {
        mesh.material = this.bullseyeNormalMat;
      } else if (mesh.material && (mesh.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const m = (mesh.material as THREE.MeshStandardMaterial).clone();
        if (m.name === 'TargetTimber') {
          m.map = this.textures.woodColor;
          m.normalMap = this.textures.woodNormal;
          m.normalScale.set(1.24, 1.24);
          m.roughnessMap = this.textures.woodRoughness;
          m.roughness = 0.72;
          m.envMapIntensity = 0.92;
          this.applyAlpineRimLight(m, 0xd8f0ff, 0.22, 'target-rim-timber-v1');
        } else if (m.name === 'TargetStraw') {
          m.normalMap = this.textures.bullseyeNormal;
          m.normalScale.set(1.0, 1.0);
          m.roughnessMap = this.textures.bullseyeRoughness;
          m.roughness = 0.82;
        } else if (m.name === 'TargetSnowCap') {
          m.map = this.textures.snowColor;
          m.normalMap = this.textures.snowNormal;
          m.normalScale.set(0.88, 0.88);
          m.roughnessMap = this.textures.snowRoughness;
          m.roughness = 0.62;
          m.envMapIntensity = 1.06;
        }
        mesh.material = m;
      }
    });

    // Apply packed snow, woven knit scarf, felt hat & glossy coal PBR to snowman template
    this.templates.snowman.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const src = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!src || !src.isMeshStandardMaterial) return;
      const m = src.clone();
      if (m.name === 'SnowmanBody') {
        m.normalMap = this.textures.snowNormal;
        m.normalScale.set(0.98, 0.98);
        m.roughnessMap = this.textures.snowRoughness;
        m.roughness = 0.65;
        m.envMapIntensity = 1.08;
        this.applyAlpineRimLight(m, 0xb8e8ff, 0.30, 'target-rim-snowman-v1');
      } else if (m.name === 'SnowmanScarf' || m.name === 'SnowmanRibbon') {
        m.normalMap = this.textures.parkaNormal;
        m.normalScale.set(1.25, 1.25);
        m.roughnessMap = this.textures.parkaRoughness;
        m.roughness = 0.86;
      } else if (m.name === 'SnowmanHat') {
        m.normalMap = this.textures.parkaNormal;
        m.normalScale.set(0.65, 0.65);
        m.roughness = 0.90;
      } else if (m.name === 'SnowmanCoal') {
        m.roughness = 0.18;
        m.metalness = 0.22;
        m.envMapIntensity = 1.42;
      } else if (m.name === 'SnowmanTwig') {
        m.normalMap = this.textures.pineBarkNormal;
        m.roughness = 0.86;
      }
      mesh.material = m;
    });

    // Grounded alpine contact shadow decals so standing targets sit naturally in the snow
    const contactGeo = new THREE.PlaneGeometry(2.35, 1.55);
    contactGeo.rotateX(-Math.PI / 2);
    const contactMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadowSprite,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const bullseyeShadow = new THREE.Mesh(contactGeo, contactMat);
    bullseyeShadow.position.set(0, 0.03, 0);
    bullseyeShadow.name = 'ContactShadow';
    this.templates.bullseye.add(bullseyeShadow);

    const snowmanShadow = new THREE.Mesh(contactGeo, contactMat);
    snowmanShadow.position.set(0, 0.03, 0);
    snowmanShadow.scale.set(0.95, 1, 0.95);
    snowmanShadow.name = 'ContactShadow';
    this.templates.snowman.add(snowmanShadow);

    // Apply crystalline clearcoat ice PBR & metallic sheen to crystal medallion & golden snowflake templates
    this.templates.crystal.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const src = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!src || !src.isMeshStandardMaterial) return;
      const isCore = src.name === 'CrystalCore';
      const m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: src.color.clone(),
        normalMap: this.textures.iceNormal,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: this.textures.iceRoughness,
        roughness: isCore ? 0.08 : 0.18,
        metalness: isCore ? 0.25 : 0.88,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        ior: 1.44,
        reflectivity: 1.0,
        envMapIntensity: 1.78,
        emissive: new THREE.Color(isCore ? 0x32d6ff : 0x000000),
        emissiveIntensity: isCore ? 0.58 : 0,
      });
      mesh.material = m;
    });

    this.templates.golden.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const src = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!src || !src.isMeshStandardMaterial) return;
      const m = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: src.color.clone(),
        normalMap: this.textures.iceNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.12,
        metalness: 0.94,
        clearcoat: 0.85,
        clearcoatRoughness: 0.10,
        envMapIntensity: 1.88,
        emissive: new THREE.Color(0xffb830),
        emissiveIntensity: 0.62,
      });
      mesh.material = m;
    });

    this.splitterTemplate = this.buildSplitterTemplate(false);
    this.splitterMiniTemplate = this.buildSplitterTemplate(true);
    this.timefreezeTemplate = this.buildTimeFreezeTemplate();
    this.rareGoldenFrostTemplate = this.buildRareGoldenFrostTemplate();
    this.crystalMultiplierTemplate = this.buildCrystalMultiplierTemplate();
  }

  private buildRareGoldenFrostTemplate(): THREE.Group {
    const group = new THREE.Group();

    // Inner faceted glacial-ice diamond core
    const iceCoreMat = new THREE.MeshPhysicalMaterial({
      color: 0xaef6ff,
      emissive: 0x3ce8ff,
      emissiveIntensity: 0.95,
      roughness: 0.06,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      flatShading: true,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.56, 0), iceCoreMat);
    core.name = 'RareFrostCore';
    group.add(core);

    // Ornate shimmering golden filigree star & outer crown ring
    const goldMat = new THREE.MeshPhysicalMaterial({
      color: 0xffe066,
      emissive: 0xffb724,
      emissiveIntensity: 1.05,
      roughness: 0.10,
      metalness: 0.95,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      flatShading: true,
    });

    const starGroup = new THREE.Group();
    starGroup.name = 'RareGoldStar';
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.075, 10, 32), goldMat);
    starGroup.add(outerRing);

    // 8 radiant golden frost-star spikes around the perimeter
    const spikeGeo = new THREE.ConeGeometry(0.14, 0.56, 4);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(spikeGeo, i % 2 === 0 ? goldMat : iceCoreMat);
      const r = i % 2 === 0 ? 1.08 : 0.96;
      spike.position.set(Math.cos(angle) * r, Math.sin(angle) * r, 0);
      spike.rotation.z = angle - Math.PI * 0.5;
      spike.scale.setScalar(i % 2 === 0 ? 1.0 : 0.72);
      starGroup.add(spike);
    }
    group.add(starGroup);

    // Tilted counter-rotating golden-ice orbital ring
    const orbitRing = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.038, 8, 32), iceCoreMat);
    orbitRing.name = 'RareOrbitRing';
    orbitRing.rotation.x = Math.PI * 0.36;
    orbitRing.rotation.y = Math.PI * 0.18;
    group.add(orbitRing);

    // Radiant warm-gold + icy-cyan dual additive shimmer halo
    const goldHaloMat = new THREE.SpriteMaterial({
      map: this.textures.sparkleSprite,
      color: 0xffdf68,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const goldHalo = new THREE.Sprite(goldHaloMat);
    goldHalo.name = 'RareGoldHalo';
    goldHalo.scale.set(4.1, 4.1, 1);
    group.add(goldHalo);

    return group;
  }

  private buildCrystalMultiplierTemplate(): THREE.Group {
    const group = new THREE.Group();

    // Central elongated prismatic crystal spire
    const prismCoreMat = new THREE.MeshPhysicalMaterial({
      color: 0x9ef8ff,
      emissive: 0x9e4cff,
      emissiveIntensity: 1.05,
      roughness: 0.05,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      flatShading: true,
    });
    const spire = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), prismCoreMat);
    spire.scale.set(0.72, 1.55, 0.72);
    spire.name = 'PrismCore';
    group.add(spire);

    // Three angled satellite prismatic crystals (cyan, magenta, gold)
    const satColors = [
      { col: 0x62f8ff, em: 0x22d8ff },
      { col: 0xff8ef8, em: 0xd83cff },
      { col: 0xffe47a, em: 0xffb830 },
    ];
    const satCluster = new THREE.Group();
    satCluster.name = 'PrismSatellites';
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const satMat = new THREE.MeshStandardMaterial({
        color: satColors[i].col,
        emissive: satColors[i].em,
        emissiveIntensity: 1.15,
        roughness: 0.08,
        metalness: 0.4,
        flatShading: true,
      });
      const sat = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), satMat);
      sat.scale.set(0.68, 1.38, 0.68);
      sat.position.set(Math.cos(a) * 0.76, Math.sin(a) * 0.42, Math.sin(a * 1.5) * 0.25);
      sat.rotation.z = -a * 0.5 + 0.4;
      satCluster.add(sat);
    }
    group.add(satCluster);

    // Glowing prismatic energy ring
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xe8b8ff,
      emissive: 0x5ef8ff,
      emissiveIntensity: 1.2,
      roughness: 0.1,
      metalness: 0.5,
      transparent: true,
      opacity: 0.88,
    });
    const prismRing = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.048, 8, 32), ringMat);
    prismRing.name = 'PrismRing';
    prismRing.rotation.x = Math.PI * 0.28;
    group.add(prismRing);

    const haloMat = new THREE.SpriteMaterial({
      map: this.textures.sparkleSprite,
      color: 0xd488ff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.name = 'PrismHalo';
    halo.scale.set(3.8, 3.8, 1);
    group.add(halo);

    return group;
  }

  private buildSplitterTemplate(isMini: boolean): THREE.Group {
    const group = new THREE.Group();
    const s = isMini ? 0.62 : 1.0;

    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xe699ff,
      emissive: 0xc039ff,
      emissiveIntensity: isMini ? 1.05 : 0.82,
      roughness: 0.14,
      metalness: 0.35,
      flatShading: true,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x9ef6ff,
      emissive: 0x38d9ff,
      emissiveIntensity: 0.95,
      roughness: 0.12,
      metalness: 0.45,
      flatShading: true,
    });

    if (isMini) {
      // Single energetic faceted amethyst-cyan shard prism
      const prism = new THREE.Mesh(new THREE.OctahedronGeometry(0.68 * s, 0), coreMat);
      prism.scale.set(0.95, 1.25, 0.72);
      prism.name = 'SplitterCore';
      group.add(prism);

      const band = new THREE.Mesh(new THREE.TorusGeometry(0.76 * s, 0.07 * s, 8, 20), accentMat);
      band.name = 'SplitterRing';
      group.add(band);
    } else {
      // Twin nested crystal cores visually telegraphing that this target splits in two!
      const leftCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), coreMat);
      leftCore.position.set(-0.34, 0, 0);
      leftCore.scale.set(0.88, 1.32, 0.7);
      leftCore.rotation.z = 0.24;
      group.add(leftCore);

      const rightCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), coreMat);
      rightCore.position.set(0.34, 0, 0);
      rightCore.scale.set(0.88, 1.32, 0.7);
      rightCore.rotation.z = -0.24;
      group.add(rightCore);

      // Center diamond bridge
      const centerGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), accentMat);
      centerGem.scale.set(1.1, 0.85, 0.85);
      group.add(centerGem);

      // Rotating crystalline split-ring with twin orbital nodes
      const ringGroup = new THREE.Group();
      ringGroup.name = 'SplitterRing';
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.065, 8, 28), accentMat);
      ringGroup.add(ring);
      for (const side of [-1, 1]) {
        const node = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), coreMat);
        node.position.set(side * 0.92, 0, 0);
        ringGroup.add(node);
      }
      group.add(ringGroup);
    }

    const haloMat = new THREE.SpriteMaterial({
      map: this.textures.sparkleSprite,
      color: isMini ? 0xee88ff : 0xd46bff,
      transparent: true,
      opacity: isMini ? 0.62 : 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.name = 'NeonHalo';
    halo.scale.set(isMini ? 2.1 : 3.0, isMini ? 2.1 : 3.0, 1);
    group.add(halo);

    return group;
  }

  private buildTimeFreezeTemplate(): THREE.Group {
    const group = new THREE.Group();

    // Outer translucent glacial-cyan double pyramid spire
    const outerMat = new THREE.MeshStandardMaterial({
      color: 0x9ef8ff,
      emissive: 0x1ee6ff,
      emissiveIntensity: 0.92,
      roughness: 0.08,
      metalness: 0.22,
      flatShading: true,
      transparent: true,
      opacity: 0.78,
    });
    const spire = new THREE.Mesh(new THREE.OctahedronGeometry(0.76, 0), outerMat);
    spire.scale.set(0.76, 1.62, 0.76);
    spire.name = 'FreezeSpire';
    group.add(spire);

    // Bright diamond-white inner core
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xb8fcff,
      emissiveIntensity: 1.4,
      roughness: 0.05,
      metalness: 0.1,
      flatShading: true,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), innerMat);
    core.scale.set(0.75, 1.45, 0.75);
    group.add(core);

    // Two counter-rotating icy frost rings
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xcffaff,
      emissive: 0x3cf0ff,
      emissiveIntensity: 1.1,
      roughness: 0.12,
      metalness: 0.35,
      transparent: true,
      opacity: 0.85,
    });
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 8, 28), ringMat);
    ringA.name = 'FreezeRingA';
    ringA.rotation.x = Math.PI * 0.32;
    group.add(ringA);

    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.04, 8, 24), ringMat);
    ringB.name = 'FreezeRingB';
    ringB.rotation.y = Math.PI * 0.35;
    ringB.rotation.x = -Math.PI * 0.25;
    group.add(ringB);

    // Luminous glacial aura halo
    const haloMat = new THREE.SpriteMaterial({
      map: this.textures.sparkleSprite,
      color: 0x5cf4ff,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.name = 'NeonHalo';
    halo.scale.set(3.4, 3.4, 1);
    group.add(halo);

    return group;
  }

  public setBlizzardMode(enabled: boolean): void {
    this.blizzardMode = enabled;
    for (const t of this.targets) {
      this.applyBlizzardGlowToTarget(t.root, t.kind, t.hitCenterOffsetY, t.scale, enabled);
    }
  }

  private applyBlizzardGlowToTarget(
    root: THREE.Group,
    kind: TargetKind,
    hitCenterOffsetY: number,
    targetScale: number,
    enabled: boolean
  ): void {
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;

      if (kind === 'bullseye' && mesh.name === 'TargetFace') {
        mesh.material = enabled ? this.bullseyeBlizzardMat : this.bullseyeNormalMat;
        return;
      }

      if (
        kind === 'splitter' ||
        kind === 'splitterMini' ||
        kind === 'timefreeze' ||
        kind === 'rareGoldenFrost' ||
        kind === 'crystalMultiplier'
      ) {
        // Already emissive; boost slightly in Night Blizzard for dramatic neon pop
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && mat.isMeshStandardMaterial && mat.emissive) {
          if (mesh.userData.baseEmissiveIntensity === undefined) {
            mesh.userData.baseEmissiveIntensity = mat.emissiveIntensity;
          }
          mat.emissiveIntensity =
            (mesh.userData.baseEmissiveIntensity as number) * (enabled ? 1.45 : 1.0);
        }
        return;
      }

      // Clone material once per spawned standard/GLB mesh so we can drive emissive cleanly
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat && mat.isMeshStandardMaterial) {
        if (!mesh.userData.blizzardCloned) {
          const cloned = mat.clone();
          mesh.userData.blizzardCloned = true;
          mesh.userData.origEmissive = cloned.emissive.getHex();
          mesh.userData.origEmissiveIntensity = cloned.emissiveIntensity;
          mesh.material = cloned;
        }
        const m = mesh.material as THREE.MeshStandardMaterial;
        if (enabled) {
          if (kind === 'golden') {
            m.emissive.setHex(0xffc942);
            m.emissiveIntensity = 1.35;
          } else if (kind === 'crystal') {
            m.emissive.setHex(0x3cf5ff);
            m.emissiveIntensity = 1.2;
          } else if (kind === 'snowman') {
            m.emissive.setHex(0x45ccff);
            m.emissiveIntensity = 0.58;
          } else {
            // Bullseye wooden frame rim
            m.emissive.setHex(0x34a8ff);
            m.emissiveIntensity = 0.42;
          }
        } else {
          m.emissive.setHex((mesh.userData.origEmissive as number) ?? 0x000000);
          m.emissiveIntensity = (mesh.userData.origEmissiveIntensity as number) ?? 0;
        }
      }
    });

    // Manage subtle neon aura halo behind standard targets during Night Blizzard
    let halo = root.getObjectByName('BlizzardAura') as THREE.Sprite | undefined;
    if (enabled && (kind === 'bullseye' || kind === 'snowman' || kind === 'crystal' || kind === 'golden')) {
      if (!halo) {
        const auraColor =
          kind === 'golden'
            ? 0xffd55c
            : kind === 'crystal'
            ? 0x45f5ff
            : kind === 'snowman'
            ? 0x62d9ff
            : 0x52e0ff;
        const haloMat = new THREE.SpriteMaterial({
          map: this.textures.sparkleSprite,
          color: auraColor,
          transparent: true,
          opacity: kind === 'golden' || kind === 'crystal' ? 0.72 : 0.44,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        halo = new THREE.Sprite(haloMat);
        halo.name = 'BlizzardAura';
        const localCenterY = hitCenterOffsetY / Math.max(0.25, targetScale);
        halo.position.set(0, localCenterY, -0.18);
        const auraSize = kind === 'golden' ? 3.2 : 2.8;
        halo.scale.set(auraSize, auraSize, 1);
        root.add(halo);
      }
      halo.visible = true;
    } else if (halo) {
      halo.visible = false;
    }
  }

  public setRigManager(rigs: TargetRigManager): void {
    this.rigManager = rigs;
  }

  public getActiveFrostRuneCount(): number {
    let count = 0;
    for (const t of this.targets) {
      if (!t.hit && t.hasFrostRune) count++;
    }
    return count;
  }

  public getActiveShieldedTargetCount(): number {
    let count = 0;
    for (const t of this.targets) {
      if (!t.hit && t.hasIceShield) count++;
    }
    return count;
  }

  private attachIceShield(
    root: THREE.Group,
    kind: TargetKind,
    hitCenterOffsetY: number,
    targetScale: number
  ): THREE.Group {
    const shieldGroup = new THREE.Group();
    shieldGroup.name = 'IceShieldGroup';
    const localCenterY = hitCenterOffsetY / Math.max(0.25, targetScale);
    shieldGroup.position.set(0, localCenterY, 0);

    const shell = new THREE.Mesh(this.shieldShellGeo, this.shieldShellMat);
    shell.name = 'IceShieldShell';
    shell.renderOrder = 3;
    const rim = new THREE.Mesh(this.shieldRimGeo, this.shieldRimMat);
    rim.name = 'IceShieldRim';
    rim.rotation.z = Math.PI / 6;
    if (kind === 'snowman') {
      shieldGroup.scale.set(1.06, 1.18, 1.06);
    } else if (kind === 'crystal') {
      shieldGroup.scale.setScalar(0.95);
    }
    shieldGroup.add(shell, rim);
    root.add(shieldGroup);
    return shieldGroup;
  }

  private attachFrostRune(
    root: THREE.Group,
    kind: TargetKind,
    hitCenterOffsetY: number,
    targetScale: number
  ): THREE.Group {
    const runeGroup = new THREE.Group();
    runeGroup.name = 'FrostRuneGroup';

    const localCenterY = hitCenterOffsetY / Math.max(0.25, targetScale);
    const frontZ =
      kind === 'snowman'
        ? 0.62
        : kind === 'bullseye'
        ? 0.28
        : kind === 'crystal'
        ? 0.36
        : 0.44;
    runeGroup.position.set(0, localCenterY, frontZ);

    const sigilPlane = new THREE.Mesh(this.runePlaneGeo, this.runeSigilMat);
    sigilPlane.name = 'FrostRuneSigil';
    sigilPlane.renderOrder = 4;
    runeGroup.add(sigilPlane);

    const ring = new THREE.Mesh(this.runeRingGeo, this.runeRingMat);
    ring.name = 'FrostRuneRing';
    ring.position.z = -0.02;
    runeGroup.add(ring);

    const aura = new THREE.Sprite(this.runeAuraMat);
    aura.name = 'FrostRuneAura';
    aura.position.set(0, 0, -0.06);
    aura.scale.set(2.35, 2.35, 1);
    runeGroup.add(aura);

    root.add(runeGroup);
    return runeGroup;
  }

  public clearAll(): void {
    for (const t of this.targets) {
      this.scene.remove(t.root);
    }
    this.targets.length = 0;
    this.rigManager?.releaseAll();
    this.spawnTimer = 0.25;
    this.goldenCooldown = 3.5;
    this.timefreezeCooldown = 5.5;
    this.rareGoldenCooldown = 6.5;
    this.crystalMultCooldown = 8.0;
  }

  public spawnInitialWave(cfg: LevelConfig): void {
    this.clearAll();
    const initialCount = Math.min(cfg.maxConcurrent, 3);
    for (let i = 0; i < initialCount; i++) {
      // Guarantee at least one glowing Frost Rune target in the opening wave so players spot them right away
      const guaranteeRune = i === 1;
      const guaranteeShield = i === 2 && (cfg.level >= 5 || cfg.chapter === 'Starlit Aurora' || cfg.chapter === 'Blizzard Summit');
      // Leave forceX undefined for the first target when rigs are active so it mounts on a gallery rail/pulley!
      const forceX = i === 0 && this.rigManager && this.rigManager.getActiveRigCount() > 0 ? undefined : (i - 1) * 6.5;
      this.spawnTarget(cfg, undefined, forceX, guaranteeRune, guaranteeShield);
    }
  }

  public spawnSpecialTarget(
    cfg: LevelConfig,
    kind: 'splitter' | 'timefreeze' | 'rareGoldenFrost' | 'crystalMultiplier'
  ): void {
    this.spawnTarget(cfg, kind, (Math.random() - 0.5) * 6.0);
  }

  public spawnFrostRuneTarget(cfg: LevelConfig): void {
    this.spawnTarget(cfg, 'bullseye', 0, true, false);
  }

  public spawnShieldedTarget(cfg: LevelConfig): void {
    this.spawnTarget(cfg, 'bullseye', 0, false, true);
  }

  public update(
    dt: number,
    cfg: LevelConfig,
    allowSpawning: boolean,
    onTargetEscaped?: (target: TargetInstance) => void,
    windX = 0,
    bonusRoundActive = false
  ): void {
    if (allowSpawning) {
      this.spawnTimer -= dt;
      this.goldenCooldown -= dt;
      this.timefreezeCooldown -= dt;
      this.rareGoldenCooldown -= dt * (bonusRoundActive ? 1.85 : 1.0);
      this.crystalMultCooldown -= dt * (bonusRoundActive ? 1.85 : 1.0);

      const activeRegular = this.targets.filter(
        (t) =>
          !t.hit &&
          t.kind !== 'golden' &&
          t.kind !== 'rareGoldenFrost' &&
          t.kind !== 'crystalMultiplier' &&
          t.kind !== 'timefreeze' &&
          t.kind !== 'splitterMini'
      ).length;
      if (this.spawnTimer <= 0 && activeRegular < cfg.maxConcurrent) {
        this.spawnTarget(cfg);
        this.spawnTimer = cfg.spawnInterval * (0.8 + Math.random() * 0.45);
      }

      const hasGolden = this.targets.some((t) => !t.hit && t.kind === 'golden');
      if (this.goldenCooldown <= 0 && !hasGolden) {
        if (Math.random() < cfg.goldenChance) {
          this.spawnTarget(cfg, 'golden');
          this.goldenCooldown = 11 + Math.random() * 7;
        } else {
          this.goldenCooldown = 3.2;
        }
      }

      // Unpredictable Rare Golden Frost Target spawns during bonus rounds/waves & higher trials
      const hasRareGolden = this.targets.some((t) => !t.hit && t.kind === 'rareGoldenFrost');
      const rareChance = bonusRoundActive ? 0.58 : cfg.level >= 5 ? 0.16 : 0.08;
      if (this.rareGoldenCooldown <= 0 && !hasRareGolden) {
        if (Math.random() < rareChance) {
          this.spawnTarget(cfg, 'rareGoldenFrost');
          this.rareGoldenCooldown = bonusRoundActive ? 7.5 + Math.random() * 5.0 : 14.0 + Math.random() * 8.0;
        } else {
          this.rareGoldenCooldown = bonusRoundActive ? 2.6 : 4.5;
        }
      }

      // Unpredictable Crystal Multiplier Target spawns during bonus rounds/waves
      const hasCrystalMult = this.targets.some((t) => !t.hit && t.kind === 'crystalMultiplier');
      const multChance = bonusRoundActive ? 0.54 : cfg.level >= 4 ? 0.14 : 0.07;
      if (this.crystalMultCooldown <= 0 && !hasCrystalMult) {
        if (Math.random() < multChance) {
          this.spawnTarget(cfg, 'crystalMultiplier');
          this.crystalMultCooldown = bonusRoundActive ? 8.5 + Math.random() * 5.5 : 15.0 + Math.random() * 9.0;
        } else {
          this.crystalMultCooldown = bonusRoundActive ? 3.0 : 5.0;
        }
      }

      // Time-Freeze Crystals: levels 20+ or any level in Night Blizzard mode
      const effectiveFreezeChance = this.blizzardMode
        ? Math.max(0.28, cfg.timefreezeChance)
        : cfg.timefreezeChance;
      const hasTimeFreeze = this.targets.some((t) => !t.hit && t.kind === 'timefreeze');
      if (effectiveFreezeChance > 0 && this.timefreezeCooldown <= 0 && !hasTimeFreeze) {
        if (Math.random() < effectiveFreezeChance) {
          this.spawnTarget(cfg, 'timefreeze');
          this.timefreezeCooldown = 13 + Math.random() * 6;
        } else {
          this.timefreezeCooldown = 3.8;
        }
      }
    }

    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      t.age += dt;

      if (t.hit) {
        t.hitTimer += dt;
        if (
          t.kind === 'crystal' ||
          t.kind === 'golden' ||
          t.kind === 'rareGoldenFrost' ||
          t.kind === 'crystalMultiplier' ||
          t.kind === 'splitter' ||
          t.kind === 'splitterMini' ||
          t.kind === 'timefreeze'
        ) {
          // Brief high-energy impact swell (0..0.05s) before rapid spinning crystal shatter pop
          if (t.hitTimer < 0.05) {
            const swell = 1.0 + (t.hitTimer / 0.05) * 0.24;
            t.root.scale.setScalar(t.scale * swell);
          } else {
            t.shatterScale = Math.max(0, 1.24 - (t.hitTimer - 0.05) * 9.6);
            t.root.scale.setScalar(t.scale * t.shatterScale);
          }
          t.root.rotation.z += dt * 15;
          t.root.rotation.y += dt * 11;
          if (t.hitTimer >= 0.18) {
            if (t.rigId !== undefined) this.rigManager?.releaseRig(t.id);
            this.scene.remove(t.root);
            this.targets.splice(i, 1);
          }
        } else {
          // Tactile 3D damped spring recoil (pitch back + yaw spin + roll tilt) & elastic impact punch
          const accX = -72 * t.wobbleAngle - 6.8 * t.wobbleVel;
          t.wobbleVel += accX * dt;
          t.wobbleAngle += t.wobbleVel * dt;

          const accY = -58 * t.hitYawAngle - 6.2 * t.hitYawVel;
          t.hitYawVel += accY * dt;
          t.hitYawAngle += t.hitYawVel * dt;

          const accZ = -62 * t.hitRollAngle - 6.4 * t.hitRollVel;
          t.hitRollVel += accZ * dt;
          t.hitRollAngle += t.hitRollVel * dt;

          t.root.rotation.x = t.wobbleAngle;
          t.root.rotation.y = t.hitYawAngle;
          t.root.rotation.z = t.hitRollAngle;

          // Decay brief emissive impact flash
          if (t.hitFlash > 0) {
            t.hitFlash = Math.max(0, t.hitFlash - dt * 4.2);
            this.applyHitFlash(t.root, t.hitFlash, t.isCriticalHit);
          }

          // Elastic squash-and-pop punch on hit, then smooth shrink-out
          const punch = Math.sin(t.hitTimer * 28) * Math.exp(-t.hitTimer * 9.5) * 0.13;
          const fade = t.hitTimer > 0.74 ? Math.max(0, 1 - (t.hitTimer - 0.74) * 3.2) : 1;
          const sx = t.scale * fade * (1 + punch * 0.75);
          const sy = t.scale * fade * (1 - punch * 0.65);
          t.root.scale.set(sx, sy, sx);

          if (t.hitTimer >= 1.06) {
            if (t.rigId !== undefined) this.rigManager?.releaseRig(t.id);
            this.scene.remove(t.root);
            this.targets.splice(i, 1);
          }
        }
        continue;
      }

      // Lively 3D entrance animation:
      // - Grounded targets (bullseye, snowman) spring up out of the snowbank with elastic overshoot
      // - Aerial/crystal targets materialize in a swirling frost-vortex spin-in
      const isGrounded = (t.kind === 'bullseye' || t.kind === 'snowman') && t.rigId === undefined;
      const popSpeed = t.kind === 'splitterMini' || t.kind === 'rareGoldenFrost' ? 6.8 : isGrounded ? 2.85 : 3.6;
      const popIn = Math.min(1, t.age * popSpeed);
      const easeOut = 1 - Math.pow(1 - popIn, 3);
      // Elastic overshoot bounce during the final half of entrance
      const overshoot = popIn < 1 ? Math.sin(popIn * Math.PI) * 0.14 * (1 - popIn * 0.5) : 0;
      const baseScale = t.scale * (isGrounded ? Math.max(0.28, easeOut + overshoot * 0.45) : Math.max(0.01, easeOut + overshoot));

      // Update motion according to pattern (or rig carriage) and track horizontal velocity for lively lean
      t.prevX = t.root.position.x;
      this.updateTargetMotion(t, dt);
      const vx = dt > 0.0001 ? (t.root.position.x - t.prevX) / dt : 0;

      if (isGrounded && popIn < 1) {
        // Rise energetically out of the snowbank from below ground
        const riseOffset = (1 - easeOut) * -1.75 + Math.sin(popIn * Math.PI) * 0.22;
        t.root.position.y += riseOffset;
      }
      const vortexSpin = !isGrounded && t.rigId === undefined && popIn < 1 ? Math.pow(1 - popIn, 2) * Math.PI * 1.85 : 0;

      // Animate glowing magical Frost Rune sigil & crystalline ring on the target face
      if (t.hasFrostRune && t.frostRuneGroup) {
        const sigil = t.frostRuneGroup.getObjectByName('FrostRuneSigil');
        const ring = t.frostRuneGroup.getObjectByName('FrostRuneRing');
        if (sigil) sigil.rotation.z += dt * 0.92;
        if (ring) ring.rotation.z -= dt * 1.48;
        const runePulse = 1.0 + Math.sin(t.age * 4.8 + t.phase) * 0.085;
        t.frostRuneGroup.scale.setScalar(runePulse);
      }

      // Animate crystalline Ice Shield protecting shielded targets
      if (t.hasIceShield && t.iceShieldGroup) {
        t.iceShieldGroup.rotation.y += dt * 1.1;
        const rim = t.iceShieldGroup.getObjectByName('IceShieldRim');
        if (rim) rim.rotation.z -= dt * 1.65;
      }

      // Lively per-target idle animations
      if (t.kind === 'snowman') {
        // Cheerful rhythmic snowman bounce/squash-stretch + playful waddle tilt
        const bounce = Math.sin(t.age * 3.4 + t.phase);
        const waddle = Math.sin(t.age * 2.5 + t.phase);
        const popStretch = popIn < 1 ? Math.sin(popIn * Math.PI) * 0.12 : 0;
        t.root.scale.set(
          baseScale * (1 - bounce * 0.022 - popStretch * 0.5),
          baseScale * (1 + bounce * 0.036 + popStretch),
          baseScale * (1 - bounce * 0.022 - popStretch * 0.5)
        );
        if (t.pattern !== 'pendulum') {
          const travelLean = Math.max(-0.12, Math.min(0.12, -vx * 0.018));
          t.root.rotation.z = waddle * 0.068 + travelLean;
        }
        t.root.rotation.y = Math.sin(t.age * 1.45 + t.phase) * 0.14;
        t.root.rotation.x = Math.cos(t.age * 2.2 + t.phase) * 0.028 + (1 - easeOut) * -0.28;
      } else if (t.kind === 'bullseye') {
        t.root.scale.setScalar(baseScale);
        // Subtle wind-reactive sway + gentle lean into horizontal movement
        const breeze = Math.sin(t.age * 2.1 + t.phase) * 0.026 + Math.max(-0.08, Math.min(0.08, -windX * 0.014));
        const travelLean = Math.max(-0.10, Math.min(0.10, -vx * 0.015));
        if (t.pattern !== 'pendulum') {
          t.root.rotation.z = breeze + travelLean;
        }
        t.root.rotation.x = Math.sin(t.age * 1.6 + t.phase) * 0.024 + (1 - easeOut) * -0.34;
        t.root.rotation.y = Math.sin(t.age * 1.15 + t.phase) * 0.065;
      } else if (t.kind === 'crystal') {
        const shimmer = 1 + Math.sin(t.age * 3.6 + t.phase) * 0.035;
        t.root.scale.setScalar(baseScale * shimmer);
        t.root.rotation.y = Math.sin(t.age * 2.2 + t.phase) * 0.45 + vortexSpin;
        t.root.rotation.z = Math.cos(t.age * 1.7 + t.phase) * 0.09;
      } else if (t.kind === 'golden') {
        const shimmer = 1 + Math.sin(t.age * 4.4 + t.phase) * 0.045;
        t.root.scale.setScalar(baseScale * shimmer);
        t.root.rotation.z += dt * 1.55;
        t.root.rotation.y = Math.sin(t.age * 2.8) * 0.38 + vortexSpin;
      } else if (t.kind === 'rareGoldenFrost') {
        // Urgent golden-ice shimmer pulse; accelerates slightly in final 2.5s before vanishing
        const timeLeft = Math.max(0, t.maxAge - t.age);
        const urgent = timeLeft < 2.5 ? 1.55 : 1.0;
        const pulse = 1 + Math.sin(t.age * 6.5 * urgent + t.phase) * (timeLeft < 2.5 ? 0.09 : 0.055);
        t.root.scale.setScalar(baseScale * pulse);
        const star = t.root.getObjectByName('RareGoldStar');
        const orbit = t.root.getObjectByName('RareOrbitRing');
        const core = t.root.getObjectByName('RareFrostCore');
        if (star) star.rotation.z += dt * 2.2 * urgent;
        if (orbit) {
          orbit.rotation.y += dt * 3.1 * urgent;
          orbit.rotation.z -= dt * 1.8 * urgent;
        }
        if (core) core.rotation.y -= dt * 2.6;
        if (vortexSpin > 0.001) t.root.rotation.y = vortexSpin;
      } else if (t.kind === 'crystalMultiplier') {
        const pulse = 1 + Math.sin(t.age * 4.2 + t.phase) * 0.05;
        t.root.scale.setScalar(baseScale * pulse);
        t.root.rotation.y += dt * 1.65;
        const sats = t.root.getObjectByName('PrismSatellites');
        const ring = t.root.getObjectByName('PrismRing');
        const halo = t.root.getObjectByName('PrismHalo') as THREE.Sprite | undefined;
        if (sats) sats.rotation.z += dt * 2.1;
        if (ring) ring.rotation.z -= dt * 2.6;
        if (halo) {
          const mat = halo.material as THREE.SpriteMaterial;
          mat.color.setHSL((t.age * 0.35 + t.phase) % 1.0, 0.85, 0.72);
        }
      } else if (t.kind === 'splitter') {
        t.root.scale.setScalar(baseScale);
        t.root.rotation.y = Math.sin(t.age * 2.4 + t.phase) * 0.45 + vortexSpin;
        const ring = t.root.getObjectByName('SplitterRing');
        if (ring) ring.rotation.z += dt * 2.4;
      } else if (t.kind === 'splitterMini') {
        t.root.scale.setScalar(baseScale);
        t.root.rotation.y += dt * 3.8;
        t.root.rotation.z += dt * 2.9;
      } else if (t.kind === 'timefreeze') {
        const pulse = 1 + Math.sin(t.age * 3.2 + t.phase) * 0.04;
        t.root.scale.setScalar(baseScale * pulse);
        t.root.rotation.y += dt * 1.35;
        const ringA = t.root.getObjectByName('FreezeRingA');
        const ringB = t.root.getObjectByName('FreezeRingB');
        if (ringA) ringA.rotation.z += dt * 1.8;
        if (ringB) ringB.rotation.z -= dt * 2.2;
      } else {
        t.root.scale.setScalar(baseScale);
      }

      // Despawn if off-range or timed out
      if (t.age >= t.maxAge || Math.abs(t.root.position.x) > 18.0) {
        if (t.rigId !== undefined) this.rigManager?.releaseRig(t.id);
        this.scene.remove(t.root);
        this.targets.splice(i, 1);
        if (
          onTargetEscaped &&
          t.kind !== 'golden' &&
          t.kind !== 'rareGoldenFrost' &&
          t.kind !== 'crystalMultiplier' &&
          t.kind !== 'timefreeze' &&
          t.kind !== 'splitterMini'
        ) {
          onTargetEscaped(t);
        }
      }
    }
  }

  private updateTargetMotion(t: TargetInstance, dt: number): void {
    if (t.rigId !== undefined && this.rigManager) {
      const rig = this.rigManager.getRigById(t.rigId);
      if (rig) {
        t.root.position.set(
          rig.anchorPos.x,
          rig.anchorPos.y + (t.rigOffsetY ?? 0),
          rig.anchorPos.z + 0.06
        );
        return;
      }
    }

    if (t.kind === 'splitterMini' && t.vel) {
      // Energetic outward arc with gentle bounce/hover so both minis are fun & fair to track
      t.vel.y -= 3.6 * dt;
      t.root.position.addScaledVector(t.vel, dt);
      if (t.root.position.y < 1.35) {
        t.root.position.y = 1.35;
        t.vel.y = Math.abs(t.vel.y) * 0.65 + 1.2;
      }
      if (t.root.position.x > 13.5 && t.vel.x > 0) t.vel.x *= -0.85;
      if (t.root.position.x < -13.5 && t.vel.x < 0) t.vel.x *= -0.85;
      return;
    }

    const p = t.age * t.speed + t.phase;
    if (t.kind === 'golden') {
      t.root.position.x += t.direction * t.speed * 2.2 * dt;
      t.root.position.y = t.origin.y + Math.sin(t.age * 2.1 + t.phase) * 1.15;
      return;
    }
    if (t.kind === 'rareGoldenFrost') {
      // Lively darting swoop in a sweeping figure-8 wave across the mid-upper snowy field
      t.root.position.x = t.origin.x + Math.sin(p * 0.92) * t.amplitudeX + Math.cos(p * 1.85) * 1.25;
      t.root.position.y = Math.max(2.2, t.origin.y + Math.sin(p * 1.84) * 1.65);
      return;
    }
    if (t.kind === 'crystalMultiplier') {
      // Graceful weaving prismatic hover across the gallery
      t.root.position.x = t.origin.x + Math.sin(p * 0.68) * t.amplitudeX;
      t.root.position.y = Math.max(2.0, t.origin.y + Math.sin(t.age * 2.3 + t.phase) * 1.25);
      return;
    }
    if (t.kind === 'timefreeze') {
      // Floats gracefully in a slow, readable horizontal wave across the mid-upper range
      t.root.position.x = t.origin.x + Math.sin(p * 0.52) * t.amplitudeX;
      t.root.position.y = t.origin.y + Math.sin(t.age * 1.9 + t.phase) * 0.95;
      return;
    }

    switch (t.pattern) {
      case 'slide':
        t.root.position.x = t.origin.x + Math.sin(p * 0.55) * t.amplitudeX;
        t.root.position.y = t.origin.y;
        break;
      case 'bob':
        t.root.position.x = t.origin.x + Math.sin(p * 0.48) * (t.amplitudeX * 0.85);
        t.root.position.y = Math.max(0, t.origin.y + Math.sin(p * 1.35) * t.amplitudeY);
        break;
      case 'figure8':
        t.root.position.x = t.origin.x + Math.sin(p * 0.62) * t.amplitudeX;
        t.root.position.y = Math.max(0.2, t.origin.y + Math.sin(p * 1.24) * t.amplitudeY);
        break;
      case 'pendulum': {
        const swing = Math.sin(p * 0.72);
        t.root.position.x = t.origin.x + swing * t.amplitudeX;
        t.root.position.y = Math.max(0.2, t.origin.y + (1 - Math.cos(swing * 1.05)) * t.amplitudeY * 1.4);
        t.root.rotation.z = -swing * 0.22;
        break;
      }
      case 'erratic':
        t.root.position.x =
          t.origin.x +
          Math.sin(p * 0.72) * (t.amplitudeX * 0.75) +
          Math.cos(p * 1.65) * (t.amplitudeX * 0.35);
        t.root.position.y = Math.max(
          0.15,
          t.origin.y + Math.sin(p * 1.35) * (t.amplitudeY * 0.75) + Math.cos(p * 2.2) * 0.45
        );
        break;
    }
  }

  private pickTargetKind(cfg: LevelConfig): TargetKind {
    // In Night Blizzard mode, guarantee Splitting Targets can appear even on early levels
    const splitterWeight = this.blizzardMode
      ? Math.max(0.18, cfg.weights.splitter)
      : cfg.weights.splitter;
    const crystalWeight = this.blizzardMode
      ? Math.max(0.16, cfg.weights.crystal)
      : cfg.weights.crystal;
    const snowmanWeight = cfg.weights.snowman;
    const bullseyeWeight = Math.max(0.2, 1.0 - crystalWeight - splitterWeight - snowmanWeight);
    const total = bullseyeWeight + snowmanWeight + crystalWeight + splitterWeight;

    const r = Math.random() * total;
    if (r < bullseyeWeight) return 'bullseye';
    if (r < bullseyeWeight + snowmanWeight) return 'snowman';
    if (r < bullseyeWeight + snowmanWeight + crystalWeight) return 'crystal';
    return 'splitter';
  }

  private getTemplate(kind: TargetKind): THREE.Group {
    if (kind === 'splitter') return this.splitterTemplate;
    if (kind === 'splitterMini') return this.splitterMiniTemplate;
    if (kind === 'timefreeze') return this.timefreezeTemplate;
    if (kind === 'rareGoldenFrost') return this.rareGoldenFrostTemplate;
    if (kind === 'crystalMultiplier') return this.crystalMultiplierTemplate;
    return this.templates[kind];
  }

  private spawnTarget(
    cfg: LevelConfig,
    forceKind?: TargetKind,
    forceX?: number,
    forceFrostRune = false,
    forceIceShield = false
  ): void {
    const kind: TargetKind = forceKind ?? this.pickTargetKind(cfg);
    const template = this.getTemplate(kind);
    const root = template.clone(true);
    const targetId = this.nextId++;

    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        if (obj.name === 'ContactShadow') {
          obj.castShadow = false;
          obj.receiveShadow = false;
          return;
        }
        obj.castShadow =
          kind !== 'golden' &&
          kind !== 'rareGoldenFrost' &&
          kind !== 'crystalMultiplier' &&
          kind !== 'timefreeze' &&
          kind !== 'splitter' &&
          kind !== 'splitterMini';
        obj.receiveShadow = true;
      }
    });

    let depth =
      kind === 'rareGoldenFrost'
        ? 21 + Math.random() * 12
        : kind === 'crystalMultiplier'
        ? 19 + Math.random() * 11
        : kind === 'golden'
        ? 24 + Math.random() * 14
        : kind === 'timefreeze'
        ? 20 + Math.random() * 12
        : cfg.minDepth + Math.random() * (cfg.maxDepth - cfg.minDepth);

    const scale =
      kind === 'rareGoldenFrost'
        ? 1.02
        : kind === 'crystalMultiplier'
        ? 0.96
        : kind === 'golden'
        ? 0.95
        : kind === 'timefreeze'
        ? Math.max(0.88, cfg.targetScale * 1.02)
        : kind === 'splitter'
        ? Math.max(0.82, cfg.targetScale * 0.98)
        : cfg.targetScale * (kind === 'crystal' ? 0.88 : 1.0);
    const dir = Math.random() < 0.5 ? 1 : -1;

    let originX = forceX !== undefined ? forceX : (Math.random() - 0.5) * 14.0;
    let originY = 0;
    let hitCenterOffsetY = 1.42 * scale;
    let hitRadius = 0.95 * scale;
    let basePoints = 100;

    if (kind === 'rareGoldenFrost') {
      originX = forceX !== undefined ? forceX : (Math.random() - 0.5) * 7.5;
      originY = 4.4 + Math.random() * 2.6;
      hitCenterOffsetY = 0;
      hitRadius = 1.12 * scale;
      basePoints = 650;
    } else if (kind === 'crystalMultiplier') {
      originX = forceX !== undefined ? forceX : (Math.random() - 0.5) * 8.5;
      originY = 3.5 + Math.random() * 2.4;
      hitCenterOffsetY = 0;
      hitRadius = 1.08 * scale;
      basePoints = 320;
    } else if (kind === 'golden') {
      originX = -dir * 14.5;
      originY = 6.2 + Math.random() * 3.4;
      hitCenterOffsetY = 0;
      hitRadius = 1.05 * scale;
      basePoints = 400;
    } else if (kind === 'timefreeze') {
      originX = forceX !== undefined ? forceX : (Math.random() - 0.5) * 10.0;
      originY = 3.4 + Math.random() * 2.8;
      hitCenterOffsetY = 0;
      hitRadius = 1.05 * scale;
      basePoints = 240;
    } else if (kind === 'splitter') {
      originY = 2.6 + Math.random() * 2.8;
      hitCenterOffsetY = 0;
      hitRadius = 1.02 * scale;
      basePoints = 160;
    } else if (kind === 'crystal') {
      originY = 2.6 + Math.random() * 3.2;
      hitCenterOffsetY = 0;
      hitRadius = 0.86 * scale;
      basePoints = 180;
    } else if (kind === 'snowman') {
      originY = 0;
      hitCenterOffsetY = 1.38 * scale;
      hitRadius = 0.98 * scale;
      basePoints = 120;
    } else {
      originY = 0;
      hitCenterOffsetY = 1.45 * scale;
      hitRadius = 0.96 * scale;
      basePoints = 100;
    }

    // Mount regular targets onto visible 3D rails & vertical pulley systems when available
    let rigId: number | undefined;
    let rigOffsetY: number | undefined;
    const rigEligible =
      forceX === undefined &&
      this.rigManager !== null &&
      this.rigManager.getActiveRigCount() > 0 &&
      (kind === 'bullseye' || kind === 'snowman' || kind === 'crystal' || kind === 'splitter');
    if (rigEligible && this.rigManager) {
      const rigCount = this.rigManager.getActiveRigCount();
      const rigChance = rigCount >= 4 ? 0.78 : rigCount >= 2 ? 0.64 : 0.48;
      if (Math.random() < rigChance) {
        const claimed = this.rigManager.claimAvailableRig(targetId);
        if (claimed) {
          rigId = claimed.id;
          const isStanding = kind === 'bullseye' || kind === 'snowman';
          rigOffsetY =
            claimed.kind === 'vertical_pulley'
              ? isStanding
                ? -0.22 * scale
                : 0
              : isStanding
              ? 0.14
              : 0.76 * scale;
          originX = claimed.anchorPos.x;
          originY = claimed.anchorPos.y + rigOffsetY;
          depth = -claimed.z;
          // Hide ground contact shadow on elevated rails & pulleys
          if (claimed.anchorPos.y > 0.75 || claimed.kind !== 'horizontal_rail') {
            const shadow = root.getObjectByName('ContactShadow');
            if (shadow) shadow.visible = false;
          }
        }
      }
    }

    // Randomly spawn glowing magical Frost Runes on eligible targets across the gallery
    const runeEligible =
      kind === 'bullseye' || kind === 'snowman' || kind === 'crystal' || kind === 'splitter';
    const currentRunes = this.getActiveFrostRuneCount();
    const runeChance = currentRunes === 0 ? 0.46 : currentRunes === 1 ? 0.28 : 0.14;
    const hasFrostRune = runeEligible && !forceIceShield && (forceFrostRune || Math.random() < runeChance);
    let frostRuneGroup: THREE.Group | undefined;
    if (hasFrostRune) {
      frostRuneGroup = this.attachFrostRune(root, kind, hitCenterOffsetY, scale);
    }

    // Spawn crystalline Ice Shields on mid-to-late level targets (and Starlit Aurora / Tournament / Blizzard modes)
    const shieldChance =
      cfg.level >= 35 || cfg.chapter === 'Starlit Aurora' || cfg.chapter === 'Blizzard Summit'
        ? 0.34
        : cfg.level >= 15
        ? 0.26
        : cfg.level >= 5
        ? 0.18
        : 0;
    const hasIceShield =
      runeEligible &&
      !hasFrostRune &&
      (forceIceShield || (this.getActiveShieldedTargetCount() < 2 && Math.random() < shieldChance));
    let iceShieldGroup: THREE.Group | undefined;
    if (hasIceShield) {
      iceShieldGroup = this.attachIceShield(root, kind, hitCenterOffsetY, scale);
    }

    const pattern = cfg.patterns[Math.floor(Math.random() * cfg.patterns.length)];
    const amplitudeX =
      kind === 'golden'
        ? 0
        : kind === 'rareGoldenFrost'
        ? 6.4
        : kind === 'crystalMultiplier'
        ? 5.4
        : kind === 'timefreeze'
        ? 5.2
        : Math.min(7.5, 2.2 + cfg.baseSpeed * 0.9);
    const amplitudeY =
      kind === 'crystal' || kind === 'splitter'
        ? 1.45
        : kind === 'bullseye' || kind === 'snowman'
        ? pattern === 'slide'
          ? 0
          : 0.75
        : 1.1;

    root.position.set(originX, originY, -depth);
    root.scale.setScalar(0.01);
    this.applyBlizzardGlowToTarget(root, kind, hitCenterOffsetY, scale, this.blizzardMode);
    this.scene.add(root);

    if (this.onTargetSpawn) {
      const fxPos = new THREE.Vector3(originX, originY + (kind === 'bullseye' || kind === 'snowman' ? 0.35 : 0), -depth);
      this.onTargetSpawn(fxPos, kind);
    }

    this.targets.push({
      id: targetId,
      kind,
      root,
      hitCenterOffsetY,
      hitRadius,
      pattern,
      origin: new THREE.Vector3(originX, originY, -depth),
      speed:
        cfg.baseSpeed *
        (kind === 'rareGoldenFrost'
          ? 1.38
          : kind === 'crystalMultiplier'
          ? 1.15
          : kind === 'crystal'
          ? 1.18
          : kind === 'splitter'
          ? 1.08
          : kind === 'timefreeze'
          ? 0.92
          : kind === 'golden'
          ? 1.25
          : 0.85 + Math.random() * 0.35),
      direction: dir,
      phase: Math.random() * Math.PI * 2,
      amplitudeX,
      amplitudeY,
      age: 0,
      maxAge:
        kind === 'rareGoldenFrost'
          ? 7.5
          : kind === 'crystalMultiplier'
          ? 9.0
          : kind === 'golden' || kind === 'timefreeze'
          ? 14
          : 16 + Math.random() * 6,
      hit: false,
      hitTimer: 0,
      wobbleVel: 0,
      wobbleAngle: 0,
      hitYawVel: 0,
      hitYawAngle: 0,
      hitRollVel: 0,
      hitRollAngle: 0,
      hitFlash: 0,
      isCriticalHit: false,
      prevX: originX,
      shatterScale: 1,
      scale,
      basePoints,
      hasFrostRune,
      frostRuneGroup,
      hasIceShield,
      iceShieldGroup,
      rigId,
      rigOffsetY,
    });
  }

  private spawnSplitMinis(parent: TargetInstance): void {
    const miniScale = Math.max(0.58, parent.scale * 0.76);
    for (const side of [-1, 1]) {
      const root = this.splitterMiniTemplate.clone(true);
      const startPos = parent.root.position.clone();
      startPos.x += side * 0.55;
      startPos.y = Math.max(1.6, startPos.y + 0.25);
      root.position.copy(startPos);
      root.scale.setScalar(0.01);
      this.applyBlizzardGlowToTarget(root, 'splitterMini', 0, miniScale, this.blizzardMode);
      this.scene.add(root);

      const vx = side * (3.8 + Math.random() * 1.6);
      const vy = 3.2 + Math.random() * 1.4;
      const vz = (Math.random() - 0.5) * 1.2;

      this.targets.push({
        id: this.nextId++,
        kind: 'splitterMini',
        root,
        hitCenterOffsetY: 0,
        hitRadius: 0.82 * miniScale,
        pattern: 'slide',
        origin: startPos.clone(),
        speed: parent.speed * 1.45,
        direction: side,
        phase: Math.random() * Math.PI * 2,
        amplitudeX: 0,
        amplitudeY: 0,
        vel: new THREE.Vector3(vx, vy, vz),
        age: 0,
        maxAge: 6.2,
        hit: false,
        hitTimer: 0,
        wobbleVel: 0,
        wobbleAngle: 0,
        hitYawVel: 0,
        hitYawAngle: 0,
        hitRollVel: 0,
        hitRollAngle: 0,
        hitFlash: 0,
        isCriticalHit: false,
        prevX: startPos.x,
        shatterScale: 1,
        scale: miniScale,
        basePoints: 220,
        hasFrostRune: false,
        hasIceShield: false,
      });
    }
  }

  private applyHitFlash(root: THREE.Group, flash: number, isCritical: boolean): void {
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      if (mesh.name === 'ContactShadow' || mesh.name === 'TargetFace') return;
      const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!mat || !mat.isMeshStandardMaterial || !mat.emissive) return;
      if (flash > 0.01) {
        mat.emissive.setHex(isCritical ? 0xffd86b : 0xa8f2ff);
        mat.emissiveIntensity = flash * (isCritical ? 1.35 : 0.85);
      } else {
        const origHex = (mesh.userData.origEmissive as number) ?? 0x000000;
        const origInt = (mesh.userData.origEmissiveIntensity as number) ?? 0;
        mat.emissive.setHex(this.blizzardMode ? (isCritical ? 0x52e0ff : origHex) : origHex);
        mat.emissiveIntensity = this.blizzardMode ? Math.max(0.42, origInt) : origInt;
      }
    });
  }

  private buildHitResult(
    t: TargetInstance,
    worldPoint: THREE.Vector3,
    radialDist: number,
    dy: number,
    overrideLabel?: string
  ): HitResult {
    const normDist = radialDist / Math.max(0.01, t.hitRadius);
    const isBullseye = t.kind === 'bullseye' && normDist <= 0.38;

    let points = t.basePoints;
    let sfxKind: HitResult['sfxKind'] = 'wood';
    let label = 'HIT!';
    let triggersTimeFreeze = false;
    let bonusCrystals = 0;
    let activatesCrystalMultiplier = false;
    const triggeredFrostRune = t.hasFrostRune;

    if (t.kind === 'rareGoldenFrost') {
      points = 650;
      sfxKind = 'rareGoldenFrost';
      label = 'RARE GOLDEN FROST!';
      bonusCrystals = 10;
    } else if (t.kind === 'crystalMultiplier') {
      points = 320;
      sfxKind = 'crystalMultiplier';
      label = 'CRYSTAL MULTIPLIER!';
      bonusCrystals = 5;
      activatesCrystalMultiplier = true;
    } else if (t.kind === 'golden') {
      points = 400;
      sfxKind = 'golden';
      label = 'GOLDEN SNOWFLAKE!';
    } else if (t.kind === 'timefreeze') {
      points = 240;
      sfxKind = 'timefreeze';
      label = 'TIME FREEZE!';
      triggersTimeFreeze = true;
    } else if (t.kind === 'splitter') {
      points = 160;
      sfxKind = 'splitter';
      label = 'SPLIT SHATTER!';
    } else if (t.kind === 'splitterMini') {
      points = 220;
      sfxKind = 'splitter';
      label = 'MINI SPLIT BONUS!';
    } else if (t.kind === 'crystal') {
      points = normDist < 0.4 ? 220 : 180;
      sfxKind = 'crystal';
      label = normDist < 0.4 ? 'CRYSTAL SHATTER!' : 'ICE HIT!';
    } else if (t.kind === 'bullseye') {
      if (isBullseye) {
        points = 180;
        sfxKind = 'bullseye';
        label = 'BULLSEYE!';
      } else {
        points = normDist < 0.65 ? 120 : 90;
        sfxKind = 'wood';
        label = normDist < 0.65 ? 'INNER RING' : 'TARGET HIT';
      }
    } else {
      // Snowman
      const isHeadshot = dy > t.hitRadius * 0.35;
      points = isHeadshot ? 160 : 120;
      sfxKind = isHeadshot ? 'bullseye' : 'wood';
      label = isHeadshot ? 'TOP HAT HIT!' : 'SNOWMAN HIT!';
    }

    if (triggeredFrostRune) {
      points += 150;
      if (!overrideLabel) {
        label = 'FROST RUNE SHATTER!';
      }
    }

    if (
      overrideLabel &&
      t.kind !== 'golden' &&
      t.kind !== 'rareGoldenFrost' &&
      t.kind !== 'crystalMultiplier' &&
      t.kind !== 'timefreeze' &&
      t.kind !== 'splitter'
    ) {
      label = overrideLabel;
    }

    return {
      target: t,
      worldPoint,
      isBullseye,
      points,
      sfxKind,
      label,
      triggersTimeFreeze,
      triggeredFrostRune,
      bonusCrystals,
      activatesCrystalMultiplier,
    };
  }

  private commitTargetHit(t: TargetInstance, normOffsetX = 0, isCritical = false): void {
    t.hit = true;
    t.hitTimer = 0;
    t.isCriticalHit = isCritical || t.hasFrostRune;
    t.hitFlash = 1.0;
    t.wobbleVel = isCritical ? -14.5 : -10.5;
    t.hitYawAngle = t.root.rotation.y;
    t.hitRollAngle = t.root.rotation.z;
    const clampedX = Math.max(-1, Math.min(1, normOffsetX));
    t.hitYawVel = -clampedX * 14.0 + (isCritical ? (Math.random() < 0.5 ? 5.5 : -5.5) : 0);
    t.hitRollVel = clampedX * 7.5;

    if (t.frostRuneGroup) {
      t.frostRuneGroup.visible = false;
    }
    if (t.iceShieldGroup) {
      t.iceShieldGroup.visible = false;
      t.hasIceShield = false;
    }

    if (t.kind === 'bullseye' || t.kind === 'snowman') {
      this.applyHitFlash(t.root, 1.0, isCritical);
    }

    // Splitting target shatters into 2 fast outward-arcing mini-targets!
    if (t.kind === 'splitter') {
      this.spawnSplitMinis(t);
    }
  }

  public checkSegmentHit(p0: THREE.Vector3, p1: THREE.Vector3, arrowType: ArrowType = 'standard'): HitResult | null {
    const hits = this.checkSegmentHitsAll(p0, p1, undefined, 1, arrowType);
    return hits.length > 0 ? hits[0] : null;
  }

  public checkSegmentHitsAll(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    ignoreIds?: Set<number>,
    maxHits = Infinity,
    arrowType: ArrowType = 'standard'
  ): HitResult[] {
    const seg = new THREE.Vector3().subVectors(p1, p0);
    const segLenSq = seg.lengthSq();
    if (segLenSq < 1e-8) return [];

    const center = new THREE.Vector3();
    const closest = new THREE.Vector3();
    const candidates: { proj: number; hit: HitResult; normOffsetX: number }[] = [];

    // Snapshot length so newly spawned splitter minis aren't immediately hit on the same frame
    const count = this.targets.length;
    for (let i = 0; i < count; i++) {
      const t = this.targets[i];
      if (t.hit) continue;
      if (ignoreIds && ignoreIds.has(t.id)) continue;

      center.copy(t.root.position);
      center.y += t.hitCenterOffsetY;

      const toCenter = new THREE.Vector3().subVectors(center, p0);
      const proj = Math.max(0, Math.min(1, toCenter.dot(seg) / segLenSq));
      closest.copy(p0).addScaledVector(seg, proj);

      const dx = closest.x - center.x;
      const dy = closest.y - center.y;
      const dz = closest.z - center.z;
      const radialDist = Math.sqrt(dx * dx + dy * dy);
      const shieldBonusRadius = t.hasIceShield ? 0.14 * t.scale : 0;
      const depthTolerance =
        t.kind === 'snowman' ? t.hitRadius * 1.1 : Math.max(0.82, t.hitRadius * 0.95);

      if (radialDist <= t.hitRadius + shieldBonusRadius && Math.abs(dz) <= depthTolerance + shieldBonusRadius) {
        candidates.push({
          proj,
          hit: this.buildHitResult(t, closest.clone(), radialDist, dy),
          normOffsetX: dx / Math.max(0.01, t.hitRadius),
        });
      }
    }

    if (candidates.length === 0) return [];
    candidates.sort((a, b) => a.proj - b.proj);

    const results: HitResult[] = [];
    const limit = Math.min(candidates.length, maxHits);
    for (let i = 0; i < limit; i++) {
      const c = candidates[i];
      const t = c.hit.target;

      if (t.hasIceShield) {
        if (arrowType === 'fire') {
          // Blazing Fire Arrow melts the Ice Shield AND destroys the target in ONE HIT with bonus melt points!
          t.hasIceShield = false;
          if (t.iceShieldGroup) t.iceShieldGroup.visible = false;
          c.hit.shieldMelted = true;
          c.hit.points += 200;
          c.hit.label = '🔥 ICE SHIELD MELTED!';
          this.commitTargetHit(t, c.normOffsetX, true);
        } else {
          // Standard/other arrows shatter the Ice Shield first, leaving the target exposed for a follow-up shot
          t.hasIceShield = false;
          if (t.iceShieldGroup) t.iceShieldGroup.visible = false;
          t.wobbleVel = -8.5;
          t.hitFlash = 0.85;
          c.hit.shieldBroken = true;
          c.hit.shieldDeflected = true;
          c.hit.isBullseye = false;
          c.hit.triggeredFrostRune = false;
          c.hit.points = 60;
          c.hit.sfxKind = 'crystal';
          c.hit.label = 'ICE SHIELD CRACKED!';
        }
        results.push(c.hit);
        continue;
      }

      if (arrowType === 'fire') {
        c.hit.points += 40;
      }

      const isCrit = c.hit.isBullseye || c.hit.label === 'TOP HAT HIT!' || Boolean(c.hit.triggeredFrostRune);
      this.commitTargetHit(t, c.normOffsetX, isCrit);
      results.push(c.hit);
    }
    return results;
  }

  public chainLightningFrom(
    originWorld: THREE.Vector3,
    maxChains: number,
    range: number,
    ignoreIds: Set<number>
  ): HitResult[] {
    const candidates: { target: TargetInstance; center: THREE.Vector3; dist: number }[] = [];
    const count = this.targets.length;
    for (let i = 0; i < count; i++) {
      const t = this.targets[i];
      if (t.hit) continue;
      if (ignoreIds.has(t.id)) continue;
      const center = new THREE.Vector3(t.root.position.x, t.root.position.y + t.hitCenterOffsetY, t.root.position.z);
      const dist = center.distanceTo(originWorld);
      if (dist <= range) {
        candidates.push({ target: t, center, dist });
      }
    }
    if (candidates.length === 0) return [];
    candidates.sort((a, b) => a.dist - b.dist);

    const results: HitResult[] = [];
    const limit = Math.min(maxChains, candidates.length);
    for (let i = 0; i < limit; i++) {
      const c = candidates[i];
      ignoreIds.add(c.target.id);
      const hit = this.buildHitResult(c.target, c.center.clone(), c.target.hitRadius * 0.4, 0, '⚡ CHAIN LIGHTNING!');
      hit.points += 90;
      this.commitTargetHit(c.target, Math.sign(c.center.x - originWorld.x) * 0.7, true);
      results.push(hit);
    }
    return results;
  }

  public detonateRadius(
    centerWorld: THREE.Vector3,
    radius: number,
    ignoreIds?: Set<number>,
    customLabel = 'FROST BLAST!'
  ): HitResult[] {
    const results: HitResult[] = [];
    const targetCenter = new THREE.Vector3();
    // Snapshot count so minis spawned by a splitter caught in the blast survive for follow-up shots
    const count = this.targets.length;
    for (let i = 0; i < count; i++) {
      const t = this.targets[i];
      if (t.hit) continue;
      if (ignoreIds && ignoreIds.has(t.id)) continue;

      targetCenter.copy(t.root.position);
      targetCenter.y += t.hitCenterOffsetY;
      const dist = targetCenter.distanceTo(centerWorld);
      if (dist <= radius + t.hitRadius * 0.75) {
        const hit = this.buildHitResult(t, targetCenter.clone(), t.hitRadius * 0.45, 0, customLabel);
        const dirX = Math.sign(targetCenter.x - centerWorld.x) * 0.8;
        this.commitTargetHit(t, dirX, true);
        results.push(hit);
      }
    }
    return results;
  }

  public getFirstActiveTargetWorldPos(): THREE.Vector3 | null {
    for (const t of this.targets) {
      if (!t.hit) {
        return new THREE.Vector3(t.root.position.x, t.root.position.y + t.hitCenterOffsetY, t.root.position.z);
      }
    }
    return null;
  }
}
