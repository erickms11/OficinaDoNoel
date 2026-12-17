import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { GRID_COLS, GRID_ROWS } from './config.js';

export const TILE_3D = 2.0;

/**
 * Automatic .glb overrides loaded from ./assets/models/<key>.glb.
 * Any missing file falls back silently to the built-in procedural 3D model.
 */
export const GLB_OVERRIDES = {
  elf: './assets/models/elf.glb?v=2',
  delivery_house: './assets/models/delivery_house.glb',
  pine_tree: './assets/models/pine_tree.glb',
  carpentry: './assets/models/carpentry.glb',
  assembly: './assets/models/assembly.glb',
  sewing: './assets/models/sewing.glb',
  sleigh: './assets/models/sleigh.glb',
  wood_source: './assets/models/wood_source.glb',
  paint_source: './assets/models/paint_source.glb',
  fabric_source: './assets/models/fabric_source.glb',
  spring_source: './assets/models/spring_source.glb',
  trash: './assets/models/trash.glb',
  car: './assets/models/car.glb',
  bear: './assets/models/bear.glb',
  horse: './assets/models/horse.glb',
  train: './assets/models/train.glb',
  robot: './assets/models/robot.glb',
  doll: './assets/models/doll.glb',
  drum: './assets/models/drum.glb',
  music_box: './assets/models/music_box.glb',
  nutcracker: './assets/models/nutcracker.glb',
  jack_in_box: './assets/models/jack_in_box.glb',
};

const gltfLoader = new GLTFLoader();
const glbCache = new Map();
const pendingAttachments = [];

function loadGLBCached(key) {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const url = GLB_OVERRIDES[key];
  if (!url) return Promise.resolve(null);
  if (!glbCache.has(key)) {
    const p = new Promise((resolve) => {
      gltfLoader.load(
        url,
        (gltf) => resolve(gltf),
        undefined,
        () => resolve(null)
      );
    });
    glbCache.set(key, p);
  }
  return glbCache.get(key);
}

export async function preloadAllModels(onProgress = null) {
  const keys = Object.keys(GLB_OVERRIDES);
  const total = keys.length + 1; // +1 for wooden floor texture
  let loaded = 0;
  if (onProgress) onProgress(0, total);

  const floorTexPromise =
    typeof window !== 'undefined'
      ? new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = './assets/floor_tile.png';
        }).then(() => {
          loaded += 1;
          if (onProgress) onProgress(loaded, total);
        })
      : Promise.resolve();

  await Promise.all([
    floorTexPromise,
    ...keys.map((key) =>
      loadGLBCached(key).then(() => {
        loaded += 1;
        if (onProgress) onProgress(loaded, total);
      })
    ),
  ]);

  // Wait for every tryAttachGLB() already queued in the scene to finish attaching
  if (pendingAttachments.length > 0) {
    await Promise.all(pendingAttachments.splice(0, pendingAttachments.length));
  }
}

export function tryAttachGLB(key, targetGroup, opts = {}) {
  const {
    targetHeight = 1.2,
    centerY = false,
    rotationY = 0,
    brighten = 1,
    emissiveHex = null,
    emissiveIntensity = 0,
    onLoaded = null,
  } = typeof opts === 'number' ? { targetHeight: opts } : opts;

  const attachPromise = loadGLBCached(key).then((gltf) => {
    if (!gltf || !gltf.scene) return;
    const model = SkeletonUtils.clone(gltf.scene);

    if (rotationY) {
      model.rotation.y = rotationY;
      model.updateMatrixWorld(true);
    }

    // Normalize bounding box scale & align pivot cleanly to ground (y = 0)
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);
    const refDim = size.y > 0.001 ? size.y : Math.max(size.x, size.z, 1);
    const normScale = targetHeight / refDim;
    model.scale.multiplyScalar(normScale);

    const scaledBox = new THREE.Box3().setFromObject(model);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= centerY ? center.y : scaledBox.min.y;

    // Cozy Animal Crossing matte finish + shadows + optional brightening
    model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m && m.isMeshStandardMaterial) {
            m.roughness = Math.max(m.roughness ?? 0.8, 0.72);
            m.metalness = brighten > 1 ? 0 : Math.min(m.metalness ?? 0, 0.2);
            if (brighten !== 1 && m.color) {
              m.color.multiplyScalar(brighten);
            }
            if (emissiveHex !== null && m.emissive) {
              m.emissive.setHex(emissiveHex);
              m.emissiveIntensity = emissiveIntensity;
            }
          }
        }
      }
    });

    // Replace visible procedural children while keeping anchors/hitboxes intact
    for (const child of [...targetGroup.children]) {
      if (!child.userData?.keepOnGLB) {
        targetGroup.remove(child);
      }
    }
    targetGroup.add(model);

    if (onLoaded) {
      onLoaded(model, gltf.animations || []);
    }
  });
  pendingAttachments.push(attachPromise);
  return attachPromise;
}

export function gridToWorld(gx, gy) {
  return {
    x: (gx - GRID_COLS / 2) * TILE_3D,
    z: (gy - GRID_ROWS / 2) * TILE_3D,
  };
}

function seededRand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.72,
    metalness: opts.metalness ?? 0.05,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
}

