import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GRID_COLS, GRID_ROWS, ITEMS, STATION_DEFS } from './config.js';
import { analyzeAssemblySlots } from './game.js';
import {
  TILE_3D,
  createAssemblyHelper3D,
  createCarpentryHelper3D,
  createElf3D,
  createEnvironment3D,
  createItemMesh3D,
  createReindeer3D,
  createSewingHelper3D,
  createStationModel3D,
  gridToWorld,
} from './models3d.js';
import { drawItemIcon } from './sprites.js';

function lerpAngle(current, target, alpha) {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

function drawGlossyBubble2D(ctx, x, y, radius, borderColor = '#267a4e', outerGlow = null) {
  ctx.save();
  ctx.shadowColor = outerGlow || 'rgba(26, 14, 6, 0.36)';
  ctx.shadowBlur = outerGlow ? 14 : 9;
  ctx.shadowOffsetY = 3;

  const grad = ctx.createRadialGradient(x - radius * 0.28, y - radius * 0.34, radius * 0.1, x, y, radius);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.68, '#fffaf0');
  grad.addColorStop(1, '#f4dfb8');

  ctx.fillStyle = grad;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = Math.max(2.4, radius * 0.14);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Crisp outer golden rim + specular top highlight
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = Math.max(1.4, radius * 0.08);
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.78, -Math.PI * 0.82, -Math.PI * 0.18);
  ctx.stroke();
  ctx.restore();
}

function drawSpeechPill2D(ctx, cx, cy, w, h, opts = {}) {
  const {
    bgTop = '#fffcf5',
    bgBot = '#f4dfb8',
    border = '#824c22',
    outerRing = '#f7c948',
    tail = false,
    radius = 12,
  } = opts;

  ctx.save();
  ctx.shadowColor = 'rgba(20, 12, 6, 0.38)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;

  const x = cx - w / 2;
  const y = cy - h / 2;
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, bgTop);
  grad.addColorStop(1, bgBot);

  ctx.fillStyle = grad;
  ctx.strokeStyle = border;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.stroke();

  if (tail) {
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.moveTo(cx - 5, y + h - 1);
    ctx.lineTo(cx, y + h + 5.5);
    ctx.lineTo(cx + 5, y + h - 1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 5, y + h);
    ctx.lineTo(cx, y + h + 5.5);
    ctx.lineTo(cx + 5, y + h);
    ctx.stroke();
  }

  if (outerRing) {
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = outerRing;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, w - 4, h - 4, Math.max(4, radius - 2));
    ctx.stroke();
  }
  ctx.restore();
}

export class WorkshopRenderer3D {
  constructor(canvas, overlayCanvas) {
    this.canvas = canvas;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d');
    this.width = 960;
    this.height = 640;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.84;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9fd0ea);
    this.scene.fog = new THREE.Fog(0xdbeefa, 34, 66);

    this.camera = new THREE.PerspectiveCamera(36, this.width / this.height, 0.5, 110);
    this.cameraBaseOffset = new THREE.Vector3(0, 11.91, 17.63);
    this.cameraLookTarget = new THREE.Vector3(0, 0.7, 0.35);
    this.cameraRestPos = this.cameraLookTarget.clone().add(this.cameraBaseOffset);
    this.zoomFactor = 1.0;
    this.targetZoomFactor = 1.0;
    this.camera.position.copy(this.cameraRestPos);
    this.camera.lookAt(this.cameraLookTarget);

    this.trauma = 0;
    this.stationBounces = new Map();
    this.elfBounce = 0;
    this.burstParticles = [];
    this.burstGeo = new THREE.OctahedronGeometry(0.11, 0);

    this._setupLighting();

    const textureLoader = new THREE.TextureLoader();
    this.environment = createEnvironment3D(textureLoader);
    this.scene.add(this.environment);

    this.stationGroups = new Map();
    this.hitboxes = [];
    this.assemblyItemCache = new Map();
    this.readyItemCache = new Map();

    for (const def of STATION_DEFS) {
      const stGroup = createStationModel3D(def);
      const pos = gridToWorld(def.gx + 0.5, def.gy + 0.5);
      stGroup.position.set(pos.x, 0, pos.z);
      this.scene.add(stGroup);
      this.stationGroups.set(def.id, stGroup);
      if (stGroup.userData.hitbox) {
        this.hitboxes.push(stGroup.userData.hitbox);
      }

      // Ready 3D float anchor + dedicated click collider sphere
      const readyAnchor = new THREE.Group();
      readyAnchor.position.set(0, def.type === 'sleigh' ? 3.8 : 2.25, 0);
      stGroup.add(readyAnchor);
      stGroup.userData.readyAnchor = readyAnchor;

      if (def.type !== 'sleigh') {
        const readyCollider = new THREE.Mesh(
          new THREE.SphereGeometry(0.62, 10, 8),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        readyCollider.position.set(0, def.type === 'assembly' ? 1.95 : 2.25, 0);
        readyCollider.userData.readyStationId = def.id;
        stGroup.add(readyCollider);
        stGroup.userData.readyCollider = readyCollider;
      }
    }

    this.elfRig = createElf3D();
    this.scene.add(this.elfRig.group);
    this.lastElfPos = null;
    this.elfTargetRotY = 0;

    // Ambient NPC 1: Cute helper elf hammering at Assembly bench 1
    this.assemblyHelper = createAssemblyHelper3D();
    this.scene.add(this.assemblyHelper.group);

    // Ambient NPC 1B: Carpenter elf sawing at Carpentry bench 1
    this.carpentryHelper = createCarpentryHelper3D();
    this.scene.add(this.carpentryHelper.group);

    // Ambient NPC 1C: Seamstress elf stitching at Sewing station 1
    this.sewingHelper = createSewingHelper3D();
    this.scene.add(this.sewingHelper.group);

    // Ambient NPC 2: Rudolph reindeer galloping across the middle cobblestone avenue
    this.reindeer = createReindeer3D();
    this.reindeer.group.visible = false;
    this.scene.add(this.reindeer.group);
    this.reindeerState = {
      active: false,
      cooldown: 4.5,
      dir: 1,
      x: -16,
      z: gridToWorld(0, 4.55).z,
      gallopPhase: 0,
      puffTimer: 0,
    };

    this._setupSnowParticles();
    this._setupChimneySmoke();

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this.projVec = new THREE.Vector3();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.lastTime = null;
    this.graphicsQuality = 'high';
    this.maxPixelRatio = 2;
  }

  _setupLighting() {
    // Physically-based Image-Based Lighting (IBL) via RoomEnvironment so all PBR GLBs look warm & never dark
    this.envTex = null;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.envTex = envTex;
      this.scene.environment = envTex;
      if ('environmentIntensity' in this.scene) {
        this.scene.environmentIntensity = 0.25;
      }
      pmrem.dispose();
    } catch {
      // Fallback safely if headless/stubbed
    }

    const hemi = new THREE.HemisphereLight(0xd2e7f8, 0x6e5a49, 0.55);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const sun = new THREE.DirectionalLight(0xffebd0, 1.25);
    sun.position.set(11, 20, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 48;
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 15;
    sun.shadow.camera.bottom = -15;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);
    this.sunLight = sun;

    const fillLight = new THREE.DirectionalLight(0xbcdaf5, 0.22);
    fillLight.position.set(-10, 12, -8);
    this.scene.add(fillLight);
    this.fillLight = fillLight;

