import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';
import { GameMode, IcePlatformMode } from './types';

export interface IcePlatformUpdateResult {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  velX: number;
  tiltZ: number;
  reversedDirection: boolean;
}

export class IcePlatformSystem {
  public readonly root = new THREE.Group();
  private readonly trackGroup = new THREE.Group();
  private readonly platformGroup = new THREE.Group();

  private beaconMats: THREE.MeshStandardMaterial[] = [];
  private slabMat!: THREE.MeshPhysicalMaterial;
  private rimGlowMat!: THREE.MeshStandardMaterial;

  // Drifting ice-dust wake particles trailing the gliding slab
  private wakePoints!: THREE.Points;
  private wakePositions!: Float32Array;
  private wakeAges!: Float32Array;
  private wakeVels!: Float32Array;
  private readonly wakeCount = 48;
  private wakeCursor = 0;
  private wakeEmitAccum = 0;

  private mode: IcePlatformMode = 'glide';
  private enabled = true;
  private clock = 0;
  private speed = 0.62;
  private ampX = 2.5;
  private ampY = 0.06;
  private ampZ = 0.0;

  private curX = 0;
  private curY = 0;
  private curZ = 0;
  private prevX = 0;
  private prevVelSign = 0;
  private curVelX = 0;
  private curTiltZ = 0;

  constructor(scene: THREE.Scene, textures: ProceduralTexturePack) {
    this.buildFrozenTrack(textures);
    this.buildIcePlatform(textures);
    this.buildWakeParticles(textures);

    this.root.add(this.trackGroup);
    this.root.add(this.platformGroup);
    scene.add(this.root);
  }