function enableShadows(obj) {
  obj.traverse((child) => {
    if (child.isMesh && child.material?.visible !== false) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return obj;
}

export function createItemMesh3D(itemId) {
  const g = new THREE.Group();

  switch (itemId) {
    case 'wood': {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.44, 12), mat(0x8b4e24));
      log.rotation.z = Math.PI / 2;
      const capL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.45, 12), mat(0xdeb17b));
      capL.rotation.z = Math.PI / 2;
      g.add(log, capL);
      break;
    }
    case 'paint': {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.14, 0.28, 14), mat(0xd0d7de, { metalness: 0.45, roughness: 0.35 }));
      const paint = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.04, 14), mat(0xe63946, { roughness: 0.3 }));
      paint.position.y = 0.13;
      g.add(can, paint);
      break;
    }
    case 'fabric': {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.42, 12), mat(0x3b82f6, { roughness: 0.88 }));
      roll.rotation.z = Math.PI / 2;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.44, 10), mat(0xbfdbfe));
      core.rotation.z = Math.PI / 2;
      g.add(roll, core);
      break;
    }
    case 'spring': {
      const metal = mat(0xdbe4ee, { metalness: 0.78, roughness: 0.25 });
      for (let i = 0; i < 3; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 8, 16), metal);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -0.07 + i * 0.07;
        g.add(ring);
      }
      break;
    }
    case 'car_base': {
      const oak = mat(0xe4b172);
      const oakDark = mat(0x9c5c28);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.24), oak);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.2), oak);
      cab.position.set(-0.02, 0.12, 0);
      for (const wx of [-0.13, 0.13]) {
        for (const wz of [-0.12, 0.12]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10), oakDark);
          w.rotation.x = Math.PI / 2;
          w.position.set(wx, -0.07, wz);
          g.add(w);
        }
      }
      g.add(body, cab);
      break;
    }
    case 'horse_base': {
      const oak = mat(0xe4b172);
      const oakDark = mat(0x9c5c28);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.12), oak);
      body.position.y = 0.04;
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.1), oak);
      neck.position.set(0.14, 0.16, 0);
      neck.rotation.z = -0.35;
      const rocker = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.026, 6, 14, Math.PI * 0.72), oakDark);
      rocker.rotation.z = Math.PI * 1.14;
      rocker.position.y = 0.08;
      g.add(body, neck, rocker);
      break;
    }
    case 'train_base': {
      const oak = mat(0xe4b172);
      const oakDark = mat(0xc98a45);
      const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.3, 12), oak);
      boiler.rotation.z = Math.PI / 2;
      boiler.position.set(-0.06, 0.04, 0);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.2), oakDark);
      cab.position.set(0.14, 0.1, 0);
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.12, 10), oakDark);
      stack.position.set(-0.15, 0.16, 0);
      g.add(boiler, cab, stack);
      break;
    }
    case 'nutcracker_base': {
      const oak = mat(0xe4b172);
      const oakDark = mat(0xc98a45);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.24, 12), oakDark);
      body.position.y = 0.02;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), oak);
      head.position.y = 0.2;
      const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.12, 12), oakDark);
      hat.position.y = 0.31;
      g.add(body, head, hat);
      break;
    }
    case 'wood_part': {
      // Two equal-width stacked planed wooden planks (universal carpentry part)
      const plankBot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.2), mat(0xc97b38));
      plankBot.position.y = -0.04;
      const plankTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.2), mat(0xf0c487));
      plankTop.position.set(0, 0.06, 0);
      plankTop.rotation.y = 0.16;
      g.add(plankBot, plankTop);
      break;
    }
    case 'plush_part': {
      const plushMat = mat(0xd49a6a, { roughness: 0.9 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), plushMat);
      body.scale.set(1, 0.9, 0.85);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), plushMat);
      head.position.y = 0.2;
      g.add(body, head);
      break;
    }
    case 'car': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.26), mat(0xe63946, { roughness: 0.45 }));
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.22), mat(0xe63946, { roughness: 0.45 }));
      cabin.position.set(-0.02, 0.14, 0);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.09, 0.18), mat(0xa8dadc, { roughness: 0.2 }));
      glass.position.set(-0.02, 0.15, 0);
      const wheelMat = mat(0x2b2d42);
      const rimMat = mat(0xffd166, { metalness: 0.4 });
      for (const wx of [-0.15, 0.15]) {
        for (const wz of [-0.14, 0.14]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), wheelMat);
          w.rotation.x = Math.PI / 2;
          w.position.set(wx, -0.08, wz);
          const r = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.056, 10), rimMat);
          r.rotation.x = Math.PI / 2;
          r.position.copy(w.position);
          g.add(w, r);
        }
      }
      g.add(body, cabin, glass);
      break;
    }
    case 'bear': {
      const fur = mat(0x9c5a2d, { roughness: 0.88 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), fur);
      body.scale.set(1, 1.05, 0.9);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), fur);
      head.position.y = 0.23;
      const earL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), fur);
      earL.position.set(-0.12, 0.36, 0);
      const earR = earL.clone();
      earR.position.x = 0.12;
      const snout = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), mat(0xf3d5b5));
      snout.position.set(0, 0.21, 0.13);
      const bow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.05), mat(0xe63946));
      bow.position.set(0, 0.11, 0.13);
      g.add(body, head, earL, earR, snout, bow);
      break;
    }
    case 'train': {
      const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.34, 12), mat(0x2a9d8f, { roughness: 0.45 }));
      boiler.rotation.z = Math.PI / 2;
      boiler.position.set(-0.07, 0.06, 0);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.24), mat(0xe63946, { roughness: 0.45 }));
      cab.position.set(0.16, 0.12, 0);
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.14, 10), mat(0xffd166, { metalness: 0.4 }));
      stack.position.set(-0.17, 0.2, 0);
      const wheelMat = mat(0x264653);
      for (const wx of [-0.17, 0, 0.17]) {
        for (const wz of [-0.13, 0.13]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 10), wheelMat);
          w.rotation.x = Math.PI / 2;
          w.position.set(wx, -0.06, wz);
          g.add(w);
        }
      }
      g.add(boiler, cab, stack);
      break;
    }
    case 'horse': {
      const woodMat = mat(0xb07a44, { roughness: 0.72 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.16), woodMat);
      body.position.y = 0.08;
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.18), mat(0xe63946));
      saddle.position.set(0, 0.17, 0);
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.2, 0.12), woodMat);
      neck.position.set(0.16, 0.21, 0);
      neck.rotation.z = -0.3;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.11), woodMat);
      head.position.set(0.24, 0.29, 0);
      const rockerMat = mat(0x7f4f24);
      for (const rz of [-0.09, 0.09]) {
        const legF = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.05), woodMat);
        legF.position.set(0.12, -0.05, rz);
        const legB = legF.clone();
        legB.position.x = -0.12;
        const runner = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.04, 0.04), rockerMat);
        runner.position.set(0, -0.14, rz);
        g.add(legF, legB, runner);
      }
      g.add(body, saddle, neck, head);
      break;
    }
    case 'doll': {
      const dress = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.3, 12), mat(0xe76f51, { roughness: 0.8 }));
      dress.position.y = 0.02;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), mat(0xffcfa8));
      head.position.y = 0.24;
      const hair = mat(0x6f3e1e);
      const bunL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), hair);
      bunL.position.set(-0.12, 0.28, 0);
      const bunR = bunL.clone();
      bunR.position.x = 0.12;
      const bow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.05), mat(0xffd166));
      bow.position.set(0, 0.35, 0.04);
      g.add(dress, head, bunL, bunR, bow);
      break;
    }
    case 'robot': {
      const steel = mat(0x457b9d, { metalness: 0.65, roughness: 0.3 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.18), steel);
      body.position.y = 0.05;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.18), steel);
      head.position.y = 0.28;
      const eyeMat = mat(0xffd166, { emissive: 0xffb703, emissiveIntensity: 0.7 });
      for (const ex of [-0.055, 0.055]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), eyeMat);
        eye.position.set(ex, 0.29, 0.095);
        g.add(eye);
      }
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 6), mat(0xe63946));
      ant.position.y = 0.42;
      const key = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 10), mat(0xffd166, { metalness: 0.6 }));
      key.position.set(0, 0.06, -0.14);
      g.add(body, head, ant, key);
      break;
    }
    case 'drum': {
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.24, 16), mat(0xd62828, { roughness: 0.48 }));
      const skin = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.26, 16), mat(0xfdf4e3, { roughness: 0.85 }));
      const rimT = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.028, 8, 16), mat(0xffd166, { metalness: 0.5 }));
      rimT.rotation.x = Math.PI / 2;
      rimT.position.y = 0.12;
      const rimB = rimT.clone();
      rimB.position.y = -0.12;
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 6), mat(0xb07a44));
      stick.rotation.z = Math.PI / 2 - 0.25;
      stick.position.set(0, 0.16, 0);
      g.add(shell, skin, rimT, rimB, stick);
      break;
    }
    case 'music_box': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.28), mat(0x9b5de5, { roughness: 0.45 }));
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.3), mat(0xffd166, { metalness: 0.5 }));
      lid.position.y = 0.11;
      const fig = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 10), mat(0xf15bb5));
      fig.position.y = 0.22;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), mat(0xffcfa8));
      head.position.y = 0.34;
      g.add(box, lid, fig, head);
      break;
    }
    case 'nutcracker': {
      const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.26, 12), mat(0xc1121f));
      coat.position.y = 0.02;
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.05, 12), mat(0x212529));
      belt.position.y = -0.02;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mat(0xffcfa8));
      head.position.y = 0.22;
      const beard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.05), mat(0xf8f9fa));
      beard.position.set(0, 0.17, 0.09);
      const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.18, 12), mat(0x212529));
      hat.position.y = 0.36;
      const goldBand = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.04, 12), mat(0xffd166, { metalness: 0.5 }));
      goldBand.position.y = 0.29;
      g.add(coat, belt, head, beard, hat, goldBand);
      break;
    }
    case 'jack_in_box': {
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.28), mat(0x2b9348, { roughness: 0.5 }));
      cube.position.y = -0.02;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.06, 0.29), mat(0xffd166));
      stripe.position.y = -0.02;
      const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.16, 8), mat(0xdbe4ee, { metalness: 0.7 }));
      coil.position.y = 0.18;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mat(0xffcfa8));
      head.position.y = 0.3;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 8), mat(0xe63946));
      cap.position.y = 0.42;
      g.add(cube, stripe, coil, head, cap);
      break;
    }
    default: {
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), mat(0xffd166)));
    }
  }

  enableShadows(g);
  if (GLB_OVERRIDES[itemId]) {
    tryAttachGLB(itemId, g, { targetHeight: 0.56, centerY: true });
  }
  return g;
}

