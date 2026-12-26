import * as THREE from 'three';
import { BossHitResult, FrostGolemBossManager } from './boss';
import { HitResult, TargetManager } from './targets';
import { ProceduralTexturePack } from './textures';
import { ArrowTrailId, ArrowType, ArrowWindContext, TargetKind } from './types';

interface FlyingArrow {
  mesh: THREE.Group;
  arrowType: ArrowType;
  origin: THREE.Vector3;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  distanceTraveled: number;
  gustPhase: number;
  stuck: boolean;
  stuckLife: number;
  trailAccum: number;
  hitTargetIds: Set<number>;
  hitCount: number;
  hitBossThisFlight: boolean;
}

interface SparkleParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  twinklePhase: number;
}

interface IceCrystalShard {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  baseScale: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface SnowDustParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
  swirlPhase: number;
  swirlAmp: number;
}

interface ImpactFlash {
  active: boolean;
  sprite: THREE.Sprite;
  ring: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
  ringMaxScale: number;
}

export type BurstStyle =
  | 'frost'
  | 'snow'
  | 'crystal'
  | 'golden'
  | 'rareGolden'
  | 'prismatic'
  | 'splitter'
  | 'timefreeze'
  | 'fire'
  | 'lightning';

export interface FlyingArrowTelemetry {
  speed: number;
  pos: { x: number; y: number; z: number };
  isPiercing: boolean;
}

export class ArrowAndEffectsManager {
  private scene: THREE.Scene;
  private arrowTemplate: THREE.Group;
  private arrows: FlyingArrow[] = [];
  private equippedTrail: ArrowTrailId = 'standard_frost';

  public setArrowTrail(trail: ArrowTrailId): void {
    this.equippedTrail = trail;
  }

  public getFastestFlyingArrowTelemetry(): FlyingArrowTelemetry | null {
    let best: FlyingArrow | null = null;
    let bestSpeedSq = 0;
    for (const a of this.arrows) {
      if (a.stuck) continue;
      const spdSq = a.vel.lengthSq();
      if (spdSq > bestSpeedSq) {
        bestSpeedSq = spdSq;
        best = a;
      }
    }
    if (!best) return null;
    return {
      speed: Math.sqrt(bestSpeedSq),
      pos: { x: best.pos.x, y: best.pos.y, z: best.pos.z },
      isPiercing: best.arrowType === 'piercing',
    };
  }

  // Shared geometries & materials for flying special arrow heads
  private explosiveOrbGeo = new THREE.OctahedronGeometry(0.11, 1);
  private explosiveOrbMat = new THREE.MeshStandardMaterial({
    color: 0xa6ecff,
    emissive: 0x5898ff,
    emissiveIntensity: 1.7,
    roughness: 0.12,
    metalness: 0.2,
  });
  private piercingConeGeo = new THREE.ConeGeometry(0.075, 0.44, 6);
  private piercingConeMat = new THREE.MeshStandardMaterial({
    color: 0xd8fcff,
    emissive: 0x26f0ff,
    emissiveIntensity: 1.85,
    roughness: 0.08,
    metalness: 0.35,
    flatShading: true,
  });
  private fireHeadGeo = new THREE.OctahedronGeometry(0.12, 1);
  private fireHeadMat = new THREE.MeshStandardMaterial({
    color: 0xffd666,
    emissive: 0xff5a10,
    emissiveIntensity: 2.1,
    roughness: 0.18,
    metalness: 0.1,
  });
  private lightningHeadGeo = new THREE.OctahedronGeometry(0.11, 0);
  private lightningHeadMat = new THREE.MeshStandardMaterial({
    color: 0xe6f8ff,
    emissive: 0x62a8ff,
    emissiveIntensity: 2.1,
    roughness: 0.08,
    metalness: 0.4,
    flatShading: true,
  });

  // Layer 1: Pooled 3D glittering frost trail & bright impact sparkles (additive)
  private readonly maxSparkles = 960;
  private sparkles: SparkleParticle[] = [];
  private sparklePoints: THREE.Points;
  private sparklePosArray: Float32Array;
  private sparkleColArray: Float32Array;

  // Layer 2: Pooled 3D faceted sparkling ice crystal shards (InstancedMesh)
  private readonly maxShards = 260;
  private shards: IceCrystalShard[] = [];
  private shardCursor = 0;
  private shardMesh: THREE.InstancedMesh;
  private shardDummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();

  // Layer 3: Pooled soft lingering floating snow dust clouds (NormalBlending)
  private readonly maxDust = 420;
  private dust: SnowDustParticle[] = [];
  private dustPoints: THREE.Points;
  private dustPosArray: Float32Array;
  private dustColArray: Float32Array;

  // Layer 4: Pooled additive burst flares + expanding frost shockwave rings
  private flashes: ImpactFlash[] = [];
  private flashCursor = 0;

  // Layer 5: Pooled 3D faceted ice-crystal shockwave rings for magical Frost Rune AoE bursts
  private runeWaves: {
    active: boolean;
    group: THREE.Group;
    ringMat: THREE.MeshStandardMaterial;
    spikeMat: THREE.MeshStandardMaterial;
    life: number;
    maxLife: number;
    maxScale: number;
  }[] = [];
  private runeWaveCursor = 0;

  // Layer 6: Pooled 3D jagged electric lightning arcs for Chain Lightning Arrows
  private lightningArcs: {
    active: boolean;
    line: THREE.Line;
    mat: THREE.LineBasicMaterial;
    positions: Float32Array;
    start: THREE.Vector3;
    end: THREE.Vector3;
    life: number;
    maxLife: number;
    jitterAccum: number;
  }[] = [];
  private lightningArcCursor = 0;
  private readonly lightningSegments = 12;

  private readonly gravity = -16.2;
  private tmpDir = new THREE.Vector3();
  private tmpLook = new THREE.Vector3();

  constructor(scene: THREE.Scene, arrowTemplate: THREE.Group, textures: ProceduralTexturePack) {
    this.scene = scene;
    this.arrowTemplate = arrowTemplate;
    this.piercingConeGeo.rotateX(Math.PI / 2);

    // 1. Additive frost sparkles
    this.sparklePosArray = new Float32Array(this.maxSparkles * 3);
    this.sparkleColArray = new Float32Array(this.maxSparkles * 3);
    const sparkleGeo = new THREE.BufferGeometry();
    sparkleGeo.setAttribute('position', new THREE.BufferAttribute(this.sparklePosArray, 3));
    sparkleGeo.setAttribute('color', new THREE.BufferAttribute(this.sparkleColArray, 3));

    const sparkleMat = new THREE.PointsMaterial({
      size: 0.23,
      map: textures.sparkleSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.sparklePoints = new THREE.Points(sparkleGeo, sparkleMat);
    this.sparklePoints.frustumCulled = false;
    this.scene.add(this.sparklePoints);

    // 2. Faceted 3D glinting ice crystal shards
    const shardGeo = new THREE.OctahedronGeometry(0.125, 0);
    shardGeo.scale(0.58, 1.56, 0.50);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x8beeff,
      emissiveIntensity: 0.85,
      roughness: 0.08,
      metalness: 0.45,
      flatShading: true,
      transparent: true,
      opacity: 0.94,
    });

    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, this.maxShards);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.castShadow = false;
    this.shardMesh.receiveShadow = false;

