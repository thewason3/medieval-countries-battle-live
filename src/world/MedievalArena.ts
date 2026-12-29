import * as THREE from 'three';
import type { FactionId } from '../types/battle';

const RIVER_VERTEX_SHADER = `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 pos = position;
    pos.y += sin(pos.x * 0.4 + uTime * 2.4) * 0.08 + cos(pos.z * 0.7 - uTime * 2.0) * 0.05;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const RIVER_FRAGMENT_SHADER = `
  uniform float uTime;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float n1 = noise(vec2(vUv.x * 18.0 - uTime * 0.9, vUv.y * 6.0));
    float n2 = noise(vec2(vUv.x * 34.0 - uTime * 1.6, vUv.y * 12.0));
    float ripple = n1 * 0.6 + n2 * 0.4;
    vec3 deep = vec3(0.07, 0.21, 0.30);
    vec3 glint = vec3(0.32, 0.56, 0.68);
    vec3 foam = vec3(0.84, 0.90, 0.94);

    vec3 col = mix(deep, glint, smoothstep(0.32, 0.75, ripple));
    float bankFoam = (smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.88, 1.0, vUv.y)));
    col = mix(foam, col, bankFoam);
    col += vec3(0.95, 0.75, 0.45) * smoothstep(0.76, 0.94, ripple) * 0.35;
    gl_FragColor = vec4(col, 0.92);
  }