export function createElf3D() {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  // Tunic torso (chunky flared cone)
  const tunicMat = mat(0x2b9348, { roughness: 0.78 });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.66, 16), tunicMat);
  torso.position.y = 0.64;
  bodyGroup.add(torso);

  // Collar trim
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.055, 8, 16), mat(0x38b000));
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.95;
  bodyGroup.add(collar);

  // Belt & gold buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.11, 16), mat(0x3d2210));
  belt.position.y = 0.52;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.13, 0.08), mat(0xffd166, { metalness: 0.55, roughness: 0.3 }));
  buckle.position.set(0, 0.52, 0.36);
  bodyGroup.add(belt, buckle);

  // Legs with hip pivots
  const legMat = mat(0xd62828, { roughness: 0.75 });
  const bootMat = mat(0x5c3419, { roughness: 0.7 });
  const makeLeg = (xOff) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOff, 0.34, 0);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.08, 0.24, 10), legMat);
    leg.position.y = -0.12;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.24), bootMat);
    boot.position.set(0, -0.26, 0.04);
    pivot.add(leg, boot);
    bodyGroup.add(pivot);
    return pivot;
  };
  const leftLeg = makeLeg(-0.15);
  const rightLeg = makeLeg(0.15);

  // Arms with shoulder pivots
  const sleeveMat = mat(0xd62828, { roughness: 0.75 });
  const cuffMat = mat(0xf8f9fa, { roughness: 0.85 });
  const skinMat = mat(0xffcfa8, { roughness: 0.75 });
  const makeArm = (xOff, tiltZ) => {
    const pivot = new THREE.Group();
    pivot.position.set(xOff, 0.88, 0);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.32, 10), sleeveMat);
    sleeve.position.y = -0.16;
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 10), cuffMat);
    cuff.position.y = -0.29;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), skinMat);
    hand.position.y = -0.36;
    pivot.add(sleeve, cuff, hand);
    pivot.rotation.z = tiltZ;
    bodyGroup.add(pivot);
    return pivot;
  };
  const leftArm = makeArm(-0.34, -0.22);
  const rightArm = makeArm(0.34, 0.22);

  // Chibi Animal Crossing head
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.32;
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.4, 20, 16), skinMat);
  headGroup.add(head);

  // Pointed ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 8), skinMat);
    ear.position.set(side * 0.42, 0.02, 0);
    ear.rotation.z = -side * 1.25;
    headGroup.add(ear);
  }

  // Shiny dark eyes + white highlights + rosy cheeks + button nose
  const eyeMat = mat(0x1f140e, { roughness: 0.25 });
  const shineMat = mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.35 });
  const cheekMat = mat(0xff8fa3, { roughness: 0.85 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), eyeMat);
    eye.position.set(side * 0.14, 0.02, 0.355);
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), shineMat);
    shine.position.set(side * 0.155, 0.045, 0.405);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), cheekMat);
    cheek.scale.set(1.2, 0.7, 0.4);
    cheek.position.set(side * 0.23, -0.08, 0.32);
    headGroup.add(eye, shine, cheek);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), mat(0xf4a27e));
  nose.position.set(0, -0.04, 0.395);
  headGroup.add(nose);

  // Hair tuft
  const hairMat = mat(0x6f3e1e, { roughness: 0.85 });
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.39, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
  hairBack.rotation.x = -0.35;
  headGroup.add(hairBack);

  // Santa hat with white fur brim & bobbing pom-pom
  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.09, 10, 20), cuffMat);
  hatBrim.rotation.x = Math.PI / 2 - 0.15;
  hatBrim.position.set(0, 0.22, -0.02);
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.64, 16), mat(0xd62828, { roughness: 0.8 }));
  hatCone.position.set(0, 0.5, -0.08);
  hatCone.rotation.x = -0.28;
  const hatPom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), cuffMat);
  hatPom.position.set(0, 0.77, -0.2);
  headGroup.add(hatBrim, hatCone, hatPom);

  // Woven wicker basket ("cestinha") carried in front of the elf
  const basketGroup = new THREE.Group();
  basketGroup.position.set(0, 0.56, 0.54);
  basketGroup.userData.keepOnGLB = true;
  bodyGroup.add(basketGroup);

  const wickerMat = mat(0xc88d4b, { roughness: 0.85 });
  const wickerDarkMat = mat(0x7f4f24, { roughness: 0.8 });
  const handleMat = mat(0x8c5523, { roughness: 0.78 });

  const basketBody = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.23, 0.28, 16), wickerMat);
  const basketBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 14), wickerDarkMat);
  basketBase.position.y = -0.11;
  const basketRim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.045, 8, 18), wickerDarkMat);
  basketRim.rotation.x = Math.PI / 2;
  basketRim.position.y = 0.13;
  const basketHandle = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 8, 16, Math.PI), handleMat);
  basketHandle.position.y = 0.12;
  basketGroup.add(basketBody, basketBase, basketRim, basketHandle);

  // Anchor for live 3D held items sitting inside the basket
  const holdAnchor = new THREE.Group();
  holdAnchor.position.set(0, 0.14, 0);
  holdAnchor.userData.keepOnGLB = true;
  basketGroup.add(holdAnchor);

  enableShadows(group);

  const rig = {
    group,
    bodyGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    hatPom,
    holdAnchor,
    basketGroup,
    heldItemsKey: '',
    mixer: null,
    idleAction: null,
    walkAction: null,
    activeAnim: null,
    usingGLB: false,
  };

  tryAttachGLB('elf', bodyGroup, {
    targetHeight: 1.88,
    onLoaded: (model, animations) => {
      rig.usingGLB = true;
      if (animations.length > 0) {
        const mixer = new THREE.AnimationMixer(model);
        const idleClip = animations.find((c) => /idle/i.test(c.name)) || null;
        const walkClip = animations.find((c) => /walk|run/i.test(c.name)) || animations[0];

        rig.mixer = mixer;
        if (walkClip) {
          rig.walkAction = mixer.clipAction(walkClip);
          rig.walkAction.timeScale = 1.65;
        }
        if (idleClip) {
          rig.idleAction = mixer.clipAction(idleClip);
          rig.idleAction.play();
          rig.activeAnim = 'idle';
        } else if (rig.walkAction) {
          rig.walkAction.play();
          rig.activeAnim = 'walk';
        }
      }
    },
  });

  return rig;
}

export function createDeliveryCottage3D() {
  const g = new THREE.Group();

  // Stone foundation
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.35, 2.3), mat(0x8a95a5, { roughness: 0.85 }));
  base.position.y = 0.175;
  g.add(base);

  // Warm red timber walls
  const walls = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.55, 2.1), mat(0xc1121f, { roughness: 0.78 }));
  walls.position.y = 1.1;
  g.add(walls);

  // Timber corner beams
  const timberMat = mat(0x6b3e1b);
  for (const bx of [-1.46, 1.46]) {
    for (const bz of [-1.02, 1.02]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.6, 0.16), timberMat);
      post.position.set(bx, 1.12, bz);
      g.add(post);
    }
  }

  // Overhanging pitched snowy roof
  const snowMat = mat(0xf4f9fd, { roughness: 0.88 });
  const roofUnderMat = mat(0x5c3419);
  for (const side of [-1, 1]) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.14, 1.48), roofUnderMat);
    plank.position.set(0, 2.28, side * 0.62);
    plank.rotation.x = side * 0.56;
    const snowSlab = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.16, 1.52), snowMat);
    snowSlab.position.set(0, 2.38, side * 0.62);
    snowSlab.rotation.x = side * 0.56;
    g.add(plank, snowSlab);
  }
  // Gable infill
  const gable = new THREE.Mesh(new THREE.ConeGeometry(1.52, 0.9, 4), mat(0x9c6644));
  gable.rotation.y = Math.PI / 4;
  gable.scale.set(1.38, 1, 0.98);
  gable.position.y = 2.25;
  g.add(gable);

  // Brick chimney
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.95, 0.45), mat(0x9e3b33));
  chimney.position.set(-0.95, 2.7, -0.45);
  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.54), snowMat);
  chimneyCap.position.set(-0.95, 3.18, -0.45);
  const chimneyTop = new THREE.Object3D();
  chimneyTop.position.set(-0.95, 3.3, -0.45);
  chimneyTop.userData.keepOnGLB = true;
  g.add(chimney, chimneyCap, chimneyTop);
  g.userData.chimneyTop = chimneyTop;

  // Double wooden doors + wreath + candy-cane porch pillars
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.08, 0.12), mat(0x8b4e24));
  door.position.set(0, 0.88, 1.04);
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 16), mat(0x2b9348));
  wreath.position.set(0, 1.15, 1.13);
  const bow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.06), mat(0xe63946));
  bow.position.set(0, 0.94, 1.15);
  g.add(door, wreath, bow);

  for (const px of [-0.62, 0.62]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.38, 10), mat(0xffffff));
    pillar.position.set(px, 1.04, 1.15);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.25, 10), mat(0xe63946));
    stripe.position.set(px, 1.04, 1.15);
    g.add(pillar, stripe);
  }

  // Porch steps
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.16, 0.45), mat(0x9c6644));
  step1.position.set(0, 0.08, 1.32);
  g.add(step1);

  // Glowing golden lantern
  const lantern = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.24, 0.18),
    mat(0xffd166, { emissive: 0xffb703, emissiveIntensity: 0.9 })
  );
  lantern.position.set(0.75, 1.38, 1.2);
  g.add(lantern);

  // Warm glowing paned windows
  const winMat = mat(0xffe599, { emissive: 0xffb703, emissiveIntensity: 0.75 });
  for (const wx of [-0.95, 0.95]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.46, 0.1), winMat);
    win.position.set(wx, 1.18, 1.04);
    g.add(win);
  }

  // Wrapped gifts by porch
  const gift1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.32), mat(0x2a9d8f));
  gift1.position.set(-0.98, 0.24, 1.32);
  const gift2 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.26), mat(0xe63946));
  gift2.position.set(0.96, 0.22, 1.32);
  g.add(gift1, gift2);

  return enableShadows(g);
}

