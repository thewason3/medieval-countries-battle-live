import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CountryDef, FactionId, UnitKind } from '../types/battle';
import { FACTIONS } from '../config/battleConfig';

export interface UnitVisualRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  weaponArm: THREE.Object3D;
  hpBarFill?: THREE.Mesh;
}

export class UnitFactory {
  private readonly customTemplates = new Map<UnitKind, THREE.Group>();
  private readonly badgeCache = new Map<string, THREE.CanvasTexture>();

  private readonly steelMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    roughness: 0.32,
    metalness: 0.82,
  });
  private readonly darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x333840,
    roughness: 0.45,
    metalness: 0.72,
  });
  private readonly skinMat = new THREE.MeshStandardMaterial({ color: 0xd6a682, roughness: 0.75 });
  private readonly goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.28,
    metalness: 0.85,
    emissive: 0x523400,
  });
  private readonly bearFurMat = new THREE.MeshStandardMaterial({ color: 0x3d281a, roughness: 0.92 });
  private readonly giantSkinMat = new THREE.MeshStandardMaterial({ color: 0x7b8c6e, roughness: 0.82 });
  private readonly trexSkinMat = new THREE.MeshStandardMaterial({ color: 0x3a522b, roughness: 0.72 });
  private readonly trexBellyMat = new THREE.MeshStandardMaterial({ color: 0x9a8c5c, roughness: 0.85 });

  constructor() {
    // Optional drop-in GLB support: if user drops public/models/{soldier,bear,giant,trex}.glb, they load automatically!
    this.tryLoadOptionalGlb('soldier', './models/soldier.glb', 1.9);
    this.tryLoadOptionalGlb('bear', './models/bear.glb', 3.4);
    this.tryLoadOptionalGlb('giant', './models/giant.glb', 4.8);
    this.tryLoadOptionalGlb('trex', './models/trex.glb', 6.4);
  }

  private tryLoadOptionalGlb(kind: UnitKind, path: string, targetHeight: number): void {
    const loader = new GLTFLoader();
    fetch(path, { method: 'HEAD' })
      .then((res) => {
        if (!res.ok) return;
        loader.load(path, (gltf) => {
          const box = new THREE.Box3().setFromObject(gltf.scene);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const scale = targetHeight / Math.max(size.y, 0.1);
          const wrapper = new THREE.Group();
          gltf.scene.position.set(-center.x, -box.min.y, -center.z);
          wrapper.add(gltf.scene);
          wrapper.scale.setScalar(scale);
          wrapper.traverse((o) => {
            if (o instanceof THREE.Mesh) {
              o.castShadow = true;
              o.receiveShadow = true;
            }
          });
          this.customTemplates.set(kind, wrapper);
        });
      })
      .catch(() => {
        // Optional GLB not present — procedural articulated unit is used cleanly
      });
  }

  public createUnitRig(
    kind: UnitKind,
    faction: FactionId,
    country: CountryDef,
    username: string
  ): UnitVisualRig {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const factionColor = FACTIONS[faction].colorInt;
    const factionMat = new THREE.MeshStandardMaterial({
      color: factionColor,
      roughness: 0.45,
      metalness: 0.28,
    });

    let leftLeg: THREE.Object3D = new THREE.Group();
    let rightLeg: THREE.Object3D = new THREE.Group();
    let weaponArm: THREE.Object3D = new THREE.Group();
    let badgeHeight = 2.7;
    let isBoss = false;

    const customTemplate = this.customTemplates.get(kind);
    if (customTemplate) {
      body.add(customTemplate.clone(true));
      badgeHeight = kind === 'trex' ? 7.2 : kind === 'giant' ? 5.6 : kind === 'bear' ? 4.2 : 2.8;
      isBoss = kind === 'bear' || kind === 'giant' || kind === 'trex';
    } else if (kind === 'bear') {
      isBoss = true;
      badgeHeight = 4.1;
      const built = this.buildArmoredBear(body, factionMat);
      leftLeg = built.leftLeg;
      rightLeg = built.rightLeg;
      weaponArm = built.weaponArm;
    } else if (kind === 'giant') {
      isBoss = true;
      badgeHeight = 5.9;
      const built = this.buildMedievalGiant(body, factionMat);
      leftLeg = built.leftLeg;
      rightLeg = built.rightLeg;
      weaponArm = built.weaponArm;
    } else if (kind === 'trex') {
      isBoss = true;
      badgeHeight = 7.2;
      const built = this.buildColossalTRex(body, factionMat);
      leftLeg = built.leftLeg;
      rightLeg = built.rightLeg;
      weaponArm = built.weaponArm;
    } else {
      const scale = kind === 'elite' ? 1.32 : 1.0;
      badgeHeight = kind === 'elite' ? 3.4 : 2.65;
      const built = this.buildKnight(body, factionMat, kind === 'elite', kind === 'archer', country.color);
      leftLeg = built.leftLeg;
      rightLeg = built.rightLeg;
      weaponArm = built.weaponArm;
      body.scale.setScalar(scale);
    }

    // Floating Country Flag + @username badge
    const badge = this.createBadgeSprite(country.flag, username, isBoss, faction);
    badge.position.set(0, badgeHeight, 0);
    root.add(badge);

    let hpBarFill: THREE.Mesh | undefined;
    if (isBoss) {
      const barBg = new THREE.Mesh(
        new THREE.PlaneGeometry(3.8, 0.36),
        new THREE.MeshBasicMaterial({ color: 0x111827, side: THREE.DoubleSide })
      );
      barBg.position.set(0, badgeHeight - 0.85, 0);
      hpBarFill = new THREE.Mesh(
        new THREE.PlaneGeometry(3.6, 0.24),
        new THREE.MeshBasicMaterial({ color: factionColor, side: THREE.DoubleSide })
      );
      hpBarFill.position.set(0, 0, 0.02);
      barBg.add(hpBarFill);
      root.add(barBg);
    }

    return { root, body, leftLeg, rightLeg, weaponArm, hpBarFill };
  }

  private buildKnight(
    body: THREE.Group,
    factionMat: THREE.MeshStandardMaterial,
    isElite: boolean,
    isArcher: boolean,
    countryColorHex: string
  ) {
    const legGeo = new THREE.BoxGeometry(0.26, 0.72, 0.26);
    const leftLeg = new THREE.Mesh(legGeo, this.darkIronMat);
    leftLeg.position.set(-0.2, 0.36, 0);
    leftLeg.castShadow = true;

    const rightLeg = new THREE.Mesh(legGeo, this.darkIronMat);
    rightLeg.position.set(0.2, 0.36, 0);
    rightLeg.castShadow = true;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.85, 0.45), factionMat);
    torso.position.y = 1.12;
    torso.castShadow = true;

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.46), isElite ? this.goldMat : this.steelMat);
    head.position.y = 1.78;
    head.castShadow = true;

    const plume = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.46), factionMat);
    plume.position.set(0, 2.12, -0.05);

    const weaponArm = new THREE.Group();
    weaponArm.position.set(0.48, 1.35, 0);

    if (isArcher) {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.05, 6, 12, Math.PI), this.bearFurMat);
      bow.rotation.y = Math.PI / 2;
      bow.position.set(0, -0.1, 0.35);
      weaponArm.add(bow);
    } else {
      const sword = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.15, 0.14), isElite ? this.goldMat : this.steelMat);
      sword.position.set(0, 0.45, 0.28);
      sword.rotation.x = 0.35;
      weaponArm.add(sword);
    }

    // Shield with country color accent
    const shieldMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(countryColorHex),
      roughness: 0.4,
      metalness: 0.35,
    });
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.78, 0.56), shieldMat);
    shield.position.set(-0.46, 1.12, 0.25);

    body.add(leftLeg, rightLeg, torso, head, plume, weaponArm, shield);
    return { leftLeg, rightLeg, weaponArm };
  }

  private buildArmoredBear(body: THREE.Group, factionMat: THREE.MeshStandardMaterial) {
    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.35, 2.85), this.bearFurMat);
    torso.position.set(0, 1.35, 0);
    torso.castShadow = true;

    const armorSaddle = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.85, 1.6), factionMat);
    armorSaddle.position.set(0, 1.65, -0.1);
    armorSaddle.castShadow = true;

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.98, 1.15), this.bearFurMat);
    head.position.set(0, 1.75, 1.75);
    head.castShadow = true;

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.5, 0.65), this.darkIronMat);
    snout.position.set(0, 1.55, 2.4);

    const helm = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.45, 0.95), this.steelMat);
    helm.position.set(0, 2.25, 1.7);

    const legGeo = new THREE.BoxGeometry(0.52, 1.05, 0.58);
    const leftLeg = new THREE.Mesh(legGeo, this.bearFurMat);
    leftLeg.position.set(-0.62, 0.52, -0.95);
    const rightLeg = new THREE.Mesh(legGeo, this.bearFurMat);
    rightLeg.position.set(0.62, 0.52, -0.95);

    const weaponArm = new THREE.Group();
    weaponArm.position.set(0, 1.0, 1.05);
    const pawL = new THREE.Mesh(legGeo, this.bearFurMat);
    pawL.position.set(-0.68, -0.45, 0);
    const pawR = new THREE.Mesh(legGeo, this.bearFurMat);
    pawR.position.set(0.68, -0.45, 0);
    weaponArm.add(pawL, pawR);

    body.add(torso, armorSaddle, head, snout, helm, leftLeg, rightLeg, weaponArm);
    return { leftLeg, rightLeg, weaponArm };
  }

  private buildMedievalGiant(body: THREE.Group, factionMat: THREE.MeshStandardMaterial) {
    const legGeo = new THREE.BoxGeometry(0.78, 1.85, 0.78);
    const leftLeg = new THREE.Mesh(legGeo, this.darkIronMat);
    leftLeg.position.set(-0.58, 0.92, 0);
    leftLeg.castShadow = true;

    const rightLeg = new THREE.Mesh(legGeo, this.darkIronMat);
    rightLeg.position.set(0.58, 0.92, 0);
    rightLeg.castShadow = true;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.15, 1.35), this.giantSkinMat);
    torso.position.y = 2.8;
    torso.castShadow = true;

    const sash = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.95, 1.45), factionMat);
    sash.position.y = 2.35;

    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.72, 10, 8), this.steelMat);
    pauldron.position.set(-1.18, 3.65, 0);

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 1.05), this.giantSkinMat);
    head.position.y = 4.35;
    head.castShadow = true;

    const helmet = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.65, 8), this.darkIronMat);
    helmet.position.y = 4.8;

    const weaponArm = new THREE.Group();
    weaponArm.position.set(1.32, 3.55, 0);
    const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.75, 0.65), this.giantSkinMat);
    armMesh.position.y = -0.75;
    const club = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.16, 3.2, 8), this.bearFurMat);
    club.position.set(0, -1.25, 1.2);
    club.rotation.x = Math.PI / 2.6;
    club.castShadow = true;
    weaponArm.add(armMesh, club);

    body.add(leftLeg, rightLeg, torso, sash, pauldron, head, helmet, weaponArm);
    return { leftLeg, rightLeg, weaponArm };
  }

  private buildColossalTRex(body: THREE.Group, factionMat: THREE.MeshStandardMaterial) {
    // Muscular hind legs
    const legGeo = new THREE.BoxGeometry(0.85, 2.35, 1.05);
    const leftLeg = new THREE.Mesh(legGeo, this.trexSkinMat);
    leftLeg.position.set(-0.92, 1.18, -0.35);
    leftLeg.castShadow = true;

    const rightLeg = new THREE.Mesh(legGeo, this.trexSkinMat);
    rightLeg.position.set(0.92, 1.18, -0.35);
    rightLeg.castShadow = true;

    // Massive angled body + belly + faction war saddle
    const torso = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.0, 3.8), this.trexSkinMat);
    torso.position.set(0, 2.95, 0.1);
    torso.rotation.x = -0.22;
    torso.castShadow = true;

    const belly = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.65, 3.2), this.trexBellyMat);
    belly.position.set(0, 2.1, 0.25);
    belly.rotation.x = -0.22;

    const warCrest = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.85, 2.1), factionMat);
    warCrest.position.set(0, 3.65, 0.05);

    // Balancing segmented tail
    const tail1 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.15, 3.4), this.trexSkinMat);
    tail1.position.set(0, 2.7, -3.1);
    tail1.rotation.x = 0.08;
    const tail2 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 2.8), this.trexSkinMat);
    tail2.position.set(0, 2.55, -5.6);

    // Head & snapping jaw pivot (animated on attack!)
    const weaponArm = new THREE.Group();
    weaponArm.position.set(0, 4.35, 2.3);

    const upperJaw = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.95, 2.25), this.trexSkinMat);
    upperJaw.position.set(0, 0.35, 0.85);
    upperJaw.castShadow = true;

    const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.42, 1.95), this.trexBellyMat);
    lowerJaw.position.set(0, -0.35, 0.72);
    lowerJaw.rotation.x = 0.2;

    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.22), this.goldMat);
    eyeL.position.set(-0.72, 0.55, 0.55);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.72;

    weaponArm.add(upperJaw, lowerJaw, eyeL, eyeR);
    body.add(leftLeg, rightLeg, torso, belly, warCrest, tail1, tail2, weaponArm);
    return { leftLeg, rightLeg, weaponArm };
  }

  private createBadgeSprite(flag: string, username: string, isBoss: boolean, faction: FactionId): THREE.Sprite {
    const label = `${flag} @${username.slice(0, 11)}`;
    const cacheKey = `${label}_${isBoss ? 'B' : 'S'}_${faction}`;
    let tex = this.badgeCache.get(cacheKey);
    if (!tex) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 64;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = isBoss ? 'rgba(15, 23, 42, 0.9)' : 'rgba(15, 23, 42, 0.65)';
      ctx.beginPath();
      ctx.roundRect(8, 8, 240, 48, 14);
      ctx.fill();
      ctx.strokeStyle = isBoss ? '#facc15' : faction === 'north' ? '#60a5fa' : '#f87171';
      ctx.lineWidth = isBoss ? 5 : 3;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = isBoss ? '900 24px system-ui, sans-serif' : '700 21px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 128, 33);
      tex = new THREE.CanvasTexture(canvas);
      if (this.badgeCache.size > 200) this.badgeCache.clear();
      this.badgeCache.set(cacheKey, tex);
    }

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
    );
    sprite.scale.set(isBoss ? 5.2 : 3.2, isBoss ? 1.3 : 0.8, 1);
    return sprite;
  }
}
