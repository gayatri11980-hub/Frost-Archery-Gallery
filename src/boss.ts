import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';
import { ArrowType } from './types';

export interface BossHitResult {
  kind: 'body' | 'weakpoint' | 'snowball';
  worldPoint: THREE.Vector3;
  damage: number;
  points: number;
  label: string;
  defeated: boolean;
  defeatBonus: number;
  shieldMelted?: boolean;
  shieldBroken?: boolean;
}

export interface BossCallbacks {
  onWindup: (worldPos: THREE.Vector3) => void;
  onSnowballThrow: (worldPos: THREE.Vector3) => void;
  onSnowballHitPlayer: (worldPos: THREE.Vector3) => void;
  onBossDefeatedFinish: (worldPos: THREE.Vector3) => void;
}

interface BossSnowball {
  id: number;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  spin: THREE.Vector3;
  active: boolean;
}

type GolemActionState = 'entering' | 'patrol' | 'windup' | 'throw' | 'recover' | 'defeating';

export class FrostGolemBossManager {
  private scene: THREE.Scene;
  private template: THREE.Group;
  private textures: ProceduralTexturePack;

  private root: THREE.Group | null = null;
  private torsoNode: THREE.Object3D | null = null;
  private headNode: THREE.Object3D | null = null;
  private leftArmNode: THREE.Object3D | null = null;
  private rightArmNode: THREE.Object3D | null = null;
  private leftLegNode: THREE.Object3D | null = null;
  private rightLegNode: THREE.Object3D | null = null;
  private leftHandNode: THREE.Object3D | null = null;
  private rightHandNode: THREE.Object3D | null = null;
  private weakPointNodes: THREE.Object3D[] = [];
  private weakPointHalos: THREE.Sprite[] = [];
  private weakPointMats: THREE.MeshStandardMaterial[] = [];
  private bodyFlashMats: { mat: THREE.MeshStandardMaterial; baseHex: number; baseInt: number }[] = [];
  private iceShieldGroup: THREE.Group | null = null;
  private iceShieldActive = false;
  private iceShieldRegenTimer = 0;

  private windupSnowballMesh: THREE.Group | null = null;
  private snowballs: BossSnowball[] = [];
  private nextSnowballId = 1;

  // Shared snowball & boss ice-shield geometries & materials (pooled/reused to avoid shader recompiles)
  private snowballGeo = new THREE.IcosahedronGeometry(0.62, 1);
  private snowballMat: THREE.MeshStandardMaterial;
  private snowballSpikeGeo = new THREE.ConeGeometry(0.16, 0.42, 5);
  private snowballIceMat: THREE.MeshStandardMaterial;
  private snowballHaloMat: THREE.SpriteMaterial;
  private bossShieldGeo = new THREE.IcosahedronGeometry(2.75, 1);
  private bossShieldMat: THREE.MeshPhysicalMaterial;
  private bossShieldRingGeo = new THREE.TorusGeometry(2.85, 0.12, 8, 24);
  private bossShieldRingMat: THREE.MeshStandardMaterial;

  // Boss state
  private active = false;
  private tier = 1;
  private hp = 0;
  private maxHp = 8;
  private bossScale = 0.92;
  private baseZ = -28;
  private patrolPhase = 0;
  private stridePhase = 0;
  private state: GolemActionState = 'patrol';
  private stateTimer = 0;
  private throwCooldown = 2.8;
  private throwHand: 'left' | 'right' = 'right';
  private hitFlash = 0;
  private hitFlinch = 0;
  private blizzardMode = false;
  private bossName = 'Frost Golem';
  private defeatTriggered = false;

  private tmpWpPos = new THREE.Vector3();
  private tmpBodyPos = new THREE.Vector3();
  private tmpHeadPos = new THREE.Vector3();
  private tmpHandPos = new THREE.Vector3();
  private tmpSeg = new THREE.Vector3();
  private tmpTo = new THREE.Vector3();
  private tmpClosest = new THREE.Vector3();

  constructor(scene: THREE.Scene, golemTemplate: THREE.Group, textures: ProceduralTexturePack) {
    this.scene = scene;
    this.template = golemTemplate;
    this.textures = textures;

    // Enhance Frost Golem template materials with procedural ice & snow PBR maps
    this.template.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const src = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!src || !src.isMeshStandardMaterial) return;