export function createSleigh3D() {
  const g = new THREE.Group();
  const goldMat = mat(0xffd166, { metalness: 0.55, roughness: 0.32 });
  const redMat = mat(0xc1121f, { roughness: 0.45 });

  // Curved runners
  for (const rz of [-0.6, 0.6]) {
    const runner = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.09, 0.09), goldMat);
    runner.position.set(0, 0.1, rz);
    const tip = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 8, 12, Math.PI), goldMat);
    tip.position.set(1.02, 0.32, rz);
    tip.rotation.z = -Math.PI / 2;
    g.add(runner, tip);
  }

  // Sleigh body & seat
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.65, 1.2), redMat);
  body.position.set(-0.05, 0.52, 0);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.55, 1.24), redMat);
  back.position.set(-0.82, 0.92, 0);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.2, 1.05), mat(0x2b9348));
  seat.position.set(0.2, 0.72, 0);

  // Bulging gift sack
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), mat(0xd4a373));
  sack.position.set(-0.4, 0.98, 0);
  const gift = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), mat(0x3b82f6));
  gift.position.set(-0.3, 1.35, 0.14);

  g.add(body, back, seat, sack, gift);
  enableShadows(g);
  tryAttachGLB('sleigh', g, { targetHeight: 2.4 });
  return g;
}

export function createStationModel3D(stationDef) {
  const group = new THREE.Group();
  group.userData.stationId = stationDef.id;

  // Floor highlight ring (hover / ready)
  const ringGeom = new THREE.RingGeometry(0.88, 1.08, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
  });
  const ringMesh = new THREE.Mesh(ringGeom, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.05;
  ringMesh.userData.keepOnGLB = true;
  group.add(ringMesh);
  group.userData.ringMesh = ringMesh;

  // Generous invisible raycast hitbox
  const hitW = stationDef.type === 'sleigh' ? 3.4 : 1.95;
  const hitH = stationDef.type === 'sleigh' ? 2.8 : 2.1;
  const hitD = stationDef.type === 'sleigh' ? 2.6 : 1.95;
  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(hitW, hitH, hitD),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitbox.position.y = hitH / 2;
  hitbox.userData.stationId = stationDef.id;
  hitbox.userData.keepOnGLB = true;
  group.add(hitbox);
  group.userData.hitbox = hitbox;

  const modelRoot = new THREE.Group();
  group.add(modelRoot);

  if (stationDef.type === 'sleigh') {
    const cottage = createDeliveryCottage3D();
    modelRoot.add(cottage);
    group.userData.chimneyTop = cottage.userData.chimneyTop;
    tryAttachGLB('delivery_house', modelRoot, { targetHeight: 4.5 });
    return group;
  }

  const woodDark = mat(0x6b3e1b);
  const woodMid = mat(0xa66d3b);
  const woodLight = mat(0xd4a373);

  const addTableBase = (w = 1.45, h = 0.72, d = 1.05, topMat = woodMid) => {
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), topMat);
    top.position.y = h;
    modelRoot.add(top);
    for (const lx of [-w / 2 + 0.14, w / 2 - 0.14]) {
      for (const lz of [-d / 2 + 0.14, d / 2 - 0.14]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.14), woodDark);
        leg.position.set(lx, h / 2, lz);
        modelRoot.add(leg);
      }
    }
  };

  if (stationDef.id === 'wood_source' || stationDef.output === 'wood') {
    // Timber firewood rack with stacked logs
    for (const px of [-0.58, 0.58]) {
      for (const pz of [-0.36, 0.36]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 0.12), woodDark);
        post.position.set(px, 0.475, pz);
        modelRoot.add(post);
      }
    }
    const logMat = mat(0x8b4e24);
    const endMat = mat(0xdeb17b);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3 - (row % 2); col++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.05, 10), logMat);
        log.rotation.z = Math.PI / 2;
        log.position.set(0, 0.2 + row * 0.24, -0.28 + col * 0.28 + (row % 2) * 0.14);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.07, 10), endMat);
        cap.rotation.z = Math.PI / 2;
        cap.position.copy(log.position);
        modelRoot.add(log, cap);
      }
    }
    tryAttachGLB('wood_source', modelRoot, { targetHeight: 1.87 });
  } else if (stationDef.id === 'paint_source') {
    addTableBase(1.4, 0.68, 0.98, woodLight);
    const colors = [0xe63946, 0x3b82f6, 0xffd166];
    colors.forEach((col, i) => {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.26, 12), mat(0xcfd8dc, { metalness: 0.4 }));
      can.position.set(-0.38 + i * 0.38, 0.86, (i % 2 === 0 ? -0.1 : 0.12));
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 12), mat(col, { roughness: 0.3 }));
      top.position.set(can.position.x, 0.99, can.position.z);
      modelRoot.add(can, top);
    });
    tryAttachGLB('paint_source', modelRoot, { targetHeight: 1.21 });
  } else if (stationDef.id === 'fabric_source') {
    // Cozy woven basket with colorful rolled fabrics
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.48, 0.62, 16), mat(0xb07a44, { roughness: 0.88 }));
    basket.position.y = 0.31;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.07, 8, 18), woodDark);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.62;
    modelRoot.add(basket, rim);
    const fabricCols = [0x3b82f6, 0xe63946, 0xfdf4e3, 0x52b788];
    fabricCols.forEach((col, i) => {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.54, 10), mat(col, { roughness: 0.85 }));
      roll.position.set(-0.22 + (i % 2) * 0.4, 0.68 + Math.floor(i / 2) * 0.08, -0.15 + Math.floor(i / 2) * 0.32);
      roll.rotation.set(0.3, i * 0.5, 0.25);
      modelRoot.add(roll);
    });
    tryAttachGLB('fabric_source', modelRoot, { targetHeight: 1.58 });
  } else if (stationDef.id === 'spring_source') {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.72, 1.05), woodMid);
    crate.position.y = 0.36;
    const metal = mat(0xdbe4ee, { metalness: 0.75, roughness: 0.25 });
    const brass = mat(0xffd166, { metalness: 0.7, roughness: 0.3 });
    modelRoot.add(crate);
    for (let i = 0; i < 4; i++) {
      const spring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, 8, 14), i % 2 === 0 ? metal : brass);
      spring.position.set(-0.25 + (i % 2) * 0.5, 0.76, -0.2 + Math.floor(i / 2) * 0.4);
      spring.rotation.x = Math.PI / 2 - 0.3;
      modelRoot.add(spring);
    }
    tryAttachGLB('spring_source', modelRoot, { targetHeight: 1.52 });
  } else if (stationDef.type === 'processor' && stationDef.kind === 'carpentry') {
    addTableBase(1.58, 0.72, 1.08, woodLight);
    const sawBlade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.04, 18),
      mat(0xe2e8f0, { metalness: 0.75, roughness: 0.25 })
    );
    sawBlade.rotation.x = Math.PI / 2;
    sawBlade.position.set(-0.15, 0.88, 0);
    const vise = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.28), mat(0xd62828));
    vise.position.set(0.55, 0.82, 0.35);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.09, 0.26), woodMid);
    plank.position.set(0.35, 0.83, -0.15);
    modelRoot.add(sawBlade, vise, plank);
    group.userData.sawBlade = sawBlade;
    tryAttachGLB('carpentry', modelRoot, { targetHeight: 1.85, rotationY: -1.717 });
  } else if (stationDef.type === 'processor' && stationDef.kind === 'sewing') {
    addTableBase(1.5, 0.72, 1.02, woodMid);
    const machineRed = mat(0xd62828, { roughness: 0.38 });
    const sewBase = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.1, 0.38), machineRed);
    sewBase.position.set(0, 0.82, -0.05);
    const sewPillar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.45, 0.22), machineRed);
    sewPillar.position.set(0.24, 1.08, -0.05);
    const sewArm = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.18, 0.22), machineRed);
    sewArm.position.set(0.02, 1.24, -0.05);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 8, 16), mat(0xffd166, { metalness: 0.6 }));
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(0.36, 1.24, -0.05);
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 6), mat(0xf8f9fa, { metalness: 0.8 }));
    needle.position.set(-0.24, 1.04, -0.05);
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.38), mat(0x3b82f6));
    cloth.position.set(-0.24, 0.84, 0.14);
    modelRoot.add(sewBase, sewPillar, sewArm, wheel, needle, cloth);
    group.userData.needle = needle;
    tryAttachGLB('sewing', modelRoot, { targetHeight: 1.9 });
  } else if (stationDef.type === 'assembly') {
    addTableBase(1.68, 0.74, 1.15, mat(0x2b9348, { roughness: 0.75 }));
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.04, 0.96), woodLight);
    board.position.y = 0.82;
    const blueprint = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, 0.48), mat(0x3b82f6));
    blueprint.position.set(-0.1, 0.85, 0.06);
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.06, 10), mat(0xffd166, { metalness: 0.6 }));
    lampBase.position.set(-0.62, 0.86, -0.32);
    const lampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8), mat(0xffd166, { metalness: 0.6 }));
    lampArm.position.set(-0.62, 1.08, -0.32);
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.15, 0.2, 10),
      mat(0xffd166, { emissive: 0xffb703, emissiveIntensity: 0.55 })
    );
    lampShade.position.set(-0.52, 1.24, -0.25);
    lampShade.rotation.z = -0.5;
    modelRoot.add(board, blueprint, lampBase, lampArm, lampShade);

    const tableAnchor = new THREE.Group();
    tableAnchor.position.set(0.12, 1.28, 0.05);
    tableAnchor.userData.keepOnGLB = true;
    group.add(tableAnchor);
    group.userData.tableAnchor = tableAnchor;
    tryAttachGLB('assembly', modelRoot, { targetHeight: 1.72 });
  } else if (stationDef.type === 'trash') {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.4, 0.82, 14), woodMid);
    barrel.position.y = 0.41;
    const hoopMat = mat(0x495057, { metalness: 0.65 });
    for (const hy of [0.2, 0.65]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.035, 8, 16), hoopMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = hy;
      modelRoot.add(hoop);
    }
    const scrap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.35, 0.1), woodLight);
    scrap.position.set(0.1, 0.86, 0);
    scrap.rotation.z = 0.35;
    modelRoot.add(barrel, scrap);
    tryAttachGLB('trash', modelRoot, { targetHeight: 1.38 });
  }

  enableShadows(modelRoot);
  return group;
}

