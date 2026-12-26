import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';
import { GameMode, LevelConfig } from './types';

export type TargetRigKind = 'horizontal_rail' | 'diagonal_rail' | 'vertical_pulley';

export interface TargetRigSlot {
  id: number;
  kind: TargetRigKind;
  root: THREE.Group;
  carriage: THREE.Group;
  /** World-space anchor point where an attached target's origin sits. */
  anchorPos: THREE.Vector3;
  /** Current horizontal velocity (for subtle target lean). */
  velX: number;
  /** Depth (negative Z). */
  z: number;
  /** Motion endpoints. */
  start: THREE.Vector3;
  end: THREE.Vector3;
  /** Oscillating progress u in [0, 1]. */
  u: number;
  phase: number;
  speed: number;
  /** Optional pulley visuals updated every frame. */
  topWheel?: THREE.Group;
  bottomWheel?: THREE.Group;
  counterweight?: THREE.Mesh;
  leftCable?: THREE.Mesh;
  rightCable?: THREE.Mesh;
  pulleyTopY?: number;
  pulleyBottomY?: number;
  /** Target ID currently riding this rig, or null when free. */
  occupantTargetId: number | null;
}

interface RigBlueprint {
  kind: TargetRigKind;
  start: [number, number, number];
  end: [number, number, number];
  speedMult: number;
  phase: number;
  minTier: number; // 0 = early, 1 = mid, 2 = high/arcade
}

const GALLERY_RIG_BLUEPRINTS: RigBlueprint[] = [
  // Tier 0 (visible from Level 1+): crisp foreground-mid horizontal timber/iron rail
  {
    kind: 'horizontal_rail',
    start: [-8.2, 0.52, -19.5],
    end: [8.2, 0.52, -19.5],
    speedMult: 0.72,
    phase: 0.3,
    minTier: 0,
  },
  // Tier 1 (Level 3+ & all arcade modes): right-side vertical pulley tower
  {
    kind: 'vertical_pulley',
    start: [7.4, 1.35, -24.5],
    end: [7.4, 6.25, -24.5],
    speedMult: 0.88,
    phase: 1.1,
    minTier: 1,
  },
  // Tier 1 (Level 3+ & all arcade modes): mid-elevation horizontal track
  {
    kind: 'horizontal_rail',
    start: [-9.2, 2.75, -28.5],
    end: [9.2, 2.75, -28.5],
    speedMult: 0.96,
    phase: 2.4,
    minTier: 1,
  },
  // Tier 2 (Level 10+ & all arcade modes): dramatic diagonal ascending alpine track
  {
    kind: 'diagonal_rail',
    start: [-8.8, 1.45, -33.0],
    end: [8.8, 5.45, -33.0],
    speedMult: 1.08,
    phase: 0.9,
    minTier: 2,
  },
  // Tier 2 (Level 10+ & all arcade modes): left-side high-speed vertical pulley tower
  {
    kind: 'vertical_pulley',
    start: [-7.6, 1.65, -25.5],
    end: [-7.6, 6.65, -25.5],
    speedMult: 1.16,
    phase: 3.9,
    minTier: 2,
  },
  // Tier 2 (Level 16+ & all arcade modes): elevated upper gallery rail
  {
    kind: 'horizontal_rail',
    start: [-9.6, 5.15, -38.0],
    end: [9.6, 5.15, -38.0],
    speedMult: 1.24,
    phase: 4.8,
    minTier: 2,
  },
];

export class TargetRigManager {
  private scene: THREE.Scene;
  private rigGroup = new THREE.Group();
  public readonly rigs: TargetRigSlot[] = [];

  // Shared PBR materials (zero runtime allocations / zero shader recompiles)
  private timberMat: THREE.MeshStandardMaterial;
  private ironMat: THREE.MeshStandardMaterial;
  private brassMat: THREE.MeshStandardMaterial;
  private ropeMat: THREE.MeshStandardMaterial;
  private snowCapMat: THREE.MeshStandardMaterial;

