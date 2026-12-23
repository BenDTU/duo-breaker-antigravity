import * as THREE from 'three';
import { ARENA, BALL, BRICK_COLORS, GRID, LASER, PADDLE, RESOLUTION_PROFILES } from './constants.js';
import { POWERUPS } from './powerups.js';
import {
  createBlobShadowTexture,
  createBrickTopTexture,
  createCapsuleTexture,
  createFloorTexture,
  createSkyTexture,
} from './textures.js';

function createBeveledRectGeometry(width, height, depth, radius = 0.11, bevel = 0.045) {
  const w = width - bevel * 2;
  const d = depth - bevel * 2;
  const hw = w * 0.5;
  const hd = d * 0.5;
  const r = Math.min(radius, hw * 0.45, hd * 0.45);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, height - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  extrude.rotateX(-Math.PI / 2);
  extrude.translate(0, bevel, 0);

  // Normalize top-down UVs so glossy highlight textures map cleanly across each brick face
  const pos = extrude.attributes.position;
  const uv = extrude.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uv.setXY(i, (x + width * 0.5) / width, (z + depth * 0.5) / depth);
  }
  uv.needsUpdate = true;
  extrude.computeVertexNormals();
  return extrude;
}

export class WiiRenderer3D {
  constructor(canvas, overlayCanvas) {
    this.canvas = canvas;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d');
    this.resProfile = RESOLUTION_PROFILES['360p'];
    this.filterMode = 'pixelated'; // 'pixelated' (razor integer) | 'smooth' (Wii bilinear)

    // WebGL renderer locked to exact internal SD buffer (pixelRatio = 1!)
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xdff4ff, 30, 68);