function createSnowyPine3D(scale = 1, seed = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.85, 8), mat(0x5c3419));
  trunk.position.y = 0.425;
  g.add(trunk);

  const pineMat = mat(0x2b5e47, { roughness: 0.88 });
  const snowMat = mat(0xf4f9fd, { roughness: 0.9 });
  const tiers = [
    { y: 1.05, r: 0.95, h: 1.15 },
    { y: 1.75, r: 0.74, h: 1.0 },
    { y: 2.38, r: 0.52, h: 0.85 },
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 12), pineMat);
    cone.position.y = t.y;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(t.r * 0.74, t.h * 0.56, 12), snowMat);
    cap.position.y = t.y + t.h * 0.24;
    g.add(cone, cap);
  }

  // Tiny glowing fairy light bulbs
  const lightCols = [0xffd166, 0xff6b6b, 0x72efdd];
  for (let i = 0; i < 4; i++) {
    const col = lightCols[(i + seed) % lightCols.length];
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 6, 6),
      mat(col, { emissive: col, emissiveIntensity: 0.95 })
    );
    const angle = i * 1.6 + seed;
    const rad = 0.45 + (3 - i) * 0.1;
    bulb.position.set(Math.cos(angle) * rad, 0.85 + i * 0.45, Math.sin(angle) * rad);
    g.add(bulb);
  }

  g.scale.setScalar(scale);
  enableShadows(g);
  tryAttachGLB('pine_tree', g, { targetHeight: 3.45 });
  return g;
}

function createFenceLine3D(x1, z1, x2, z2, candyCane = false) {
  const g = new THREE.Group();
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);

  const railMat = mat(candyCane ? 0xd62828 : 0x7f4f24);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, len), railMat);
  rail.position.set((x1 + x2) / 2, 0.38, (z1 + z2) / 2);
  rail.rotation.y = angle;
  g.add(rail);

  const posts = Math.max(3, Math.floor(len / 0.85));
  const snowMat = mat(0xf4f9fd);
  for (let i = 0; i <= posts; i++) {
    const t = i / posts;
    const px = x1 + dx * t;
    const pz = z1 + dz * t;
    const pCol = candyCane ? (i % 2 === 0 ? 0xffffff : 0xd62828) : 0x9c6644;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.56, 8), mat(pCol));
    post.position.set(px, 0.28, pz);
    g.add(post);
    if (!candyCane) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), snowMat);
      cap.scale.y = 0.55;
      cap.position.set(px, 0.57, pz);
      g.add(cap);
    }
  }
  return enableShadows(g);
}

function createSnowman3D() {
  const g = new THREE.Group();
  const snowMat = mat(0xffffff, { roughness: 0.9 });
  const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), snowMat);
  b1.position.y = 0.36;
  const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.29, 12, 10), snowMat);
  b2.position.y = 0.88;
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.055, 8, 14), mat(0xe63946));
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 0.68;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 6), mat(0xf77f00));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.88, 0.34);
  g.add(b1, b2, scarf, nose);
  return enableShadows(g);
}

function createStreetLamp3D() {
  const g = new THREE.Group();
  const iron = mat(0x2b2d42, { metalness: 0.5, roughness: 0.45 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.9, 8), iron);
  pole.position.y = 0.95;
  const glow = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.34, 0.28),
    mat(0xffd166, { emissive: 0xffb703, emissiveIntensity: 0.95 })
  );
  glow.position.y = 2.02;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.2, 4), iron);
  cap.rotation.y = Math.PI / 4;
  cap.position.y = 2.28;
  g.add(pole, glow, cap);
  return enableShadows(g);
}

