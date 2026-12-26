import * as THREE from 'three';
import { getBowstringDef, getCarvingDef, getGloveDef } from './customisation';
import { ProceduralTexturePack } from './textures';
import { ArcherGloveId, ArrowType, BowCarvingId, BowstringId } from './types';

function createCarvedWoodTexture(
  darkRgb: [number, number, number],
  lightRgb: [number, number, number],
  accentHex: string,
  hasRunes: boolean,
  aniso = 16
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, `rgb(${darkRgb[0]},${darkRgb[1]},${darkRgb[2]})`);
  grad.addColorStop(0.5, `rgb(${lightRgb[0]},${lightRgb[1]},${lightRgb[2]})`);
  grad.addColorStop(1, `rgb(${darkRgb[0]},${darkRgb[1]},${darkRgb[2]})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine organic wood grain streaks & growth whorls
  for (let i = 0; i < 148; i++) {
    const x = (i / 148) * size;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1.4 + (i % 3) * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 14, size * 0.33, x - 14, size * 0.66, x, size);
    ctx.stroke();
  }

  // Carved Nordic chevron & diamond inlay motifs
  if (hasRunes) {
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.78;
    for (let y = 44; y < size; y += 84) {
      ctx.beginPath();
      ctx.moveTo(28, y);
      ctx.lineTo(size * 0.5, y - 22);
      ctx.lineTo(size - 28, y);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(size * 0.5, y + 8);
      ctx.lineTo(size * 0.5 + 18, y + 26);
      ctx.lineTo(size * 0.5, y + 44);
      ctx.lineTo(size * 0.5 - 18, y + 26);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = aniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class FirstPersonBow {
  public readonly root = new THREE.Group();
  private bowGroup: THREE.Group;
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private rightDrawFingers: THREE.Object3D | null = null;
  private upperLimb: THREE.Object3D | null = null;
  private lowerLimb: THREE.Object3D | null = null;
  private upperTip: THREE.Object3D | null = null;
  private lowerTip: THREE.Object3D | null = null;

  private textures: ProceduralTexturePack;
  private woodMeshes: THREE.Mesh[] = [];
  private carvingAccentMeshes: THREE.Mesh[] = [];
  private carvingAccentMat: THREE.MeshStandardMaterial;
  private carvingTextures = new Map<BowCarvingId, THREE.CanvasTexture>();
  private currentCarving: BowCarvingId = 'classic_pine';
  private currentGlove: ArcherGloveId = 'alpine_leather';
  private currentString: BowstringId = 'hemp_twine';

  // Shared PBR materials for both archer arms/gloves so glove skins update instantaneously
  private parkaMat!: THREE.MeshStandardMaterial;
  private furMat!: THREE.MeshStandardMaterial;
  private gloveMat!: THREE.MeshStandardMaterial;
  private bracerMat!: THREE.MeshStandardMaterial;
  private hardwareMat!: THREE.MeshStandardMaterial;

  private nockedArrow: THREE.Group;
  private explosiveTipGroup: THREE.Group;
  private piercingTipGroup: THREE.Group;
  private fireTipGroup: THREE.Group;
  private lightningTipGroup: THREE.Group;
  private activeArrowType: ArrowType = 'standard';

  // Sleek 2-segment 3D glowing bowstring (upper tip -> nock, nock -> lower tip)
  private upperStringSeg: THREE.Mesh;
  private lowerStringSeg: THREE.Mesh;
  private stringMat: THREE.MeshStandardMaterial;

  private charge = 0;
  private snapOsc = 0;
  private snapVel = 0;
  private recoilZ = 0;
  private recoilPitch = 0;
  private releaseFollow = 0;
  private nockSlide = 1;
  private swayTime = 0;
  private previewMode = false;
  private previewShowGloves = false;
  private previewBlend = 0;

  private readonly stringBaseColor = new THREE.Color(0xdcebf7);
  private readonly stringEmissiveColor = new THREE.Color(0x4b6278);
  private readonly stringTautColor = new THREE.Color(0xfff1b8);
  private readonly stringExplosiveColor = new THREE.Color(0x9ce2ff);
  private readonly stringPiercingColor = new THREE.Color(0x52f7ff);
  private readonly stringFireColor = new THREE.Color(0xff9442);
  private readonly stringLightningColor = new THREE.Color(0x88b4ff);
  private readonly tmpCol = new THREE.Color();

  // Base first-person placement in camera space (frames both archer arms & bow naturally)
  private readonly basePos = new THREE.Vector3(0.26, -0.22, -0.64);
  private readonly drawPos = new THREE.Vector3(0.17, -0.16, -0.58);
  private readonly previewPos = new THREE.Vector3(-0.34, -0.06, -0.78);

  private tmpUpper = new THREE.Vector3();
  private tmpLower = new THREE.Vector3();
  private tmpMid = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  constructor(
    bowTemplate: THREE.Group,
    arrowTemplate: THREE.Group,
    leftArmTemplate: THREE.Group,
    rightArmTemplate: THREE.Group,
    textures: ProceduralTexturePack
  ) {
    this.textures = textures;
    this.bowGroup = bowTemplate.clone(true);
    this.bowGroup.scale.setScalar(0.66);
    this.bowGroup.rotation.set(0.02, -0.05, 0.11);

    // Apply distinct realistic PBR materials to bow wood, leather grip, brass fittings, and frost trim
    this.bowGroup.traverse((obj) => {
      if (obj.name === 'UpperLimb') this.upperLimb = obj;
      if (obj.name === 'LowerLimb') this.lowerLimb = obj;
      if (obj.name === 'UpperLimb_Tip') this.upperTip = obj;
      if (obj.name === 'LowerLimb_Tip') this.lowerTip = obj;
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        const srcMat = mesh.material as THREE.MeshStandardMaterial | undefined;
        if (srcMat && srcMat.isMeshStandardMaterial) {
          const mat = srcMat.clone();
          const matName = srcMat.name || '';
          if (matName === 'BowLeather' || mesh.name === 'BowGrip') {
            mat.map = textures.leatherColor;
            mat.normalMap = textures.leatherNormal;
            mat.normalScale.set(1.32, 1.32);
            mat.roughnessMap = textures.leatherRoughness;
            mat.color.setHex(0x8a5b3c);
            mat.roughness = 0.58;
            mat.metalness = 0.05;
            mat.envMapIntensity = 0.96;
          } else if (matName === 'BowBrass') {
            mat.color.setHex(0xdcb464);
            mat.roughness = 0.22;
            mat.metalness = 0.90;
            mat.envMapIntensity = 1.45;
          } else if (matName === 'BowFrostTrim') {
            const iceMat = new THREE.MeshPhysicalMaterial({
              color: srcMat.color.clone(),
              normalMap: textures.iceNormal,
              normalScale: new THREE.Vector2(1.05, 1.05),
              roughnessMap: textures.iceRoughness,
              roughness: 0.12,
              metalness: 0.20,
              clearcoat: 1.0,
              clearcoatRoughness: 0.05,
              ior: 1.38,
              reflectivity: 0.96,
              envMapIntensity: 1.65,
            });
            mesh.material = iceMat;
            return;
          } else {
            const woodMat = new THREE.MeshPhysicalMaterial({
              color: srcMat.color.clone(),
              map: srcMat.map,
              normalMap: textures.woodNormal,
              normalScale: new THREE.Vector2(1.28, 1.28),
              roughnessMap: textures.woodRoughness,
              roughness: 0.52,
              metalness: 0.04,
              clearcoat: 0.42,
              clearcoatRoughness: 0.24,
              envMapIntensity: 1.02,
            });
            this.woodMeshes.push(mesh);
            mesh.material = woodMat;
            return;
          }
          mesh.material = mat;
        }
      }
    });

    this.root.add(this.bowGroup);

    // Build detailed first-person archer arms & gloved hands with realistic PBR materials
    this.leftArm = leftArmTemplate.clone(true);
    this.applyArcherArmMaterials(this.leftArm);
    this.leftArm.position.set(0, -0.006, 0);
    this.bowGroup.add(this.leftArm);

    this.rightArm = rightArmTemplate.clone(true);
    this.applyArcherArmMaterials(this.rightArm);
    this.rightDrawFingers = this.rightArm.getObjectByName('DrawFingersPivot') ?? null;
    this.rightArm.position.set(-0.015, 0.055, 0.10);
    this.bowGroup.add(this.rightArm);

    // Carved accent inlay rings on upper & lower limbs for distinct bow carving silhouettes
    this.carvingAccentMat = new THREE.MeshStandardMaterial({
      color: 0xd9b37c,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.26,
      metalness: 0.65,
      envMapIntensity: 1.3,
    });
    const bandGeo = new THREE.TorusGeometry(0.044, 0.011, 10, 24);
    const bandOffsets = [0.22, 0.44];
    for (const limb of [this.upperLimb, this.lowerLimb]) {
      if (!limb) continue;
      const sign = limb === this.upperLimb ? 1 : -1;
      for (const offset of bandOffsets) {
        const ring = new THREE.Mesh(bandGeo, this.carvingAccentMat);
        ring.position.set(0, sign * offset, 0.01);
        ring.rotation.x = Math.PI / 2;
        ring.visible = false;
        limb.add(ring);
        this.carvingAccentMeshes.push(ring);
      }
    }

    // Dynamic 2-segment 3D glowing bowstring
    const segGeo = new THREE.CylinderGeometry(0.0036, 0.0036, 1, 6, 1, true);
    this.stringMat = new THREE.MeshStandardMaterial({
      color: 0xb2a58c,
      emissive: 0x000000,
      emissiveIntensity: 0.0,
      roughness: 0.55,
      metalness: 0.05,
    });
    this.upperStringSeg = new THREE.Mesh(segGeo, this.stringMat);
    this.lowerStringSeg = new THREE.Mesh(segGeo, this.stringMat);
    this.upperStringSeg.frustumCulled = false;
    this.lowerStringSeg.frustumCulled = false;
    this.bowGroup.add(this.upperStringSeg, this.lowerStringSeg);

    // Nocked snow-tipped arrow resting on the bow shelf
    this.nockedArrow = arrowTemplate.clone(true);
    this.nockedArrow.scale.setScalar(0.70);
    this.nockedArrow.position.set(-0.022, 0.055, -0.10);
    this.bowGroup.add(this.nockedArrow);

    // Power-up arrow tip visual attachments on the nocked arrow
    this.explosiveTipGroup = new THREE.Group();
    const orbCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.085, 1),
      new THREE.MeshStandardMaterial({
        color: 0xa6ecff,
        emissive: 0x5898ff,
        emissiveIntensity: 1.45,
        normalMap: textures.iceNormal,
        roughness: 0.14,
        metalness: 0.25,
        envMapIntensity: 1.4,
      })
    );
    const orbRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.014, 8, 20),
      new THREE.MeshStandardMaterial({
        color: 0xe6b8ff,
        emissive: 0xb662ff,
        emissiveIntensity: 1.2,
        roughness: 0.2,
      })
    );
    orbRing.rotation.x = Math.PI * 0.35;
    this.explosiveTipGroup.add(orbCore, orbRing);
    this.explosiveTipGroup.position.set(0, 0, -0.58);
    this.explosiveTipGroup.visible = false;
    this.nockedArrow.add(this.explosiveTipGroup);

    this.piercingTipGroup = new THREE.Group();
    const icicleCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.34, 6),
      new THREE.MeshStandardMaterial({
        color: 0xd8fcff,
        emissive: 0x26f0ff,
        emissiveIntensity: 1.55,
        normalMap: textures.iceNormal,
        roughness: 0.08,
        metalness: 0.35,
        envMapIntensity: 1.5,
        flatShading: true,
      })
    );
    icicleCone.rotation.x = -Math.PI / 2;
    this.piercingTipGroup.add(icicleCone);
    this.piercingTipGroup.position.set(0, 0, -0.66);
    this.piercingTipGroup.visible = false;
    this.nockedArrow.add(this.piercingTipGroup);

    // Blazing Fire Arrow glowing ember core + flame crown
    this.fireTipGroup = new THREE.Group();
    const fireCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.088, 1),
      new THREE.MeshStandardMaterial({
        color: 0xffd266,
        emissive: 0xff5a12,
        emissiveIntensity: 1.9,
        roughness: 0.18,
        metalness: 0.1,
      })
    );
    const fireFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.072, 0.28, 6),
      new THREE.MeshStandardMaterial({
        color: 0xff8a24,
        emissive: 0xff3b08,
        emissiveIntensity: 1.65,
        roughness: 0.22,
        flatShading: true,
        transparent: true,
        opacity: 0.88,
      })
    );
    fireFlame.rotation.x = -Math.PI / 2;
    fireFlame.position.z = -0.10;
    this.fireTipGroup.add(fireCore, fireFlame);
    this.fireTipGroup.position.set(0, 0, -0.60);
    this.fireTipGroup.visible = false;
    this.nockedArrow.add(this.fireTipGroup);

    // Chain Lightning Arrow crackling electric prism + dual arc rings
    this.lightningTipGroup = new THREE.Group();
    const boltCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.082, 0),
      new THREE.MeshStandardMaterial({
        color: 0xdcf4ff,
        emissive: 0x58a8ff,
        emissiveIntensity: 1.95,
        roughness: 0.08,
        metalness: 0.4,
        flatShading: true,
      })
    );
    const boltRingA = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.013, 6, 18),
      new THREE.MeshStandardMaterial({
        color: 0xb8d4ff,
        emissive: 0x8066ff,
        emissiveIntensity: 1.7,
        roughness: 0.15,
      })
    );
    boltRingA.rotation.x = Math.PI * 0.32;
    const boltRingB = new THREE.Mesh(
      new THREE.TorusGeometry(0.098, 0.011, 6, 18),
      new THREE.MeshStandardMaterial({
        color: 0x9cf8ff,
        emissive: 0x3ce4ff,
        emissiveIntensity: 1.7,
        roughness: 0.15,
      })
    );
    boltRingB.rotation.y = Math.PI * 0.42;
    this.lightningTipGroup.add(boltCore, boltRingA, boltRingB);
    this.lightningTipGroup.position.set(0, 0, -0.60);
    this.lightningTipGroup.visible = false;
    this.nockedArrow.add(this.lightningTipGroup);

    // Balanced warm key/fill light so handcrafted wood, leather gloves, brass, and fur trim read crisply without specular blowout
    const rimLight = new THREE.PointLight(0xffe6ca, 0.38, 2.8, 1.8);
    rimLight.position.set(-0.36, 0.44, 0.46);
    this.root.add(rimLight);

    this.root.position.copy(this.basePos);
    this.applyCarving('classic_pine');
    this.applyGloveSkin('alpine_leather');
    this.applyBowstring('hemp_twine');
  }

  private ensureArcherArmMaterials(): void {
    if (this.gloveMat) return;
    this.parkaMat = new THREE.MeshStandardMaterial({
      color: 0xdce6f2,
      map: this.textures.parkaColor,
      normalMap: this.textures.parkaNormal,
      normalScale: new THREE.Vector2(1.30, 1.30),
      roughnessMap: this.textures.parkaRoughness,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.70,
    });

    this.furMat = new THREE.MeshStandardMaterial({
      color: 0xefe9e1,
      map: this.textures.furColor,
      normalMap: this.textures.furNormal,
      normalScale: new THREE.Vector2(1.48, 1.48),
      roughnessMap: this.textures.furRoughness,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.58,
    });

    this.gloveMat = new THREE.MeshStandardMaterial({
      color: 0xc2926e,
      map: this.textures.leatherColor,
      normalMap: this.textures.leatherNormal,
      normalScale: new THREE.Vector2(1.34, 1.34),
      roughnessMap: this.textures.leatherRoughness,
      roughness: 0.50,
      metalness: 0.05,
      envMapIntensity: 1.08,
    });

    this.bracerMat = new THREE.MeshStandardMaterial({
      color: 0x855c42,
      map: this.textures.leatherColor,
      normalMap: this.textures.leatherNormal,
      normalScale: new THREE.Vector2(1.42, 1.42),
      roughnessMap: this.textures.leatherRoughness,
      roughness: 0.40,
      metalness: 0.08,
      envMapIntensity: 1.16,
    });

    this.hardwareMat = new THREE.MeshStandardMaterial({
      color: 0xdab25c,
      roughness: 0.20,
      metalness: 0.92,
      envMapIntensity: 1.55,
    });
  }

  private applyArcherArmMaterials(armRoot: THREE.Group): void {
    this.ensureArcherArmMaterials();

    armRoot.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      const matName = (mesh.material as THREE.Material | undefined)?.name || '';
      if (matName === 'ParkaSleeve') {
        mesh.material = this.parkaMat;
      } else if (matName === 'FurTrim') {
        mesh.material = this.furMat;
      } else if (matName === 'LeatherBracer' || matName === 'LeatherTab') {
        mesh.material = this.bracerMat;
      } else if (matName === 'BrassHardware') {
        mesh.material = this.hardwareMat;
      } else {
        mesh.material = this.gloveMat;
      }
    });
  }

  public applyGloveSkin(id: ArcherGloveId): void {
    this.currentGlove = id;
    const def = getGloveDef(id);
    this.ensureArcherArmMaterials();

    this.gloveMat.color.setHex(def.gloveColor);
    this.gloveMat.roughness = def.gloveRoughness;
    this.gloveMat.metalness = def.gloveMetalness;
    this.gloveMat.emissive.setHex(def.emissiveColor);
    this.gloveMat.emissiveIntensity = def.emissiveIntensity * 0.45;

    this.bracerMat.color.setHex(def.bracerColor);
    this.bracerMat.emissive.setHex(def.emissiveColor);
    this.bracerMat.emissiveIntensity = def.emissiveIntensity * 0.65;

    this.furMat.color.setHex(def.furColor);
    this.furMat.emissive.setHex(def.auroraShimmer ? def.emissiveColor : 0x000000);
    this.furMat.emissiveIntensity = def.auroraShimmer ? 0.22 : 0;

    this.parkaMat.color.setHex(def.parkaColor);

    this.hardwareMat.color.setHex(def.hardwareColor);
    this.hardwareMat.emissive.setHex(def.emissiveColor);
    this.hardwareMat.emissiveIntensity = def.emissiveIntensity * 0.85;
  }

  public applyCarving(id: BowCarvingId): void {
    this.currentCarving = id;
    const def = getCarvingDef(id);

    let tex = this.carvingTextures.get(id);
    if (!tex) {
      tex = createCarvedWoodTexture(
        def.grainDark,
        def.grainLight,
        def.swatchAccent,
        def.runeGlow,
        this.textures.woodColor.anisotropy
      );
      this.carvingTextures.set(id, tex);
    }

    for (const mesh of this.woodMeshes) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.map = tex;
      mat.color.setHex(def.woodTint);
      mat.roughness = def.roughness;
      mat.metalness = def.metalness;
      if (def.runeGlow) {
        mat.emissive.setHex(def.accentEmissive);
        mat.emissiveIntensity = 0.14;
      } else {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
      mat.needsUpdate = true;
    }

    this.carvingAccentMat.color.setHex(def.accentColor);
    this.carvingAccentMat.emissive.setHex(def.accentEmissive);
    this.carvingAccentMat.emissiveIntensity = def.accentEmissiveIntensity;
    for (const ring of this.carvingAccentMeshes) {
      ring.visible = def.id !== 'classic_pine';
    }
  }

  public applyBowstring(id: BowstringId): void {
    this.currentString = id;
    const def = getBowstringDef(id);
    this.stringBaseColor.setHex(def.baseColor);
    this.stringEmissiveColor.setHex(def.emissiveColor);
    this.stringTautColor.setHex(def.tautColor);
    this.stringMat.color.copy(this.stringBaseColor);
    this.stringMat.emissive.copy(this.stringEmissiveColor);
    this.stringMat.emissiveIntensity = def.emissiveIntensity;
  }

  public setPreviewMode(active: boolean, showGloves = false): void {
    this.previewMode = active;
    this.previewShowGloves = active && showGloves;
    if (active) {
      this.showNockedArrow();
    }
  }

  public setArrowType(type: ArrowType): void {
    this.activeArrowType = type;
    this.explosiveTipGroup.visible = type === 'explosive';
    this.piercingTipGroup.visible = type === 'piercing';
    this.fireTipGroup.visible = type === 'fire';
    this.lightningTipGroup.visible = type === 'lightning';
  }

  public triggerReleaseSnap(releaseCharge: number): void {
    this.snapVel = -(22 + releaseCharge * 26);
    this.recoilZ = 0.045 + releaseCharge * 0.055;
    this.recoilPitch = 0.05 + releaseCharge * 0.075;
    this.releaseFollow = 0.65 + releaseCharge * 0.35;
    this.nockedArrow.visible = false;
    this.nockSlide = 0;
  }

  public showNockedArrow(): void {
    this.nockedArrow.visible = true;
    this.nockSlide = 1;
  }

  public getMuzzleWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    target.set(-0.02, 0.05, -0.45);
    this.bowGroup.localToWorld(target);
    return target;
  }

  private orientStringSegment(mesh: THREE.Mesh, p0: THREE.Vector3, p1: THREE.Vector3): void {
    this.tmpDir.subVectors(p1, p0);
    const len = Math.max(0.001, this.tmpDir.length());
    mesh.position.copy(p0).addScaledVector(this.tmpDir, 0.5);
    mesh.scale.set(1, len, 1);
    this.tmpDir.divideScalar(len);
    mesh.quaternion.setFromUnitVectors(this.upAxis, this.tmpDir);
  }

  public update(dt: number, charge: number, aimX: number, aimY: number, isDrawing: boolean): void {
    this.charge = charge;
    this.swayTime += dt;

    // Smoothly blend into/out of Bow Workshop preview pose
    const targetPreview = this.previewMode ? 1 : 0;
    this.previewBlend += (targetPreview - this.previewBlend) * Math.min(1, dt * 6.5);

    const stiffness = 315;
    const damping = 15.8;
    const acc = -stiffness * this.snapOsc - damping * this.snapVel;
    this.snapVel += acc * dt;
    this.snapOsc += this.snapVel * dt;

    const recoilDecay = Math.exp(-14.5 * dt);
    this.recoilZ *= recoilDecay;
    this.recoilPitch *= recoilDecay;
    this.releaseFollow *= Math.exp(-5.4 * dt);
    if (this.releaseFollow < 0.003) this.releaseFollow = 0;

    if (!this.nockedArrow.visible && (isDrawing || (Math.abs(this.snapOsc) < 0.055 && Math.abs(this.snapVel) < 0.85))) {
      this.nockedArrow.visible = true;
      this.nockSlide = isDrawing ? 1 : 0.08;
    }
    if (this.nockedArrow.visible && this.nockSlide < 1) {
      this.nockSlide = Math.min(1, this.nockSlide + dt * 4.8);
    }

    // Smooth cubic-out nock easing with delicate curved lift from quiver onto bowstring
    const nockT = 1 - Math.pow(1 - this.nockSlide, 3);
    const nockRem = 1 - nockT;

    const effectiveFlex = Math.max(-0.26, charge + this.snapOsc * 0.30);

    if (this.upperLimb) {
      this.upperLimb.rotation.x = effectiveFlex * 0.38;
    }
    if (this.lowerLimb) {
      this.lowerLimb.rotation.x = -effectiveFlex * 0.38;
    }

    const pullZ = 0.08 + Math.max(0, effectiveFlex) * 0.35;
    const renockArcX = nockRem * 0.095;
    const renockArcY = nockRem * -0.075 + Math.sin(nockT * Math.PI) * 0.022;
    const renockArcZ = nockRem * -0.15;
    this.nockedArrow.position.set(-0.022 + renockArcX, 0.055 + renockArcY, -0.22 + pullZ + renockArcZ);
    this.nockedArrow.rotation.set(nockRem * 0.24, nockRem * -0.32, nockRem * 0.18);

    const breathAmp = 1 - charge * 0.48;
    const breathX = Math.sin(this.swayTime * 1.65) * 0.0055 * breathAmp;
    const breathY = Math.cos(this.swayTime * 2.25) * 0.0045 * breathAmp;

    // Progressive multi-frequency draw-tension micro-shake starting at 72% draw and intensifying at full draw
    const tensionNorm = charge > 0.72 ? (charge - 0.72) / 0.28 : 0;
    const tremorAmp = tensionNorm * tensionNorm * 0.0058;
    const tx = tremorAmp * (Math.sin(this.swayTime * 46) * 0.65 + Math.cos(this.swayTime * 71) * 0.35);
    const ty = tremorAmp * (Math.cos(this.swayTime * 39) * 0.65 + Math.sin(this.swayTime * 63) * 0.35);

    const drawEase = charge * (2 - charge);
    this.root.position.lerpVectors(this.basePos, this.drawPos, drawEase);
    this.root.position.x += breathX + tx - aimX * 0.04 + this.releaseFollow * -0.012;
    this.root.position.y += breathY + ty - aimY * 0.03 + this.recoilPitch * 0.21;
    this.root.position.z += this.recoilZ;

    if (this.previewBlend > 0.001) {
      this.root.position.lerp(this.previewPos, this.previewBlend);
      this.root.rotation.y = THREE.MathUtils.lerp(
        -aimX * 0.16,
        0.72 + Math.sin(this.swayTime * 1.1) * 0.28,
        this.previewBlend
      );
      this.root.rotation.x = THREE.MathUtils.lerp(
        aimY * 0.14 + this.recoilPitch,
        0.08 + Math.cos(this.swayTime * 0.85) * 0.05,
        this.previewBlend
      );
      this.root.rotation.z = THREE.MathUtils.lerp(-aimX * 0.06 + drawEase * 0.052, -0.14, this.previewBlend);
    } else {
      this.root.rotation.y = -aimX * 0.16 + tx * 2.4;
      this.root.rotation.x = aimY * 0.14 + this.recoilPitch * 1.15 + ty * 2.1;
      this.root.rotation.z = -aimX * 0.06 + drawEase * 0.052 + this.releaseFollow * -0.045;
    }

    // Glowing bowstring dynamic tint & aurora shimmer
    const stringDef = getBowstringDef(this.currentString);
    const tautBlend = charge > 0.78 ? (charge - 0.78) / 0.22 : 0;
    const baseCol =
      this.activeArrowType === 'explosive'
        ? this.stringExplosiveColor
        : this.activeArrowType === 'piercing'
        ? this.stringPiercingColor
        : this.activeArrowType === 'fire'
        ? this.stringFireColor
        : this.activeArrowType === 'lightning'
        ? this.stringLightningColor
        : this.stringBaseColor;
    this.stringMat.color.copy(baseCol).lerp(this.stringTautColor, tautBlend * 0.72);

    if (stringDef.shimmerHue) {
      const h = (0.42 + Math.sin(this.swayTime * 1.8) * 0.12 + 1) % 1;
      this.tmpCol.setHSL(h, 0.9, 0.56);
      this.stringMat.emissive.copy(this.tmpCol);
    } else {
      this.stringMat.emissive.copy(this.stringEmissiveColor);
    }
    this.stringMat.emissiveIntensity =
      stringDef.emissiveIntensity * (0.92 + Math.sin(this.swayTime * 4.2) * 0.12 + tautBlend * 0.62);

    // Subtle pulse on rune carvings
    const carvingDef = getCarvingDef(this.currentCarving);
    if (carvingDef.runeGlow) {
      this.carvingAccentMat.emissiveIntensity =
        carvingDef.accentEmissiveIntensity * (0.85 + Math.sin(this.swayTime * 3.2) * 0.2 + tautBlend * 0.28);
    }

    // Subtle animated aurora thread shimmer for Aurora-Threaded Gauntlets
    const gloveDef = getGloveDef(this.currentGlove);
    if (gloveDef.auroraShimmer) {
      const gh = (0.44 + Math.sin(this.swayTime * 1.45) * 0.14 + 1) % 1;
      this.tmpCol.setHSL(gh, 0.88, 0.56);
      this.bracerMat.emissive.copy(this.tmpCol);
      this.hardwareMat.emissive.copy(this.tmpCol);
      this.gloveMat.emissive.copy(this.tmpCol);
      const pulse = 0.8 + Math.sin(this.swayTime * 2.8) * 0.25;
      this.bracerMat.emissiveIntensity = gloveDef.emissiveIntensity * 0.65 * pulse;
      this.hardwareMat.emissiveIntensity = gloveDef.emissiveIntensity * 0.9 * pulse;
    }

    if (this.explosiveTipGroup.visible) {
      this.explosiveTipGroup.rotation.z += dt * 3.8;
      this.explosiveTipGroup.rotation.y += dt * 2.4;
      const pulse = 1 + Math.sin(this.swayTime * 7.5) * 0.12 + tautBlend * 0.12;
      this.explosiveTipGroup.scale.setScalar(pulse);
    }
    if (this.piercingTipGroup.visible) {
      this.piercingTipGroup.rotation.z += dt * (5.2 + tautBlend * 4.5);
    }
    if (this.fireTipGroup.visible) {
      this.fireTipGroup.rotation.z += dt * 4.5;
      const flicker = 0.94 + Math.sin(this.swayTime * 19.0) * 0.11 + Math.cos(this.swayTime * 31.0) * 0.06 + tautBlend * 0.16;
      this.fireTipGroup.scale.set(flicker, flicker, 0.95 + flicker * 0.22);
    }
    if (this.lightningTipGroup.visible) {
      this.lightningTipGroup.rotation.z += dt * 7.8;
      this.lightningTipGroup.rotation.y -= dt * 5.6;
      const zap = 0.95 + Math.abs(Math.sin(this.swayTime * 28.0)) * 0.18 + tautBlend * 0.14;
      this.lightningTipGroup.scale.setScalar(zap);
    }

    // Update 3D bowstring segments from flexed limb tips to arrow nock point
    this.bowGroup.updateMatrixWorld(true);
    if (this.upperTip && this.lowerTip) {
      this.upperTip.getWorldPosition(this.tmpUpper);
      this.lowerTip.getWorldPosition(this.tmpLower);
      this.bowGroup.worldToLocal(this.tmpUpper);
      this.bowGroup.worldToLocal(this.tmpLower);
    } else {
      this.tmpUpper.set(0, 0.72, 0.09);
      this.tmpLower.set(0, -0.72, 0.09);
    }

    const stringPull = 0.10 + Math.max(0, charge) * 0.35 + this.snapOsc * 0.135;
    const stringBuzz = tremorAmp * Math.sin(this.swayTime * 95) * 0.55;
    this.tmpMid.set(-0.015 + stringBuzz, 0.055, stringPull);

    this.orientStringSegment(this.upperStringSeg, this.tmpUpper, this.tmpMid);
    this.orientStringSegment(this.lowerStringSeg, this.tmpMid, this.tmpLower);

    // Animate first-person archer arms & gloved hands (keep visible when previewing gloves in Workshop)
    const showArms = this.previewShowGloves || this.previewBlend < 0.72;
    this.leftArm.visible = showArms;
    this.rightArm.visible = showArms;

    if (showArms) {
      const armHideY = this.previewShowGloves ? 0 : -this.previewBlend * 0.45;
      // Left arm grips the bow riser tightly with subtle tension rotation & recoil kick
      this.leftArm.position.set(0, -0.006 + armHideY, 0);
      this.leftArm.rotation.set(
        charge * 0.036 + this.recoilPitch * 0.25,
        0,
        -charge * 0.028 - this.releaseFollow * 0.03
      );

      // Right arm tracks the bowstring nock back toward the camera during draw,
      // follows through cleanly on release, then dips gracefully to fetch & nock the next arrow
      const followX = this.releaseFollow * 0.075 + nockRem * 0.10;
      const followY = -this.releaseFollow * 0.030 + nockRem * -0.085 + armHideY;
      const followZ = this.releaseFollow * 0.145 + nockRem * -0.065;

      this.rightArm.position.set(
        this.tmpMid.x + followX + tx * 0.85,
        this.tmpMid.y + followY + ty * 0.85,
        this.tmpMid.z + followZ
      );
      this.rightArm.rotation.set(
        -charge * 0.09 + this.releaseFollow * 0.075 + nockRem * 0.18,
        charge * 0.15 - this.releaseFollow * 0.14 - nockRem * 0.22,
        -charge * 0.07 + this.releaseFollow * 0.16 + nockRem * 0.14
      );

      // Uncurl the 3 drawing fingers smoothly upon release, curl snugly during draw
      if (this.rightDrawFingers) {
        const fingerRelease = this.releaseFollow * 0.46 + nockRem * 0.22;
        this.rightDrawFingers.rotation.y = -fingerRelease;
        this.rightDrawFingers.rotation.z = fingerRelease * 0.24;
      }
    }
  }
}