    this.warmLampLights = [];
    const cottageLight = new THREE.PointLight(0xffb703, 1.6, 11, 1.5);
    const cp = gridToWorld(3.5, 2.2);
    cottageLight.position.set(cp.x, 2.4, cp.z);
    this.scene.add(cottageLight);
    this.warmLampLights.push(cottageLight);

    for (const [gx, gy] of [
      [0.15, 3.85],
      [4.42, 3.85],
      [9.85, 3.85],
      [0.35, 5.35],
      [6.55, 5.35],
    ]) {
      const lp = gridToWorld(gx, gy);
      const pl = new THREE.PointLight(0xffd166, 1.1, 10, 1.5);
      pl.position.set(lp.x, 2.2, lp.z);
      this.scene.add(pl);
      this.warmLampLights.push(pl);
    }

    this._todProgress = 0.05;
    this._todColors = {
      skyDay: new THREE.Color(0x9fd0ea),
      skySunset: new THREE.Color(0xe6a17c),
      skyNight: new THREE.Color(0x18294a),
      fogDay: new THREE.Color(0xd6ebf7),
      fogSunset: new THREE.Color(0xe8ba98),
      fogNight: new THREE.Color(0x20365e),
      sunDay: new THREE.Color(0xffefd4),
      sunSunset: new THREE.Color(0xffa459),
      sunNight: new THREE.Color(0x8fb8ff),
      hemiSkyDay: new THREE.Color(0xd2e7f8),
      hemiSkySunset: new THREE.Color(0xffd1a9),
      hemiSkyNight: new THREE.Color(0x46689c),
      hemiGndDay: new THREE.Color(0x6e5a49),
      hemiGndSunset: new THREE.Color(0x5b4236),
      hemiGndNight: new THREE.Color(0x282334),
      tmp: new THREE.Color(),
    };
  }

  _updateTimeOfDay(game, dt) {
    if (!this.sunLight || !this.hemiLight || !this._todColors) return;
    let target = 0.05;
    if (
      game.status === 'playing' ||
      game.status === 'paused' ||
      game.status === 'recipes' ||
      game.status === 'letters'
    ) {
      target = 1 - Math.max(0, Math.min(1, game.timeLeft / Math.max(1, game.dayDuration)));
    } else if (game.status === 'day_lose') {
      target = 1.0;
    }

    this._todProgress += (target - this._todProgress) * Math.min(1, dt * 2.5);
    const p = this._todProgress;
    const c = this._todColors;
    const split = 0.56;

    if (p <= split) {
      const k = p / split;
      this.scene.background.copy(c.skyDay).lerp(c.skySunset, k);
      this.scene.fog.color.copy(c.fogDay).lerp(c.fogSunset, k);
      this.sunLight.color.copy(c.sunDay).lerp(c.sunSunset, k);
      const isLow = this.graphicsQuality === 'low';
      this.sunLight.intensity = 1.28 + (1.02 - 1.28) * k + (isLow ? 0.35 : 0);
      this.sunLight.position.set(11 + 4 * k, 20 - 8 * k, 12 - 2 * k);
      this.hemiLight.color.copy(c.hemiSkyDay).lerp(c.hemiSkySunset, k);
      this.hemiLight.groundColor.copy(c.hemiGndDay).lerp(c.hemiGndSunset, k);
      this.hemiLight.intensity = 0.56 + (0.46 - 0.56) * k + (isLow ? 0.72 : 0);
      if ('environmentIntensity' in this.scene) {
        this.scene.environmentIntensity = 0.25 + (0.19 - 0.25) * k;
      }
      const lampInt = 0.6 + (1.9 - 0.6) * k;
      for (const pl of this.warmLampLights) pl.intensity = lampInt;
    } else {
      const k = (p - split) / (1 - split);
      this.scene.background.copy(c.skySunset).lerp(c.skyNight, k);
      this.scene.fog.color.copy(c.fogSunset).lerp(c.fogNight, k);
      this.sunLight.color.copy(c.sunSunset).lerp(c.sunNight, k);
      const isLow = this.graphicsQuality === 'low';
      this.sunLight.intensity = 1.02 + (0.46 - 1.02) * k + (isLow ? 0.38 : 0);
      this.sunLight.position.set(15 - 24 * k, 12 + 4 * k, 10);
      this.hemiLight.color.copy(c.hemiSkySunset).lerp(c.hemiSkyNight, k);
      this.hemiLight.groundColor.copy(c.hemiGndSunset).lerp(c.hemiGndNight, k);
      this.hemiLight.intensity = 0.46 + (0.34 - 0.46) * k + (isLow ? 0.68 : 0);
      if ('environmentIntensity' in this.scene) {
        this.scene.environmentIntensity = 0.19 + (0.12 - 0.19) * k;
      }
      const lampInt = 1.9 + (3.5 - 1.9) * k;
      for (const pl of this.warmLampLights) pl.intensity = lampInt;
    }
  }

  _setupSnowParticles() {
    const count = 260;
    const positions = new Float32Array(count * 3);
    this.snowData = [];
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 32;
      const y = Math.random() * 16 + 0.5;
      const z = (Math.random() - 0.5) * 26;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      this.snowData.push({
        baseX: x,
        speed: 1.1 + Math.random() * 1.1,
        driftPhase: Math.random() * Math.PI * 2,
      });
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.19,
      transparent: true,
      opacity: 0.85,
    });
    this.snowPoints = new THREE.Points(geom, mat);
    this.scene.add(this.snowPoints);
  }

  _setupChimneySmoke() {
    this.smokePuffs = [];
    const puffGeo = new THREE.SphereGeometry(0.18, 10, 8);
    for (let i = 0; i < 6; i++) {
      const puffMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 1,
        transparent: true,
        opacity: 0.5,
      });
      const mesh = new THREE.Mesh(puffGeo, puffMat);
      this.scene.add(mesh);
      this.smokePuffs.push({ mesh, phase: i / 6 });
    }
  }

  applyGraphicsSettings({ quality = 'high' } = {}) {
    const q = quality === 'low' || quality === 'medium' ? quality : 'high';
    this.graphicsQuality = q;

    if (q === 'low') {
      this.maxPixelRatio = 0.85;
      this.renderer.shadowMap.enabled = false;
      this.renderer.toneMappingExposure = 1.04;
      if (this.sunLight) this.sunLight.castShadow = false;
      this.scene.environment = null;
      if (this.hemiLight) this.hemiLight.intensity = 1.25;
      if (this.fillLight) this.fillLight.intensity = 0.65;
      for (const pl of this.warmLampLights || []) pl.visible = false;
      if (this.snowPoints) this.snowPoints.visible = false;
    } else if (q === 'medium') {
      this.maxPixelRatio = 1.25;
      this.renderer.shadowMap.enabled = true;
      this.renderer.toneMappingExposure = 0.84;
      if (this.sunLight) {
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.set(1024, 1024);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      this.scene.environment = this.envTex;
      if (this.hemiLight) this.hemiLight.intensity = 0.55;
      if (this.fillLight) this.fillLight.intensity = 0.22;
      (this.warmLampLights || []).forEach((pl, i) => {
        pl.visible = i < 2;
      });
      if (this.snowPoints) {
        this.snowPoints.visible = true;
        this.snowPoints.geometry.setDrawRange(0, 110);
      }
    } else {
      this.maxPixelRatio = 2;
      this.renderer.shadowMap.enabled = true;
      this.renderer.toneMappingExposure = 0.84;
      if (this.sunLight) {
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.set(2048, 2048);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      this.scene.environment = this.envTex;
      if (this.hemiLight) this.hemiLight.intensity = 0.55;
      if (this.fillLight) this.fillLight.intensity = 0.22;
      for (const pl of this.warmLampLights || []) pl.visible = true;
      if (this.snowPoints) {
        this.snowPoints.visible = true;
        this.snowPoints.geometry.setDrawRange(0, 260);
      }
    }

    this.renderer.shadowMap.needsUpdate = true;
    this.resize();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio || 2);
    const uiDpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(320, Math.floor(rect.height));
    this.width = w;
    this.height = h;

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);

    this.overlayCanvas.width = Math.floor(w * uiDpr);
    this.overlayCanvas.height = Math.floor(h * uiDpr);
    this.overlayCtx.setTransform(uiDpr, 0, 0, uiDpr, 0, 0);

    const aspect = w / h;
    this.camera.aspect = aspect;
    const zoomAdjust = aspect < 1.58 ? 1.58 / aspect : 1;
    this.camera.position.set(0, 11.8 * zoomAdjust, 17.2 * zoomAdjust);
    this.camera.lookAt(0, 0.5, 0.5);
    this.camera.updateProjectionMatrix();
  }

  hitTest(sx, sy, game) {
    // 1. First check ready item bubbles (2D screen radius) & 3D ready colliders
    const readyColliders = [];
    for (const st of game.stations) {
      if (!st.unlocked || st.state !== 'ready') continue;
      const wp = gridToWorld(st.gx + 0.5, st.gy + 0.5);
      const bubbleScreen = this._projectToScreen(wp.x, 2.45, wp.z);
      if (Math.hypot(sx - bubbleScreen.x, sy - bubbleScreen.y) <= 26) {
        return { station: st, part: 'ready_item' };
      }
      const g = this.stationGroups.get(st.id);
      if (g?.userData?.readyCollider) {
        readyColliders.push(g.userData.readyCollider);
      }
    }

    this.pointerNDC.x = (sx / this.width) * 2 - 1;
    this.pointerNDC.y = -(sy / this.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    if (readyColliders.length > 0) {
      const readyHits = this.raycaster.intersectObjects(readyColliders, false);
      if (readyHits.length > 0) {
        const st = game.getStation(readyHits[0].object.userData.readyStationId);
        if (st) return { station: st, part: 'ready_item' };
      }
    }

    // 2. Otherwise check station base hitboxes
    const activeHitboxes = [];
    for (const st of game.stations) {
      if (!st.unlocked) continue;
      const g = this.stationGroups.get(st.id);
      if (g?.userData?.hitbox) activeHitboxes.push(g.userData.hitbox);
    }

    const hits = this.raycaster.intersectObjects(activeHitboxes, false);
    if (hits.length === 0) return null;
    const hitId = hits[0].object.userData.stationId;
    const st = game.getStation(hitId);
    return st ? { station: st, part: 'station' } : null;
  }

  hitTestGroundTile(sx, sy) {
    this.pointerNDC.x = (sx / this.width) * 2 - 1;
    this.pointerNDC.y = -(sy / this.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hitPt = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hitPt)) return null;
    const gx = Math.floor(hitPt.x / TILE_3D + GRID_COLS / 2);
    const gy = Math.floor(hitPt.z / TILE_3D + GRID_ROWS / 2);
    if (gx < 0 || gx >= GRID_COLS || gy < 0 || gy >= GRID_ROWS) return null;
    return { gx, gy };
  }

  _projectToScreen(worldX, worldY, worldZ) {
    this.projVec.set(worldX, worldY, worldZ);
    this.projVec.project(this.camera);
    return {
      x: (this.projVec.x * 0.5 + 0.5) * this.width,
      y: (-this.projVec.y * 0.5 + 0.5) * this.height,
    };
  }

  projectStationToScreen(station, worldY = 2.2) {
    const wp = gridToWorld(station.gx + 0.5, station.gy + 0.5);
    if (station.id === 'assembly_1') {
      return this._projectToScreen(wp.x + 0.1, 2.25, wp.z - 1.25);
    }
    return this._projectToScreen(wp.x, worldY, wp.z);
  }

  _syncElf(game, time, dt) {
    const elf = game.elf;
    const wPos = gridToWorld(elf.gx + 0.5, elf.gy + 0.5);
    const rig = this.elfRig;
    rig.group.position.set(wPos.x, 0, wPos.z);

    const isWalking = elf.path.length > 0;
    if (this.lastElfPos) {
      const dx = wPos.x - this.lastElfPos.x;
      const dz = wPos.z - this.lastElfPos.z;
      if (Math.hypot(dx, dz) > 0.004) {
        this.elfTargetRotY = Math.atan2(dx, dz);
      } else if (!isWalking) {
        if (elf.facing === 'n') this.elfTargetRotY = Math.PI;
        else if (elf.facing === 's') this.elfTargetRotY = 0;
        else if (elf.facing === 'e') this.elfTargetRotY = Math.PI / 2;
        else if (elf.facing === 'w') this.elfTargetRotY = -Math.PI / 2;
      }
    }
    this.lastElfPos = { x: wPos.x, z: wPos.z };
    rig.group.rotation.y = lerpAngle(rig.group.rotation.y, this.elfTargetRotY, Math.min(1, dt * 14));

    if (rig.mixer) {
      if (rig.idleAction && rig.walkAction) {
        const want = isWalking ? 'walk' : 'idle';
        if (rig.activeAnim !== want) {
          const prev = want === 'walk' ? rig.idleAction : rig.walkAction;
          const next = want === 'walk' ? rig.walkAction : rig.idleAction;
          next.reset().setEffectiveTimeScale(want === 'walk' ? 1.65 : 1.0).setEffectiveWeight(1).play();
          prev.crossFadeTo(next, 0.18, false);
          rig.activeAnim = want;
        }
      } else if (rig.walkAction) {
        rig.walkAction.paused = !isWalking;
      }
      rig.mixer.update(dt);
    }

    // Arms angled slightly forward to cradle the cestinha
    const baseArmX = -0.55;
    if (isWalking) {
      const swing = Math.sin(elf.walkPhase) * 0.72;
      if (!rig.usingGLB) {
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
        rig.leftArm.rotation.x = baseArmX - swing * 0.25;
        rig.rightArm.rotation.x = baseArmX + swing * 0.25;
        rig.hatPom.position.y = 0.77 + Math.cos(elf.walkPhase * 2) * 0.03;
        rig.bodyGroup.position.y = Math.abs(Math.sin(elf.walkPhase)) * 0.14;
      } else {
        rig.bodyGroup.position.y = rig.mixer ? Math.abs(Math.sin(elf.walkPhase)) * 0.04 : Math.abs(Math.sin(elf.walkPhase)) * 0.14;
      }
    } else {
      if (!rig.usingGLB) {
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
        rig.leftArm.rotation.x = baseArmX;
        rig.rightArm.rotation.x = baseArmX;
        rig.hatPom.position.y = 0.77;
        rig.bodyGroup.position.y = Math.sin(elf.bobPhase) * 0.03;
      } else {
        rig.bodyGroup.position.y = rig.mixer ? 0 : Math.sin(elf.bobPhase) * 0.03;
      }
    }

    // Sync live 3D held items sitting neatly inside the basket
    const key = elf.tray.join(',');
    if (rig.heldItemsKey !== key) {
      rig.heldItemsKey = key;
      while (rig.holdAnchor.children.length > 0) {
        rig.holdAnchor.remove(rig.holdAnchor.children[0]);
      }
      const count = elf.tray.length;
      elf.tray.forEach((itemId, idx) => {
        const m = createItemMesh3D(itemId);
        m.scale.setScalar(0.78);
        if (count === 1) {
          m.position.set(0, 0.04, 0);
        } else {
          const angle = (Math.PI * 2 * idx) / count;
          const rad = count === 2 ? 0.13 : 0.15;
          m.position.set(Math.cos(angle) * rad, 0.03 + (idx % 2) * 0.03, Math.sin(angle) * rad * 0.7);
        }
        rig.holdAnchor.add(m);
      });
    }
  }

  _syncStations(game, hoverInfo, time) {
    const hoveredStationId = hoverInfo?.stationId || null;
    const hoveredPart = hoverInfo?.part || null;

    for (const st of game.stations) {
      const stGroup = this.stationGroups.get(st.id);
      if (!stGroup) continue;
      stGroup.visible = st.unlocked;
      if (!st.unlocked) continue;

      const pos = gridToWorld(st.gx + 0.5, st.gy + 0.5);
      stGroup.position.set(pos.x, 0, pos.z);

      const isReadyHovered = st.id === hoveredStationId && hoveredPart === 'ready_item';

      // Ground highlight ring
      const ring = stGroup.userData.ringMesh;
      if (ring) {
        if (st.id === hoveredStationId) {
          ring.material.color.setHex(0xffd166);
          ring.material.opacity = 0.85;
        } else if (st.state === 'ready') {
          ring.material.color.setHex(0x80ed99);
          ring.material.opacity = 0.45 + 0.25 * Math.sin(time * 5.2);
        } else {
          ring.material.opacity = 0;
        }
      }

      // Animated workbenches
      if (stGroup.userData.sawBlade && st.state === 'processing') {
        stGroup.userData.sawBlade.rotation.y += 0.28;
      }
      if (stGroup.userData.needle) {
        stGroup.userData.needle.position.y =
          st.state === 'processing' ? 1.0 + Math.sin(time * 28) * 0.08 : 1.04;
      }

      if (st.state === 'processing' && st.type !== 'sleigh') {
        const pulse = 1 + Math.sin(time * 12) * 0.025;
        stGroup.scale.set(pulse, 1 + (1 - pulse) * 0.5, pulse);
      } else {
        stGroup.scale.set(1, 1, 1);
      }

      // Live 3D items on Assembly bench
      if (stGroup.userData.tableAnchor) {
        const anchor = stGroup.userData.tableAnchor;
        const asmKey =
          st.state === 'ready' && st.readyItem
            ? `ready:${st.readyItem}`
            : st.state === 'processing' && st.assemblingToy
            ? `proc:${st.assemblingToy}`
            : `slots:${st.slots.join(',')}`;
        if (this.assemblyItemCache.get(st.id) !== asmKey) {
          this.assemblyItemCache.set(st.id, asmKey);
          while (anchor.children.length > 0) anchor.remove(anchor.children[0]);

          if (st.state === 'ready' && st.readyItem) {
            const m = createItemMesh3D(st.readyItem);
            m.scale.setScalar(1.25);
            anchor.add(m);
          } else if (st.state === 'processing' && st.assemblingToy) {
            // Work-in-progress crafting crate/parcel (do NOT spoil the finished toy before it's ready)
            const wip = new THREE.Group();
            const crateMat = new THREE.MeshStandardMaterial({ color: 0xd99b52, roughness: 0.85 });
            const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xc81d25, roughness: 0.65 });
            const bowMat = new THREE.MeshStandardMaterial({ color: 0xf7c948, roughness: 0.55 });
            const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.42), crateMat);
            box.position.y = 0.17;
            box.castShadow = true;
            const bandX = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.36, 0.09), ribbonMat);
            bandX.position.y = 0.17;
            const bandZ = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.36, 0.44), ribbonMat);
            bandZ.position.y = 0.17;
            const bow = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), bowMat);
            bow.scale.set(1.3, 0.7, 1.3);
            bow.position.y = 0.37;
            wip.add(box, bandX, bandZ, bow);
            anchor.add(wip);
          } else {
            const cols = Math.min(3, st.slots.length);
            const rows = Math.ceil(st.slots.length / 3);
            st.slots.forEach((itemId, idx) => {
              const col = idx % 3;
              const row = Math.floor(idx / 3);
              const m = createItemMesh3D(itemId);
              m.scale.setScalar(0.8);
              const ox = (col - (cols - 1) / 2) * 0.34;
              const oz = (row - (rows - 1) / 2) * 0.28;
              m.position.set(ox, 0, oz);
              anchor.add(m);
            });
          }
        }
        if (st.state === 'ready' && anchor.children[0]) {
          anchor.children[0].rotation.y = time * 1.8;
          anchor.children[0].scale.setScalar(isReadyHovered ? 1.25 * 1.24 : 1.25);
        } else if (st.state === 'processing' && anchor.children[0]) {
          const hop = Math.abs(Math.sin(time * 9)) * 0.07;
          anchor.children[0].position.y = hop;
          anchor.children[0].rotation.z = Math.sin(time * 12) * 0.09;
        }
      }

      // Live 3D item above ready processor
      const readyAnchor = stGroup.userData.readyAnchor;
      if (readyAnchor && st.type !== 'assembly') {
        const rKey = st.state === 'ready' && st.readyItem ? st.readyItem : '';
        if (this.readyItemCache.get(st.id) !== rKey) {
          this.readyItemCache.set(st.id, rKey);
          while (readyAnchor.children.length > 0) readyAnchor.remove(readyAnchor.children[0]);
          if (rKey) {
            const m = createItemMesh3D(rKey);
            m.scale.setScalar(1.15);
            readyAnchor.add(m);
          }
        }
        if (readyAnchor.children[0]) {
          readyAnchor.children[0].rotation.y = time * 2.1;
          readyAnchor.children[0].position.y = Math.sin(time * 4.5) * 0.12;
          readyAnchor.children[0].scale.setScalar(isReadyHovered ? 1.15 * 1.24 : 1.15);
        }
      }
    }
  }

  _updateAmbientNPCs(game, time, dt) {
    // 1. Assembly Helper Elf (always stands behind Assembly 1, hammering while processing!)
    const asm = game.getStation('assembly_1');
    if (this.assemblyHelper && asm) {
      this.assemblyHelper.group.visible = asm.unlocked;
      const ap = gridToWorld(asm.gx + 0.5, asm.gy + 0.5);
      this.assemblyHelper.group.position.set(ap.x + 0.1, 0, ap.z - 1.25);
      this.assemblyHelper.group.rotation.y = 0;

      if (asm.state === 'processing') {
        this.assemblyHelper.rightArm.rotation.x = -1.25 + Math.sin(time * 18) * 0.72;
        this.assemblyHelper.leftArm.rotation.x = -0.65 + Math.cos(time * 18) * 0.18;
        this.assemblyHelper.headGroup.rotation.x = Math.sin(time * 9) * 0.12;
        this.assemblyHelper.headGroup.rotation.y = Math.sin(time * 4.5) * 0.1;
        this.assemblyHelper.bodyGroup.position.y = Math.abs(Math.sin(time * 9)) * 0.06;
      } else if (asm.state === 'ready') {
        this.assemblyHelper.rightArm.rotation.x = -2.35 + Math.sin(time * 10) * 0.25;
        this.assemblyHelper.leftArm.rotation.x = -2.35 - Math.sin(time * 10) * 0.25;
        this.assemblyHelper.headGroup.rotation.x = -0.08;
        this.assemblyHelper.headGroup.rotation.y = Math.sin(time * 6) * 0.18;
        this.assemblyHelper.bodyGroup.position.y = Math.abs(Math.sin(time * 7)) * 0.1;
      } else {
        this.assemblyHelper.rightArm.rotation.x = -0.35 + Math.sin(time * 2.6) * 0.08;
        this.assemblyHelper.leftArm.rotation.x = -0.25;
        this.assemblyHelper.headGroup.rotation.x = 0;
        this.assemblyHelper.headGroup.rotation.y = Math.sin(time * 1.4) * 0.28;
        this.assemblyHelper.bodyGroup.position.y = Math.sin(time * 3.2) * 0.025;
      }
    }

    // 1B. Carpenter Elf standing behind Carpentry 1 (sawing while processing!)
    const carp = game.getStation('carpentry_1');
    if (this.carpentryHelper && carp) {
      this.carpentryHelper.group.visible = carp.unlocked;
      const cp = gridToWorld(carp.gx + 0.5, carp.gy + 0.5);
      this.carpentryHelper.group.position.set(cp.x - 0.15, 0, cp.z - 1.15);
      this.carpentryHelper.group.rotation.y = 0;

      if (carp.state === 'processing') {
        this.carpentryHelper.rightArm.rotation.x = -0.95 + Math.sin(time * 20) * 0.55;
        this.carpentryHelper.leftArm.rotation.x = -0.55;
        this.carpentryHelper.headGroup.rotation.x = Math.sin(time * 10) * 0.1;
        this.carpentryHelper.headGroup.rotation.y = Math.sin(time * 5) * 0.08;
        this.carpentryHelper.bodyGroup.position.y = Math.abs(Math.sin(time * 10)) * 0.04;
      } else if (carp.state === 'ready') {
        this.carpentryHelper.rightArm.rotation.x = -2.2 + Math.sin(time * 10) * 0.25;
        this.carpentryHelper.leftArm.rotation.x = -2.2 - Math.sin(time * 10) * 0.25;
        this.carpentryHelper.headGroup.rotation.y = Math.sin(time * 6) * 0.16;
        this.carpentryHelper.bodyGroup.position.y = Math.abs(Math.sin(time * 7)) * 0.09;
      } else {
        this.carpentryHelper.rightArm.rotation.x = -0.3 + Math.sin(time * 2.2) * 0.07;
        this.carpentryHelper.leftArm.rotation.x = -0.2;
        this.carpentryHelper.headGroup.rotation.x = 0;
        this.carpentryHelper.headGroup.rotation.y = Math.sin(time * 1.2 + 1.1) * 0.26;
        this.carpentryHelper.bodyGroup.position.y = Math.sin(time * 2.8 + 0.7) * 0.022;
      }
    }

    // 1C. Seamstress Elf standing behind Sewing 1 (stitching while processing!)
    const sew = game.getStation('sewing_1');
    if (this.sewingHelper && sew) {
      this.sewingHelper.group.visible = sew.unlocked;
      const sp = gridToWorld(sew.gx + 0.5, sew.gy + 0.5);
      this.sewingHelper.group.position.set(sp.x + 0.15, 0, sp.z - 1.08);
      this.sewingHelper.group.rotation.y = 0;

      if (sew.state === 'processing') {
        this.sewingHelper.rightArm.rotation.x = -1.1 + Math.sin(time * 22) * 0.45;
        this.sewingHelper.leftArm.rotation.x = -0.85 - Math.sin(time * 22) * 0.22;
        this.sewingHelper.headGroup.rotation.x = 0.12 + Math.sin(time * 11) * 0.08;
        this.sewingHelper.headGroup.rotation.y = Math.sin(time * 4) * 0.1;
        this.sewingHelper.bodyGroup.position.y = Math.abs(Math.sin(time * 11)) * 0.035;
      } else if (sew.state === 'ready') {
        this.sewingHelper.rightArm.rotation.x = -2.25 + Math.sin(time * 9.5) * 0.22;
        this.sewingHelper.leftArm.rotation.x = -2.25 - Math.sin(time * 9.5) * 0.22;
        this.sewingHelper.headGroup.rotation.y = Math.sin(time * 5.5) * 0.18;
        this.sewingHelper.bodyGroup.position.y = Math.abs(Math.sin(time * 6.5)) * 0.09;
      } else {
        this.sewingHelper.rightArm.rotation.x = -0.32 + Math.sin(time * 2.5 + 1.5) * 0.08;
        this.sewingHelper.leftArm.rotation.x = -0.28;
        this.sewingHelper.headGroup.rotation.x = 0;
        this.sewingHelper.headGroup.rotation.y = Math.sin(time * 1.5 + 2.2) * 0.25;
        this.sewingHelper.bodyGroup.position.y = Math.sin(time * 3.1 + 1.4) * 0.022;
      }
    }

    // 2. Reindeer occasionally galloping across the middle cobblestone avenue!
    const rs = this.reindeerState;
    if (this.reindeer && rs) {
      if (!rs.active) {
        rs.cooldown -= dt;
        if (rs.cooldown <= 0) {
          rs.active = true;
          rs.dir = Math.random() < 0.5 ? 1 : -1;
          rs.x = rs.dir === 1 ? -15.5 : 15.5;
          rs.z = gridToWorld(0, 4.45 + Math.random() * 0.25).z;
          rs.gallopPhase = 0;
          this.reindeer.group.visible = true;
        }
      } else {
        const speed = 6.2;
        rs.x += rs.dir * speed * dt;
        rs.gallopPhase += dt * 13.5;

        this.reindeer.group.position.set(rs.x, 0, rs.z);
        this.reindeer.group.rotation.y = rs.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
        this.reindeer.bodyGroup.position.y = Math.abs(Math.sin(rs.gallopPhase)) * 0.24;
        this.reindeer.bodyGroup.rotation.x = Math.cos(rs.gallopPhase) * 0.09;
        this.reindeer.headGroup.rotation.x = -0.06 + Math.sin(rs.gallopPhase) * 0.14;
        for (const leg of this.reindeer.legs) {
          leg.rotation.x = Math.sin(rs.gallopPhase + leg.userData.phase) * 0.78;
        }

        // Little snow puffs kicked up behind hooves
        rs.puffTimer += dt;
        if (rs.puffTimer >= 0.16 && Math.abs(rs.x) < 11) {
          rs.puffTimer = 0;
          this._spawnBurst3D(rs.x - rs.dir * 0.45, 0.18, rs.z, [0xffffff, 0xe2f1fb], 2);
        }

        if ((rs.dir === 1 && rs.x > 16) || (rs.dir === -1 && rs.x < -16)) {
          rs.active = false;
          rs.cooldown = 12 + Math.random() * 9;
          this.reindeer.group.visible = false;
        }
      }
    }
  }

  _updateAtmosphere(time, dt) {
    const posAttr = this.snowPoints.geometry.getAttribute('position');
    for (let i = 0; i < this.snowData.length; i++) {
      const d = this.snowData[i];
      let y = posAttr.getY(i) - d.speed * dt;
      if (y < 0.2) y = 16.5;
      const x = d.baseX + Math.sin(time * 0.9 + d.driftPhase) * 0.55;
      posAttr.setXY(i, x, y);
    }
    posAttr.needsUpdate = true;

    const cottage = this.stationGroups.get('sleigh');
    if (cottage?.userData?.chimneyTop) {
      const worldTop = new THREE.Vector3();
      cottage.userData.chimneyTop.getWorldPosition(worldTop);
      for (const puff of this.smokePuffs) {
        puff.phase = (puff.phase + dt * 0.35) % 1;
        const t = puff.phase;
        puff.mesh.position.set(
          worldTop.x + Math.sin(t * 5 + puff.phase) * 0.18,
          worldTop.y + t * 1.65,
          worldTop.z - t * 0.2
        );
        const sc = 0.7 + t * 1.3;
        puff.mesh.scale.setScalar(sc);
        puff.mesh.material.opacity = (1 - t) * 0.45;
      }
    }
  }

  _drawGridTileQuad(ctx, gx, gy, fillStyle, strokeStyle, lineWidth = 1.6) {
    const p00 = gridToWorld(gx, gy);
    const p10 = gridToWorld(gx + 1, gy);
    const p11 = gridToWorld(gx + 1, gy + 1);
    const p01 = gridToWorld(gx, gy + 1);
    const s00 = this._projectToScreen(p00.x, 0.09, p00.z);
    const s10 = this._projectToScreen(p10.x, 0.09, p10.z);
    const s11 = this._projectToScreen(p11.x, 0.09, p11.z);
    const s01 = this._projectToScreen(p01.x, 0.09, p01.z);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(s00.x, s00.y);
    ctx.lineTo(s10.x, s10.y);
    ctx.lineTo(s11.x, s11.y);
    ctx.lineTo(s01.x, s01.y);
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderLayoutGridOverlay(game, layoutHoverTile, time) {
    const ctx = this.overlayCtx;
    const uiFont = "'Fredoka', 'Nunito', ui-rounded, system-ui, sans-serif";

    // Draw all buildable courtyard tiles
    for (let gy = 2; gy <= 7; gy++) {
      for (let gx = 0; gx < GRID_COLS; gx++) {
        if (!game.isBuildableTile(gx, gy)) continue;
        this._drawGridTileQuad(ctx, gx, gy, 'rgba(255, 255, 255, 0.14)', 'rgba(255, 248, 220, 0.45)', 1.2);
      }
    }

    // Highlight currently placed stations
    for (const st of game.stations) {
      if (!st.unlocked) continue;
      const isSelected = st.id === game.selectedLayoutStationId;
      const cells = game.customLayout?.[st.id] ? game.getStationFootprintCells(st) : [{ gx: st.gx, gy: st.gy }];
      for (const c of cells) {
        this._drawGridTileQuad(
          ctx,
          c.gx,
          c.gy,
          isSelected ? 'rgba(247, 201, 72, 0.42)' : 'rgba(130, 76, 34, 0.28)',
          isSelected ? '#ffd166' : 'rgba(255, 214, 102, 0.55)',
          isSelected ? 2.6 : 1.4
        );
      }
    }

    // Live hover footprint preview for the selected station (2, 3, or 4 blocks)
    if (layoutHoverTile && game.selectedLayoutStationId) {
      const st = game.getStation(game.selectedLayoutStationId);
      if (st) {
        const valid = game.canPlaceStation(st.id, layoutHoverTile.gx, layoutHoverTile.gy);
        const cells = game.getStationFootprintCells(st, layoutHoverTile.gx, layoutHoverTile.gy);
        const pulse = 0.36 + Math.sin(time * 7) * 0.08;
        for (const c of cells) {
          this._drawGridTileQuad(
            ctx,
            c.gx,
            c.gy,
            valid ? `rgba(56, 161, 105, ${pulse})` : `rgba(229, 56, 59, ${pulse})`,
            valid ? '#6ee7b7' : '#fca5a5',
            2.6
          );
        }

        const anchorW = gridToWorld(layoutHoverTile.gx + (st.footprint?.w || 1) * 0.5, layoutHoverTile.gy + 0.5);
        const scr = this._projectToScreen(anchorW.x, 1.4, anchorW.z);
        const blocks = (st.footprint?.w || 1) * (st.footprint?.h || 1);
        const unit = blocks === 1 ? 'bloco' : 'blocos';
        const label = valid ? `${st.name} (${blocks} ${unit})` : `Sem espaço (${blocks} ${unit})`;

        ctx.save();
        ctx.font = `700 12.5px ${uiFont}`;
        const pillW = ctx.measureText(label).width + 22;
        drawSpeechPill2D(ctx, scr.x, scr.y, pillW, 26, {
          bgTop: valid ? '#2d9358' : '#ef4444',
          bgBot: valid ? '#195536' : '#b91c1c',
          border: valid ? '#0e331f' : '#5c0a0e',
          outerRing: '#f7c948',
          radius: 13,
        });
        ctx.fillStyle = '#fffaf0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, scr.x, scr.y + 0.5);
        ctx.restore();
      }
    }
  }

  _render2DOverlay(game, hoverInfo, time = 0, layoutHoverTile = null) {
    const ctx = this.overlayCtx;
    ctx.clearRect(0, 0, this.width, this.height);
    if (game.status === 'layout') {
      this._renderLayoutGridOverlay(game, layoutHoverTile, time);
      return;
    }
    const uiFont = "'Fredoka', 'Nunito', ui-rounded, system-ui, sans-serif";

    // 1. Station progress bars, glossy ready badges, and assembly ingredient prompts
    for (const st of game.stations) {
      if (!st.unlocked) continue;
      const wp = gridToWorld(st.gx + 0.5, st.gy + 0.5);

      if (st.state === 'processing' && st.totalTime > 0) {
        const screen = this._projectToScreen(wp.x, 2.25, wp.z);
        const ratio = Math.min(1, st.progress / st.totalTime);
        const barW = 66;
        const barH = 12;
        const bx = screen.x - barW / 2;
        const by = screen.y;

        ctx.save();
        ctx.shadowColor = 'rgba(20, 12, 6, 0.4)';
        ctx.shadowBlur = 7;
        ctx.shadowOffsetY = 2;

        ctx.fillStyle = '#3d200d';
        ctx.strokeStyle = '#f7c948';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx - 2, by - 2, barW + 4, barH + 4, 8);
        ctx.fill();
        ctx.stroke();

        ctx.shadowColor = 'transparent';
        const fillW = Math.max(8, barW * ratio);
        const fillGrad = ctx.createLinearGradient(bx, by, bx, by + barH);
        if (ratio > 0.75) {
          fillGrad.addColorStop(0, '#6ee7b7');
          fillGrad.addColorStop(1, '#267a4e');
        } else {
          fillGrad.addColorStop(0, '#ffe799');
          fillGrad.addColorStop(1, '#e09f24');
        }
        ctx.fillStyle = fillGrad;
        ctx.beginPath();
        ctx.roundRect(bx, by, fillW, barH, 6);
        ctx.fill();

        // Top gloss highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.beginPath();
        ctx.roundRect(bx + 2, by + 1.5, Math.max(4, fillW - 4), 3.5, 2);
        ctx.fill();

        // Toy icon badge on left of Assembly progress bar so player always knows what's being built
        if (st.type === 'assembly' && st.assemblingToy) {
          const tx = bx - 15;
          const ty = by + barH / 2;
          drawGlossyBubble2D(ctx, tx, ty, 12, '#824c22');
          drawItemIcon(ctx, st.assemblingToy, tx, ty, 8.5);
        }

        // Batch wood queue indicator (e.g. "+1") next to Carpentry progress bar
        if (st.inputBuffer > 0) {
          const qx = bx + barW + 15;
          const qy = by + barH / 2;
          ctx.fillStyle = '#c81d25';
          ctx.strokeStyle = '#f7c948';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(qx - 11, qy - 9, 22, 18, 9);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = `700 11px ${uiFont}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`+${st.inputBuffer}`, qx, qy + 0.5);
        }
        ctx.restore();
      } else if (st.state === 'ready' && st.readyItem) {
        const screen = this._projectToScreen(wp.x, 2.52, wp.z);
        const isHovered = hoverInfo?.stationId === st.id && hoverInfo?.part === 'ready_item';
        const pulse = 1 + Math.sin(time * 5.2) * 0.06;
        const bobY = Math.sin(time * 4.2) * 3.5;
        const rad = (isHovered ? 26 : 22) * pulse;
        const cy = screen.y + bobY;

        // Soft pulsing outer halo
        ctx.save();
        ctx.beginPath();
        ctx.arc(screen.x, cy, rad + 5, 0, Math.PI * 2);
        ctx.fillStyle = isHovered ? 'rgba(247, 201, 72, 0.34)' : 'rgba(56, 161, 105, 0.24)';
        ctx.fill();
        ctx.restore();

        drawGlossyBubble2D(
          ctx,
          screen.x,
          cy,
          rad,
          isHovered ? '#d97706' : '#1f8a4c',
          isHovered ? 'rgba(247, 201, 72, 0.75)' : 'rgba(31, 138, 76, 0.5)'
        );

        // Inner golden ring
        ctx.save();
        ctx.strokeStyle = '#f7c948';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(screen.x, cy, rad - 3.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        drawItemIcon(ctx, st.readyItem, screen.x, cy, isHovered ? 17 : 14.5);

        // Small green check badge on top-right corner
        ctx.save();
        const bx = screen.x + rad * 0.68;
        const by = cy - rad * 0.68;
        ctx.fillStyle = isHovered ? '#f59e0b' : '#22c55e';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bx, by, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(bx - 3.2, by + 0.2);
        ctx.lineTo(bx - 0.8, by + 2.6);
        ctx.lineTo(bx + 3.4, by - 2.4);
        ctx.stroke();
        ctx.restore();
      } else if (st.type === 'assembly' && st.state === 'idle' && st.slots.length > 0) {
        let nextId = null;
        let hasMultiple = false;
        if (st.targetToy) {
          const missing = game.getMissingIngredientsForToy(st, st.targetToy);
          if (missing.length > 0) nextId = missing[0];
        } else {
          const activeToys = Object.keys(game.orders || {});
          const hints = [...analyzeAssemblySlots(st.slots, activeToys.length ? activeToys : undefined).validNextItems];
          if (hints.length > 0) {
            nextId = hints[0];
            hasMultiple = hints.length > 1;
          }
        }
        if (nextId) {
          const screen =
            st.id === 'assembly_1'
              ? this._projectToScreen(wp.x + 0.1, 2.18, wp.z - 1.25)
              : this._projectToScreen(wp.x, 2.38, wp.z);
          const shortName = (ITEMS[nextId]?.shortName || ITEMS[nextId]?.name || '').split(' ')[0];
          const label = hasMultiple ? `+ ${shortName}...` : `+ ${shortName}`;
          const hasTarget = Boolean(st.targetToy);

          ctx.save();
          ctx.font = `700 12.5px ${uiFont}`;
          const textW = ctx.measureText(label).width;
          const pillW = Math.max(78, textW + (hasTarget ? 66 : 40));
          const pillH = 28;
          const cy = screen.y + Math.sin(time * 3.8) * 2;
          ctx.restore();

          drawSpeechPill2D(ctx, screen.x, cy, pillW, pillH, {
            bgTop: '#fffdf7',
            bgBot: '#f8e6c2',
            border: '#824c22',
            outerRing: '#f7c948',
            tail: true,
            radius: 13,
          });

          let cursorX = screen.x - pillW / 2 + 16;
          if (hasTarget) {
            drawItemIcon(ctx, st.targetToy, cursorX, cy, 9.5);
            cursorX += 14;
            ctx.save();
            ctx.fillStyle = '#824c22';
            ctx.font = `700 11px ${uiFont}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(':', cursorX, cy);
            ctx.restore();
            cursorX += 12;
          }
          drawItemIcon(ctx, nextId, cursorX, cy, 9.5);

          ctx.save();
          ctx.fillStyle = '#5a2d10';
          ctx.font = `700 12.5px ${uiFont}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, cursorX + 13, cy + 0.5);
          ctx.restore();
        }
      }
    }

    // 2. Numbered Queue Badges
    const badgesByStation = new Map();
    let orderNum = 1;
    if (game.elf.activeTargetStationId) {
      badgesByStation.set(game.elf.activeTargetStationId, [orderNum++]);
    }
    for (const id of game.actionQueue) {
      if (!badgesByStation.has(id)) badgesByStation.set(id, []);
      badgesByStation.get(id).push(orderNum++);
    }

    for (const [stationId, nums] of badgesByStation.entries()) {
      const st = game.getStation(stationId);
      if (!st) continue;
      const wp = gridToWorld(st.gx + 0.5, st.gy + 0.5);
      const yAnchor = st.type === 'sleigh' ? 2.9 : 1.75;
      const screen = this._projectToScreen(wp.x + 0.6, yAnchor, wp.z);
      const label = nums.join(',');
      const padW = Math.max(26, 14 + label.length * 8);

      ctx.save();
      ctx.shadowColor = 'rgba(40, 8, 8, 0.42)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 2;
      const grad = ctx.createLinearGradient(0, screen.y - 13, 0, screen.y + 13);
      grad.addColorStop(0, '#e5383b');
      grad.addColorStop(1, '#9e151b');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#f7c948';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(screen.x - padW / 2, screen.y - 13, padW, 26, 13);
      ctx.fill();
      ctx.stroke();

      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 12.5px ${uiFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, screen.x, screen.y + 0.5);
      ctx.restore();
    }

    // 3. Held tray bubbles neatly above elf's head
    if (game.elf.tray.length > 0) {
      const ep = gridToWorld(game.elf.gx + 0.5, game.elf.gy + 0.5);
      const headScreen = this._projectToScreen(ep.x, 2.55, ep.z);
      const spacing = 30;
      const startX = headScreen.x - ((game.elf.tray.length - 1) * spacing) / 2;
      game.elf.tray.forEach((itemId, idx) => {
        const ix = startX + idx * spacing;
        drawGlossyBubble2D(ctx, ix, headScreen.y, 14, '#b8772e');
        drawItemIcon(ctx, itemId, ix, headScreen.y, 9.5);
      });
    }

    // 4. Floating Feedback Pills (e.g. "Bandeja cheia!", "+35 🪙", etc.)
    for (const ft of game.floatingTexts) {
      const wp = gridToWorld(ft.gx, ft.gy);
      const screen = this._projectToScreen(wp.x, 2.15, wp.z);
      const t = ft.age / ft.duration;
      const alpha = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);
      const popScale = t < 0.12 ? 0.75 + (t / 0.12) * 0.28 : 1;
      const rise = t * 38;

      const isWarning =
        ft.color === '#ffb703' ||
        ft.color === '#ff6b6b' ||
        ft.color === '#ff9f1c' ||
        /cheia|falta|precisa|ocupad|não/i.test(ft.text);
      const isSuccess = ft.color === '#80ed99' || ft.color === '#ffd166' || /\+/.test(ft.text);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(screen.x, screen.y - rise);
      ctx.scale(popScale, popScale);
      ctx.font = `700 13.5px ${uiFont}`;
      const textW = ctx.measureText(ft.text).width;
      const pillW = textW + 24;
      const pillH = 28;

      if (isWarning) {
        drawSpeechPill2D(ctx, 0, 0, pillW, pillH, {
          bgTop: '#ef4444',
          bgBot: '#b91c1c',
          border: '#5c0a0e',
          outerRing: '#ffe799',
          radius: 14,
        });
        ctx.fillStyle = '#fffaf0';
      } else if (isSuccess) {
        drawSpeechPill2D(ctx, 0, 0, pillW, pillH, {
          bgTop: '#2d9358',
          bgBot: '#195536',
          border: '#0e331f',
          outerRing: '#f7c948',
          radius: 14,
        });
        ctx.fillStyle = '#fffaf0';
      } else {
        drawSpeechPill2D(ctx, 0, 0, pillW, pillH, {
          bgTop: '#fffdf7',
          bgBot: '#f3dcb6',
          border: '#7a441d',
          outerRing: '#f7c948',
          radius: 14,
        });
        ctx.fillStyle = '#331c0e';
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ft.text, 0, 0.5);
      ctx.restore();
    }
  }

  _spawnBurst3D(worldX, worldY, worldZ, colors, count = 12) {
    for (let i = 0; i < count; i++) {
      const col = colors[i % colors.length];
      const m = new THREE.Mesh(
        this.burstGeo,
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1 })
      );
      m.position.set(worldX, worldY, worldZ);
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 1.6 + Math.random() * 2.2;
      this.scene.add(m);
      this.burstParticles.push({
        mesh: m,
        vx: Math.cos(angle) * speed,
        vy: 2.4 + Math.random() * 2.4,
        vz: Math.sin(angle) * speed,
        age: 0,
        life: 0.55 + Math.random() * 0.25,
      });
    }
  }

  triggerFeedback(ev, game) {
    if (!ev) return;
    const ep = game?.elf ? gridToWorld(game.elf.gx + 0.5, game.elf.gy + 0.5) : { x: 0, z: 0 };

    if (ev.type === 'pickup' || ev.type === 'place') {
      this.elfBounce = 1.0;
      if (ev.stationId) this.stationBounces.set(ev.stationId, 0.75);
      this._spawnBurst3D(ep.x, 1.35, ep.z, [0xffd166, 0xfff3b0], 5);
    } else if (ev.type === 'ready' && ev.stationId) {
      this.stationBounces.set(ev.stationId, 1.0);
      const st = game?.getStation?.(ev.stationId);
      if (st) {
        const wp = gridToWorld(st.gx + 0.5, st.gy + 0.5);
        this._spawnBurst3D(wp.x, 1.8, wp.z, [0xffd166, 0x80ed99, 0xffffff], 10);
      }
    } else if (ev.type === 'deliver') {
      this.stationBounces.set('sleigh', 1.0);
      this.elfBounce = 1.0;
      this.trauma = Math.min(1, this.trauma + 0.22);
      const st = game?.getStation?.('sleigh');
      const wp = st ? gridToWorld(st.gx + 0.5, st.gy + 0.5) : ep;
      this._spawnBurst3D(wp.x, 2.2, wp.z, [0xffd166, 0xe63946, 0x38a169, 0xffffff], 18);
    } else if (ev.type === 'win') {
      this.trauma = Math.min(1, this.trauma + 0.3);
      this._spawnBurst3D(ep.x, 2.0, ep.z, [0xffd166, 0xe63946, 0x38a169, 0x72efdd], 28);
    } else if (ev.type === 'error') {
      this.trauma = Math.min(1, this.trauma + 0.14);
    }
  }

  adjustZoom(deltaY) {
    const step = deltaY > 0 ? 0.07 : -0.07;
    this.targetZoomFactor = Math.max(0.78, Math.min(1.24, this.targetZoomFactor + step));
  }

  _updateJuice(time, dt) {
    // Smooth scroll-wheel zoom interpolation (clamped between 0.78x and 1.24x)
    if (Math.abs(this.targetZoomFactor - this.zoomFactor) > 0.0005) {
      this.zoomFactor += (this.targetZoomFactor - this.zoomFactor) * Math.min(1, dt * 10);
      this.cameraRestPos
        .copy(this.cameraLookTarget)
        .addScaledVector(this.cameraBaseOffset, this.zoomFactor);
    }

    // Trauma-based camera shake (squared decay, always returns to rest)
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 1.9);
      const shake = this.trauma * this.trauma * 0.28;
      this.camera.position.set(
        this.cameraRestPos.x + Math.sin(time * 43) * shake,
        this.cameraRestPos.y + Math.cos(time * 37) * shake * 0.6,
        this.cameraRestPos.z
      );
      this.camera.lookAt(this.cameraLookTarget);
    } else if (!this.camera.position.equals(this.cameraRestPos)) {
      this.camera.position.copy(this.cameraRestPos);
      this.camera.lookAt(this.cameraLookTarget);
    }

    // Elf squash & stretch decay
    if (this.elfBounce > 0) {
      this.elfBounce = Math.max(0, this.elfBounce - dt * 4.5);
      const s = Math.sin(this.elfBounce * Math.PI) * 0.14;
      this.elfRig.bodyGroup.scale.set(1 + s * 0.7, 1 - s, 1 + s * 0.7);
    } else {
      this.elfRig.bodyGroup.scale.set(1, 1, 1);
    }

    // Station squash & stretch bounces
    for (const [stId, val] of this.stationBounces.entries()) {
      const next = Math.max(0, val - dt * 4.2);
      const g = this.stationGroups.get(stId);
      if (g) {
        if (next > 0) {
          const s = Math.sin(next * Math.PI) * 0.13;
          g.scale.set(1 + s, 1 - s * 0.85, 1 + s);
        } else {
          g.scale.set(1, 1, 1);
        }
      }
      if (next <= 0) this.stationBounces.delete(stId);
      else this.stationBounces.set(stId, next);
    }

    // 3D Sparkle Bursts
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const p = this.burstParticles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.burstParticles.splice(i, 1);
        continue;
      }
      p.vy -= 7.5 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.y += dt * 9;
      const t = 1 - p.age / p.life;
      p.mesh.scale.setScalar(0.4 + t * 0.9);
      p.mesh.material.opacity = t;
    }
  }

  render(game, hoverInfo, time, layoutHoverTile = null) {
    const dt = this.lastTime === null ? 0.016 : Math.min(0.05, Math.max(0.001, time - this.lastTime));
    this.lastTime = time;

    this._syncElf(game, time, dt);
    this._syncStations(game, hoverInfo, time);
    this._updateAmbientNPCs(game, time, dt);
    this._updateAtmosphere(time, dt);
    this._updateTimeOfDay(game, dt);
    this._updateJuice(time, dt);

    this.renderer.render(this.scene, this.camera);
    this._render2DOverlay(game, hoverInfo, time, layoutHoverTile);
  }
}