export function createEnvironment3D(textureLoader = null) {
  const env = new THREE.Group();

  // Snowy village ground plane
  const snowGround = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 42),
    mat(0xe5f1f8, { roughness: 0.95 })
  );
  snowGround.rotation.x = -Math.PI / 2;
  snowGround.receiveShadow = true;
  env.add(snowGround);

  // Rolling snowy horizon hills pushed well behind the village so cottage & sleigh sit cleanly on flat snow
  const hillMat = mat(0xf1f8fc, { roughness: 0.95 });
  for (const [hx, hz, rx] of [[-14, -20.5, 8.5], [0, -22, 10], [14, -20.5, 8.5]]) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(rx, 18, 12), hillMat);
    hill.scale.set(1.5, 0.44, 0.85);
    hill.position.set(hx, -0.2, hz);
    hill.receiveShadow = true;
    env.add(hill);
  }

  // Wood plank texture for the 3 work decks — starts with warm wood color immediately
  // so the floor is NEVER black/invisible while floor_tile.png downloads on mobile
  const deckTopMat = new THREE.MeshStandardMaterial({
    color: 0xc88c52,
    roughness: 0.8,
    metalness: 0.04,
  });
  if (textureLoader) {
    const texPromise = new Promise((resolve) => {
      textureLoader.load(
        './assets/floor_tile.png',
        (woodTex) => {
          woodTex.wrapS = THREE.RepeatWrapping;
          woodTex.wrapT = THREE.RepeatWrapping;
          woodTex.repeat.set(3, 2);
          woodTex.colorSpace = THREE.SRGBColorSpace;
          deckTopMat.map = woodTex;
          deckTopMat.color.setHex(0xffffff);
          deckTopMat.needsUpdate = true;
          resolve();
        },
        undefined,
        () => resolve()
      );
    });
    pendingAttachments.push(texPromise);
  }

  const addWoodenDeck = (gx1, gy1, gx2, gy2) => {
    const p1 = gridToWorld(gx1, gy1);
    const p2 = gridToWorld(gx2, gy2);
    const w = p2.x - p1.x;
    const d = p2.z - p1.z;
    const cx = (p1.x + p2.x) / 2;
    const cz = (p1.z + p2.z) / 2;

    const rim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.14, d + 0.24), mat(0x6b3e1b));
    rim.position.set(cx, 0.07, cz);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), deckTopMat);
    top.position.set(cx, 0.08, cz);
    rim.receiveShadow = true;
    top.receiveShadow = true;
    env.add(rim, top);
    return { p1, p2 };
  };

  // Three wooden work decks (front edge of wood deck kept open so elf never clips a fence)
  addWoodenDeck(0.35, 1.85, 2.88, 3.85);

  const ur = addWoodenDeck(5.2, 2.2, 8.8, 3.85);
  env.add(createFenceLine3D(ur.p2.x, ur.p1.z + 0.2, ur.p2.x, ur.p2.z - 0.2, true));

  const low = addWoodenDeck(-0.25, 5.35, 7.65, 8.25);
  env.add(createFenceLine3D(low.p1.x + 0.2, low.p2.z, low.p2.x - 0.2, low.p2.z, false));

  // Rounded 3D Cobblestone Crossroads (batched into 1 InstancedMesh draw call for high FPS!)
  const stonePalette = [0x9aa6b4, 0x8c99a8, 0xabb6c2, 0x7e8c9c];
  const stoneInstances = [];
  const collectCobblestones = (gx1, gy1, gx2, gy2, seedBase) => {
    const p1 = gridToWorld(gx1, gy1);
    const p2 = gridToWorld(gx2, gy2);
    const cols = Math.max(2, Math.floor((p2.x - p1.x) / 0.65));
    const rows = Math.max(2, Math.floor((p2.z - p1.z) / 0.65));
    const cw = (p2.x - p1.x) / cols;
    const cd = (p2.z - p1.z) / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const s = seedBase + r * 31 + c * 17;
        const sx = p1.x + (c + 0.5) * cw + (seededRand(s) - 0.5) * cw * 0.18;
        const sz = p1.z + (r + 0.5) * cd + (seededRand(s + 1) - 0.5) * cd * 0.18;
        const col = stonePalette[Math.floor(seededRand(s + 2) * stonePalette.length)];
        stoneInstances.push({ sx, sz, scaleX: cw * 0.42, scaleZ: cd * 0.42, col });
      }
    }
  };

  collectCobblestones(2.98, 1.85, 4.02, 4.0, 100);
  collectCobblestones(-0.6, 3.98, 10.6, 5.12, 300);
  collectCobblestones(7.75, 5.05, 8.55, 9.6, 700);

  if (stoneInstances.length > 0) {
    const stoneGeo = new THREE.CylinderGeometry(0.95, 1.05, 0.08, 8);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.05 });
    const stoneMesh = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneInstances.length);
    const dummy = new THREE.Object3D();
    const colorObj = new THREE.Color();
    for (let i = 0; i < stoneInstances.length; i++) {
      const it = stoneInstances[i];
      dummy.position.set(it.sx, 0.04, it.sz);
      dummy.scale.set(it.scaleX, 1, it.scaleZ);
      dummy.updateMatrix();
      stoneMesh.setMatrixAt(i, dummy.matrix);
      colorObj.setHex(it.col);
      stoneMesh.setColorAt(i, colorObj);
    }
    stoneMesh.instanceMatrix.needsUpdate = true;
    if (stoneMesh.instanceColor) stoneMesh.instanceColor.needsUpdate = true;
    stoneMesh.receiveShadow = true;
    env.add(stoneMesh);
  }

  // Decorative Top-Right Sleigh Paddock
  const pad1 = gridToWorld(7.15, 0.85);
  const pad2 = gridToWorld(9.35, 2.0);
  env.add(createFenceLine3D(pad1.x, pad1.z, pad2.x, pad1.z, false));
  env.add(createFenceLine3D(pad1.x, pad1.z, pad1.x, pad2.z, false));
  env.add(createFenceLine3D(pad2.x, pad1.z, pad2.x, pad2.z, false));

  const sleigh = createSleigh3D();
  const sPos = gridToWorld(8.25, 1.48);
  sleigh.position.set(sPos.x, 0, sPos.z);
  sleigh.rotation.y = -0.35;
  env.add(sleigh);

  // Full Perimeter Snowy Pine Forest surrounding the entire village
  const addPine = (gx, gy, sc, seed) => {
    const tp = gridToWorld(gx, gy);
    const tree = createSnowyPine3D(sc, seed);
    tree.position.set(tp.x, 0, tp.z);
    env.add(tree);
  };

  // Back forest: 2 lush staggered rows across the full horizon
  for (let gx = -3.4; gx <= 13.4; gx += 1.3) {
    const idx = Math.abs(Math.round(gx * 4));
    // Deep back row (also stands behind the central cottage roof!)
    addPine(gx + 0.5, -0.85, 1.15 + (idx % 3) * 0.1, idx + 11);
    // Front horizon row (leaving a clean clearing right around the cottage walls)
    if (gx > 1.8 && gx < 5.0) continue;
    addPine(gx, 0.05, 0.96 + (idx % 2) * 0.14, idx + 3);
  }

  // Left forest flank (2 staggered columns framing the left edge)
  for (let gy = 1.0; gy <= 8.8; gy += 1.25) {
    const idx = Math.round(gy * 5);
    // Keep a cozy gap on the inner column right where the cobblestone road enters (gy ~ 4.0..5.1)
    if (!(gy > 3.7 && gy < 5.3)) {
      addPine(-0.75, gy, 0.92 + (idx % 2) * 0.14, idx + 30);
    }
    addPine(-2.05, gy + 0.45, 1.08 + (idx % 3) * 0.09, idx + 50);
  }

  // Right forest flank (2 staggered columns framing the right edge)
  for (let gy = 1.0; gy <= 8.8; gy += 1.25) {
    const idx = Math.round(gy * 5);
    if (!(gy > 3.7 && gy < 5.3)) {
      addPine(10.75, gy, 0.92 + (idx % 2) * 0.14, idx + 70);
    }
    addPine(12.05, gy + 0.45, 1.08 + (idx % 3) * 0.09, idx + 90);
  }

  // Bottom foreground border (framing left & right of the lower cobblestone exit path)
  for (let gx = -1.6; gx <= 11.6; gx += 1.4) {
    if (gx > 6.1 && gx < 8.1) continue; // Keep lower-right cobblestone path open
    const idx = Math.abs(Math.round(gx * 3));
    addPine(gx, 9.25 + (idx % 2) * 0.35, 0.88 + (idx % 2) * 0.14, idx + 120);
  }

  // Streetlamps flanking the main cobblestone avenue & courtyard corners
  for (const [gx, gy] of [
    [0.15, 3.85],
    [4.42, 3.85],
    [9.85, 3.85],
    [0.35, 5.35],
    [6.55, 5.35],
  ]) {
    const lp = gridToWorld(gx, gy);
    const lamp = createStreetLamp3D();
    lamp.position.set(lp.x, 0, lp.z);
    env.add(lamp);
  }

  // Festive holly snow-bushes & wrapped gift clusters to fill empty snow edges
  const addHollyBush = (gx, gy, sc = 1) => {
    const p = gridToWorld(gx, gy);
    const g = new THREE.Group();
    const leafMat = mat(0x235c3f, { roughness: 0.88 });
    const snowMat = mat(0xf6fbff, { roughness: 0.92 });
    const berryMat = mat(0xe63946, { roughness: 0.4 });
    const m1 = new THREE.Mesh(new THREE.SphereGeometry(0.42 * sc, 10, 8), leafMat);
    m1.scale.set(1.2, 0.78, 1.1);
    m1.position.y = 0.28 * sc;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32 * sc, 8, 6), snowMat);
    cap.scale.set(1.1, 0.42, 1.0);
    cap.position.y = 0.52 * sc;
    g.add(m1, cap);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.055 * sc, 6, 6), berryMat);
      b.position.set((i - 1) * 0.14 * sc, 0.36 * sc, 0.36 * sc);
      g.add(b);
    }
    g.position.set(p.x, 0, p.z);
    env.add(enableShadows(g));
  };

  const addWrappedGift = (gx, gy, w, h, col, ribbonCol = 0xffd166, rotY = 0) => {
    const p = gridToWorld(gx, gy);
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat(col, { roughness: 0.65 }));
    box.position.y = h / 2;
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, h + 0.02, w * 0.2), mat(ribbonCol));
    r1.position.y = h / 2;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.2, h + 0.02, w + 0.03), mat(ribbonCol));
    r2.position.y = h / 2;
    g.add(box, r1, r2);
    g.position.set(p.x, 0, p.z);
    g.rotation.y = rotY;
    env.add(enableShadows(g));
  };

  // Candy-cane entrance posts flanking Delivery House
  for (const gx of [2.45, 4.55]) {
    const cp = gridToWorld(gx, 2.05);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.05, 10), mat(0xd62828));
    post.position.set(cp.x, 0.525, cp.z);
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.03, 6, 12), mat(0xffffff));
    stripe.rotation.x = Math.PI / 2;
    stripe.position.set(cp.x, 0.72, cp.z);
    const topBall = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), mat(0xffd166, { emissive: 0xffb703, emissiveIntensity: 0.45 }));
    topBall.position.set(cp.x, 1.1, cp.z);
    env.add(enableShadows(post), stripe, topBall);
  }

  // Bushes & gift piles tucked around courtyard corners
  for (const [gx, gy, sc] of [
    [0.15, 1.65, 1.1],
    [2.1, 1.55, 0.95],
    [4.9, 1.55, 0.95],
    [6.75, 1.55, 1.05],
    [9.65, 3.6, 1.0],
    [0.2, 7.9, 1.1],
    [6.25, 8.2, 1.0],
    [7.85, 5.55, 1.05],
    [9.55, 5.65, 1.1],
  ]) {
    addHollyBush(gx, gy, sc);
  }

  addWrappedGift(2.15, 1.95, 0.48, 0.44, 0xe63946, 0xffd166, 0.25);
  addWrappedGift(4.85, 1.95, 0.44, 0.4, 0x2a9d8f, 0xfff3b0, -0.3);
  addWrappedGift(7.35, 2.25, 0.46, 0.42, 0xf77f00, 0xffffff, 0.4);
  addWrappedGift(7.85, 2.3, 0.36, 0.34, 0x9b5de5, 0xffd166, -0.2);

  // Bottom-right snowy nook: fence, snowman, and gift boxes
  const nook1 = gridToWorld(7.65, 5.45);
  const nook2 = gridToWorld(9.45, 8.05);
  env.add(createFenceLine3D(nook1.x, nook2.z, nook2.x, nook2.z, false));

  const sm = createSnowman3D();
  const smPos = gridToWorld(8.9, 7.45);
  sm.position.set(smPos.x, 0, smPos.z);
  sm.rotation.y = -0.45;
  env.add(sm);

  addWrappedGift(8.15, 7.55, 0.5, 0.46, 0xe63946, 0xffd166, 0.15);
  addWrappedGift(8.48, 7.68, 0.42, 0.38, 0x2a9d8f, 0xffffff, -0.35);
  addWrappedGift(8.05, 7.15, 0.38, 0.36, 0x3a86ff, 0xffd166, 0.5);

  return env;
}