    // Classic Wii 3/4 tilted diorama camera — crisp readability across full 16:9 court
    this.camera = new THREE.PerspectiveCamera(41, 16 / 9, 0.5, 95);
    this.baseCamPos = new THREE.Vector3(0, 12.6, 12.8);
    this.baseCamLook = new THREE.Vector3(0, -0.25, -0.35);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseCamLook);

    this.shadowTex = createBlobShadowTexture();
    this.brickTexNormal = createBrickTopTexture('normal');
    this.brickTexSilver = createBrickTopTexture('silver');
    this.brickTexCracked = createBrickTopTexture('cracked');
    this.brickTexGold = createBrickTopTexture('gold');
    this.brickTexBomb = createBrickTopTexture('bomb');

    // Shared geometries
    this.brickGeo = createBeveledRectGeometry(GRID.brickW, GRID.brickH, GRID.brickD, 0.09, 0.045);
    this.ballGeo = new THREE.SphereGeometry(BALL.radius, 18, 14);
    this.shardGeo = new THREE.BoxGeometry(0.18, 0.14, 0.18);
    this.shadowGeo = new THREE.PlaneGeometry(1, 1);
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.ringGeo = new THREE.RingGeometry(0.28, 0.48, 22);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.laserGeo = new THREE.CapsuleGeometry(LASER.radius, LASER.length * 0.65, 4, 8);
    this.laserGeo.rotateX(Math.PI / 2);
    this.capsuleGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.72, 16);
    this.capsuleGeo.rotateZ(Math.PI / 2);

    this.capsuleTextures = {};
    Object.values(POWERUPS).forEach((p) => {
      this.capsuleTextures[p.id] = createCapsuleTexture(p.color, p.accent, p.code);
    });

    // Dynamic maps
    this.brickMeshes = new Map();
    this.ballMeshes = new Map();
    this.capsuleMeshes = new Map();
    this.laserMeshes = new Map();
    this.particles = [];
    this.rings = [];
    this.popups = [];
    this.clouds = [];
    this.floaters = [];

    this._setupLights();
    this._setupEnvironment();
    this._setupPaddle();
    this.setResolution('360p');
    this.setFilterMode('pixelated');
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xffffff, 0x99c8f0, 1.12);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff9ea, 1.38);
    sun.position.set(8, 18, 10);
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x88d4ff, 0.68);
    rim.position.set(-10, 9, -12);
    this.scene.add(rim);

    const frontBounce = new THREE.DirectionalLight(0xeef8ff, 0.35);
    frontBounce.position.set(0, 4, 14);
    this.scene.add(frontBounce);
  }

  _setupEnvironment() {
    // Large smooth sky dome
    this.skyMat = new THREE.MeshBasicMaterial({
      map: createSkyTexture(),
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(56, 20, 16), this.skyMat);
    this.scene.add(skyDome);

    // Floating white ceramic court slab with rounded under-trim (iconic Wii Sports platform!)
    const slabGeo = createBeveledRectGeometry(
      ARENA.width + ARENA.wallThickness * 2 + 0.65,
      0.92,
      ARENA.depth + ARENA.wallThickness + 0.9,
      0.42,
      0.12
    );
    const slabMat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      specular: 0xdff2ff,
      shininess: 95,
    });
    const slab = new THREE.Mesh(slabGeo, slabMat);
    slab.position.set(0, -0.94, 0.25);
    this.scene.add(slab);

    // Subtle colored under-stripe framing the court slab
    const stripeGeo = new THREE.BoxGeometry(ARENA.width + 1.5, 0.14, ARENA.depth + 1.15);
    this.trimAccentMat = new THREE.MeshPhongMaterial({
      color: 0x2db2ff,
      emissive: 0x0b4c7a,
      specular: 0xffffff,
      shininess: 120,
    });
    const stripe = new THREE.Mesh(stripeGeo, this.trimAccentMat);
    stripe.position.set(0, -0.62, 0.25);
    this.scene.add(stripe);

    // Glossy inner tiled court floor
    this.floorMat = new THREE.MeshPhongMaterial({
      map: createFloorTexture(),
      specular: 0xffffff,
      shininess: 55,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.width + 0.05, ARENA.depth + 0.2), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 0.05);
    this.scene.add(floor);

    // Glossy silver & translucent glass arena guardrails
    const wallMat = new THREE.MeshPhongMaterial({
      color: 0xeef5fc,
      specular: 0xffffff,
      shininess: 130,
    });
    const glassMat = new THREE.MeshPhongMaterial({
      color: 0x8ad8ff,
      transparent: true,
      opacity: 0.48,
      specular: 0xffffff,
      shininess: 150,
    });

    const sideWallGeo = createBeveledRectGeometry(ARENA.wallThickness, 0.62, ARENA.depth + 0.65, 0.14, 0.05);
    const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
    leftWall.position.set(-ARENA.halfW - ARENA.wallThickness * 0.5, 0, 0.05);
    this.scene.add(leftWall);

    const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
    rightWall.position.set(ARENA.halfW + ARENA.wallThickness * 0.5, 0, 0.05);
    this.scene.add(rightWall);

    const topWallGeo = createBeveledRectGeometry(ARENA.width + ARENA.wallThickness * 2, 0.72, ARENA.wallThickness, 0.14, 0.05);
    const topWall = new THREE.Mesh(topWallGeo, wallMat);
    topWall.position.set(0, 0, ARENA.topZ - ARENA.wallThickness * 0.5);
    this.scene.add(topWall);

    // Bright cyan inner energy rails so ball bounces read clearly in SD!
    const railSideGeo = new THREE.BoxGeometry(0.08, 0.12, ARENA.depth);
    const leftRail = new THREE.Mesh(railSideGeo, this.trimAccentMat);
    leftRail.position.set(-ARENA.halfW + 0.02, 0.48, 0);
    this.scene.add(leftRail);
    const rightRail = new THREE.Mesh(railSideGeo, this.trimAccentMat);
    rightRail.position.set(ARENA.halfW - 0.02, 0.48, 0);
    this.scene.add(rightRail);

    const railTopGeo = new THREE.BoxGeometry(ARENA.width, 0.12, 0.08);
    const topRail = new THREE.Mesh(railTopGeo, glassMat);
    topRail.position.set(0, 0.58, ARENA.topZ + 0.02);
    this.scene.add(topRail);

    // Playful subtle danger guide line at paddle row
    const guideMat = new THREE.MeshBasicMaterial({
      color: 0x4fb8ff,
      transparent: true,
      opacity: 0.25,
    });
    const guide = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.width - 0.2, 0.08), guideMat);
    guide.rotation.x = -Math.PI / 2;
    guide.position.set(0, 0.015, ARENA.paddleZ);
    this.scene.add(guide);

    // Fluffy Wii-era puffy clouds drifting around the floating court
    const cloudMat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      emissive: 0xdff2ff,
      emissiveIntensity: 0.25,
      specular: 0xffffff,
      shininess: 20,
    });
    const puffGeo = new THREE.SphereGeometry(1, 10, 8);
    const cloudSpecs = [
      { x: -14, y: -3.2, z: -12, s: 1.5, spd: 0.22 },
      { x: 15, y: -2.0, z: -14, s: 1.8, spd: 0.18 },
      { x: -18, y: 1.2, z: -20, s: 2.2, spd: 0.14 },
      { x: 6, y: -4.2, z: -18, s: 1.6, spd: 0.25 },
      { x: 20, y: 2.0, z: -22, s: 2.0, spd: 0.12 },
      { x: -4, y: -3.8, z: -25, s: 2.5, spd: 0.1 },
    ];
    cloudSpecs.forEach((sp) => {
      const grp = new THREE.Group();
      const main = new THREE.Mesh(puffGeo, cloudMat);
      main.scale.set(1.5, 0.65, 1.0);
      grp.add(main);
      const p1 = new THREE.Mesh(puffGeo, cloudMat);
      p1.position.set(-0.9, -0.1, 0.15);
      p1.scale.set(0.9, 0.55, 0.8);
      grp.add(p1);
      const p2 = new THREE.Mesh(puffGeo, cloudMat);
      p2.position.set(0.95, -0.08, -0.1);
      p2.scale.set(0.95, 0.58, 0.82);
      grp.add(p2);
      grp.position.set(sp.x, sp.y, sp.z);
      grp.scale.setScalar(sp.s);
      this.scene.add(grp);
      this.clouds.push({ mesh: grp, baseX: sp.x, baseY: sp.y, spd: sp.spd, phase: Math.random() * Math.PI * 2 });
    });

    // Distant stylized floating Wii rings / beacons flanking the arena
    const floaterGeo = new THREE.TorusGeometry(1.6, 0.26, 10, 24);
    const floaterMat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      specular: 0xffffff,
      shininess: 100,
    });
    [
      { x: -12.6, y: -1.4, z: -6.5, s: 1.0, ry: 0.45 },
      { x: 12.8, y: -0.9, z: -7.2, s: 1.15, ry: -0.45 },
      { x: 0, y: 2.8, z: -17.5, s: 1.7, ry: 0 },
    ].forEach((f, idx) => {
      const m = new THREE.Mesh(floaterGeo, floaterMat);
      m.position.set(f.x, f.y, f.z);
      m.scale.setScalar(f.s);
      m.rotation.y = f.ry;
      this.scene.add(m);
      this.floaters.push({ mesh: m, baseY: f.y, phase: idx * 2.1 });
    });
  }

  _setupPaddle() {
    this.paddleGroup = new THREE.Group();
    this.paddleGroup.position.set(0, 0.08, ARENA.paddleZ);

    // Core glossy white ceramic bar (scaled dynamically along X when WIDE/SLIM!)
    const coreGeo = new THREE.BoxGeometry(1, PADDLE.height, PADDLE.depth);
    this.paddleCoreMat = new THREE.MeshPhongMaterial({
      color: 0xf7fbff,
      emissive: 0x0b3354,
      emissiveIntensity: 0.16,
      specular: 0xffffff,
      shininess: 150,
    });
    this.paddleCore = new THREE.Mesh(coreGeo, this.paddleCoreMat);
    this.paddleCore.position.y = PADDLE.height * 0.5;
    this.paddleGroup.add(this.paddleCore);

    // Glowing Wii visor strip across top face
    const visorGeo = new THREE.BoxGeometry(0.92, 0.07, PADDLE.depth * 0.52);
    this.paddleVisorMat = new THREE.MeshPhongMaterial({
      color: 0x2db2ff,
      emissive: 0x1680d4,
      emissiveIntensity: 0.72,
      specular: 0xffffff,
      shininess: 160,
    });
    this.paddleVisor = new THREE.Mesh(visorGeo, this.paddleVisorMat);
    this.paddleVisor.position.y = PADDLE.height + 0.015;
    this.paddleGroup.add(this.paddleVisor);

    // Metallic rounded endcaps (positioned cleanly at ±width/2 without stretching!)
    const capGeo = new THREE.SphereGeometry(PADDLE.depth * 0.54, 12, 10);
    this.paddleCapMat = new THREE.MeshPhongMaterial({
      color: 0xb9d0e6,
      specular: 0xffffff,
      shininess: 160,
    });
    this.paddleLeftCap = new THREE.Mesh(capGeo, this.paddleCapMat);
    this.paddleLeftCap.position.set(-1, PADDLE.height * 0.5, 0);
    this.paddleLeftCap.scale.set(0.75, 0.78, 1.0);
    this.paddleGroup.add(this.paddleLeftCap);

    this.paddleRightCap = new THREE.Mesh(capGeo, this.paddleCapMat);
    this.paddleRightCap.position.set(1, PADDLE.height * 0.5, 0);
    this.paddleRightCap.scale.set(0.75, 0.78, 1.0);
    this.paddleGroup.add(this.paddleRightCap);

    // Twin laser cannons (slide out when LASER power-up is active!)
    const gunGeo = new THREE.CylinderGeometry(0.06, 0.09, 0.5, 8);
    gunGeo.rotateX(Math.PI / 2);
    const gunMat = new THREE.MeshPhongMaterial({
      color: 0x4e7bff,
      emissive: 0x1c3da8,
      specular: 0xffffff,
      shininess: 140,
    });
    this.leftGun = new THREE.Mesh(gunGeo, gunMat);
    this.rightGun = new THREE.Mesh(gunGeo, gunMat);
    this.leftGun.position.set(-0.7, PADDLE.height * 0.75, -0.26);
    this.rightGun.position.set(0.7, PADDLE.height * 0.75, -0.26);
    this.leftGun.visible = false;
    this.rightGun.visible = false;
    this.paddleGroup.add(this.leftGun, this.rightGun);

    // Soft contact shadow blob underneath paddle
    const shMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.75,
    });
    this.paddleShadow = new THREE.Mesh(this.shadowGeo, shMat);
    this.paddleShadow.position.set(0, 0.02, 0.08);
    this.paddleGroup.add(this.paddleShadow);

    this.scene.add(this.paddleGroup);
  }

  setResolution(profileId) {
    const p = RESOLUTION_PROFILES[profileId] || RESOLUTION_PROFILES['360p'];
    this.resProfile = p;
    this.renderer.setSize(p.width, p.height, false);
    this.camera.aspect = p.width / p.height;
    this.camera.updateProjectionMatrix();

    // Keep crisp top overlay matched exactly to the internal SD resolution
    this.overlayCanvas.width = p.width;
    this.overlayCanvas.height = p.height;
  }

  setFilterMode(mode) {
    this.filterMode = mode === 'smooth' ? 'smooth' : 'pixelated';
    const cssVal = this.filterMode === 'pixelated' ? 'pixelated' : 'auto';
    this.canvas.style.imageRendering = cssVal;
    this.overlayCanvas.style.imageRendering = cssVal;
  }

  applyStageTheme(stage) {
    if (!stage || !stage.theme) return;
    const t = stage.theme;
    this.skyMat.map?.dispose();
    this.skyMat.map = createSkyTexture(t.skyTop, t.skyMid, t.skyBottom);
    this.skyMat.needsUpdate = true;

    this.floorMat.map?.dispose();
    this.floorMat.map = createFloorTexture(t.floorTint, t.floorGrid);
    this.floorMat.needsUpdate = true;

    this.scene.fog.color.setHex(t.fogColor);
    this.trimAccentMat.color.setHex(t.accentHex);
    this.trimAccentMat.emissive.setHex(t.accentHex).multiplyScalar(0.32);
  }

  syncBricks(engine) {
    // Clear existing
    this.brickMeshes.forEach((m) => {
      this.scene.remove(m);
      m.material.dispose();
    });
    this.brickMeshes.clear();

    for (const b of engine.bricks) {
      const spec = BRICK_COLORS[b.type];
      let map = this.brickTexNormal;
      if (b.type === 'S') map = this.brickTexSilver;
      else if (b.type === 'X') map = this.brickTexGold;
      else if (b.type === 'T') map = this.brickTexBomb;

      const mat = new THREE.MeshPhongMaterial({
        color: spec.main,
        emissive: spec.emissive,
        map,
        specular: 0xffffff,
        shininess: b.metallic ? 170 : 125,
      });

      const mesh = new THREE.Mesh(this.brickGeo, mat);
      mesh.position.set(b.x, 0.02, b.z);
      this.scene.add(mesh);
      this.brickMeshes.set(b.id, mesh);
    }
  }

  handleEvents(events, engine) {
    for (const ev of events) {
      if (ev.type === 'stageLoaded') {
        this.applyStageTheme(ev.stage);
        this.syncBricks(engine);
        this._clearDynamicMeshes();
        this.popups = [];
        this.popups.push({
          text: `STAGE ${ev.stageIndex + 1}`,
          sub: ev.stage.name,
          x: 0.5,
          y: 0.36,
          color: '#ffffff',
          life: 1.55,
          maxLife: 1.55,
          banner: true,
        });
      } else if (ev.type === 'brickBreak') {
        const mesh = this.brickMeshes.get(ev.brickId);
        if (mesh) {
          this.scene.remove(mesh);
          mesh.material.dispose();
          this.brickMeshes.delete(ev.brickId);
        }
        this._spawnShatter(ev.x, ev.z, ev.color, ev.fromExplosion ? 9 : 7);
        this._spawnRing(ev.x, ev.z, ev.color, 1.35);
        this._spawnWorldPopup(
          ev.combo >= 3 ? `+${ev.pts} ×${ev.combo}` : `+${ev.pts}`,
          ev.x,
          ev.z,
          ev.combo >= 4 ? '#ffe066' : '#ffffff'
        );
      } else if (ev.type === 'metalHit') {
        this._spawnRing(ev.x, ev.z, ev.indestructible ? '#ffe48a' : '#d5e6f8', 0.9);
        if (!ev.indestructible && ev.hp === 1) {
          const mesh = this.brickMeshes.get(ev.brickId);
          if (mesh) {
            mesh.material.map = this.brickTexCracked;
            mesh.material.color.setHex(0x9cb1c9);
            mesh.material.needsUpdate = true;
          }
        }
      } else if (ev.type === 'explosion') {
        this._spawnRing(ev.x, ev.z, '#ff922b', 3.4);
        this._spawnShatter(ev.x, ev.z, 0xffd43b, 14);
        this._spawnWorldPopup('BOOM!', ev.x, ev.z - 0.3, '#ffe066');
      } else if (ev.type === 'paddleHit') {
        this._spawnRing(ev.x, ev.z, ev.caught ? '#ffb020' : '#70d6ff', 0.85);
      } else if (ev.type === 'pickup') {
        this._spawnRing(ev.x, ev.z, ev.color, 1.9);
        this._spawnWorldPopup(ev.name, ev.x, ev.z - 0.4, ev.color);
      } else if (ev.type === 'stageClear') {
        this.popups.push({
          text: 'STAGE CLEAR!',
          sub: `+${ev.bonus} BONUS`,
          x: 0.5,
          y: 0.42,
          color: '#ffe066',
          life: 2.0,
          maxLife: 2.0,
          banner: true,
        });
      }
    }
  }

  _clearDynamicMeshes() {
    this.ballMeshes.forEach((o) => this.scene.remove(o.group));
    this.ballMeshes.clear();
    this.capsuleMeshes.forEach((o) => this.scene.remove(o));
    this.capsuleMeshes.clear();
    this.laserMeshes.forEach((o) => this.scene.remove(o));
    this.laserMeshes.clear();
    this.particles.forEach((p) => this.scene.remove(p.mesh));
    this.particles = [];
    this.rings.forEach((r) => this.scene.remove(r.mesh));
    this.rings = [];
  }

  _spawnShatter(x, z, colorHex, count = 7) {
    const mat = new THREE.MeshPhongMaterial({
      color: colorHex,
      specular: 0xffffff,
      shininess: 120,
    });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.shardGeo, mat);
      m.position.set(x + (Math.random() - 0.5) * 0.7, 0.25 + Math.random() * 0.25, z + (Math.random() - 0.5) * 0.3);
      const scale = 0.6 + Math.random() * 0.85;
      m.scale.setScalar(scale);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 7.5,
        vy: 3.4 + Math.random() * 4.5,
        vz: (Math.random() - 0.5) * 6.5,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        life: 0.45 + Math.random() * 0.32,
        maxLife: 0.77,
        sharedMat: i === 0 ? mat : null,
      });
    }
  }

  _spawnRing(x, z, color, targetScale = 1.6) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(this.ringGeo, mat);
    m.position.set(x, 0.14, z);
    m.scale.setScalar(0.35);
    this.scene.add(m);
    this.rings.push({
      mesh: m,
      life: 0.28,
      maxLife: 0.28,
      targetScale,
    });
  }

  _spawnWorldPopup(text, wx, wz, color) {
    const v = new THREE.Vector3(wx, 0.75, wz).project(this.camera);
    const sx = (v.x + 1) * 0.5;
    const sy = (-v.y + 1) * 0.5;
    this.popups.push({
      text,
      sub: null,
      x: Math.max(0.12, Math.min(0.88, sx)),
      y: Math.max(0.12, Math.min(0.85, sy)),
      color,
      life: 0.78,
      maxLife: 0.78,
      banner: false,
    });
  }

  render(engine, dt) {
    const t = engine.elapsed;

    // Gentle Wii diorama camera sway tracking paddle position + hit shake
    const swayX = engine.paddle.x * 0.11;
    const shakeX = (Math.random() - 0.5) * engine.shake * 0.48;
    const shakeY = (Math.random() - 0.5) * engine.shake * 0.34;
    this.camera.position.set(
      this.baseCamPos.x + swayX + shakeX,
      this.baseCamPos.y + shakeY,
      this.baseCamPos.z
    );
    this.camera.lookAt(swayX * 0.38, this.baseCamLook.y, this.baseCamLook.z);

    // Animate drifting Wii clouds & floating rings
    for (const c of this.clouds) {
      c.mesh.position.x = c.baseX + Math.sin(t * c.spd + c.phase) * 2.6;
      c.mesh.position.y = c.baseY + Math.cos(t * c.spd * 1.4 + c.phase) * 0.4;
    }
    for (const f of this.floaters) {
      f.mesh.position.y = f.baseY + Math.sin(t * 0.8 + f.phase) * 0.45;
      f.mesh.rotation.z = t * 0.18 + f.phase;
    }

    // Update paddle geometry & power-up colors
    this.paddleGroup.position.x = engine.paddle.x;
    const bodySpan = Math.max(0.6, engine.paddle.width - PADDLE.depth * 0.65);
    this.paddleCore.scale.x = bodySpan;
    this.paddleVisor.scale.x = bodySpan;
    this.paddleLeftCap.position.x = -bodySpan * 0.5;
    this.paddleRightCap.position.x = bodySpan * 0.5;
    this.paddleShadow.scale.set(engine.paddle.width + 0.35, 1, PADDLE.depth + 0.42);

    let visorHex = 0x2db2ff;
    if (engine.effects.LASER > 0) visorHex = 0x4e7bff;
    else if (engine.effects.CATCH > 0) visorHex = 0xffb020;
    else if (engine.effects.FIRE > 0) visorHex = 0xff6338;
    else if (engine.effects.SLIM > 0) visorHex = 0xff4f6a;
    else if (engine.effects.WIDE > 0) visorHex = 0x1fd4ff;

    this.paddleVisorMat.color.setHex(visorHex);
    this.paddleVisorMat.emissive.setHex(visorHex).multiplyScalar(0.55 + engine.paddle.flash * 0.6);

    const laserOn = engine.effects.LASER > 0;
    this.leftGun.visible = laserOn;
    this.rightGun.visible = laserOn;
    if (laserOn) {
      this.leftGun.position.x = -engine.paddle.width * 0.38;
      this.rightGun.position.x = engine.paddle.width * 0.38;
    }

    // Flash bricks on hit
    for (const b of engine.bricks) {
      if (!b.alive) continue;
      const mesh = this.brickMeshes.get(b.id);
      if (!mesh) continue;
      const spec = BRICK_COLORS[b.type];
      if (b.hitFlash > 0) {
        mesh.position.y = 0.02 + Math.sin(b.hitFlash * Math.PI) * 0.09;
        mesh.material.emissive.setHex(0xffffff).multiplyScalar(b.hitFlash * 0.55);
      } else {
        mesh.position.y = 0.02;
        mesh.material.emissive.setHex(spec.emissive);
      }
    }

    // Sync balls + trails + shadows
    const seenBalls = new Set();
    const fireOn = engine.effects.FIRE > 0;
    for (const ball of engine.balls) {
      seenBalls.add(ball.id);
      let entry = this.ballMeshes.get(ball.id);
      if (!entry) {
        const grp = new THREE.Group();
        const mat = new THREE.MeshPhongMaterial({
          color: 0xffffff,
          emissive: 0x0b58a8,
          emissiveIntensity: 0.36,
          specular: 0xffffff,
          shininess: 220,
        });
        const sphere = new THREE.Mesh(this.ballGeo, mat);
        sphere.position.y = BALL.radius + 0.05;
        grp.add(sphere);

        const outlineGeo = new THREE.SphereGeometry(BALL.radius * 1.18, 16, 12);
        const outlineMat = new THREE.MeshBasicMaterial({
          color: 0x0c4f8f,
          side: THREE.BackSide,
        });
        const outline = new THREE.Mesh(outlineGeo, outlineMat);
        outline.position.y = BALL.radius + 0.05;
        grp.add(outline);

        const sh = new THREE.Mesh(
          this.shadowGeo,
          new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.88 })
        );
        sh.scale.set(BALL.radius * 3.3, 1, BALL.radius * 3.3);
        sh.position.y = 0.025;
        grp.add(sh);

        // Simple 4-node glossy trail spheres (ultra-fast on Adreno 722!)
        const trailMeshes = [];
        for (let i = 0; i < 4; i++) {
          const tm = new THREE.Mesh(
            this.ballGeo,
            new THREE.MeshBasicMaterial({
              color: 0x70d6ff,
              transparent: true,
              opacity: (0.45 - i * 0.1),
              depthWrite: false,
            })
          );
          tm.scale.setScalar(0.84 - i * 0.16);
          tm.visible = false;
          this.scene.add(tm);
          trailMeshes.push(tm);
        }

        this.scene.add(grp);
        entry = { group: grp, sphereMat: mat, outlineMat, trailMeshes };
        this.ballMeshes.set(ball.id, entry);
      }

      entry.group.position.set(ball.x, 0, ball.z);
      if (fireOn) {
        entry.sphereMat.color.setHex(0xffdf6b);
        entry.sphereMat.emissive.setHex(0xff4d14);
        entry.sphereMat.emissiveIntensity = 0.92;
        entry.outlineMat.color.setHex(0x8f1d00);
      } else {
        entry.sphereMat.color.setHex(0xffffff);
        entry.sphereMat.emissive.setHex(0x1f8fe8);
        entry.sphereMat.emissiveIntensity = 0.24;
        entry.outlineMat.color.setHex(0x1162ad);
      }

      entry.trailMeshes.forEach((tm, idx) => {
        const pt = ball.trail[idx * 2];
        if (pt && !ball.docked) {
          tm.visible = true;
          tm.position.set(pt.x, BALL.radius + 0.05, pt.z);
          tm.material.color.setHex(fireOn ? 0xff7b2e : 0x5cc8ff);
        } else {
          tm.visible = false;
        }
      });
    }
    this.ballMeshes.forEach((entry, id) => {
      if (!seenBalls.has(id)) {
        this.scene.remove(entry.group);
        entry.trailMeshes.forEach((tm) => {
          this.scene.remove(tm);
          tm.material.dispose();
        });
        entry.sphereMat.dispose();
        entry.outlineMat?.dispose();
        this.ballMeshes.delete(id);
      }
    });

    // Sync power-up capsules
    const seenCaps = new Set();
    for (const cap of engine.capsules) {
      seenCaps.add(cap.id);
      let grp = this.capsuleMeshes.get(cap.id);
      if (!grp) {
        grp = new THREE.Group();
        const mat = new THREE.MeshPhongMaterial({
          map: this.capsuleTextures[cap.type],
          specular: 0xffffff,
          shininess: 180,
          emissive: POWERUPS[cap.type].hex,
          emissiveIntensity: 0.22,
        });
        const body = new THREE.Mesh(this.capsuleGeo, mat);
        body.position.y = 0.44;
        grp.add(body);

        const endGeo = new THREE.SphereGeometry(0.24, 12, 10);
        const endMat = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0xffffff, shininess: 190 });
        const e1 = new THREE.Mesh(endGeo, endMat);
        e1.position.set(-0.36, 0.44, 0);
        const e2 = new THREE.Mesh(endGeo, endMat);
        e2.position.set(0.36, 0.44, 0);
        grp.add(e1, e2);

        const sh = new THREE.Mesh(
          this.shadowGeo,
          new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.65 })
        );
        sh.scale.set(1.15, 1, 0.7);
        sh.position.y = 0.02;
        grp.add(sh);

        grp.userData.body = body;
        this.scene.add(grp);
        this.capsuleMeshes.set(cap.id, grp);
      }
      grp.position.set(cap.x, Math.sin(cap.rot * 1.4) * 0.08, cap.z);
      grp.userData.body.rotation.x = cap.rot;
      grp.rotation.y = Math.sin(cap.rot * 0.5) * 0.25;
    }
    this.capsuleMeshes.forEach((grp, id) => {
      if (!seenCaps.has(id)) {
        this.scene.remove(grp);
        this.capsuleMeshes.delete(id);
      }
    });

    // Sync lasers
    const seenLasers = new Set();
    for (const l of engine.lasers) {
      seenLasers.add(l.id);
      let m = this.laserMeshes.get(l.id);
      if (!m) {
        m = new THREE.Mesh(
          this.laserGeo,
          new THREE.MeshBasicMaterial({ color: 0x4ef0ff })
        );
        this.scene.add(m);
        this.laserMeshes.set(l.id, m);
      }
      m.position.set(l.x, 0.34, l.z);
    }
    this.laserMeshes.forEach((m, id) => {
      if (!seenLasers.has(id)) {
        this.scene.remove(m);
        m.material.dispose();
        this.laserMeshes.delete(id);
      }
    });

    // Update shatter shards
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        if (p.sharedMat) p.sharedMat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 14.5 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.08) {
        p.mesh.position.y = 0.08;
        p.vy = -p.vy * 0.42;
      }
      p.mesh.rotation.x += p.rx * dt;
      p.mesh.rotation.y += p.ry * dt;
      const s = Math.max(0.01, p.life / p.maxLife);
      p.mesh.scale.setScalar(s * 0.9);
    }

    // Update rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      r.mesh.scale.setScalar(0.35 + p * r.targetScale);
      r.mesh.material.opacity = (1 - p) * 0.8;
    }

    this.renderer.render(this.scene, this.camera);
    this._renderOverlay(engine, dt);
  }

  _renderOverlay(engine, dt) {
    const ctx = this.overlayCtx;
    const w = this.overlayCanvas.width;
    const h = this.overlayCanvas.height;
    const scale = w / 640; // scale cleanly between 360p (1x) and 540p (1.5x)
    ctx.clearRect(0, 0, w, h);

    // Subtle crisp top corner stage chip + score chip during play (keeps 3D view pure!)
    if (engine.mode === 'playing' || engine.mode === 'paused' || engine.mode === 'stageClear') {
      ctx.save();
      ctx.scale(scale, scale);

      // Left stage pill
      this._drawGlassPill(ctx, 12, 10, 148, 26);
      ctx.fillStyle = '#0e4a7d';
      ctx.font = '800 11px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(`STG ${engine.stageIndex + 1} · ${engine.currentStage.name}`, 21, 23);

      // Right score pill
      this._drawGlassPill(ctx, 496, 10, 132, 26);
      ctx.fillStyle = '#0e4a7d';
      ctx.font = '800 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${engine.score.toLocaleString()} PTS`, 618, 23);

      // Docked launch prompt floating gently right above paddle area
      if (engine.mode === 'playing' && engine.hasDockedBall) {
        const pulse = 0.72 + Math.sin(engine.elapsed * 5.2) * 0.25;
        ctx.globalAlpha = pulse;
        ctx.font = '800 12px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(13, 66, 117, 0.75)';
        ctx.lineWidth = 3.5;
        ctx.strokeText('TAP LAUNCH  /  PRESS A', 320, 342);
        ctx.fillText('TAP LAUNCH  /  PRESS A', 320, 342);
      }

      ctx.restore();
    }

    // Floating popups & stage banners
    ctx.save();
    ctx.scale(scale, scale);
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      const p = 1 - pop.life / pop.maxLife;
      const alpha = p < 0.15 ? p / 0.15 : Math.max(0, 1 - (p - 0.55) / 0.45);
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const px = pop.x * 640;
      const py = pop.y * 360 - (pop.banner ? 0 : p * 26);

      if (pop.banner) {
        this._drawGlassPill(ctx, 180, py - 28, 280, pop.sub ? 58 : 42, 'rgba(255,255,255,0.88)');
        ctx.fillStyle = '#0d5ca6';
        ctx.font = '900 22px system-ui, -apple-system, sans-serif';
        ctx.fillText(pop.text, px, pop.sub ? py - 7 : py);
        if (pop.sub) {
          ctx.fillStyle = '#2d8bd6';
          ctx.font = '800 12px system-ui, -apple-system, sans-serif';
          ctx.fillText(pop.sub, px, py + 15);
        }
      } else {
        ctx.font = '900 13px system-ui, -apple-system, sans-serif';
        ctx.strokeStyle = 'rgba(10, 48, 86, 0.78)';
        ctx.lineWidth = 3.5;
        ctx.strokeText(pop.text, px, py);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, px, py);
      }
    }
    ctx.restore();

    // Full clean Wii-era Title / Pause / Game Over / Victory cards
    if (engine.mode === 'title') {
      ctx.save();
      ctx.scale(scale, scale);
      // Soft glossy translucent sky sheen
      ctx.fillStyle = 'rgba(235, 248, 255, 0.42)';
      ctx.fillRect(0, 0, 640, 360);

      // Clean floating ceramic title card
      this._drawGlassPill(ctx, 136, 94, 368, 152, 'rgba(255,255,255,0.92)');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1888e8';
      ctx.font = '900 40px system-ui, -apple-system, sans-serif';
      ctx.fillText('DUO BREAKER', 320, 146);

      ctx.fillStyle = '#4e7396';
      ctx.font = '700 12px system-ui, -apple-system, sans-serif';
      ctx.fillText('RETROID POCKET DUO  ·  3D ARCADE EDITION', 320, 178);

      const pulse = 0.78 + Math.sin(engine.elapsed * 4.5) * 0.22;
      ctx.globalAlpha = pulse;
      this._drawGlassPill(ctx, 214, 198, 212, 32, '#20a4ff');
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 12px system-ui, -apple-system, sans-serif';
      ctx.fillText('TOUCH START  OR  PRESS A', 320, 214);
      ctx.restore();
    } else if (engine.mode === 'paused' || engine.mode === 'gameOver' || engine.mode === 'victory') {
      ctx.save();
      ctx.scale(scale, scale);
      ctx.fillStyle = 'rgba(18, 52, 92, 0.36)';
      ctx.fillRect(0, 0, 640, 360);

      this._drawGlassPill(ctx, 172, 108, 296, 134, 'rgba(255,255,255,0.95)');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const heading =
        engine.mode === 'paused'
          ? 'PAUSED'
          : engine.mode === 'victory'
          ? 'ALL STAGES CLEAR!'
          : 'GAME OVER';
      ctx.fillStyle = engine.mode === 'gameOver' ? '#e84a5f' : '#127be0';
      ctx.font = '900 26px system-ui, -apple-system, sans-serif';
      ctx.fillText(heading, 320, 148);

      ctx.fillStyle = '#3d6385';
      ctx.font = '800 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(`SCORE  ${engine.score.toLocaleString()}   ·   BEST  ${engine.highScore.toLocaleString()}`, 320, 180);

      this._drawGlassPill(ctx, 218, 198, 204, 28, '#20a4ff');
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 11px system-ui, -apple-system, sans-serif';
      ctx.fillText(engine.mode === 'paused' ? 'TAP OR START TO RESUME' : 'TAP OR PRESS A TO PLAY', 320, 212);
      ctx.restore();
    }
  }

  _drawGlassPill(ctx, x, y, w, h, fill = 'rgba(255,255,255,0.84)') {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(18, h * 0.48));
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