  private buildFrozenTrack(textures: ProceduralTexturePack): void {
    // Recessed crystalline mirror-ice gallery lane where the archer's platform glides
    const iceChannelGeo = new THREE.PlaneGeometry(11.6, 4.6, 1, 1);
    iceChannelGeo.rotateX(-Math.PI / 2);
    const iceChannelMat = new THREE.MeshPhysicalMaterial({
      color: 0x7bc8eb,
      map: textures.snowColor,
      normalMap: textures.iceNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.iceRoughness,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      reflectivity: 0.95,
      envMapIntensity: 1.45,
      transparent: true,
      opacity: 0.78,
    });
    const channelMesh = new THREE.Mesh(iceChannelGeo, iceChannelMat);
    channelMesh.position.set(0, 0.035, -0.35);
    channelMesh.receiveShadow = true;
    this.trackGroup.add(channelMesh);

    // Subtle luminous frost-blue guide rails inlaid along the front & back of the ice channel
    const railGeo = new THREE.BoxGeometry(10.8, 0.04, 0.08);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xb6f2ff,
      emissive: 0x3ec8ff,
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.2,
    });
    for (const rz of [-2.42, 1.72]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(0, 0.05, rz);
      this.trackGroup.add(rail);
    }

    // Snow-banked end bumpers marking the left & right limits of the ice lane
    const bankGeo = new THREE.CapsuleGeometry(0.22, 3.8, 6, 10);
    bankGeo.rotateX(Math.PI / 2);
    bankGeo.scale(1.15, 0.52, 1.0);
    const snowBankMat = new THREE.MeshStandardMaterial({
      color: 0xf2f8ff,
      map: textures.snowColor,
      normalMap: textures.snowNormal,
      roughnessMap: textures.snowRoughness,
      roughness: 0.65,
      envMapIntensity: 0.95,
    });
    for (const side of [-1, 1]) {
      const bank = new THREE.Mesh(bankGeo, snowBankMat);
      bank.position.set(side * 5.65, 0.08, -0.35);
      bank.receiveShadow = true;
      this.trackGroup.add(bank);
    }
  }

  private buildIcePlatform(textures: ProceduralTexturePack): void {
    // Primary sculpted crystalline hexagonal/octagonal glacial slab
    const slabGeo = new THREE.CylinderGeometry(2.15, 2.38, 0.30, 8);
    slabGeo.rotateY(Math.PI / 8);
    slabGeo.scale(1.12, 1.0, 0.96);

    this.slabMat = new THREE.MeshPhysicalMaterial({
      color: 0xb6ecff,
      normalMap: textures.iceNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: textures.iceRoughness,
      roughness: 0.12,
      metalness: 0.10,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      ior: 1.33,
      reflectivity: 0.96,
      envMapIntensity: 1.65,
      emissive: new THREE.Color(0x1e86c8),
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.88,
    });

    const slabMesh = new THREE.Mesh(slabGeo, this.slabMat);
    slabMesh.position.set(0, 0.20, -0.35);
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    this.platformGroup.add(slabMesh);

    // Lower glacial crystal keel catching reflections
    const keelGeo = new THREE.CylinderGeometry(2.26, 1.75, 0.16, 8);
    keelGeo.rotateY(Math.PI / 8);
    keelGeo.scale(1.10, 1.0, 0.94);
    const keelMat = new THREE.MeshStandardMaterial({
      color: 0x5ab8e6,
      emissive: 0x2498e0,
      emissiveIntensity: 0.42,
      roughness: 0.22,
      metalness: 0.28,
      envMapIntensity: 1.35,
    });
    const keel = new THREE.Mesh(keelGeo, keelMat);
    keel.position.set(0, 0.08, -0.35);
    this.platformGroup.add(keel);

    // Glowing crystalline perimeter bevel ring (clearly visible along the front rim in first-person)
    const rimGeo = new THREE.TorusGeometry(2.16, 0.055, 8, 8);
    rimGeo.rotateX(Math.PI / 2);
    rimGeo.rotateZ(Math.PI / 8);
    rimGeo.scale(1.12, 1.0, 0.96);
    this.rimGlowMat = new THREE.MeshStandardMaterial({
      color: 0x9ce8ff,
      emissive: 0x26b4e8,
      emissiveIntensity: 0.36,
      roughness: 0.16,
      metalness: 0.25,
    });
    const rimMesh = new THREE.Mesh(rimGeo, this.rimGlowMat);
    rimMesh.position.set(0, 0.35, -0.35);
    this.platformGroup.add(rimMesh);

    // Snow-dusted frost trim mounds resting around the slab edges
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xf4faff,
      map: textures.snowColor,
      normalMap: textures.snowNormal,
      roughnessMap: textures.snowRoughness,
      roughness: 0.62,
      envMapIntensity: 0.95,
    });
    const edgeDriftGeo = new THREE.SphereGeometry(0.42, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
    edgeDriftGeo.scale(1.8, 0.34, 0.72);
    const driftAngles = [0.42, 1.18, 1.96, 2.72, 3.65, 4.55, 5.45];
    for (const ang of driftAngles) {
      const drift = new THREE.Mesh(edgeDriftGeo, snowMat);
      drift.position.set(Math.cos(ang) * 1.95, 0.34, -0.35 + Math.sin(ang) * 1.65);
      drift.rotation.y = -ang + Math.PI * 0.5;
      this.platformGroup.add(drift);
    }

    // 4 Faceted ice-crystal corner bollards (front pair visible in lower periphery for motion reference)
    const crystalGeo = new THREE.OctahedronGeometry(0.18, 0);
    crystalGeo.scale(0.85, 1.85, 0.85);
    const pedestalGeo = new THREE.CylinderGeometry(0.16, 0.22, 0.14, 6);

    const corners: [number, number][] = [
      [-1.55, -2.02],
      [1.55, -2.02],
      [-1.78, 1.12],
      [1.78, 1.12],
    ];
    for (const [cx, cz] of corners) {
      const bMat = new THREE.MeshStandardMaterial({
        color: 0x8ce2ff,
        emissive: 0x1ea8e8,
        emissiveIntensity: 0.42,
        roughness: 0.14,
        metalness: 0.22,
        flatShading: true,
      });
      this.beaconMats.push(bMat);

      const ped = new THREE.Mesh(pedestalGeo, snowMat);
      ped.position.set(cx, 0.40, cz);
      this.platformGroup.add(ped);

      const spire = new THREE.Mesh(crystalGeo, bMat);
      spire.position.set(cx, 0.66, cz);
      this.platformGroup.add(spire);
    }

    // Grounded contact shadow beneath the ice slab
    const shadowGeo = new THREE.PlaneGeometry(5.6, 4.8);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadowSprite,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.set(0, 0.045, -0.35);
    this.platformGroup.add(shadow);
  }

  private buildWakeParticles(textures: ProceduralTexturePack): void {
    this.wakePositions = new Float32Array(this.wakeCount * 3);
    this.wakeAges = new Float32Array(this.wakeCount);
    this.wakeVels = new Float32Array(this.wakeCount * 3);

    for (let i = 0; i < this.wakeCount; i++) {
      this.wakePositions[i * 3 + 1] = -999;
      this.wakeAges[i] = 99;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.wakePositions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xd8f6ff,
      map: textures.snowDustSprite,
      size: 0.65,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.wakePoints = new THREE.Points(geo, mat);
    this.wakePoints.frustumCulled = false;
    this.root.add(this.wakePoints);
  }

  public configureForRound(enabled: boolean, gameMode: GameMode, level: number): void {
    this.enabled = enabled;
    this.clock = 0;
    this.prevVelSign = 0;

    if (!enabled) {
      this.mode = 'stationary';
      this.speed = 0;
      this.ampX = 0;
      this.ampY = 0;
      this.ampZ = 0;
      this.resetToCenter();
      return;
    }

    if (gameMode === 'endless' || gameMode === 'endurance') {
      this.mode = 'figure8';
      this.speed = 0.72;
      this.ampX = 3.1;
      this.ampY = 0.09;
      this.ampZ = 0.58;
    } else if (gameMode === 'timeattack') {
      this.mode = 'glide';
      this.speed = 0.82;
      this.ampX = 3.2;
      this.ampY = 0.07;
      this.ampZ = 0;
    } else if (gameMode === 'daily') {
      this.mode = 'drift_bob';
      this.speed = 0.68;
      this.ampX = 2.9;
      this.ampY = 0.16;
      this.ampZ = 0.32;
    } else {
      // Campaign progression: immediately noticeable gentle glide on early levels, richer patterns on higher levels
      if (level <= 5) {
        this.mode = 'glide';
        this.speed = 0.50 + (level - 1) * 0.035;
        this.ampX = 2.15 + (level - 1) * 0.18;
        this.ampY = 0.04;
        this.ampZ = 0;
      } else if (level <= 15) {
        this.mode = 'glide';
        this.speed = 0.66 + (level - 6) * 0.02;
        this.ampX = 2.85 + Math.min(0.65, (level - 6) * 0.06);
        this.ampY = 0.06;
        this.ampZ = 0;
      } else if (level <= 30) {
        this.mode = 'figure8';
        this.speed = 0.68 + Math.min(0.24, (level - 16) * 0.014);
        this.ampX = 3.15;
        this.ampY = 0.08;
        this.ampZ = 0.55;
      } else {
        this.mode = 'drift_bob';
        this.speed = 0.74 + Math.min(0.28, (level - 31) * 0.012);
        this.ampX = 3.45;
        this.ampY = 0.18;
        this.ampZ = 0.42;
      }
    }

    this.resetToCenter();
  }

  public setMode(mode: IcePlatformMode): void {
    this.mode = mode;
    this.enabled = mode !== 'stationary';
    if (mode === 'stationary') {
      this.speed = 0;
      this.ampX = 0;
      this.ampY = 0;
      this.ampZ = 0;
    } else if (mode === 'glide') {
      this.speed = 0.68;
      this.ampX = 2.9;
      this.ampY = 0.06;
      this.ampZ = 0;
    } else if (mode === 'figure8') {
      this.speed = 0.70;
      this.ampX = 3.1;
      this.ampY = 0.08;
      this.ampZ = 0.56;
    } else {
      this.speed = 0.76;
      this.ampX = 3.35;
      this.ampY = 0.18;
      this.ampZ = 0.40;
    }
  }

  public getMode(): IcePlatformMode {
    return this.mode;
  }

  public isMoving(): boolean {
    return this.enabled && this.mode !== 'stationary';
  }

  public getPosition(): { x: number; y: number; z: number } {
    return {
      x: Math.round(this.curX * 100) / 100,
      y: Math.round(this.curY * 100) / 100,
      z: Math.round(this.curZ * 100) / 100,
    };
  }

  public getVelocityX(): number {
    return Math.round(this.curVelX * 100) / 100;
  }

  public resetToCenter(): void {
    this.curX = 0;
    this.curY = 0;
    this.curZ = 0;
    this.prevX = 0;
    this.curVelX = 0;
    this.curTiltZ = 0;
    this.platformGroup.position.set(0, 0, 0);
    this.platformGroup.rotation.set(0, 0, 0);
  }

  public update(dt: number, activeGameplay: boolean): IcePlatformUpdateResult {
    this.prevX = this.curX;

    if (!activeGameplay || !this.enabled || this.mode === 'stationary') {
      // Smoothly return to center when idle or disabled
      const k = Math.min(1, dt * 4.5);
      this.curX += (0 - this.curX) * k;
      this.curY += (0 - this.curY) * k;
      this.curZ += (0 - this.curZ) * k;
      this.curTiltZ += (0 - this.curTiltZ) * k;
      this.curVelX = dt > 1e-4 ? (this.curX - this.prevX) / dt : 0;
      this.platformGroup.position.set(this.curX, this.curY, this.curZ);
      this.platformGroup.rotation.set(0, 0, this.curTiltZ);
      this.updateBeaconPulse(dt, false);
      this.updateWake(dt, 0);
      return {
        offsetX: this.curX,
        offsetY: this.curY,
        offsetZ: this.curZ,
        velX: this.curVelX,
        tiltZ: this.curTiltZ,
        reversedDirection: false,
      };
    }

    this.clock += dt;
    const t = this.clock * this.speed;

    let targetX = 0;
    let targetY = 0;
    let targetZ = 0;

    if (this.mode === 'glide') {
      targetX = Math.sin(t) * this.ampX;
      targetY = Math.sin(t * 2.0) * this.ampY;
      targetZ = 0;
    } else if (this.mode === 'figure8') {
      targetX = Math.sin(t) * this.ampX;
      targetZ = Math.sin(t * 2.0) * this.ampZ;
      targetY = Math.cos(t * 2.0) * this.ampY;
    } else {
      // drift_bob
      targetX = Math.sin(t) * this.ampX;
      targetY = (Math.sin(t * 1.45) * 0.65 + Math.cos(t * 0.85) * 0.35) * this.ampY;
      targetZ = Math.sin(t * 1.8) * this.ampZ;
    }

    // Smooth ease-in from center on round start
    const ramp = Math.min(1, this.clock / 1.4);
    const smoothRamp = ramp * ramp * (3 - 2 * ramp);
    this.curX = targetX * smoothRamp;
    this.curY = targetY * smoothRamp;
    this.curZ = targetZ * smoothRamp;

    this.curVelX = dt > 1e-4 ? (this.curX - this.prevX) / dt : 0;
    const targetTiltZ = THREE.MathUtils.clamp(-this.curVelX * 0.0048, -0.018, 0.018);
    this.curTiltZ += (targetTiltZ - this.curTiltZ) * Math.min(1, dt * 6);

    const velSign = Math.abs(this.curVelX) > 0.12 ? Math.sign(this.curVelX) : 0;
    const reversedDirection = velSign !== 0 && this.prevVelSign !== 0 && velSign !== this.prevVelSign;
    if (velSign !== 0) {
      this.prevVelSign = velSign;
    }

    this.platformGroup.position.set(this.curX, this.curY, this.curZ);
    this.platformGroup.rotation.set(0, 0, this.curTiltZ);

    this.updateBeaconPulse(dt, true);
    this.updateWake(dt, Math.abs(this.curVelX));

    return {
      offsetX: this.curX,
      offsetY: this.curY,
      offsetZ: this.curZ,
      velX: this.curVelX,
      tiltZ: this.curTiltZ,
      reversedDirection,
    };
  }

  private updateBeaconPulse(dt: number, moving: boolean): void {
    const pulse = moving ? 0.42 + Math.sin(this.clock * 3.8) * 0.12 : 0.24;
    this.rimGlowMat.emissiveIntensity = moving ? 0.36 + Math.sin(this.clock * 2.8) * 0.10 : 0.20;
    for (let i = 0; i < this.beaconMats.length; i++) {
      this.beaconMats[i].emissiveIntensity = pulse + (i < 2 ? 0.06 : 0);
    }
    void dt;
  }

  private updateWake(dt: number, speedAbs: number): void {
    if (speedAbs > 0.35) {
      this.wakeEmitAccum += dt * (8 + speedAbs * 7);
      while (this.wakeEmitAccum >= 1) {
        this.wakeEmitAccum -= 1;
        const idx = this.wakeCursor;
        this.wakeCursor = (this.wakeCursor + 1) % this.wakeCount;
        const trailSide = -Math.sign(this.curVelX || 1);
        this.wakePositions[idx * 3] = this.curX + trailSide * (1.7 + Math.random() * 0.45);
        this.wakePositions[idx * 3 + 1] = 0.08 + Math.random() * 0.14;
        this.wakePositions[idx * 3 + 2] = this.curZ - 0.35 + (Math.random() - 0.5) * 3.2;
        this.wakeVels[idx * 3] = trailSide * (0.4 + Math.random() * 0.5);
        this.wakeVels[idx * 3 + 1] = 0.18 + Math.random() * 0.25;
        this.wakeVels[idx * 3 + 2] = (Math.random() - 0.5) * 0.3;
        this.wakeAges[idx] = 0;
      }
    }

    let dirty = false;
    for (let i = 0; i < this.wakeCount; i++) {
      if (this.wakeAges[i] > 1.2) continue;
      dirty = true;
      this.wakeAges[i] += dt;
      if (this.wakeAges[i] > 1.2) {
        this.wakePositions[i * 3 + 1] = -999;
      } else {
        this.wakePositions[i * 3] += this.wakeVels[i * 3] * dt;
        this.wakePositions[i * 3 + 1] += this.wakeVels[i * 3 + 1] * dt;
        this.wakePositions[i * 3 + 2] += this.wakeVels[i * 3 + 2] * dt;
      }
    }
    if (dirty) {
      (this.wakePoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }
}