/**
 * Cute chibi red-tunic helper elf working at the Assembly bench (with mallet).
 */
export function createAssemblyHelper3D() {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const tunicMat = mat(0xc81d25, { roughness: 0.78 });
  const greenMat = mat(0x267a4e, { roughness: 0.78 });
  const skinMat = mat(0xffcfa8, { roughness: 0.76 });
  const cuffMat = mat(0xf8f9fa, { roughness: 0.85 });
  const leatherMat = mat(0x3d2210, { roughness: 0.75 });
  const goldMat = mat(0xffd166, { metalness: 0.45, roughness: 0.35 });

  // Torso + belt + boots
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.58, 14), tunicMat);
  torso.position.y = 0.56;
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.09, 14), leatherMat);
  belt.position.y = 0.45;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.06), goldMat);
  buckle.position.set(0, 0.45, 0.31);
  bodyGroup.add(torso, belt, buckle);

  for (const sx of [-0.12, 0.12]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.24, 10), greenMat);
    leg.position.set(sx, 0.2, 0);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.2), leatherMat);
    boot.position.set(sx, 0.06, 0.03);
    bodyGroup.add(leg, boot);
  }

  // Left arm
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.29, 0.76, 0);
  const lSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.28, 10), greenMat);
  lSleeve.position.y = -0.14;
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), skinMat);
  lHand.position.y = -0.3;
  leftArm.add(lSleeve, lHand);
  leftArm.rotation.z = -0.25;
  bodyGroup.add(leftArm);

  // Right arm holding a little wooden mallet!
  const rightArm = new THREE.Group();
  rightArm.position.set(0.29, 0.76, 0);
  const rSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.28, 10), greenMat);
  rSleeve.position.y = -0.14;
  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), skinMat);
  rHand.position.y = -0.3;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 8), mat(0x9c6644));
  handle.position.set(0, -0.32, 0.14);
  handle.rotation.x = Math.PI / 2;
  const malletHead = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.18, 10), mat(0x6b3e1b));
  malletHead.position.set(0, -0.32, 0.31);
  malletHead.rotation.z = Math.PI / 2;
  rightArm.add(rSleeve, rHand, handle, malletHead);
  rightArm.rotation.z = 0.2;
  bodyGroup.add(rightArm);

  // Head + pointy ears + rosy cheeks + green Santa hat
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.14;
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 18, 14), skinMat);
  headGroup.add(head);

  const eyeMat = mat(0x1f140e, { roughness: 0.25 });
  const cheekMat = mat(0xff8fa3, { roughness: 0.85 });
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.2, 8), skinMat);
    ear.position.set(side * 0.36, 0.02, 0);
    ear.rotation.z = -side * 1.25;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), eyeMat);
    eye.position.set(side * 0.12, 0.02, 0.31);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), cheekMat);
    cheek.scale.set(1.2, 0.7, 0.4);
    cheek.position.set(side * 0.2, -0.07, 0.28);
    headGroup.add(ear, eye, cheek);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), mat(0xf4a27e));
  nose.position.set(0, -0.03, 0.35);
  headGroup.add(nose);

  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.08, 10, 18), cuffMat);
  hatBrim.rotation.x = Math.PI / 2 - 0.15;
  hatBrim.position.set(0, 0.2, -0.02);
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.31, 0.56, 14), greenMat);
  hatCone.position.set(0, 0.46, -0.06);
  hatCone.rotation.x = -0.25;
  const hatPom = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), cuffMat);
  hatPom.position.set(0, 0.7, -0.17);
  headGroup.add(hatBrim, hatCone, hatPom);

  enableShadows(group);
  return { group, bodyGroup, headGroup, leftArm, rightArm };
}

/**
 * Cute chibi Carpenter Elf (blue tunic, brown leather apron, brass goggles, amber beanie, hand saw).
 */
export function createCarpentryHelper3D() {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const shirtMat = mat(0x2b5c8f, { roughness: 0.78 });
  const apronMat = mat(0x8d5524, { roughness: 0.82 });
  const capMat = mat(0xd97706, { roughness: 0.76 });
  const skinMat = mat(0xffcfa8, { roughness: 0.76 });
  const cuffMat = mat(0xf6efe4, { roughness: 0.86 });
  const leatherMat = mat(0x472814, { roughness: 0.75 });
  const brassMat = mat(0xeab308, { metalness: 0.55, roughness: 0.3 });
  const steelMat = mat(0xcbd5e1, { metalness: 0.65, roughness: 0.28 });

  // Torso + leather apron + front tool pocket
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.36, 0.58, 14), shirtMat);
  torso.position.y = 0.56;
  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.14), apronMat);
  apron.position.set(0, 0.49, 0.24);
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), leatherMat);
  pocket.position.set(0, 0.43, 0.31);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.08, 14), leatherMat);
  belt.position.y = 0.52;
  bodyGroup.add(torso, apron, pocket, belt);

  for (const sx of [-0.12, 0.12]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.072, 0.24, 10), leatherMat);
    leg.position.set(sx, 0.2, 0);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.11, 0.21), mat(0x2e1a0e));
    boot.position.set(sx, 0.06, 0.03);
    bodyGroup.add(leg, boot);
  }

  // Left arm (rolled blue sleeve holding wood steady)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.29, 0.76, 0);
  const lSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.24, 10), shirtMat);
  lSleeve.position.y = -0.12;
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), skinMat);
  lHand.position.y = -0.28;
  leftArm.add(lSleeve, lHand);
  leftArm.rotation.z = -0.22;
  bodyGroup.add(leftArm);

  // Right arm holding a little carpenter hand saw!
  const rightArm = new THREE.Group();
  rightArm.position.set(0.29, 0.76, 0);
  const rSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.24, 10), shirtMat);
  rSleeve.position.y = -0.12;
  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), skinMat);
  rHand.position.y = -0.28;
  const sawHandle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.1), mat(0x9c4221));
  sawHandle.position.set(0, -0.3, 0.08);
  const sawBlade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.11, 0.36), steelMat);
  sawBlade.position.set(0, -0.31, 0.3);
  rightArm.add(rSleeve, rHand, sawHandle, sawBlade);
  rightArm.rotation.z = 0.18;
  bodyGroup.add(rightArm);

  // Head + pointy ears + cute mustache + amber beanie + brass goggles pushed up on forehead
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.14;
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 18, 14), skinMat);
  headGroup.add(head);

  const eyeMat = mat(0x1f140e, { roughness: 0.25 });
  const cheekMat = mat(0xff8fa3, { roughness: 0.85 });
  const hairMat = mat(0x7c4a21, { roughness: 0.85 });
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.2, 8), skinMat);
    ear.position.set(side * 0.36, 0.02, 0);
    ear.rotation.z = -side * 1.25;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), eyeMat);
    eye.position.set(side * 0.12, 0.02, 0.31);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), cheekMat);
    cheek.scale.set(1.2, 0.7, 0.4);
    cheek.position.set(side * 0.2, -0.07, 0.28);
    // Cute brown mustache halves
    const stache = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), hairMat);
    stache.scale.set(1.4, 0.65, 0.7);
    stache.position.set(side * 0.08, -0.1, 0.32);
    stache.rotation.z = -side * 0.22;
    headGroup.add(ear, eye, cheek, stache);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), mat(0xf4a27e));
  nose.position.set(0, -0.03, 0.35);
  headGroup.add(nose);

  // Yellow pencil tucked behind right ear!
  const pencil = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 6), mat(0xfacc15));
  pencil.position.set(0.31, 0.1, 0.05);
  pencil.rotation.x = Math.PI / 2 - 0.3;
  headGroup.add(pencil);

  // Amber craftsman beanie + brass safety goggles on brim
  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.075, 10, 18), cuffMat);
  hatBrim.rotation.x = Math.PI / 2 - 0.12;
  hatBrim.position.set(0, 0.2, -0.02);
  const hatDome = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), capMat);
  hatDome.position.set(0, 0.2, -0.02);
  const hatPom = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), cuffMat);
  hatPom.position.set(0, 0.54, -0.04);
  headGroup.add(hatBrim, hatDome, hatPom);

  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.022, 8, 14), brassMat);
    rim.position.set(side * 0.11, 0.21, 0.3);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 12), mat(0x93c5fd, { roughness: 0.2, metalness: 0.2 }));
    lens.rotation.x = Math.PI / 2;
    lens.position.set(side * 0.11, 0.21, 0.3);
    headGroup.add(rim, lens);
  }

  enableShadows(group);
  return { group, bodyGroup, headGroup, leftArm, rightArm };
}