    const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    const initColor = new THREE.Color(0xb8f2ff);
    for (let i = 0; i < this.maxShards; i++) {
      this.shards.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        baseScale: 1,
        life: 0,
        maxLife: 1,
        gravity: -8,
      });
      this.shardMesh.setMatrixAt(i, zeroMatrix);
      this.shardMesh.setColorAt(i, initColor);
    }
    this.shardMesh.instanceMatrix.needsUpdate = true;
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.shardMesh);

    // 3. Soft lingering floating snow dust clouds
    this.dustPosArray = new Float32Array(this.maxDust * 3);
    this.dustColArray = new Float32Array(this.maxDust * 3);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPosArray, 3));
    dustGeo.setAttribute('color', new THREE.BufferAttribute(this.dustColArray, 3));

    const dustMat = new THREE.PointsMaterial({
      size: 0.82,
      map: textures.snowDustSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;
    this.scene.add(this.dustPoints);

    // 4. Pooled additive burst flares + expanding frost shockwave rings
    const ringGeo = new THREE.RingGeometry(0.42, 0.56, 24);
    for (let i = 0; i < 14; i++) {
      const spriteMat = new THREE.SpriteMaterial({
        map: textures.sparkleSprite,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(0, -999, 0);
      sprite.scale.set(0.01, 0.01, 1);
      this.scene.add(sprite);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xaef6ff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(0, -999, 0);
      ring.scale.setScalar(0.01);
      this.scene.add(ring);

      this.flashes.push({
        active: false,
        sprite,
        ring,
        life: 0,
        maxLife: 0.34,
        maxScale: 2.8,
        ringMaxScale: 3.4,
      });
    }

    // 5. Pooled 3D Ice Crystal Shockwave Rings for Frost Rune bursts
    const waveTorusGeo = new THREE.TorusGeometry(0.95, 0.055, 8, 32);
    const waveSpikeGeo = new THREE.ConeGeometry(0.09, 0.36, 4);
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      const ringMat = new THREE.MeshStandardMaterial({
        color: 0xbcfcff,
        emissive: 0x26e8ff,
        emissiveIntensity: 1.7,
        roughness: 0.08,
        metalness: 0.35,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const spikeMat = new THREE.MeshStandardMaterial({
        color: 0xe6ffff,
        emissive: 0x56d8ff,
        emissiveIntensity: 1.5,
        roughness: 0.1,
        metalness: 0.4,
        flatShading: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });

      const torus = new THREE.Mesh(waveTorusGeo, ringMat);
      group.add(torus);

      // 8 radial crystalline spikes jutting outward around the shockwave ring
      for (let s = 0; s < 8; s++) {
        const ang = (s / 8) * Math.PI * 2;
        const spike = new THREE.Mesh(waveSpikeGeo, spikeMat);
        spike.position.set(Math.cos(ang) * 1.12, Math.sin(ang) * 1.12, 0);
        spike.rotation.z = ang - Math.PI / 2;
        group.add(spike);
      }

      group.position.set(0, -999, 0);
      group.scale.setScalar(0.01);
      this.scene.add(group);
      this.runeWaves.push({
        active: false,
        group,
        ringMat,
        spikeMat,
        life: 0,
        maxLife: 0.56,
        maxScale: 7.4,
      });
    }

    // 6. Pooled 3D jagged lightning bolt arcs for Chain Lightning Arrows
    for (let i = 0; i < 8; i++) {
      const positions = new Float32Array((this.lightningSegments + 1) * 3);
      for (let k = 0; k <= this.lightningSegments; k++) {
        positions[k * 3 + 1] = -999;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({
        color: i % 2 === 0 ? 0x9ceeff : 0xd6b8ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      this.scene.add(line);
      this.lightningArcs.push({
        active: false,
        line,
        mat,
        positions,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
        life: 0,
        maxLife: 0.34,
        jitterAccum: 0,
      });
    }
  }

  public clearAll(): void {
    for (const a of this.arrows) {
      if (a.mesh.parent) a.mesh.parent.remove(a.mesh);
    }
    this.arrows.length = 0;
    this.sparkles.length = 0;
    this.dust.length = 0;
    for (const s of this.shards) {
      s.active = false;
    }
    for (const f of this.flashes) {
      f.active = false;
      f.sprite.position.set(0, -999, 0);
      (f.sprite.material as THREE.SpriteMaterial).opacity = 0;
      f.ring.position.set(0, -999, 0);
      (f.ring.material as THREE.MeshBasicMaterial).opacity = 0;
    }
    for (const w of this.runeWaves) {
      w.active = false;
      w.group.position.set(0, -999, 0);
      w.group.scale.setScalar(0.01);
      w.ringMat.opacity = 0;
      w.spikeMat.opacity = 0;
    }
    for (const arc of this.lightningArcs) {
      arc.active = false;
      arc.mat.opacity = 0;
      for (let k = 0; k <= this.lightningSegments; k++) {
        arc.positions[k * 3 + 1] = -999;
      }
      (arc.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    this.syncSparkleBuffer();
    this.syncShardBuffer();
    this.syncDustBuffer();
  }

  public fireArrow(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    charge: number,
    arrowType: ArrowType = 'standard'
  ): void {
    const mesh = this.arrowTemplate.clone(true);
    mesh.scale.setScalar(arrowType === 'piercing' ? 1.15 : 1.05);

    if (arrowType === 'explosive') {
      const orb = new THREE.Mesh(this.explosiveOrbGeo, this.explosiveOrbMat);
      orb.position.set(0, 0, 0.56);
      mesh.add(orb);
    } else if (arrowType === 'piercing') {
      const tip = new THREE.Mesh(this.piercingConeGeo, this.piercingConeMat);
      tip.position.set(0, 0, 0.66);
      mesh.add(tip);
    } else if (arrowType === 'fire') {
      const head = new THREE.Mesh(this.fireHeadGeo, this.fireHeadMat);
      head.position.set(0, 0, 0.58);
      mesh.add(head);
    } else if (arrowType === 'lightning') {
      const head = new THREE.Mesh(this.lightningHeadGeo, this.lightningHeadMat);
      head.position.set(0, 0, 0.58);
      mesh.add(head);
    }

    mesh.position.copy(origin);
    this.scene.add(mesh);

    // Punchy, high-velocity arrow release; Piercing Icicle & Chain Lightning fire faster & flatter
    const baseSpeed = 44 + charge * 58; // 44 to 102 u/s
    const speed =
      arrowType === 'piercing'
        ? baseSpeed * 1.44
        : arrowType === 'lightning'
        ? baseSpeed * 1.24
        : arrowType === 'fire'
        ? baseSpeed * 1.08
        : arrowType === 'explosive'
        ? baseSpeed * 0.98
        : baseSpeed;
    const vel = direction.clone().normalize().multiplyScalar(speed);
    if (arrowType === 'piercing') {
      // Flat, laser-like arc for Piercing Icicle
      vel.y += 0.42 + (1 - charge) * 0.32;
    } else if (arrowType === 'lightning') {
      vel.y += 0.85 + (1 - charge) * 0.45;
    } else {
      // Natural sight-zeroing elevation so short-range shots stay snappy while long-range shots drop noticeably
      vel.y += 1.68 + (1 - charge) * 0.85;
    }

    this.tmpLook.copy(origin).add(vel);
    mesh.lookAt(this.tmpLook);

    this.arrows.push({
      mesh,
      arrowType,
      origin: origin.clone(),
      pos: origin.clone(),
      prevPos: origin.clone(),
      vel,
      age: 0,
      distanceTraveled: 0,
      gustPhase: Math.random() * Math.PI * 2,
      stuck: false,
      stuckLife: 0,
      trailAccum: 0,
      hitTargetIds: new Set<number>(),
      hitCount: 0,
      hitBossThisFlight: false,
    });

    // Crisp release puff forward along arrow path
    const puffPos = origin.clone().addScaledVector(direction, 1.35);
    const puffStyle: BurstStyle =
      arrowType === 'explosive'
        ? 'splitter'
        : arrowType === 'piercing'
        ? 'timefreeze'
        : arrowType === 'fire'
        ? 'fire'
        : arrowType === 'lightning'
        ? 'lightning'
        : 'frost';
    this.spawnSparkleBurst(puffPos, puffStyle, arrowType === 'standard' ? 10 : 18);
  }

  public triggerImpactFlash(pos: THREE.Vector3, hexColor: number, _intensity = 26, scale = 3.2, maxLife = 0.36): void {
    const f = this.flashes[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % this.flashes.length;
    f.active = true;
    f.life = 0;
    f.maxLife = maxLife;
    f.maxScale = scale;
    f.ringMaxScale = scale * 1.35;
    f.sprite.position.copy(pos);
    f.sprite.position.z += 0.25;
    (f.sprite.material as THREE.SpriteMaterial).color.setHex(hexColor);
    (f.sprite.material as THREE.SpriteMaterial).opacity = 0.95;

    f.ring.position.copy(pos);
    f.ring.position.z += 0.2;
    (f.ring.material as THREE.MeshBasicMaterial).color.setHex(hexColor);
    (f.ring.material as THREE.MeshBasicMaterial).opacity = 0.9;
  }

  public spawnTargetEntranceEffect(pos: THREE.Vector3, kind: TargetKind): void {
    if (kind === 'bullseye' || kind === 'snowman') {
      // Crisp puff of snow dust & glinting frost flakes as target pops out of a snowbank
      this.spawnSnowDustCloud(pos, 'snow', 12);
      this.spawnSparkleBurst(pos, 'snow', 10);
    } else if (kind === 'rareGoldenFrost' || kind === 'golden') {
      this.triggerImpactFlash(pos, 0xffe078, 22, 2.8, 0.32);
      this.spawnSparkleBurst(pos, 'golden', 18);
    } else if (kind === 'crystalMultiplier') {
      this.triggerImpactFlash(pos, 0xd488ff, 22, 2.6, 0.30);
      this.spawnSparkleBurst(pos, 'prismatic', 16);
    } else {
      // Swirling glacial frost materialization shimmer
      this.spawnSparkleBurst(pos, kind === 'splitter' ? 'splitter' : 'crystal', 14);
      this.spawnSnowDustCloud(pos, 'crystal', 8);
    }
  }

  public spawnFrostExplosion(pos: THREE.Vector3): void {
    // Dramatic twin expanding icy shockwave rings + dense crystal shatter & snow plume
    this.triggerImpactFlash(pos, 0x7ef2ff, 44, 6.2, 0.48);
    this.triggerImpactFlash(pos, 0xc89eff, 36, 9.2, 0.56);
    this.spawnSparkleBurst(pos, 'timefreeze', 76);
    this.spawnSparkleBurst(pos, 'splitter', 44);
    this.spawnIceCrystalShards(pos, 'crystal', 58);
    this.spawnSnowDustCloud(pos, 'timefreeze', 46);
  }

  public spawnFrostRuneBurst(pos: THREE.Vector3): void {
    // Dazzling 3D ice crystal shockwave ring + twin glowing cyan/cobalt pulse rings + crystal shatter
    const w = this.runeWaves[this.runeWaveCursor];
    this.runeWaveCursor = (this.runeWaveCursor + 1) % this.runeWaves.length;
    w.active = true;
    w.life = 0;
    w.maxLife = 0.58;
    w.maxScale = 7.8;
    w.group.position.copy(pos);
    w.group.position.z += 0.25;
    w.group.scale.setScalar(0.3);
    w.group.rotation.set(0, 0, Math.random() * Math.PI);
    w.ringMat.opacity = 0.96;
    w.spikeMat.opacity = 0.98;

    this.triggerImpactFlash(pos, 0x52f8ff, 48, 6.4, 0.50);
    this.triggerImpactFlash(pos, 0x2698ff, 38, 10.2, 0.60);
    this.spawnSparkleBurst(pos, 'timefreeze', 78);
    this.spawnIceCrystalShards(pos, 'crystal', 56);
    this.spawnSnowDustCloud(pos, 'timefreeze', 38);
  }

  public spawnBurst(pos: THREE.Vector3, style: BurstStyle, count: number): void {
    this.spawnSparkleBurst(pos, style, count);
    if (style !== 'frost') {
      const shardCount =
        style === 'rareGolden'
          ? 64
          : style === 'prismatic'
          ? 58
          : style === 'golden'
          ? 48
          : style === 'timefreeze'
          ? 52
          : style === 'splitter'
          ? 42
          : style === 'crystal'
          ? 38
          : Math.max(16, Math.round(count * 0.8));
      const dustCount =
        style === 'rareGolden'
          ? 46
          : style === 'prismatic'
          ? 42
          : style === 'golden'
          ? 36
          : style === 'timefreeze'
          ? 42
          : style === 'splitter'
          ? 32
          : style === 'crystal'
          ? 28
          : Math.max(18, Math.round(count * 0.95));
      this.spawnIceCrystalShards(pos, style, shardCount);
      this.spawnSnowDustCloud(pos, style, dustCount);
    }
  }

  private spawnSparkleBurst(pos: THREE.Vector3, style: BurstStyle, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.sparkles.length >= this.maxSparkles) {
        this.sparkles.shift();
      }
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd =
        (style === 'frost' ? 1.8 : 4.2) +
        Math.random() *
          (style === 'rareGolden' || style === 'prismatic'
            ? 9.6
            : style === 'golden' || style === 'timefreeze'
            ? 8.2
            : 6.0);
      let r = 0.88;
      let g = 0.97;
      let b = 1.0;
      if (style === 'rareGolden') {
        if (Math.random() < 0.65) {
          r = 1.0;
          g = 0.86 + Math.random() * 0.14;
          b = 0.24 + Math.random() * 0.34;
        } else {
          r = 0.45 + Math.random() * 0.4;
          g = 0.96 + Math.random() * 0.04;
          b = 1.0;
        }
      } else if (style === 'prismatic') {
        const pick = i % 4;
        if (pick === 0) {
          r = 0.34;
          g = 0.96;
          b = 1.0;
        } else if (pick === 1) {
          r = 0.96;
          g = 0.46;
          b = 1.0;
        } else if (pick === 2) {
          r = 1.0;
          g = 0.88;
          b = 0.38;
        } else {
          r = 0.48;
          g = 1.0;
          b = 0.82;
        }
      } else if (style === 'golden') {
        r = 1.0;
        g = 0.85 + Math.random() * 0.15;
        b = 0.28 + Math.random() * 0.35;
      } else if (style === 'timefreeze') {
        r = 0.32 + Math.random() * 0.55;
        g = 0.94 + Math.random() * 0.06;
        b = 1.0;
      } else if (style === 'splitter') {
        if (Math.random() < 0.6) {
          r = 0.88 + Math.random() * 0.12;
          g = 0.45 + Math.random() * 0.3;
          b = 1.0;
        } else {
          r = 0.55;
          g = 0.95;
          b = 1.0;
        }
      } else if (style === 'fire') {
        if (Math.random() < 0.65) {
          r = 1.0;
          g = 0.42 + Math.random() * 0.46;
          b = 0.08 + Math.random() * 0.14;
        } else {
          r = 1.0;
          g = 0.88 + Math.random() * 0.12;
          b = 0.35 + Math.random() * 0.25;
        }
      } else if (style === 'lightning') {
        if (Math.random() < 0.65) {
          r = 0.48 + Math.random() * 0.44;
          g = 0.88 + Math.random() * 0.12;
          b = 1.0;
        } else {
          r = 0.78 + Math.random() * 0.22;
          g = 0.56 + Math.random() * 0.28;
          b = 1.0;
        }
      } else if (style === 'crystal') {
        r = 0.5 + Math.random() * 0.45;
        g = 0.94 + Math.random() * 0.06;
        b = 1.0;
      } else if (style === 'snow') {
        r = 0.92;
        g = 0.97;
        b = 1.0;
      } else {
        r = 0.72;
        g = 0.93;
        b = 1.0;
      }

      this.sparkles.push({
        x: pos.x + (Math.random() - 0.5) * 0.24,
        y: pos.y + (Math.random() - 0.5) * 0.24,
        z: pos.z + (Math.random() - 0.5) * 0.24,
        vx: Math.sin(phi) * Math.cos(theta) * spd,
        vy: Math.cos(phi) * spd + (style === 'frost' ? 0.35 : style === 'fire' ? 3.2 : 2.3),
        vz: Math.sin(phi) * Math.sin(theta) * spd,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.65,
        r,
        g,
        b,
        gravity:
          style === 'fire'
            ? -1.4
            : style === 'lightning'
            ? -2.8
            : style === 'golden' || style === 'rareGolden' || style === 'prismatic' || style === 'timefreeze'
            ? -2.4
            : -6.4,
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  private spawnIceCrystalShards(pos: THREE.Vector3, style: Exclude<BurstStyle, 'frost'>, count: number): void {
    for (let i = 0; i < count; i++) {
      const idx = this.shardCursor;
      this.shardCursor = (this.shardCursor + 1) % this.maxShards;
      const s = this.shards[idx];

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed =
        (style === 'golden' || style === 'rareGolden' || style === 'prismatic' || style === 'timefreeze' ? 5.2 : 3.6) +
        Math.random() * (style === 'crystal' || style === 'splitter' || style === 'prismatic' ? 6.8 : 4.8);

      s.active = true;
      s.x = pos.x + (Math.random() - 0.5) * 0.32;
      s.y = pos.y + (Math.random() - 0.5) * 0.32;
      s.z = pos.z + (Math.random() - 0.5) * 0.26;
      s.vx = Math.sin(phi) * Math.cos(theta) * speed;
      s.vy = Math.abs(Math.cos(phi)) * speed * 0.88 + 1.8 + Math.random() * 2.5;
      s.vz = Math.sin(phi) * Math.sin(theta) * speed + Math.random() * 1.8;

      s.rx = Math.random() * Math.PI * 2;
      s.ry = Math.random() * Math.PI * 2;
      s.rz = Math.random() * Math.PI * 2;
      s.vrx = (Math.random() - 0.5) * 18;
      s.vry = (Math.random() - 0.5) * 18;
      s.vrz = (Math.random() - 0.5) * 18;

      const styleScale =
        style === 'rareGolden' || style === 'prismatic'
          ? 1.24
          : style === 'timefreeze' || style === 'golden'
          ? 1.15
          : style === 'crystal' || style === 'splitter' || style === 'fire' || style === 'lightning'
          ? 1.02
          : 0.82;
      s.baseScale = styleScale * (0.55 + Math.random() * 0.95);
      s.life = 0;
      s.maxLife = 0.78 + Math.random() * 0.75;
      s.gravity = style === 'golden' || style === 'rareGolden' || style === 'prismatic' || style === 'timefreeze' ? -5.6 : -9.4;

      if (style === 'rareGolden') {
        if (Math.random() < 0.62) {
          this.tmpColor.setRGB(1.0, 0.84 + Math.random() * 0.16, 0.26 + Math.random() * 0.24);
        } else {
          this.tmpColor.setRGB(0.42 + Math.random() * 0.45, 0.96, 1.0);
        }
      } else if (style === 'prismatic') {
        const pick = i % 4;
        if (pick === 0) this.tmpColor.setRGB(0.32, 0.96, 1.0);
        else if (pick === 1) this.tmpColor.setRGB(0.96, 0.42, 1.0);
        else if (pick === 2) this.tmpColor.setRGB(1.0, 0.86, 0.34);
        else this.tmpColor.setRGB(0.45, 1.0, 0.82);
      } else if (style === 'golden') {
        if (Math.random() < 0.7) {
          this.tmpColor.setRGB(1.0, 0.86 + Math.random() * 0.14, 0.34 + Math.random() * 0.25);
        } else {
          this.tmpColor.setRGB(0.92, 0.99, 1.0);
        }
      } else if (style === 'timefreeze') {
        this.tmpColor.setRGB(0.32 + Math.random() * 0.55, 0.95 + Math.random() * 0.05, 1.0);
      } else if (style === 'splitter') {
        if (Math.random() < 0.58) {
          this.tmpColor.setRGB(0.88 + Math.random() * 0.12, 0.42 + Math.random() * 0.35, 1.0);
        } else {
          this.tmpColor.setRGB(0.62, 0.96, 1.0);
        }
      } else if (style === 'fire') {
        this.tmpColor.setRGB(1.0, 0.45 + Math.random() * 0.45, 0.12 + Math.random() * 0.18);
      } else if (style === 'lightning') {
        this.tmpColor.setRGB(0.55 + Math.random() * 0.4, 0.86 + Math.random() * 0.14, 1.0);
      } else if (style === 'crystal') {
        this.tmpColor.setRGB(0.48 + Math.random() * 0.5, 0.94 + Math.random() * 0.06, 1.0);
      } else {
        // Reflective cyan-white winter ice shards
        this.tmpColor.setRGB(0.76 + Math.random() * 0.24, 0.95 + Math.random() * 0.05, 1.0);
      }
      this.shardMesh.setColorAt(idx, this.tmpColor);
    }
    if (this.shardMesh.instanceColor) {
      this.shardMesh.instanceColor.needsUpdate = true;
    }
  }

  private spawnSnowDustCloud(pos: THREE.Vector3, style: Exclude<BurstStyle, 'frost'>, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.dust.length >= this.maxDust) {
        this.dust.shift();
      }
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 1.4 + Math.random() * 3.4;

      let r = 0.93;
      let g = 0.97;
      let b = 1.0;
      if (style === 'rareGolden') {
        r = 1.0;
        g = 0.94;
        b = 0.72;
      } else if (style === 'prismatic') {
        r = 0.86;
        g = 0.88;
        b = 1.0;
      } else if (style === 'golden') {
        r = 1.0;
        g = 0.94;
        b = 0.78;
      } else if (style === 'fire') {
        r = 1.0;
        g = 0.72;
        b = 0.45;
      } else if (style === 'lightning') {
        r = 0.76;
        g = 0.92;
        b = 1.0;
      } else if (style === 'timefreeze') {
        r = 0.68;
        g = 0.96;
        b = 1.0;
      } else if (style === 'splitter') {
        r = 0.92;
        g = 0.84;
        b = 1.0;
      } else if (style === 'crystal') {
        r = 0.78;
        g = 0.95;
        b = 1.0;
      }

      this.dust.push({
        x: pos.x + (Math.random() - 0.5) * 0.55,
        y: pos.y + (Math.random() - 0.5) * 0.55,
        z: pos.z + (Math.random() - 0.5) * 0.42,
        vx: Math.sin(phi) * Math.cos(theta) * speed,
        vy: Math.cos(phi) * speed * 0.55 + 0.8 + Math.random() * 0.65,
        vz: Math.sin(phi) * Math.sin(theta) * speed,
        life: 0,
        maxLife: 1.65 + Math.random() * 1.35,
        r,
        g,
        b,
        swirlPhase: Math.random() * Math.PI * 2,
        swirlAmp: 0.45 + Math.random() * 0.65,
      });
    }
  }

  private fillLightningBoltPositions(positions: Float32Array, start: THREE.Vector3, end: THREE.Vector3): void {
    const segs = this.lightningSegments;
    const dist = start.distanceTo(end);
    const jitterAmp = Math.min(0.85, Math.max(0.22, dist * 0.085));
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = THREE.MathUtils.lerp(start.x, end.x, t);
      const y = THREE.MathUtils.lerp(start.y, end.y, t);
      const z = THREE.MathUtils.lerp(start.z, end.z, t);
      const env = i === 0 || i === segs ? 0 : Math.sin(t * Math.PI);
      positions[i * 3] = x + (Math.random() - 0.5) * jitterAmp * 2 * env;
      positions[i * 3 + 1] = y + (Math.random() - 0.5) * jitterAmp * 2 * env;
      positions[i * 3 + 2] = z + (Math.random() - 0.5) * jitterAmp * 1.4 * env;
    }
  }

  public spawnLightningArc(start: THREE.Vector3, end: THREE.Vector3): void {
    const arc = this.lightningArcs[this.lightningArcCursor];
    this.lightningArcCursor = (this.lightningArcCursor + 1) % this.lightningArcs.length;
    arc.active = true;
    arc.start.copy(start);
    arc.end.copy(end);
    arc.life = 0;
    arc.maxLife = 0.36;
    arc.jitterAccum = 0;
    this.fillLightningBoltPositions(arc.positions, start, end);
    (arc.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    arc.mat.opacity = 1.0;
  }

  public update(
    dt: number,
    windCtx: ArrowWindContext,
    targets: TargetManager,
    onHit: (hit: HitResult, arrowType: ArrowType, multiHitIndex: number) => void,
    onMiss: (worldPos: THREE.Vector3) => void,
    onExplosion?: (worldPos: THREE.Vector3, hitCount: number) => void,
    boss?: FrostGolemBossManager,
    onBossHit?: (hit: BossHitResult, arrowType: ArrowType) => void,
    onRuneBurst?: (worldPos: THREE.Vector3, splashCount: number) => void,
    onLightningChain?: (worldPos: THREE.Vector3, chainCount: number) => void
  ): void {
    const windX = windCtx.windX;
    const windGust = windCtx.windGust;
    const weatherIntensity = windCtx.weatherIntensity;
    const windPresetMult = windCtx.windIntensityMult ?? 1.0;

    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.age += dt;

      if (a.stuck) {
        a.stuckLife += dt;
        if (a.stuckLife > 1.8 || !a.mesh.parent) {
          if (a.mesh.parent) a.mesh.parent.remove(a.mesh);
          this.arrows.splice(i, 1);
        }
        continue;
      }

      a.prevPos.copy(a.pos);

      const isPierce = a.arrowType === 'piercing';
      const isExplosive = a.arrowType === 'explosive';
      const isFire = a.arrowType === 'fire';
      const isLightning = a.arrowType === 'lightning';

      const dragRate = isPierce ? 0.022 : isLightning ? 0.042 : isExplosive ? 0.095 : 0.075;
      const dragFactor = Math.exp(-dragRate * dt);
      a.vel.multiplyScalar(dragFactor);

      const gravScale = isPierce ? 0.34 : isLightning ? 0.56 : isExplosive ? 1.06 : 1.0;
      const distFactor = 1.0 + Math.min(1.85, a.distanceTraveled / 24);
      const weatherFactor = 0.72 + weatherIntensity * 0.62;
      const windBaseScale = isPierce ? 0.92 : isLightning ? 1.6 : isExplosive ? 3.9 : 3.55;
      const gustScale = (isPierce ? 0.14 : isLightning ? 0.28 : 0.68) * Math.max(0.45, windPresetMult);
      const verticalShearScale = (isPierce ? 0.08 : isLightning ? 0.18 : 0.56) * Math.max(0.45, windPresetMult);

      const lateralWindAccel =
        windX * windBaseScale * weatherFactor * distFactor +
        Math.sin(a.age * 7.2 + a.gustPhase) * windGust * gustScale * weatherFactor * Math.min(1.5, a.distanceTraveled / 18);
      const verticalWindAccel =
        Math.sin(a.age * 4.8 + a.gustPhase * 1.7) * windGust * verticalShearScale * Math.max(weatherIntensity, windPresetMult > 1.3 ? 0.75 : 0.15) * Math.min(1.4, a.distanceTraveled / 20);

      a.vel.y += (this.gravity * gravScale + verticalWindAccel) * dt;
      a.vel.x += lateralWindAccel * dt;
      a.pos.addScaledVector(a.vel, dt);
      a.distanceTraveled += a.pos.distanceTo(a.prevPos);

      a.mesh.position.copy(a.pos);
      this.tmpDir.copy(a.vel).normalize();
      this.tmpLook.copy(a.pos).add(this.tmpDir);
      a.mesh.lookAt(this.tmpLook);

      // Glittering 3D frost / ember / electric particle trail behind flying arrow
      const trailStep = isPierce ? 0.0055 : isFire || isLightning ? 0.0062 : isExplosive ? 0.0075 : 0.0095;
      a.trailAccum += dt;
      while (a.trailAccum >= trailStep) {
        a.trailAccum -= trailStep;
        if (this.sparkles.length >= this.maxSparkles) this.sparkles.shift();

        let r = 0.72 + Math.random() * 0.28;
        let g = 0.92 + Math.random() * 0.08;
        let b = 1.0;
        let ox = (Math.random() - 0.5) * (isPierce ? 0.045 : isLightning ? 0.16 : 0.09);
        let oy = (Math.random() - 0.5) * (isPierce ? 0.045 : isLightning ? 0.16 : 0.09);

        if (isFire) {
          if (Math.random() < 0.7) {
            r = 1.0;
            g = 0.42 + Math.random() * 0.44;
            b = 0.08 + Math.random() * 0.12;
          } else {
            r = 1.0;
            g = 0.86 + Math.random() * 0.14;
            b = 0.30 + Math.random() * 0.24;
          }
        } else if (isLightning) {
          if (Math.random() < 0.68) {
            r = 0.48 + Math.random() * 0.42;
            g = 0.90 + Math.random() * 0.10;
            b = 1.0;
          } else {
            r = 0.80 + Math.random() * 0.20;
            g = 0.58 + Math.random() * 0.26;
            b = 1.0;
          }
        } else if (isExplosive) {
          r = 0.76 + Math.random() * 0.24;
          g = 0.62 + Math.random() * 0.32;
          b = 1.0;
        } else if (isPierce) {
          r = 0.36 + Math.random() * 0.3;
          g = 0.96;
          b = 1.0;
        } else if (this.equippedTrail === 'peppermint_swirl') {
          const angle = a.age * 28;
          const isRed = Math.sin(angle) >= 0;
          ox = Math.cos(angle) * 0.11;
          oy = Math.sin(angle) * 0.11;
          if (isRed) {
            r = 1.0;
            g = 0.22 + Math.random() * 0.14;
            b = 0.36 + Math.random() * 0.14;
          } else {
            r = 1.0;
            g = 0.96;
            b = 0.98;
          }
        } else if (this.equippedTrail === 'golden_sparkle') {
          r = 1.0;
          g = 0.82 + Math.random() * 0.16;
          b = 0.26 + Math.random() * 0.28;
        } else if (this.equippedTrail === 'aurora_ribbon') {
          const wave = Math.sin(a.age * 16) * 0.5 + 0.5;
          ox = Math.cos(a.age * 20) * 0.09;
          oy = Math.sin(a.age * 20) * 0.09;
          r = 0.18 + wave * 0.58;
          g = 0.96 - wave * 0.42;
          b = 0.72 + wave * 0.28;
        }

        this.sparkles.push({
          x: a.pos.x + ox,
          y: a.pos.y + oy,
          z: a.pos.z + (Math.random() - 0.5) * (isPierce ? 0.045 : 0.09),
          vx: windX * (isPierce ? 0.14 : 0.35) + (Math.random() - 0.5) * (isPierce ? 0.2 : isFire ? 0.65 : 0.5),
          vy: isFire ? 0.55 + Math.random() * 0.75 : -0.15 + Math.random() * 0.35,
          vz: (Math.random() - 0.5) * (isPierce ? 0.2 : 0.4),
          life: 0,
          maxLife: isPierce ? 0.48 + Math.random() * 0.24 : isFire ? 0.44 + Math.random() * 0.28 : 0.40 + Math.random() * 0.28,
          r,
          g,
          b,
          gravity: isFire ? 0.65 : isPierce ? -0.35 : -1.1,
          twinklePhase: Math.random() * Math.PI * 2,
        });
      }

      // Check Frost Golem boss & incoming snowball interceptions along swept segment
      if (boss && boss.isActive() && !a.hitBossThisFlight) {
        const bossHit = boss.checkArrowSegment(a.prevPos, a.pos, a.arrowType);
        if (bossHit) {
          a.hitCount++;
          if (bossHit.kind === 'snowball') {
            this.spawnBurst(bossHit.worldPoint, isFire ? 'fire' : isLightning ? 'lightning' : 'crystal', 44);
            this.triggerImpactFlash(bossHit.worldPoint, isFire ? 0xff7824 : 0x80f4ff, 30, 3.6);
            onBossHit?.(bossHit, a.arrowType);
            if (!isPierce) {
              if (isExplosive) {
                this.detonateExplosiveArrow(a, bossHit.worldPoint, targets, null, onHit, onMiss, onExplosion, boss, onBossHit, onRuneBurst);
              } else {
                this.scene.remove(a.mesh);
                a.stuck = true;
                a.stuckLife = 2.0;
              }
              continue;
            }
          } else {
            a.hitBossThisFlight = true;
            if (isExplosive) {
              this.detonateExplosiveArrow(a, bossHit.worldPoint, targets, null, onHit, onMiss, onExplosion, boss, onBossHit, onRuneBurst);
              onBossHit?.(bossHit, a.arrowType);
              continue;
            }
            const style: BurstStyle = bossHit.defeated
              ? 'timefreeze'
              : isFire
              ? 'fire'
              : isLightning
              ? 'lightning'
              : bossHit.kind === 'weakpoint'
              ? 'golden'
              : 'crystal';
            this.spawnBurst(bossHit.worldPoint, style, bossHit.defeated ? 84 : bossHit.shieldMelted ? 72 : bossHit.kind === 'weakpoint' ? 58 : 34);
            this.triggerImpactFlash(
              bossHit.worldPoint,
              isFire ? 0xff7020 : isLightning ? 0x70c4ff : bossHit.kind === 'weakpoint' ? 0x5cf8ff : 0xa8e4ff,
              bossHit.defeated ? 46 : 32,
              bossHit.defeated ? 6.4 : bossHit.shieldMelted ? 5.2 : bossHit.kind === 'weakpoint' ? 4.4 : 3.0
            );
            onBossHit?.(bossHit, a.arrowType);
            if (isLightning) {
              const chained = targets.chainLightningFrom(bossHit.worldPoint, 3, 14.0, a.hitTargetIds);
              let prevPt = bossHit.worldPoint;
              for (let cIdx = 0; cIdx < chained.length; cIdx++) {
                const ch = chained[cIdx];
                this.spawnLightningArc(prevPt, ch.worldPoint);
                this.spawnBurst(ch.worldPoint, 'lightning', 34);
                this.triggerImpactFlash(ch.worldPoint, 0x74caff, 28, 3.2, 0.34);
                onHit(ch, 'lightning', cIdx + 2);
                prevPt = ch.worldPoint;
              }
              onLightningChain?.(bossHit.worldPoint, chained.length + 1);
            }
            if (!isPierce) {
              this.scene.remove(a.mesh);
              a.stuck = true;
              a.stuckLife = 2.0;
              continue;
            }
          }
        }
      }

      // Check regular target hit along swept segment [prevPos -> pos]
      if (isPierce) {
        const piercedHits = targets.checkSegmentHitsAll(a.prevPos, a.pos, a.hitTargetIds, Infinity, 'piercing');
        for (const hit of piercedHits) {
          a.hitTargetIds.add(hit.target.id);
          a.hitCount++;
          this.spawnBurst(hit.worldPoint, hit.target.kind === 'golden' ? 'golden' : 'timefreeze', 42);
          this.triggerImpactFlash(hit.worldPoint, 0x52f8ff, 30, 3.4);
          onHit(hit, 'piercing', a.hitCount);
          if (hit.triggeredFrostRune) {
            this.triggerFrostRuneNova(hit, 'piercing', targets, onHit, onRuneBurst, boss, onBossHit);
          }
        }
      } else if (isExplosive) {
        const directHit = targets.checkSegmentHit(a.prevPos, a.pos, 'explosive');
        if (directHit) {
          this.detonateExplosiveArrow(a, directHit.worldPoint, targets, directHit, onHit, onMiss, onExplosion, boss, onBossHit, onRuneBurst);
          continue;
        }
      } else if (isFire) {
        const hit = targets.checkSegmentHit(a.prevPos, a.pos, 'fire');
        if (hit) {
          this.spawnBurst(hit.worldPoint, 'fire', hit.shieldMelted ? 74 : 46);
          this.triggerImpactFlash(hit.worldPoint, 0xff7a1a, hit.shieldMelted ? 44 : 32, hit.shieldMelted ? 5.2 : 3.6, 0.42);
          if (hit.shieldMelted) {
            // Molten steam + golden-amber burst when melting an Ice Shield
            this.spawnSnowDustCloud(hit.worldPoint, 'fire', 26);
          }
          this.scene.remove(a.mesh);
          a.stuck = true;
          a.stuckLife = 2.0;
          onHit(hit, 'fire', 1);
          if (hit.triggeredFrostRune) {
            this.triggerFrostRuneNova(hit, 'fire', targets, onHit, onRuneBurst, boss, onBossHit);
          }
          continue;
        }
      } else if (isLightning) {
        const hit = targets.checkSegmentHit(a.prevPos, a.pos, 'lightning');
        if (hit) {
          a.hitTargetIds.add(hit.target.id);
          this.spawnBurst(hit.worldPoint, 'lightning', 52);
          this.triggerImpactFlash(hit.worldPoint, 0x74ccff, 36, 4.0, 0.38);
          this.scene.remove(a.mesh);
          a.stuck = true;
          a.stuckLife = 2.0;
          onHit(hit, 'lightning', 1);
          if (hit.triggeredFrostRune) {
            this.triggerFrostRuneNova(hit, 'lightning', targets, onHit, onRuneBurst, boss, onBossHit);
          }

          // Chain lightning bolts to up to 3 nearby active targets!
          const chained = targets.chainLightningFrom(hit.worldPoint, 3, 13.5, a.hitTargetIds);
          let prevPt = hit.worldPoint;
          for (let cIdx = 0; cIdx < chained.length; cIdx++) {
            const ch = chained[cIdx];
            this.spawnLightningArc(prevPt, ch.worldPoint);
            this.spawnBurst(ch.worldPoint, 'lightning', 36);
            this.triggerImpactFlash(ch.worldPoint, 0x8ad8ff, 28, 3.2, 0.34);
            onHit(ch, 'lightning', cIdx + 2);
            if (ch.triggeredFrostRune) {
              this.triggerFrostRuneNova(ch, 'lightning', targets, onHit, onRuneBurst, boss, onBossHit);
            }
            prevPt = ch.worldPoint;
          }
          onLightningChain?.(hit.worldPoint, chained.length + 1);
          continue;
        }
      } else {
        const hit = targets.checkSegmentHit(a.prevPos, a.pos, 'standard');
        if (hit) {
          if (hit.shieldDeflected) {
            this.spawnBurst(hit.worldPoint, 'crystal', 38);
            this.triggerImpactFlash(hit.worldPoint, 0x76ecff, 28, 3.0);
            this.scene.remove(a.mesh);
            a.stuck = true;
            a.stuckLife = 2.0;
          } else {
            this.handleTargetImpact(a, hit);
          }
          onHit(hit, 'standard', 1);
          if (hit.triggeredFrostRune) {
            this.triggerFrostRuneNova(hit, 'standard', targets, onHit, onRuneBurst, boss, onBossHit);
          }
          continue;
        }
      }

      // Check snow ground impact or out-of-range miss
      if (a.pos.y <= 0.12) {
        a.pos.y = 0.12;
        a.mesh.position.copy(a.pos);
        if (isExplosive) {
          this.detonateExplosiveArrow(a, a.pos.clone(), targets, null, onHit, onMiss, onExplosion, boss, onBossHit, onRuneBurst);
          continue;
        }
        a.stuck = true;
        a.stuckLife = 0;
        this.spawnSparkleBurst(a.pos, isFire ? 'fire' : isLightning ? 'lightning' : 'snow', 14);
        this.spawnIceCrystalShards(a.pos, isFire ? 'fire' : isLightning ? 'lightning' : 'snow', 8);
        this.spawnSnowDustCloud(a.pos, isFire ? 'fire' : 'snow', 16);
        if (a.hitCount === 0) {
          onMiss(a.pos.clone());
        }
        continue;
      }

      if (a.age > 3.6 || a.pos.z < -90 || Math.abs(a.pos.x) > 45) {
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
        if (a.hitCount === 0) {
          onMiss(a.pos.clone());
        }
      }
    }

    // Update 1: Additive frost sparkles
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const p = this.sparkles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.sparkles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += (p.vx + windX * 0.22) * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }

    // Update 2: Faceted 3D ice crystal shards
    const shardDrag = Math.exp(-0.85 * dt);
    for (let i = 0; i < this.maxShards; i++) {
      const s = this.shards[i];
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        continue;
      }
      s.vx *= shardDrag;
      s.vz *= shardDrag;
      s.vy += s.gravity * dt;
      s.x += (s.vx + windX * 0.35) * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.y < 0.08) {
        s.y = 0.08;
        s.vy = Math.abs(s.vy) * 0.32;
        s.vx *= 0.62;
        s.vz *= 0.62;
      }
      s.rx += s.vrx * dt;
      s.ry += s.vry * dt;
      s.rz += s.vrz * dt;
    }

    // Update 3: Soft lingering floating snow dust clouds drifting in the wind
    const dustDrag = Math.exp(-2.1 * dt);
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const d = this.dust[i];
      d.life += dt;
      if (d.life >= d.maxLife) {
        this.dust.splice(i, 1);
        continue;
      }
      d.vx *= dustDrag;
      d.vy *= dustDrag;
      d.vz *= dustDrag;
      const swirl = Math.sin(d.life * 2.4 + d.swirlPhase) * d.swirlAmp;
      d.x += (d.vx + windX * 0.78 + swirl * 0.42) * dt;
      d.y += (d.vy - 0.12 + Math.cos(d.life * 1.9 + d.swirlPhase) * 0.16) * dt;
      d.z += (d.vz + Math.cos(d.life * 1.7 + d.swirlPhase) * 0.25) * dt;
    }

    // Update 4: Pooled additive flare sprites & expanding shockwave rings
    for (const f of this.flashes) {
      if (!f.active) continue;
      f.life += dt;
      const t = f.life / f.maxLife;
      if (t >= 1) {
        f.active = false;
        f.sprite.position.set(0, -999, 0);
        (f.sprite.material as THREE.SpriteMaterial).opacity = 0;
        f.ring.position.set(0, -999, 0);
        (f.ring.material as THREE.MeshBasicMaterial).opacity = 0;
        continue;
      }
      const easeOut = 1 - Math.pow(1 - t, 3);
      const spriteScale = f.maxScale * (0.35 + easeOut * 0.9);
      f.sprite.scale.set(spriteScale, spriteScale, 1);
      (f.sprite.material as THREE.SpriteMaterial).opacity = Math.pow(1 - t, 1.7) * 0.95;

      const ringScale = 0.25 + easeOut * f.ringMaxScale;
      f.ring.scale.setScalar(ringScale);
      (f.ring.material as THREE.MeshBasicMaterial).opacity = Math.pow(1 - t, 1.5) * 0.85;
    }

    // Update 5: Pooled 3D Ice Crystal Shockwave Rings
    for (const w of this.runeWaves) {
      if (!w.active) continue;
      w.life += dt;
      const t = w.life / w.maxLife;
      if (t >= 1) {
        w.active = false;
        w.group.position.set(0, -999, 0);
        w.group.scale.setScalar(0.01);
        w.ringMat.opacity = 0;
        w.spikeMat.opacity = 0;
        continue;
      }
      const easeOut = 1 - Math.pow(1 - t, 2.6);
      const sc = 0.35 + easeOut * w.maxScale;
      w.group.scale.setScalar(sc);
      w.group.rotation.z += dt * 2.8;
      const alpha = Math.pow(1 - t, 1.45);
      w.ringMat.opacity = alpha * 0.92;
      w.spikeMat.opacity = alpha * 0.96;
    }

    // Update 6: Pooled 3D jagged lightning arcs
    for (const arc of this.lightningArcs) {
      if (!arc.active) continue;
      arc.life += dt;
      const t = arc.life / arc.maxLife;
      if (t >= 1) {
        arc.active = false;
        arc.mat.opacity = 0;
        for (let k = 0; k <= this.lightningSegments; k++) {
          arc.positions[k * 3 + 1] = -999;
        }
        (arc.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        continue;
      }
      arc.jitterAccum += dt;
      if (arc.jitterAccum >= 0.045) {
        arc.jitterAccum = 0;
        this.fillLightningBoltPositions(arc.positions, arc.start, arc.end);
        (arc.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
      arc.mat.opacity = Math.pow(1 - t, 1.35);
    }

    this.syncSparkleBuffer();
    this.syncShardBuffer();
    this.syncDustBuffer();
  }

  private triggerFrostRuneNova(
    originHit: HitResult,
    arrowType: ArrowType,
    targets: TargetManager,
    onHit: (hit: HitResult, arrowType: ArrowType, multiHitIndex: number) => void,
    onRuneBurst?: (worldPos: THREE.Vector3, splashCount: number) => void,
    boss?: FrostGolemBossManager,
    onBossHit?: (hit: BossHitResult, arrowType: ArrowType) => void
  ): void {
    const novaRadius = 8.4;
    const center = originHit.worldPoint.clone();
    this.spawnFrostRuneBurst(center);

    const ignoreIds = new Set<number>([originHit.target.id]);
    const splashHits = targets.detonateRadius(center, novaRadius, ignoreIds, 'FROST RUNE NOVA!');
    const bossSplash = boss && boss.isActive() ? boss.checkExplosionRadius(center, novaRadius) : [];

    onRuneBurst?.(center, splashHits.length + bossSplash.length);

    for (let idx = 0; idx < splashHits.length; idx++) {
      const sh = splashHits[idx];
      this.spawnBurst(sh.worldPoint, 'timefreeze', 34);
      this.triggerImpactFlash(sh.worldPoint, 0x52f8ff, 26, 3.2, 0.36);
      onHit(sh, arrowType, idx + 2);
    }

    for (const bHit of bossSplash) {
      this.spawnBurst(bHit.worldPoint, 'timefreeze', 36);
      onBossHit?.(bHit, arrowType);
    }
  }

  private detonateExplosiveArrow(
    arrow: FlyingArrow,
    impactPos: THREE.Vector3,
    targets: TargetManager,
    directHit: HitResult | null,
    onHit: (hit: HitResult, arrowType: ArrowType, multiHitIndex: number) => void,
    onMiss: (worldPos: THREE.Vector3) => void,
    onExplosion?: (worldPos: THREE.Vector3, hitCount: number) => void,
    boss?: FrostGolemBossManager,
    onBossHit?: (hit: BossHitResult, arrowType: ArrowType) => void,
    onRuneBurst?: (worldPos: THREE.Vector3, splashCount: number) => void
  ): void {
    const blastRadius = 6.2;
    const ignoreIds = directHit ? new Set<number>([directHit.target.id]) : undefined;
    const splashHits = targets.detonateRadius(impactPos, blastRadius, ignoreIds);
    const allHits = directHit ? [directHit, ...splashHits] : splashHits;
    const bossSplash = boss && !arrow.hitBossThisFlight ? boss.checkExplosionRadius(impactPos, blastRadius) : [];

    this.spawnFrostExplosion(impactPos);
    this.scene.remove(arrow.mesh);
    arrow.stuck = true;
    arrow.stuckLife = 2.0;

    onExplosion?.(impactPos, allHits.length + bossSplash.length);

    if (allHits.length === 0 && bossSplash.length === 0 && arrow.hitCount === 0) {
      onMiss(impactPos.clone());
      return;
    }

    for (let idx = 0; idx < allHits.length; idx++) {
      const hit = allHits[idx];
      if (idx > 0) {
        const bStyle: BurstStyle =
          hit.target.kind === 'rareGoldenFrost'
            ? 'rareGolden'
            : hit.target.kind === 'crystalMultiplier'
            ? 'prismatic'
            : hit.target.kind === 'golden'
            ? 'golden'
            : 'crystal';
        this.spawnBurst(hit.worldPoint, bStyle, 32);
      }
      onHit(hit, 'explosive', idx + 1);
      if (hit.triggeredFrostRune) {
        this.triggerFrostRuneNova(hit, 'explosive', targets, onHit, onRuneBurst, boss, onBossHit);
      }
    }

    for (const bHit of bossSplash) {
      this.spawnBurst(bHit.worldPoint, bHit.kind === 'snowball' ? 'crystal' : 'timefreeze', 36);
      onBossHit?.(bHit, 'explosive');
    }
  }

  private handleTargetImpact(arrow: FlyingArrow, hit: HitResult): void {
    const kind: TargetKind = hit.target.kind;
    if (kind === 'rareGoldenFrost') {
      this.spawnBurst(hit.worldPoint, 'rareGolden', 86);
      this.triggerImpactFlash(hit.worldPoint, 0xffe46b, 42, 5.4, 0.46);
      this.triggerImpactFlash(hit.worldPoint, 0x70f4ff, 34, 7.2, 0.54);
      this.scene.remove(arrow.mesh);
      arrow.stuck = true;
      arrow.stuckLife = 2.0;
    } else if (kind === 'crystalMultiplier') {
      this.spawnBurst(hit.worldPoint, 'prismatic', 80);
      this.triggerImpactFlash(hit.worldPoint, 0xe27eff, 40, 5.2, 0.44);
      this.triggerImpactFlash(hit.worldPoint, 0x58f8ff, 34, 6.8, 0.52);
      this.scene.remove(arrow.mesh);
      arrow.stuck = true;
      arrow.stuckLife = 2.0;
    } else if (kind === 'golden') {
      this.spawnBurst(hit.worldPoint, 'golden', 66);
      this.triggerImpactFlash(hit.worldPoint, 0xffe070, 34, 4.2);
      this.scene.remove(arrow.mesh);
      arrow.stuck = true;
      arrow.stuckLife = 2.0;
    } else if (kind === 'timefreeze') {
      this.spawnBurst(hit.worldPoint, 'timefreeze', 72);
      this.triggerImpactFlash(hit.worldPoint, 0x4ef6ff, 38, 4.8);
      this.scene.remove(arrow.mesh);
      arrow.stuck = true;
      arrow.stuckLife = 2.0;
    } else if (kind === 'splitter' || kind === 'splitterMini') {
      this.spawnBurst(hit.worldPoint, 'splitter', kind === 'splitter' ? 56 : 40);
      this.triggerImpactFlash(hit.worldPoint, 0xd870ff, kind === 'splitter' ? 30 : 22, kind === 'splitter' ? 3.8 : 2.6);
      this.scene.remove(arrow.mesh);
      arrow.stuck = true;
      arrow.stuckLife = 2.0;
    } else if (kind === 'crystal') {
      this.spawnBurst(hit.worldPoint, 'crystal', 54);
      this.triggerImpactFlash(hit.worldPoint, 0x7ef2ff, 28, 3.4);
      this.scene.remove(arrow.mesh);
      arrow.stuck = true;
      arrow.stuckLife = 2.0;
    } else {
      // Stick arrow into wooden bullseye or snowman so it wobbles with the target!
      const style: Exclude<BurstStyle, 'frost'> = hit.isBullseye ? 'golden' : 'snow';
      this.spawnSparkleBurst(hit.worldPoint, style, hit.isBullseye ? 44 : 28);
      this.spawnIceCrystalShards(hit.worldPoint, hit.isBullseye ? 'golden' : 'crystal', hit.isBullseye ? 32 : 20);
      this.spawnSnowDustCloud(hit.worldPoint, hit.isBullseye ? 'golden' : 'snow', hit.isBullseye ? 28 : 22);
      if (hit.isBullseye) {
        this.triggerImpactFlash(hit.worldPoint, 0xffdf78, 30, 3.6);
      }
      arrow.stuck = true;
      arrow.stuckLife = 0;
      arrow.mesh.position.copy(hit.worldPoint);
      hit.target.root.attach(arrow.mesh);
    }
  }

  private syncSparkleBuffer(): void {
    const count = this.sparkles.length;
    for (let i = 0; i < this.maxSparkles; i++) {
      const idx = i * 3;
      if (i < count) {
        const p = this.sparkles[i];
        const fade = 1 - p.life / p.maxLife;
        const twinkle = 0.72 + 0.28 * Math.sin(p.life * 26 + p.twinklePhase);
        const lum = fade * twinkle;
        this.sparklePosArray[idx] = p.x;
        this.sparklePosArray[idx + 1] = p.y;
        this.sparklePosArray[idx + 2] = p.z;
        this.sparkleColArray[idx] = p.r * lum;
        this.sparkleColArray[idx + 1] = p.g * lum;
        this.sparkleColArray[idx + 2] = p.b * lum;
      } else {
        this.sparklePosArray[idx] = 0;
        this.sparklePosArray[idx + 1] = -999;
        this.sparklePosArray[idx + 2] = 0;
        this.sparkleColArray[idx] = 0;
        this.sparkleColArray[idx + 1] = 0;
        this.sparkleColArray[idx + 2] = 0;
      }
    }
    (this.sparklePoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.sparklePoints.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  private syncShardBuffer(): void {
    for (let i = 0; i < this.maxShards; i++) {
      const s = this.shards[i];
      if (s.active) {
        const t = s.life / s.maxLife;
        // Crisp pop-in, glinting tumble, smooth shrink-out
        const scaleFactor = t < 0.1 ? t / 0.1 : 1 - Math.pow((t - 0.1) / 0.9, 1.8);
        const glint = 0.85 + 0.35 * Math.abs(Math.sin(s.life * 18 + i));
        const sc = Math.max(0.001, s.baseScale * scaleFactor * glint);
        this.shardDummy.position.set(s.x, s.y, s.z);
        this.shardDummy.rotation.set(s.rx, s.ry, s.rz);
        this.shardDummy.scale.setScalar(sc);
      } else {
        this.shardDummy.position.set(0, -999, 0);
        this.shardDummy.scale.setScalar(0);
      }
      this.shardDummy.updateMatrix();
      this.shardMesh.setMatrixAt(i, this.shardDummy.matrix);
    }
    this.shardMesh.instanceMatrix.needsUpdate = true;
  }

  private syncDustBuffer(): void {
    const count = this.dust.length;
    for (let i = 0; i < this.maxDust; i++) {
      const idx = i * 3;
      if (i < count) {
        const d = this.dust[i];
        const t = d.life / d.maxLife;
        // Soft puff-in then long gentle winter fade-out
        const alpha = t < 0.14 ? t / 0.14 : Math.pow(1 - (t - 0.14) / 0.86, 1.35);
        this.dustPosArray[idx] = d.x;
        this.dustPosArray[idx + 1] = d.y;
        this.dustPosArray[idx + 2] = d.z;
        this.dustColArray[idx] = d.r * alpha;
        this.dustColArray[idx + 1] = d.g * alpha;
        this.dustColArray[idx + 2] = d.b * alpha;
      } else {
        this.dustPosArray[idx] = 0;
        this.dustPosArray[idx + 1] = -999;
        this.dustPosArray[idx + 2] = 0;
        this.dustColArray[idx] = 0;
        this.dustColArray[idx + 1] = 0;
        this.dustColArray[idx + 2] = 0;
      }
    }
    (this.dustPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.dustPoints.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}