      const m = src.clone();
      if (m.name === 'GolemIceRock' || m.name === 'GolemDeepGlacier') {
        m.normalMap = this.textures.iceNormal;
        m.normalScale.set(1.15, 1.15);
        m.roughnessMap = this.textures.iceRoughness;
        m.roughness = m.name === 'GolemDeepGlacier' ? 0.28 : 0.42;
        m.envMapIntensity = 1.25;
      } else if (m.name === 'GolemSnowCrust') {
        m.normalMap = this.textures.snowNormal;
        m.normalScale.set(0.95, 0.95);
        m.roughnessMap = this.textures.snowRoughness;
        m.roughness = 0.68;
      } else if (m.name === 'GolemIceCrystal') {
        m.normalMap = this.textures.iceNormal;
        m.normalScale.set(1.0, 1.0);
        m.roughness = 0.12;
        m.metalness = 0.28;
        m.emissive.setHex(0x30d8ff);
        m.emissiveIntensity = 0.72;
      } else if (m.name === 'GolemWeakCore') {
        m.roughness = 0.08;
        m.metalness = 0.22;
        m.emissive.setHex(0x4ef6ff);
        m.emissiveIntensity = 1.75;
      } else if (m.name === 'GolemEyeGlow') {
        m.emissive.setHex(0x70fbff);
        m.emissiveIntensity = 2.1;
      }
      mesh.material = m;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });

    // Shared materials for boss-hurled icy snowballs
    this.snowballMat = new THREE.MeshStandardMaterial({
      color: 0xe6f7ff,
      normalMap: this.textures.snowNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: this.textures.snowRoughness,
      roughness: 0.45,
      metalness: 0.08,
      emissive: new THREE.Color(0x3ec8ff),
      emissiveIntensity: 0.42,
      flatShading: true,
    });
    this.snowballIceMat = new THREE.MeshStandardMaterial({
      color: 0x8ef2ff,
      emissive: new THREE.Color(0x28dcff),
      emissiveIntensity: 1.25,
      roughness: 0.14,
      metalness: 0.3,
      flatShading: true,
    });
    this.snowballHaloMat = new THREE.SpriteMaterial({
      map: this.textures.sparkleSprite,
      color: 0x70efff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.bossShieldMat = new THREE.MeshPhysicalMaterial({
      color: 0x8ef4ff,
      emissive: new THREE.Color(0x18b8ff),
      emissiveIntensity: 0.55,
      roughness: 0.08,
      metalness: 0.18,
      transparent: true,
      opacity: 0.32,
      flatShading: true,
      depthWrite: false,
    });
    this.bossShieldRingMat = new THREE.MeshStandardMaterial({
      color: 0xbefaff,
      emissive: new THREE.Color(0x46e6ff),
      emissiveIntensity: 1.4,
      roughness: 0.12,
      metalness: 0.35,
      transparent: true,
      opacity: 0.72,
    });
  }

  public isActive(): boolean {
    return this.active;
  }

  public isAlive(): boolean {
    return this.active && this.hp > 0 && this.state !== 'defeating';
  }

  public isShieldActive(): boolean {
    return this.active && this.iceShieldActive;
  }

  public getHp(): number {
    return this.hp;
  }

  public getMaxHp(): number {
    return this.maxHp;
  }

  public getBossName(): string {
    return this.bossName;
  }

  public getIncomingSnowballCount(): number {
    return this.snowballs.length;
  }

  public getBossWorldCenter(): THREE.Vector3 | null {
    if (!this.root || !this.active) return null;
    return new THREE.Vector3(this.root.position.x, this.root.position.y + 3.0 * this.bossScale, this.root.position.z);
  }

  public setBlizzardMode(enabled: boolean): void {
    this.blizzardMode = enabled;
    if (!this.root) return;
    for (const mat of this.weakPointMats) {
      mat.emissiveIntensity = enabled ? 2.2 : 1.75;
    }
  }

  public clear(): void {
    if (this.root && this.root.parent) {
      this.root.parent.remove(this.root);
    }
    this.root = null;
    this.torsoNode = null;
    this.headNode = null;
    this.leftArmNode = null;
    this.rightArmNode = null;
    this.leftLegNode = null;
    this.rightLegNode = null;
    this.leftHandNode = null;
    this.rightHandNode = null;
    this.weakPointNodes = [];
    this.weakPointHalos = [];
    this.weakPointMats = [];
    this.bodyFlashMats = [];
    this.iceShieldGroup = null;
    this.iceShieldActive = false;
    this.iceShieldRegenTimer = 0;
    if (this.windupSnowballMesh && this.windupSnowballMesh.parent) {
      this.windupSnowballMesh.parent.remove(this.windupSnowballMesh);
    }
    this.windupSnowballMesh = null;

    for (const sb of this.snowballs) {
      if (sb.mesh.parent) sb.mesh.parent.remove(sb.mesh);
    }
    this.snowballs.length = 0;

    this.active = false;
    this.hp = 0;
    this.defeatTriggered = false;
  }

  private buildSnowballGroup(): THREE.Group {
    const g = new THREE.Group();
    const core = new THREE.Mesh(this.snowballGeo, this.snowballMat);
    core.castShadow = true;
    g.add(core);

    // 4 jutting glacial ice shards embedded in the snowball for clear menacing silhouette
    const dirs: [number, number, number, number, number][] = [
      [0, 0.56, 0, 0, 0],
      [0, -0.56, 0, Math.PI, 0],
      [0.56, 0, 0, 0, -Math.PI / 2],
      [-0.56, 0, 0, 0, Math.PI / 2],
    ];
    for (const [x, y, z, rx, rz] of dirs) {
      const spike = new THREE.Mesh(this.snowballSpikeGeo, this.snowballIceMat);
      spike.position.set(x, y, z);
      spike.rotation.set(rx, 0, rz);
      g.add(spike);
    }

    const halo = new THREE.Sprite(this.snowballHaloMat);
    halo.scale.set(2.5, 2.5, 1);
    g.add(halo);
    return g;
  }

  public spawnForLevel(level: number, title: string, blizzardMode: boolean): void {
    this.clear();

    this.tier = Math.max(1, Math.min(5, Math.round(level / 10)));
    this.maxHp = 6 + this.tier * 2; // Lv10: 8, Lv20: 10, Lv30: 12, Lv40: 14, Lv50: 16
    this.hp = this.maxHp;
    this.bossScale = 0.88 + this.tier * 0.04;
    this.baseZ = -26.5 - this.tier * 1.1;
    this.patrolPhase = 0;
    this.stridePhase = 0;
    this.state = 'entering';
    this.stateTimer = 0;
    this.throwCooldown = 2.6;
    this.throwHand = 'right';
    this.hitFlash = 0;
    this.hitFlinch = 0;
    this.blizzardMode = blizzardMode;
    this.bossName = title || 'Frost Golem';
    this.defeatTriggered = false;

    const root = this.template.clone(true);
    // Clone materials per boss instance so hit-flash & emissive pulse don't mutate template
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!mat || !mat.isMeshStandardMaterial) return;
      const cloned = mat.clone();
      mesh.material = cloned;
      if (cloned.name === 'GolemWeakCore') {
        this.weakPointMats.push(cloned);
      } else if (cloned.name !== 'GolemEyeGlow') {
        this.bodyFlashMats.push({
          mat: cloned,
          baseHex: cloned.emissive.getHex(),
          baseInt: cloned.emissiveIntensity,
        });
      }
    });

    // Grounded contact shadow under the giant Frost Golem
    const shadowGeo = new THREE.PlaneGeometry(7.2, 5.2);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadowSprite,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.set(0, 0.05, 0);
    shadow.name = 'ContactShadow';
    root.add(shadow);

    root.scale.setScalar(this.bossScale);
    root.position.set(0, -5.5, this.baseZ);
    this.scene.add(root);
    this.root = root;

    this.torsoNode = root.getObjectByName('GolemTorso') ?? null;
    this.headNode = root.getObjectByName('GolemHead') ?? null;
    this.leftArmNode = root.getObjectByName('GolemLeftArm') ?? null;
    this.rightArmNode = root.getObjectByName('GolemRightArm') ?? null;
    this.leftLegNode = root.getObjectByName('GolemLeftLeg') ?? null;
    this.rightLegNode = root.getObjectByName('GolemRightLeg') ?? null;
    this.leftHandNode = root.getObjectByName('GolemLeftHand') ?? null;
    this.rightHandNode = root.getObjectByName('GolemRightHand') ?? null;

    const wpNames = ['WeakPoint_Chest', 'WeakPoint_LeftShoulder', 'WeakPoint_RightShoulder'];
    for (const wpName of wpNames) {
      const wp = root.getObjectByName(wpName);
      if (wp) {
        this.weakPointNodes.push(wp);
        const haloMat = new THREE.SpriteMaterial({
          map: this.textures.sparkleSprite,
          color: 0x62f8ff,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const halo = new THREE.Sprite(haloMat);
        halo.scale.set(wpName === 'WeakPoint_Chest' ? 2.5 : 1.9, wpName === 'WeakPoint_Chest' ? 2.5 : 1.9, 1);
        wp.add(halo);
        this.weakPointHalos.push(halo);
      }
    }

    this.windupSnowballMesh = this.buildSnowballGroup();
    this.windupSnowballMesh.visible = false;
    this.scene.add(this.windupSnowballMesh);

    // Attach shimmering crystalline Ice-Core Shield around Frost Golem (melts in one hit from Blazing Fire Arrows!)
    const shieldGroup = new THREE.Group();
    shieldGroup.name = 'BossIceShield';
    const shieldShell = new THREE.Mesh(this.bossShieldGeo, this.bossShieldMat);
    const shieldRing = new THREE.Mesh(this.bossShieldRingGeo, this.bossShieldRingMat);
    shieldRing.rotation.x = Math.PI * 0.42;
    shieldGroup.add(shieldShell, shieldRing);
    shieldGroup.position.set(0, 3.1, 0);
    root.add(shieldGroup);
    this.iceShieldGroup = shieldGroup;
    this.iceShieldActive = true;
    this.iceShieldRegenTimer = 0;

    this.setBlizzardMode(blizzardMode);
    this.active = true;
  }

  public update(dt: number, cameraPos: THREE.Vector3, callbacks: BossCallbacks): void {
    if (!this.active || !this.root) return;

    // Animate & regenerate boss Ice-Core Shield
    if (this.iceShieldGroup) {
      if (this.iceShieldActive) {
        this.iceShieldGroup.visible = this.state !== 'defeating';
        this.iceShieldGroup.rotation.y += dt * 0.85;
        this.iceShieldGroup.rotation.z = Math.sin(performance.now() * 0.003) * 0.14;
      } else {
        this.iceShieldGroup.visible = false;
        if (this.state !== 'defeating' && this.hp > 2) {
          this.iceShieldRegenTimer -= dt;
          if (this.iceShieldRegenTimer <= 0) {
            this.iceShieldActive = true;
          }
        }
      }
    }

    // Update airborne snowballs
    for (let i = this.snowballs.length - 1; i >= 0; i--) {
      const sb = this.snowballs[i];
      sb.age += dt;
      sb.vel.y -= 6.8 * dt;
      sb.pos.addScaledVector(sb.vel, dt);
      sb.mesh.position.copy(sb.pos);
      sb.mesh.rotation.x += sb.spin.x * dt;
      sb.mesh.rotation.y += sb.spin.y * dt;
      sb.mesh.rotation.z += sb.spin.z * dt;

      // Check impact near archer camera
      const distToPlayer = sb.pos.distanceTo(cameraPos);
      if (distToPlayer <= 1.55 || sb.pos.z >= cameraPos.z - 0.35) {
        const hitPos = sb.pos.clone();
        this.scene.remove(sb.mesh);
        this.snowballs.splice(i, 1);
        callbacks.onSnowballHitPlayer(hitPos);
        continue;
      }

      if (sb.age >= sb.maxAge || sb.pos.y < -1.5) {
        this.scene.remove(sb.mesh);
        this.snowballs.splice(i, 1);
      }
    }

    // Decay hit flash & flinch recoil
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);
      for (const entry of this.bodyFlashMats) {
        if (this.hitFlash > 0.01) {
          entry.mat.emissive.setHex(0xb8f8ff);
          entry.mat.emissiveIntensity = entry.baseInt + this.hitFlash * 1.15;
        } else {
          entry.mat.emissive.setHex(entry.baseHex);
          entry.mat.emissiveIntensity = entry.baseInt;
        }
      }
    }
    this.hitFlinch *= Math.exp(-9.0 * dt);

    // Pulse glowing ice-core weak points so they telegraph clearly as critical targets
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.0055);
    const coreBase = this.blizzardMode ? 2.1 : 1.55;
    for (const mat of this.weakPointMats) {
      mat.emissiveIntensity = coreBase + pulse * 0.85;
    }
    for (let i = 0; i < this.weakPointHalos.length; i++) {
      const h = this.weakPointHalos[i];
      const baseS = i === 0 ? 2.35 : 1.8;
      const sc = baseS * (0.9 + pulse * 0.24);
      h.scale.set(sc, sc, 1);
      (h.material as THREE.SpriteMaterial).opacity = 0.52 + pulse * 0.32;
    }

    this.stateTimer += dt;

    if (this.state === 'entering') {
      const t = Math.min(1, this.stateTimer / 0.95);
      const ease = 1 - Math.pow(1 - t, 3);
      this.root.position.y = -5.5 * (1 - ease);
      if (this.leftArmNode) this.leftArmNode.rotation.x = -0.9 * (1 - ease);
      if (this.rightArmNode) this.rightArmNode.rotation.x = -0.9 * (1 - ease);
      if (t >= 1) {
        this.root.position.y = 0;
        this.state = 'patrol';
        this.stateTimer = 0;
        callbacks.onWindup(this.root.position.clone().add(new THREE.Vector3(0, 3.2, 0)));
      }
      return;
    }

    if (this.state === 'defeating') {
      const t = Math.min(1, this.stateTimer / 1.15);
      if (this.windupSnowballMesh) this.windupSnowballMesh.visible = false;
      this.root.rotation.x = -t * 0.65;
      this.root.position.y = -t * 2.2;
      const shrink = Math.max(0.01, 1 - Math.pow(t, 2.2));
      this.root.scale.setScalar(this.bossScale * shrink);
      if (this.leftArmNode) this.leftArmNode.rotation.z = -t * 0.9;
      if (this.rightArmNode) this.rightArmNode.rotation.z = t * 0.9;
      if (t >= 1 && !this.defeatTriggered) {
        this.defeatTriggered = true;
        const pos = this.root.position.clone();
        pos.y = 2.8;
        this.clear();
        callbacks.onBossDefeatedFinish(pos);
      }
      return;
    }

    // Horizontal lumbering patrol
    const moveSpeed = this.state === 'patrol' ? 0.52 + this.tier * 0.08 : 0.16;
    this.patrolPhase += dt * moveSpeed;
    this.stridePhase += dt * (this.state === 'patrol' ? 3.2 + this.tier * 0.25 : 1.4);

    const patrolSpan = 7.4;
    const x = Math.sin(this.patrolPhase) * patrolSpan;
    const z = this.baseZ + Math.cos(this.patrolPhase * 0.7) * 1.8;
    const stepBob = Math.abs(Math.sin(this.stridePhase)) * 0.22;
    this.root.position.set(x, stepBob, z);

    // Subtle body yaw tracking toward the archer
    const yawToPlayer = Math.atan2(cameraPos.x - x, cameraPos.z - z);
    this.root.rotation.y = yawToPlayer * 0.55;

    // Alternating heavy leg strides
    const legSwing = Math.sin(this.stridePhase) * (this.state === 'patrol' ? 0.34 : 0.12);
    if (this.leftLegNode) this.leftLegNode.rotation.x = legSwing;
    if (this.rightLegNode) this.rightLegNode.rotation.x = -legSwing;

    // Heavy torso lumbering sway + hit flinch
    if (this.torsoNode) {
      this.torsoNode.rotation.z = Math.sin(this.stridePhase) * 0.075;
      this.torsoNode.rotation.x = -this.hitFlinch * 0.22;
    }
    if (this.headNode) {
      this.headNode.rotation.y = Math.sin(this.patrolPhase * 1.5) * 0.14;
      this.headNode.rotation.x = 0.06 - this.hitFlinch * 0.18;
    }

    const activeArm = this.throwHand === 'right' ? this.rightArmNode : this.leftArmNode;
    const idleArm = this.throwHand === 'right' ? this.leftArmNode : this.rightArmNode;
    const activeHand = this.throwHand === 'right' ? this.rightHandNode : this.leftHandNode;
    const handSign = this.throwHand === 'right' ? 1 : -1;

    if (this.state === 'patrol') {
      if (this.windupSnowballMesh) this.windupSnowballMesh.visible = false;
      if (this.leftArmNode) {
        this.leftArmNode.rotation.x = -legSwing * 1.15;
        this.leftArmNode.rotation.z = -0.10 - Math.sin(this.stridePhase) * 0.06;
      }
      if (this.rightArmNode) {
        this.rightArmNode.rotation.x = legSwing * 1.15;
        this.rightArmNode.rotation.z = 0.10 + Math.sin(this.stridePhase) * 0.06;
      }
      if (this.torsoNode) {
        this.torsoNode.rotation.y = Math.sin(this.stridePhase) * 0.08;
      }

      this.throwCooldown -= dt;
      if (this.throwCooldown <= 0) {
        this.state = 'windup';
        this.stateTimer = 0;
        this.throwHand = this.throwHand === 'right' ? 'left' : 'right';
        callbacks.onWindup(this.root.position.clone().add(new THREE.Vector3(0, 3.6, 0)));
      }
    } else if (this.state === 'windup') {
      const windupDur = Math.max(0.95, 1.25 - this.tier * 0.05);
      const t = Math.min(1, this.stateTimer / windupDur);
      const ease = 1 - Math.pow(1 - t, 2.2);

      // Raise throwing arm high overhead & twist torso back
      if (activeArm) {
        activeArm.rotation.x = -2.35 * ease;
        activeArm.rotation.z = handSign * (0.28 * ease);
      }
      if (idleArm) {
        idleArm.rotation.x = 0.35 * ease;
        idleArm.rotation.z = -handSign * 0.22;
      }
      if (this.torsoNode) {
        this.torsoNode.rotation.y = -handSign * 0.36 * ease;
        this.torsoNode.rotation.x = -0.14 * ease - this.hitFlinch * 0.22;
      }

      // Show growing icy snowball in the golem's raised hand
      if (this.windupSnowballMesh && activeHand) {
        this.root.updateMatrixWorld(true);
        activeHand.getWorldPosition(this.tmpHandPos);
        this.windupSnowballMesh.position.copy(this.tmpHandPos);
        this.windupSnowballMesh.scale.setScalar(0.25 + ease * 0.85);
        this.windupSnowballMesh.rotation.y += dt * 4.5;
        this.windupSnowballMesh.visible = true;
      }

      if (t >= 1) {
        this.state = 'throw';
        this.stateTimer = 0;
        this.launchSnowball(cameraPos, activeHand, callbacks);
      }
    } else if (this.state === 'throw') {
      const throwDur = 0.36;
      const t = Math.min(1, this.stateTimer / throwDur);
      const ease = 1 - Math.pow(1 - t, 3);

      if (this.windupSnowballMesh) this.windupSnowballMesh.visible = false;
      if (activeArm) {
        activeArm.rotation.x = -2.35 + ease * 3.15; // Sweeps forward powerfully!
        activeArm.rotation.z = handSign * (0.28 * (1 - ease));
      }
      if (this.torsoNode) {
        this.torsoNode.rotation.y = handSign * (-0.36 + ease * 0.68);
        this.torsoNode.rotation.x = -0.14 + ease * 0.34 - this.hitFlinch * 0.22;
      }

      if (t >= 1) {
        this.state = 'recover';
        this.stateTimer = 0;
      }
    } else if (this.state === 'recover') {
      const recDur = 0.55;
      const t = Math.min(1, this.stateTimer / recDur);
      if (activeArm) {
        activeArm.rotation.x = 0.8 * (1 - t);
      }
      if (this.torsoNode) {
        this.torsoNode.rotation.y = handSign * 0.32 * (1 - t);
        this.torsoNode.rotation.x = 0.2 * (1 - t);
      }
      if (t >= 1) {
        this.state = 'patrol';
        this.stateTimer = 0;
        this.throwCooldown = Math.max(2.3, 4.1 - this.tier * 0.32 + Math.random() * 0.7);
      }
    }
  }

  private launchSnowball(
    cameraPos: THREE.Vector3,
    handNode: THREE.Object3D | null,
    callbacks: BossCallbacks
  ): void {
    if (!this.root) return;
    this.root.updateMatrixWorld(true);
    const startPos = new THREE.Vector3();
    if (handNode) {
      handNode.getWorldPosition(startPos);
    } else {
      startPos.copy(this.root.position).add(new THREE.Vector3(0, 4.5, 1.0));
    }

    // Compute clean ballistic arc toward the archer's position so it arrives in ~1.85–2.25s
    const flightTime = Math.max(1.72, 2.22 - this.tier * 0.08);
    const targetPos = cameraPos.clone();
    targetPos.x += (Math.random() - 0.5) * 0.45;
    targetPos.y += (Math.random() - 0.5) * 0.28;

    const vx = (targetPos.x - startPos.x) / flightTime;
    const vz = (targetPos.z - startPos.z) / flightTime;
    const vy = (targetPos.y - startPos.y + 0.5 * 6.8 * flightTime * flightTime) / flightTime;

    const mesh = this.buildSnowballGroup();
    mesh.position.copy(startPos);
    mesh.scale.setScalar(1.08);
    this.scene.add(mesh);

    this.snowballs.push({
      id: this.nextSnowballId++,
      mesh,
      pos: startPos.clone(),
      vel: new THREE.Vector3(vx, vy, vz),
      age: 0,
      maxAge: flightTime + 1.2,
      spin: new THREE.Vector3(3.2 + Math.random() * 2.5, 2.4 + Math.random() * 2.0, 2.0),
      active: true,
    });

    callbacks.onSnowballThrow(startPos);
  }

  private closestPointOnSegment(p0: THREE.Vector3, p1: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
    this.tmpSeg.subVectors(p1, p0);
    const lenSq = this.tmpSeg.lengthSq();
    if (lenSq < 1e-8) return this.tmpClosest.copy(p0);
    this.tmpTo.subVectors(target, p0);
    const proj = Math.max(0, Math.min(1, this.tmpTo.dot(this.tmpSeg) / lenSq));
    return this.tmpClosest.copy(p0).addScaledVector(this.tmpSeg, proj);
  }

  public checkArrowSegment(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    arrowType: ArrowType
  ): BossHitResult | null {
    if (!this.active) return null;

    // 1. Check airborne snowballs first (generous intercept radius so shooting them down feels awesome!)
    for (let i = this.snowballs.length - 1; i >= 0; i--) {
      const sb = this.snowballs[i];
      const closest = this.closestPointOnSegment(p0, p1, sb.pos);
      if (closest.distanceTo(sb.pos) <= 1.08) {
        const hitPt = sb.pos.clone();
        this.scene.remove(sb.mesh);
        this.snowballs.splice(i, 1);
        return {
          kind: 'snowball',
          worldPoint: hitPt,
          damage: 0,
          points: 250,
          label: 'SNOWBALL INTERCEPT!',
          defeated: false,
          defeatBonus: 0,
        };
      }
    }

    if (!this.root || this.hp <= 0 || this.state === 'defeating') return null;

    this.root.updateMatrixWorld(true);

    // 2. Check Glowing Ice-Core Weak Points first (critical 2-3x damage!)
    const wpRadius = 0.96 * this.bossScale;
    for (const wp of this.weakPointNodes) {
      wp.getWorldPosition(this.tmpWpPos);
      const closest = this.closestPointOnSegment(p0, p1, this.tmpWpPos);
      if (closest.distanceTo(this.tmpWpPos) <= wpRadius) {
        const dmg = arrowType === 'standard' ? 2 : arrowType === 'fire' ? 3 : 3;
        return this.applyBossDamage(dmg, 'weakpoint', closest.clone(), arrowType);
      }
    }

    // 3. Check Frost Golem Torso & Head body spheres
    this.tmpBodyPos.set(
      this.root.position.x,
      this.root.position.y + 2.75 * this.bossScale,
      this.root.position.z
    );
    const bodyClosest = this.closestPointOnSegment(p0, p1, this.tmpBodyPos);
    if (bodyClosest.distanceTo(this.tmpBodyPos) <= 2.25 * this.bossScale) {
      const dmg = arrowType === 'standard' ? 1 : 2;
      return this.applyBossDamage(dmg, 'body', bodyClosest.clone(), arrowType);
    }

    this.tmpHeadPos.set(
      this.root.position.x,
      this.root.position.y + 4.75 * this.bossScale,
      this.root.position.z
    );
    const headClosest = this.closestPointOnSegment(p0, p1, this.tmpHeadPos);
    if (headClosest.distanceTo(this.tmpHeadPos) <= 1.25 * this.bossScale) {
      const dmg = arrowType === 'standard' ? 1 : 2;
      return this.applyBossDamage(dmg, 'body', headClosest.clone(), arrowType);
    }

    return null;
  }

  public checkExplosionRadius(center: THREE.Vector3, radius: number): BossHitResult[] {
    if (!this.active) return [];
    const results: BossHitResult[] = [];

    // Shatter any incoming snowballs caught in the frost explosion
    for (let i = this.snowballs.length - 1; i >= 0; i--) {
      const sb = this.snowballs[i];
      if (sb.pos.distanceTo(center) <= radius + 1.0) {
        const hitPt = sb.pos.clone();
        this.scene.remove(sb.mesh);
        this.snowballs.splice(i, 1);
        results.push({
          kind: 'snowball',
          worldPoint: hitPt,
          damage: 0,
          points: 250,
          label: 'SNOWBALL BLASTED!',
          defeated: false,
          defeatBonus: 0,
        });
      }
    }

    if (this.root && this.hp > 0 && this.state !== 'defeating') {
      this.tmpBodyPos.set(
        this.root.position.x,
        this.root.position.y + 2.8 * this.bossScale,
        this.root.position.z
      );
      if (this.tmpBodyPos.distanceTo(center) <= radius + 2.4 * this.bossScale) {
        results.push(this.applyBossDamage(2, 'body', this.tmpBodyPos.clone(), 'explosive'));
      }
    }

    return results;
  }

  private applyBossDamage(
    damage: number,
    kind: 'body' | 'weakpoint',
    worldPoint: THREE.Vector3,
    arrowType: ArrowType = 'standard'
  ): BossHitResult {
    let actualDamage = damage;
    let shieldMelted = false;
    let shieldBroken = false;

    if (this.iceShieldActive) {
      this.iceShieldActive = false;
      this.iceShieldRegenTimer = 14.5;
      if (this.iceShieldGroup) this.iceShieldGroup.visible = false;
      if (arrowType === 'fire') {
        // Blazing Fire Arrow melts the Frost Golem's Ice-Core Shield in ONE HIT for massive bonus melt damage!
        actualDamage = Math.max(4, damage + 2);
        shieldMelted = true;
      } else {
        // Non-fire arrows break the shield with reduced chip damage
        actualDamage = Math.max(1, Math.floor(damage * 0.5));
        shieldBroken = true;
      }
    } else if (arrowType === 'fire') {
      // Bonus thermal damage vs Frost Golem even without shield
      actualDamage = damage + 1;
    }

    this.hp = Math.max(0, this.hp - actualDamage);
    this.hitFlash = 1.0;
    this.hitFlinch = shieldMelted || kind === 'weakpoint' ? 1.25 : 0.65;

    const defeated = this.hp <= 0;
    const defeatBonus = defeated ? 1500 + this.tier * 500 : 0;

    if (defeated) {
      this.state = 'defeating';
      this.stateTimer = 0;
      // Clear any remaining airborne snowballs immediately on boss defeat
      for (const sb of this.snowballs) {
        if (sb.mesh.parent) sb.mesh.parent.remove(sb.mesh);
      }
      this.snowballs.length = 0;
    }

    return {
      kind,
      worldPoint,
      damage: actualDamage,
      points: shieldMelted ? 450 : kind === 'weakpoint' ? 350 : 150,
      label: defeated
        ? 'FROST GOLEM SHATTERED!'
        : shieldMelted
        ? `🔥 ICE SHIELD MELTED! (-${actualDamage})`
        : shieldBroken
        ? `ICE SHIELD CRACKED! (-${actualDamage})`
        : kind === 'weakpoint'
        ? `ICE CORE CRIT! (-${actualDamage})`
        : `GOLEM HIT (-${actualDamage})`,
      defeated,
      defeatBonus,
      shieldMelted,
      shieldBroken,
    };
  }
}