/**
 * Cute chibi Seamstress Elf (berry-plum dress, cream collar, golden glasses, pincushion beret, sewing needle & spool).
 */
export function createSewingHelper3D() {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const dressMat = mat(0x9d2b6b, { roughness: 0.76 });
  const tealMat = mat(0x0f766e, { roughness: 0.78 });
  const creamMat = mat(0xfff5e4, { roughness: 0.85 });
  const skinMat = mat(0xffcfa8, { roughness: 0.76 });
  const goldMat = mat(0xfbbf24, { metalness: 0.5, roughness: 0.3 });
  const hairMat = mat(0x5c3317, { roughness: 0.82 });

  // Flared berry-plum dress + cream collar + golden ribbon sash
  const dress = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 0.62, 16), dressMat);
  dress.position.y = 0.54;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 16), creamMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.82;
  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.31, 0.08, 14), goldMat);
  sash.position.y = 0.54;
  bodyGroup.add(dress, collar, sash);

  for (const sx of [-0.11, 0.11]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.064, 0.22, 10), creamMat);
    leg.position.set(sx, 0.18, 0);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.18), dressMat);
    shoe.position.set(sx, 0.05, 0.03);
    bodyGroup.add(leg, shoe);
  }

  // Left arm holding a colorful pink thread spool
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.28, 0.75, 0);
  const lSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.072, 0.26, 10), tealMat);
  lSleeve.position.y = -0.13;
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), skinMat);
  lHand.position.y = -0.28;
  const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.13, 10), mat(0xf43f5e));
  spool.position.set(0, -0.29, 0.1);
  leftArm.add(lSleeve, lHand, spool);
  leftArm.rotation.z = -0.24;
  bodyGroup.add(leftArm);

  // Right arm holding a gleaming golden sewing needle!
  const rightArm = new THREE.Group();
  rightArm.position.set(0.28, 0.75, 0);
  const rSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.072, 0.26, 10), tealMat);
  rSleeve.position.y = -0.13;
  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), skinMat);
  rHand.position.y = -0.28;
  const needle = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.38, 8), goldMat);
  needle.position.set(0, -0.3, 0.22);
  needle.rotation.x = Math.PI / 2;
  rightArm.add(rSleeve, rHand, needle);
  rightArm.rotation.z = 0.22;
  bodyGroup.add(rightArm);

  // Head + cute side hair buns + round golden glasses + berry-red beret with golden bow
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.14;
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 14), skinMat);
  headGroup.add(head);

  const eyeMat = mat(0x1f140e, { roughness: 0.25 });
  const cheekMat = mat(0xff8fa3, { roughness: 0.85 });
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.19, 8), skinMat);
    ear.position.set(side * 0.35, 0.02, 0);
    ear.rotation.z = -side * 1.25;
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), hairMat);
    bun.position.set(side * 0.3, 0.16, -0.12);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), eyeMat);
    eye.position.set(side * 0.115, 0.02, 0.3);
    const glassRim = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.015, 8, 16), goldMat);
    glassRim.position.set(side * 0.115, 0.02, 0.32);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), cheekMat);
    cheek.scale.set(1.2, 0.7, 0.4);
    cheek.position.set(side * 0.2, -0.07, 0.27);
    headGroup.add(ear, bun, eye, glassRim, cheek);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.018, 0.018), goldMat);
  bridge.position.set(0, 0.03, 0.32);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), mat(0xf4a27e));
  nose.position.set(0, -0.03, 0.34);
  headGroup.add(bridge, nose);

  // Cute festive beret + golden ribbon bow
  const beretBrim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.065, 10, 18), creamMat);
  beretBrim.rotation.x = Math.PI / 2 - 0.18;
  beretBrim.position.set(0, 0.2, -0.03);
  const beretTop = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 10), dressMat);
  beretTop.scale.set(1.08, 0.52, 1.05);
  beretTop.position.set(0.03, 0.34, -0.06);
  beretTop.rotation.z = -0.14;
  const bow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.06), goldMat);
  bow.position.set(-0.2, 0.27, 0.22);
  bow.rotation.z = 0.25;
  headGroup.add(beretBrim, beretTop, bow);

  enableShadows(group);
  return { group, bodyGroup, headGroup, leftArm, rightArm };
}

/**
 * Adorable stylized Christmas Reindeer (Rudolph) that trots across the central avenue!
 */
export function createReindeer3D() {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const furMat = mat(0x9b6236, { roughness: 0.85 });
  const bellyMat = mat(0xeed2b2, { roughness: 0.88 });
  const antlerMat = mat(0x5c3a21, { roughness: 0.8 });
  const hoofMat = mat(0x2e1a0e, { roughness: 0.7 });
  const harnessMat = mat(0xc81d25, { roughness: 0.65 });
  const bellMat = mat(0xffd166, { metalness: 0.55, roughness: 0.3 });

  // Chunky torso (+Z is forward!)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.62, 8, 14), furMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 0.78, 0);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), bellyMat);
  belly.scale.set(0.95, 0.8, 1.35);
  belly.position.set(0, 0.68, 0.02);
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), bellyMat);
  tail.position.set(0, 0.92, -0.52);

  // Festive red collar + golden jingle bell
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.055, 8, 16), harnessMat);
  collar.rotation.x = Math.PI / 2 - 0.35;
  collar.position.set(0, 0.96, 0.36);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), bellMat);
  bell.position.set(0, 0.82, 0.58);
  bodyGroup.add(torso, belly, tail, collar, bell);

  // Head + neck + antlers + glowing Rudolph nose!
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.02, 0.42);
  bodyGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.36, 10), furMat);
  neck.position.set(0, 0.08, 0.02);
  neck.rotation.x = 0.25;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), furMat);
  head.scale.set(0.92, 0.95, 1.25);
  head.position.set(0, 0.26, 0.16);
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), bellyMat);
  snout.scale.set(0.95, 0.8, 1.15);
  snout.position.set(0, 0.22, 0.38);
  const rudolphNose = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 10, 8),
    mat(0xe63946, { emissive: 0xff2a3c, emissiveIntensity: 0.95, roughness: 0.25 })
  );
  rudolphNose.position.set(0, 0.26, 0.54);
  headGroup.add(neck, head, snout, rudolphNose);

  const eyeMat = mat(0x1c120c, { roughness: 0.2 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), eyeMat);
    eye.position.set(side * 0.16, 0.32, 0.3);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), furMat);
    ear.scale.set(1.3, 0.55, 0.7);
    ear.position.set(side * 0.23, 0.4, 0.08);
    ear.rotation.z = side * 0.35;
    // Branching antler
    const mainBranch = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.42, 6), antlerMat);
    mainBranch.position.set(side * 0.16, 0.62, 0.1);
    mainBranch.rotation.z = -side * 0.42;
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.2, 6), antlerMat);
    twig.position.set(side * 0.24, 0.68, 0.15);
    twig.rotation.z = -side * 0.95;
    headGroup.add(eye, ear, mainBranch, twig);
  }

  // 4 articulated legs
  const legSpecs = [
    { x: -0.17, z: 0.3, phase: 0 },
    { x: 0.17, z: 0.3, phase: 0.5 },
    { x: -0.17, z: -0.32, phase: Math.PI },
    { x: 0.17, z: -0.32, phase: Math.PI + 0.5 },
  ];
  const legs = legSpecs.map((spec) => {
    const pivot = new THREE.Group();
    pivot.position.set(spec.x, 0.58, spec.z);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.46, 8), furMat);
    upper.position.y = -0.23;
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8), hoofMat);
    hoof.position.y = -0.5;
    pivot.add(upper, hoof);
    pivot.userData.phase = spec.phase;
    bodyGroup.add(pivot);
    return pivot;
  });

  enableShadows(group);
  return { group, bodyGroup, headGroup, legs };
}