`;

export interface CastleVisual {
  group: THREE.Group;
  banners: THREE.Mesh[];
  smokeOrigin: THREE.Vector3;
  baseZ: number;
  shakeTimer: number;
}

export class MedievalArena {
  public readonly northCastle: CastleVisual;
  public readonly southCastle: CastleVisual;
  public readonly bridgeXs = [-16, 0, 16];

  private readonly riverUniforms = { uTime: { value: 0 } };
  private readonly smokeSprites: Array<{ sprite: THREE.Sprite; vel: THREE.Vector3; life: number; maxLife: number }> = [];
  private readonly smokeTex: THREE.CanvasTexture;
  private readonly scene: THREE.Scene;
  private smokeTimer = 0;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.smokeTex = this.createSoftSmokeTex();

    this.setupLightingAndSky(scene, renderer);
    this.buildTerrain(scene);
    this.buildRiverAndBridges(scene);

    this.northCastle = this.buildCastle(scene, 'north', -43, 0x2563eb);
    this.southCastle = this.buildCastle(scene, 'south', 43, 0xdc2626);
    this.buildValleyScenery(scene);
  }

  public triggerCastleHit(faction: FactionId): void {
    const castle = faction === 'north' ? this.northCastle : this.southCastle;
    castle.shakeTimer = 0.25;
  }

  public update(dt: number, northHpRatio: number, southHpRatio: number): void {
    this.riverUniforms.uTime.value += dt;
    const t = this.riverUniforms.uTime.value;

    // Flutter castle war banners & hit shake
    for (const c of [this.northCastle, this.southCastle]) {
      for (let i = 0; i < c.banners.length; i++) {
        c.banners[i].rotation.z = Math.sin(t * 4.2 + i) * 0.12;
      }
      if (c.shakeTimer > 0) {
        c.shakeTimer = Math.max(0, c.shakeTimer - dt);
        c.group.position.x = (Math.random() - 0.5) * 0.55;
        c.group.position.z = c.baseZ + (Math.random() - 0.5) * 0.45;
      } else {
        c.group.position.x = 0;
        c.group.position.z = c.baseZ;
      }
    }

    // Castle damage smoke when below 65% HP
    this.smokeTimer += dt;
    if (this.smokeTimer >= 0.16) {
      this.smokeTimer = 0;
      if (northHpRatio < 0.65) {
        this.spawnCastleSmoke(this.northCastle.smokeOrigin, northHpRatio < 0.3);
      }
      if (southHpRatio < 0.65) {
        this.spawnCastleSmoke(this.southCastle.smokeOrigin, southHpRatio < 0.3);
      }
    }

    for (let i = this.smokeSprites.length - 1; i >= 0; i--) {
      const s = this.smokeSprites[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.scene.remove(s.sprite);
        (s.sprite.material as THREE.SpriteMaterial).dispose();
        this.smokeSprites.splice(i, 1);
        continue;
      }
      const p = s.life / s.maxLife;
      s.sprite.position.addScaledVector(s.vel, dt);
      const sc = 3.2 + p * 6.5;
      s.sprite.scale.set(sc, sc, 1);
      (s.sprite.material as THREE.SpriteMaterial).opacity = (1 - p) * 0.62;
    }
  }

  private setupLightingAndSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
    // Dramatic golden-hour medieval sky dome
    const skyGeo = new THREE.SphereGeometry(260, 28, 18);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 horizon = vec3(0.86, 0.56, 0.32);
          vec3 mid = vec3(0.28, 0.32, 0.42);
          vec3 top = vec3(0.11, 0.14, 0.22);
          vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
          col = mix(col, top, smoothstep(0.25, 0.8, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    // PMREM IBL for realistic metallic armor & stone reflections
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(18, 20, 14), skyMat));
      scene.environment = pmrem.fromScene(envScene, 0.04).texture;
      pmrem.dispose();
    } catch {
      // Fallback
    }

    scene.fog = new THREE.FogExp2(0x6e5f52, 0.0052);

    const hemi = new THREE.HemisphereLight(0xf6d5b0, 0x2c3824, 0.95);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffd29d, 2.5);
    sun.position.set(42, 62, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 180;
    const d = 64;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    scene.add(sun);
  }

  private buildTerrain(scene: THREE.Scene): void {
    const { map, bumpMap } = this.createBattlefieldTexture();
    const groundGeo = new THREE.PlaneGeometry(110, 130, 32, 36);
    groundGeo.rotateX(-Math.PI / 2);

    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      let y = 0;
      // Carve river channel at z in [-5, 5]
      if (Math.abs(z) < 5.5) {
        y = -1.6 * Math.cos((z / 5.5) * (Math.PI / 2));
      }
      // Flanking valley hills outside battlefield walls
      if (Math.abs(x) > 25) {
        const t = (Math.abs(x) - 25) / 30;
        y += t * t * 14 + Math.sin(z * 0.14 + x * 0.1) * 1.4;
      }
      pos.setY(i, y);
    }
    groundGeo.computeVertexNormals();

    const ground = new THREE.Mesh(
      groundGeo,
      new THREE.MeshStandardMaterial({
        map,
        bumpMap,
        bumpScale: 0.45,
        roughness: 0.94,
        metalness: 0.02,
      })
    );
    ground.receiveShadow = true;
    scene.add(ground);
  }

  private buildRiverAndBridges(scene: THREE.Scene): void {
    const riverGeo = new THREE.PlaneGeometry(110, 10.5, 40, 8);
    riverGeo.rotateX(-Math.PI / 2);
    const riverMat = new THREE.ShaderMaterial({
      vertexShader: RIVER_VERTEX_SHADER,
      fragmentShader: RIVER_FRAGMENT_SHADER,
      uniforms: this.riverUniforms,
      transparent: true,
    });
    const river = new THREE.Mesh(riverGeo, riverMat);
    river.position.y = -0.35;
    scene.add(river);

    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.createStoneTexture(),
      roughness: 0.9,
      metalness: 0.05,
    });

    for (const bx of this.bridgeXs) {
      const width = bx === 0 ? 11.5 : 7.5;
      const bridge = new THREE.Group();
      bridge.position.set(bx, 0, 0);

      const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.85, 13.5), stoneMat);
      deck.position.y = 0.05;
      deck.receiveShadow = true;
      deck.castShadow = true;

      const railL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.35, 13.5), stoneMat);
      railL.position.set(-width / 2 + 0.35, 0.75, 0);
      railL.castShadow = true;
      const railR = railL.clone();
      railR.position.x = width / 2 - 0.35;

      bridge.add(deck, railL, railR);
      scene.add(bridge);
    }
  }

  private buildCastle(scene: THREE.Scene, faction: FactionId, zPos: number, factionColor: number): CastleVisual {
    const group = new THREE.Group();
    group.position.set(0, 0, zPos);

    const stoneMat = new THREE.MeshStandardMaterial({
      map: this.createStoneTexture(),
      roughness: 0.88,
      metalness: 0.08,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: factionColor,
      roughness: 0.55,
      metalness: 0.2,
    });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a2f1d, roughness: 0.9 });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: factionColor,
      roughness: 0.7,
      side: THREE.DoubleSide,
    });

    // Main fortified curtain wall
    const wall = new THREE.Mesh(new THREE.BoxGeometry(30, 8.2, 6.5), stoneMat);
    wall.position.y = 4.1;
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    // Central taller keep
    const keep = new THREE.Mesh(new THREE.BoxGeometry(12.5, 13.5, 8.2), stoneMat);
    keep.position.set(0, 6.75, faction === 'north' ? -2.2 : 2.2);
    keep.castShadow = true;
    group.add(keep);

    const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(8.2, 5.2, 4), roofMat);
    keepRoof.rotation.y = Math.PI / 4;
    keepRoof.position.set(0, 16.0, faction === 'north' ? -2.2 : 2.2);
    keepRoof.castShadow = true;
    group.add(keepRoof);

    // Timber gatehouse facing center
    const gateZ = faction === 'north' ? 3.35 : -3.35;
    const gate = new THREE.Mesh(new THREE.BoxGeometry(5.6, 5.4, 0.6), woodMat);
    gate.position.set(0, 2.7, gateZ);
    group.add(gate);

    // 4 Corner Towers with faction roofs & banners
    const banners: THREE.Mesh[] = [];
    const towerXs = [-14.5, -6.2, 6.2, 14.5];
    for (const tx of towerXs) {
      const h = Math.abs(tx) > 10 ? 12.2 : 10.6;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.65, h, 10), stoneMat);
      tower.position.set(tx, h / 2, 0);
      tower.castShadow = true;
      tower.receiveShadow = true;
      group.add(tower);

      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.85, 3.8, 10), roofMat);
      cone.position.set(tx, h + 1.9, 0);
      cone.castShadow = true;
      group.add(cone);

      const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.5), bannerMat);
      flag.position.set(tx + 1.3, h + 3.8, 0);
      group.add(flag);
      banners.push(flag);
    }

    // Glowing castle torch braziers
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff9a1f });
    for (const bx of [-4.2, 4.2]) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.25, 6), flameMat);
      flame.position.set(bx, 5.6, gateZ);
      group.add(flame);
    }

    scene.add(group);
    return {
      group,
      banners,
      smokeOrigin: new THREE.Vector3(0, 9.5, zPos),
      baseZ: zPos,
      shakeTimer: 0,
    };
  }

  private buildValleyScenery(scene: THREE.Scene): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x432f20, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x263b22, roughness: 0.92, flatShading: true });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x5c5b59, roughness: 0.95, flatShading: true });

    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 2.4, 6);
    const coneGeo = new THREE.ConeGeometry(2.2, 5.8, 7);
    const rockGeo = new THREE.DodecahedronGeometry(1.8, 0);

    // Pine trees & mossy boulders lining the flanking valley slopes
    for (let i = 0; i < 46; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (27 + ((i * 7) % 18));
      const z = -42 + ((i * 19) % 84);
      if (Math.abs(z) < 7) continue;

      const t = (Math.abs(x) - 25) / 30;
      const y = t * t * 14;

      if (i % 4 === 0) {
        const rock = new THREE.Mesh(rockGeo, rockMat);
        rock.position.set(x, y + 0.8, z);
        rock.scale.set(1.3, 0.8, 1.1);
        rock.castShadow = true;
        scene.add(rock);
      } else {
        const tree = new THREE.Group();
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 1.2;
        const foliage = new THREE.Mesh(coneGeo, leafMat);
        foliage.position.y = 4.5;
        foliage.castShadow = true;
        tree.add(trunk, foliage);
        tree.position.set(x, y, z);
        const s = 0.85 + (i % 5) * 0.16;
        tree.scale.setScalar(s);
        scene.add(tree);
      }
    }
  }

  private spawnCastleSmoke(origin: THREE.Vector3, heavyFire: boolean): void {
    if (this.smokeSprites.length > 35) return;
    const mat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      color: heavyFire && Math.random() < 0.35 ? 0xff6b1a : 0x262626,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(
      origin.x + (Math.random() - 0.5) * 14,
      origin.y + Math.random() * 2,
      origin.z + (Math.random() - 0.5) * 4
    );
    sprite.scale.set(3.2, 3.2, 1);
    this.scene.add(sprite);
    this.smokeSprites.push({
      sprite,
      vel: new THREE.Vector3((Math.random() - 0.5) * 1.5, 4.2 + Math.random() * 2, (Math.random() - 0.5) * 1.2),
      life: 0,
      maxLife: 1.8,
    });
  }

  private createBattlefieldTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bctx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = '#475934';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    // Grassy & muddy battleground patches
    for (let i = 0; i < 14000; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const isMud = Math.abs(x - size * 0.5) < 55 || Math.random() < 0.25;
      if (isMud) {
        const v = 78 + Math.floor(Math.random() * 34);
        ctx.fillStyle = `rgb(${v + 12},${v},${v - 14})`;
      } else {
        const v = 64 + Math.floor(Math.random() * 36);
        ctx.fillStyle = `rgb(${v - 4},${v + 16},${v - 18})`;
      }
      ctx.fillRect(x, y, 3, 3);

      const bv = 90 + Math.floor(Math.random() * 80);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, 2, 2);
    }

    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3, 4);
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(3, 4);
    return { map, bumpMap };
  }

  private createStoneTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#6c6f73';
    ctx.fillRect(0, 0, 256, 256);

    for (let row = 0; row < 8; row++) {
      const y = row * 32;
      const offset = (row % 2) * 32;
      for (let col = -1; col < 5; col++) {
        const x = col * 64 + offset;
        const shade = 92 + Math.floor(Math.random() * 38);
        ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 6})`;
        ctx.fillRect(x + 2, y + 2, 60, 28);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    return tex;
  }

  private createSoftSmokeTex(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }
}