  // Shared reusable geometries
  private postGeo = new THREE.BoxGeometry(0.32, 1.0, 0.32);
  private capGeo = new THREE.BoxGeometry(0.42, 0.12, 0.42);
  private bracketGeo = new THREE.BoxGeometry(0.40, 0.24, 0.40);
  private wheelRimGeo = new THREE.TorusGeometry(0.30, 0.055, 8, 20);
  private wheelHubGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.14, 12);
  private wheelSpokeGeo = new THREE.BoxGeometry(0.56, 0.045, 0.045);
  private trolleyWheelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12);
  private ropeCylGeo = new THREE.CylinderGeometry(0.026, 0.026, 1.0, 8);
  private counterweightGeo = new THREE.CylinderGeometry(0.16, 0.18, 0.46, 10);

  private activeTier = -1;
  private clock = 0;

  constructor(scene: THREE.Scene, textures: ProceduralTexturePack) {
    this.scene = scene;
    this.rigGroup.name = 'TargetGalleryRigs';
    this.scene.add(this.rigGroup);

    this.wheelHubGeo.rotateX(Math.PI / 2);
    this.trolleyWheelGeo.rotateX(Math.PI / 2);

    this.timberMat = new THREE.MeshStandardMaterial({
      map: textures.woodColor,
      normalMap: textures.woodNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: textures.woodRoughness,
      color: 0xa47b54,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.85,
    });

    this.ironMat = new THREE.MeshStandardMaterial({
      color: 0x3b4858,
      roughness: 0.38,
      metalness: 0.84,
      envMapIntensity: 1.25,
    });

    this.brassMat = new THREE.MeshStandardMaterial({
      color: 0xc89a4a,
      roughness: 0.32,
      metalness: 0.86,
      envMapIntensity: 1.35,
    });

    this.ropeMat = new THREE.MeshStandardMaterial({
      color: 0xc8b48e,
      roughness: 0.92,
      metalness: 0.02,
    });

    this.snowCapMat = new THREE.MeshStandardMaterial({
      map: textures.snowColor,
      normalMap: textures.snowNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.snowRoughness,
      color: 0xf4faff,
      roughness: 0.62,
      metalness: 0.04,
    });
  }

  public configureForRound(cfg: LevelConfig, gameMode: GameMode): void {
    const isArcade =
      gameMode === 'timeattack' ||
      gameMode === 'endurance' ||
      gameMode === 'endless' ||
      gameMode === 'daily';

    // Boss levels keep the center clear for the Frost Golem, using flank pulleys only
    let tier = 0;
    if (cfg.isBossLevel) {
      tier = 1;
    } else if (isArcade || cfg.level >= 10) {
      tier = 2;
    } else if (cfg.level >= 3) {
      tier = 1;
    }

    const rigSpeedBase = Math.max(0.55, Math.min(2.15, cfg.baseSpeed * 0.34));

    if (tier !== this.activeTier || cfg.isBossLevel) {
      this.rebuildRigs(tier, Boolean(cfg.isBossLevel), rigSpeedBase);
      this.activeTier = cfg.isBossLevel ? -2 : tier;
    } else {
      // Update rig speeds and free all slots cleanly on level restart
      for (let i = 0; i < this.rigs.length; i++) {
        this.rigs[i].occupantTargetId = null;
        const bp = GALLERY_RIG_BLUEPRINTS[i];
        if (bp) {
          this.rigs[i].speed = rigSpeedBase * bp.speedMult;
        }
      }
    }
  }

  private rebuildRigs(tier: number, isBossLevel: boolean, rigSpeedBase: number): void {
    while (this.rigGroup.children.length > 0) {
      this.rigGroup.remove(this.rigGroup.children[0]);
    }
    this.rigs.length = 0;

    let id = 1;
    for (const bp of GALLERY_RIG_BLUEPRINTS) {
      if (bp.minTier > tier) continue;
      if (isBossLevel && bp.kind !== 'vertical_pulley') continue;

      const start = new THREE.Vector3(...bp.start);
      const end = new THREE.Vector3(...bp.end);
      const speed = rigSpeedBase * bp.speedMult;

      let rig: TargetRigSlot;
      if (bp.kind === 'vertical_pulley') {
        rig = this.buildVerticalPulleyRig(id++, start, end, speed, bp.phase);
      } else {
        rig = this.buildRailRig(id++, bp.kind, start, end, speed, bp.phase);
      }
      this.rigGroup.add(rig.root);
      this.rigs.push(rig);
    }
  }

  private buildRailRig(
    id: number,
    kind: 'horizontal_rail' | 'diagonal_rail',
    start: THREE.Vector3,
    end: THREE.Vector3,
    speed: number,
    phase: number
  ): TargetRigSlot {
    const root = new THREE.Group();
    const spanVec = new THREE.Vector3().subVectors(end, start);
    const length = spanVec.length();
    const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    const angleZ = Math.atan2(spanVec.y, spanVec.x);

    // 1. Left & Right timber support posts grounded to snow (y = 0)
    for (const pt of [start, end]) {
      const postH = Math.max(0.95, pt.y + 0.55);
      const post = new THREE.Mesh(this.postGeo, this.timberMat);
      post.scale.set(1, postH, 1);
      post.position.set(pt.x, postH * 0.5, pt.z - 0.14);
      post.castShadow = true;
      post.receiveShadow = true;
      root.add(post);

      // Snow-dusted wooden cap atop each post
      const cap = new THREE.Mesh(this.capGeo, this.snowCapMat);
      cap.position.set(pt.x, postH + 0.05, pt.z - 0.14);
      root.add(cap);

      // Forged iron rail mounting bracket
      const bracket = new THREE.Mesh(this.bracketGeo, this.ironMat);
      bracket.position.set(pt.x, pt.y, pt.z - 0.06);
      root.add(bracket);

      // Angled timber brace strut on taller posts
      if (postH > 1.8) {
        const braceDir = pt.x < 0 ? -1 : 1;
        const brace = new THREE.Mesh(this.postGeo, this.timberMat);
        brace.scale.set(0.58, postH * 0.62, 0.58);
        brace.position.set(pt.x + braceDir * 0.48, postH * 0.28, pt.z - 0.14);
        brace.rotation.z = braceDir * 0.36;
        brace.castShadow = true;
        root.add(brace);
      }
    }

    // 2. Twin parallel forged-iron rails + timber sleeper beam spanning start -> end
    const trackGroup = new THREE.Group();
    trackGroup.position.copy(mid);
    trackGroup.rotation.z = angleZ;

    const beamGeo = new THREE.BoxGeometry(length + 0.35, 0.16, 0.14);
    const beam = new THREE.Mesh(beamGeo, this.timberMat);
    beam.position.set(0, -0.09, -0.14);
    beam.castShadow = true;
    beam.receiveShadow = true;
    trackGroup.add(beam);

    const ironRailGeo = new THREE.CylinderGeometry(0.042, 0.042, length + 0.3, 10);
    ironRailGeo.rotateZ(Math.PI / 2);

    const topRail = new THREE.Mesh(ironRailGeo, this.ironMat);
    topRail.position.set(0, 0.05, -0.04);
    trackGroup.add(topRail);

    const lowerRail = new THREE.Mesh(ironRailGeo, this.ironMat);
    lowerRail.position.set(0, -0.14, -0.04);
    trackGroup.add(lowerRail);

    // Subtle brass end-bumpers
    for (const side of [-1, 1]) {
      const bumper = new THREE.Mesh(this.wheelHubGeo, this.brassMat);
      bumper.position.set(side * (length * 0.5 - 0.05), 0.05, -0.04);
      trackGroup.add(bumper);
    }
    root.add(trackGroup);

    // 3. Sliding iron & timber carriage trolley with twin rollers
    const carriage = new THREE.Group();
    const trolleyBody = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.28), this.ironMat);
    trolleyBody.position.set(0, 0.0, -0.04);
    trolleyBody.rotation.z = angleZ;
    carriage.add(trolleyBody);

    for (const wx of [-0.22, 0.22]) {
      const wheel = new THREE.Mesh(this.trolleyWheelGeo, this.brassMat);
      wheel.position.set(
        wx * Math.cos(angleZ),
        wx * Math.sin(angleZ) + 0.06,
        -0.02
      );
      carriage.add(wheel);
    }

    // Vertical iron mounting cradle plate that stays upright even on diagonal rails
    const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.26), this.timberMat);
    cradle.position.set(0, 0.14, 0.02);
    carriage.add(cradle);

    carriage.position.copy(mid);
    root.add(carriage);

    return {
      id,
      kind,
      root,
      carriage,
      anchorPos: mid.clone(),
      velX: 0,
      z: mid.z,
      start,
      end,
      u: 0.5,
      phase,
      speed,
      occupantTargetId: null,
    };
  }

  private buildPulleyWheel(): THREE.Group {
    const wheel = new THREE.Group();
    const rim = new THREE.Mesh(this.wheelRimGeo, this.ironMat);
    wheel.add(rim);
    const hub = new THREE.Mesh(this.wheelHubGeo, this.brassMat);
    wheel.add(hub);
    const spokeA = new THREE.Mesh(this.wheelSpokeGeo, this.brassMat);
    wheel.add(spokeA);
    const spokeB = new THREE.Mesh(this.wheelSpokeGeo, this.brassMat);
    spokeB.rotation.z = Math.PI * 0.5;
    wheel.add(spokeB);
    return wheel;
  }

  private buildVerticalPulleyRig(
    id: number,
    start: THREE.Vector3,
    end: THREE.Vector3,
    speed: number,
    phase: number
  ): TargetRigSlot {
    const root = new THREE.Group();
    const x = start.x;
    const z = start.z;
    const minY = Math.min(start.y, end.y);
    const maxY = Math.max(start.y, end.y);
    const topY = maxY + 1.35;
    const bottomY = Math.max(0.45, minY - 0.55);
    const sideDir = x >= 0 ? 1 : -1;

    // 1. Tall timber gantry post offset slightly outward so targets never clip the wood
    const postX = x + sideDir * 0.95;
    const post = new THREE.Mesh(this.postGeo, this.timberMat);
    post.scale.set(1.15, topY + 0.55, 1.15);
    post.position.set(postX, (topY + 0.55) * 0.5, z - 0.12);
    post.castShadow = true;
    post.receiveShadow = true;
    root.add(post);

    // Snow cap on gantry post
    const cap = new THREE.Mesh(this.capGeo, this.snowCapMat);
    cap.scale.set(1.15, 1.1, 1.15);
    cap.position.set(postX, topY + 0.58, z - 0.12);
    root.add(cap);

    // Top overhanging timber cross-arm
    const armLen = 1.65;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.24, 0.24), this.timberMat);
    arm.position.set(postX - sideDir * (armLen * 0.42), topY + 0.18, z - 0.12);
    arm.castShadow = true;
    root.add(arm);

    // Diagonal iron/timber knee brace under cross-arm
    const knee = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.14), this.ironMat);
    knee.position.set(postX - sideDir * 0.42, topY - 0.34, z - 0.12);
    knee.rotation.z = sideDir * -0.78;
    root.add(knee);

    // Base snow-anchored footplate
    const baseFoot = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.22, 0.65), this.timberMat);
    baseFoot.position.set(postX - sideDir * 0.35, 0.11, z - 0.12);
    baseFoot.receiveShadow = true;
    root.add(baseFoot);

    // 2. Top & bottom spoked iron/brass pulley wheels
    const topWheel = this.buildPulleyWheel();
    topWheel.position.set(x, topY, z - 0.04);
    root.add(topWheel);

    const bottomWheel = this.buildPulleyWheel();
    bottomWheel.scale.setScalar(0.76);
    bottomWheel.position.set(x, bottomY, z - 0.04);
    root.add(bottomWheel);

    // Secondary guide pulley near post for counterweight cable
    const sideWheel = this.buildPulleyWheel();
    sideWheel.scale.setScalar(0.68);
    sideWheel.position.set(postX - sideDir * 0.28, topY, z - 0.04);
    root.add(sideWheel);

    // 3. Braided vertical ropes/cables (main lift cable + counterweight cable)
    const spanH = Math.max(0.5, topY - bottomY);
    const leftCable = new THREE.Mesh(this.ropeCylGeo, this.ropeMat);
    leftCable.scale.set(1, spanH, 1);
    leftCable.position.set(x, (topY + bottomY) * 0.5, z - 0.04);
    root.add(leftCable);

    const rightCable = new THREE.Mesh(this.ropeCylGeo, this.ropeMat);
    rightCable.scale.set(0.85, spanH * 0.72, 0.85);
    rightCable.position.set(postX - sideDir * 0.28, topY - spanH * 0.36, z - 0.04);
    root.add(rightCable);

    // Top horizontal rope span connecting main wheel to counterweight wheel
    const horizLen = Math.abs(x - (postX - sideDir * 0.28));
    const topRope = new THREE.Mesh(this.ropeCylGeo, this.ropeMat);
    topRope.rotation.z = Math.PI / 2;
    topRope.scale.set(0.85, horizLen, 0.85);
    topRope.position.set((x + (postX - sideDir * 0.28)) * 0.5, topY + 0.24, z - 0.04);
    root.add(topRope);

    // 4. Iron counterweight moving inversely to the target carriage
    const counterweight = new THREE.Mesh(this.counterweightGeo, this.ironMat);
    counterweight.position.set(postX - sideDir * 0.28, (minY + maxY) * 0.5, z - 0.04);
    counterweight.castShadow = true;
    root.add(counterweight);

    // 5. Hanging target cradle carriage attached to the lift rope
    const carriage = new THREE.Group();
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.24), this.ironMat);
    clamp.position.set(0, 0, -0.04);
    carriage.add(clamp);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 6, 14), this.brassMat);
    collar.position.set(0, 0.22, -0.02);
    carriage.add(collar);

    const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    carriage.position.copy(mid);
    root.add(carriage);

    return {
      id,
      kind: 'vertical_pulley',
      root,
      carriage,
      anchorPos: mid.clone(),
      velX: 0,
      z,
      start,
      end,
      u: 0.5,
      phase,
      speed,
      topWheel,
      bottomWheel,
      counterweight,
      leftCable,
      rightCable,
      pulleyTopY: topY,
      pulleyBottomY: bottomY,
      occupantTargetId: null,
    };
  }

  public update(dt: number): void {
    this.clock += dt;
    for (const r of this.rigs) {
      const prevX = r.anchorPos.x;
      const prevY = r.anchorPos.y;
      const prevU = r.u;

      // Smooth variable-speed sinusoidal travel along each track/pulley
      const wave = Math.sin(this.clock * r.speed + r.phase);
      r.u = 0.5 + 0.46 * wave;

      r.anchorPos.lerpVectors(r.start, r.end, r.u);
      r.carriage.position.copy(r.anchorPos);
      r.velX = dt > 0.0001 ? (r.anchorPos.x - prevX) / dt : 0;

      if (r.kind === 'vertical_pulley') {
        const dy = r.anchorPos.y - prevY;
        const wheelSpin = dy / 0.30;
        if (r.topWheel) r.topWheel.rotation.z -= wheelSpin;
        if (r.bottomWheel) r.bottomWheel.rotation.z -= wheelSpin * 1.25;

        if (r.counterweight && r.pulleyTopY !== undefined && r.pulleyBottomY !== undefined) {
          const minY = Math.min(r.start.y, r.end.y);
          const maxY = Math.max(r.start.y, r.end.y);
          const cwY = maxY - (r.anchorPos.y - minY);
          r.counterweight.position.y = cwY;
          if (r.rightCable) {
            const cwLen = Math.max(0.35, r.pulleyTopY - cwY);
            r.rightCable.scale.y = cwLen;
            r.rightCable.position.y = r.pulleyTopY - cwLen * 0.5;
          }
        }
      } else {
        // Spin rail trolley wheels proportionally to travel along track
        const du = r.u - prevU;
        const dist = du * r.start.distanceTo(r.end);
        for (const child of r.carriage.children) {
          if ((child as THREE.Mesh).geometry === this.trolleyWheelGeo) {
            child.rotation.z -= dist / 0.11;
          }
        }
      }
    }
  }

  public claimAvailableRig(targetId: number, preferKind?: TargetRigKind): TargetRigSlot | null {
    const free = this.rigs.filter((r) => r.occupantTargetId === null);
    if (free.length === 0) return null;
    let pool = free;
    if (preferKind) {
      const matching = free.filter((r) => r.kind === preferKind);
      if (matching.length > 0) pool = matching;
    }
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    chosen.occupantTargetId = targetId;
    return chosen;
  }

  public releaseRig(targetId: number): void {
    for (const r of this.rigs) {
      if (r.occupantTargetId === targetId) {
        r.occupantTargetId = null;
      }
    }
  }

  public releaseAll(): void {
    for (const r of this.rigs) {
      r.occupantTargetId = null;
    }
  }

  public getRigById(rigId: number): TargetRigSlot | undefined {
    return this.rigs.find((r) => r.id === rigId);
  }

  public getActiveRigCount(): number {
    return this.rigs.length;
  }

  public getOccupiedRigCount(): number {
    let n = 0;
    for (const r of this.rigs) {
      if (r.occupantTargetId !== null) n++;
    }
    return n;
  }
}
