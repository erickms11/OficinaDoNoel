import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ITEMS } from './config.js';
import {
  createAssemblyHelper3D,
  createCarpentryHelper3D,
  createElf3D,
  createItemMesh3D,
  createReindeer3D,
  createSewingHelper3D,
  createSleigh3D,
} from './models3d.js';

export const GALLERY_ENTRIES = [
  {
    id: 'elf',
    name: 'Duende Ajudante',
    category: 'Personagem',
    emoji: '🧝',
    desc: 'O elfo protagonista que corre pela oficina para montar e entregar os brinquedos!',
    hasAnimToggle: true,
    build: () => createElf3D(),
  },
  {
    id: 'helper',
    name: 'Elfo Montador',
    category: 'Personagem',
    emoji: '🔨',
    desc: 'Fica na Bancada de Montagem dando o acabamento final em cada presente.',
    build: () => createAssemblyHelper3D(),
  },
  {
    id: 'carpentry_helper',
    name: 'Elfo Carpinteiro',
    category: 'Personagem',
    emoji: '🪚',
    desc: 'Com avental de couro, óculos e serrote, esculpe cada base de madeira na Carpintaria!',
    build: () => createCarpentryHelper3D(),
  },
  {
    id: 'sewing_helper',
    name: 'Elfa Costureira',
    category: 'Personagem',
    emoji: '🧵',
    desc: 'De boina vinho, óculos redondos e agulha dourada, costura todas as pelúcias com carinho!',
    build: () => createSewingHelper3D(),
  },
  {
    id: 'reindeer',
    name: 'Rena Rudolph',
    category: 'Personagem',
    emoji: '🦌',
    desc: 'A rena do nariz vermelho que atravessa a oficina animando o turno!',
    build: () => createReindeer3D(),
  },
  {
    id: 'sleigh',
    name: 'Trenó do Noel',
    category: 'Oficina',
    emoji: '🛷',
    desc: 'O trenó mágico onde todos os presentes prontos são carregados para a entrega.',
    build: () => createSleigh3D(),
  },
  ...['car', 'bear', 'horse', 'train', 'doll', 'robot', 'drum', 'music_box', 'nutcracker', 'jack_in_box'].map(
    (toyId) => ({
      id: toyId,
      name: ITEMS[toyId].name,
      category: 'Brinquedo',
      emoji: ITEMS[toyId].emoji,
      desc: `Brinquedo artesanal da oficina • Vale ${ITEMS[toyId].value} 🪙 ao ser entregue.`,
      build: () => createItemMesh3D(toyId),
    })
  ),
];

export class GalleryViewer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.disposed = false;
    this.rafId = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;

    this.scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this._envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this._envRT.texture;
    this.scene.environmentIntensity = 0.32;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
    this.cameraDist = 4.2;
    this.targetY = 0.85;

    const hemi = new THREE.HemisphereLight(0xfff5e4, 0x3b4d6b, 0.85);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1d6, 1.45);
    key.position.set(4, 6, 5);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x9bd0ff, 0.55);
    rim.position.set(-4, 3.5, -4);
    this.scene.add(rim);

    // Festive wooden + snow turntable pedestal
    this.turntable = new THREE.Group();
    const baseWood = new THREE.Mesh(
      new THREE.CylinderGeometry(1.38, 1.52, 0.24, 36),
      new THREE.MeshStandardMaterial({ color: 0x6b3a1e, roughness: 0.72 })
    );
    baseWood.position.y = -0.14;
    this.turntable.add(baseWood);

    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.39, 0.045, 14, 48),
      new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.32, metalness: 0.55 })
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = -0.02;
    this.turntable.add(goldRing);

    const snowTop = new THREE.Mesh(
      new THREE.CylinderGeometry(1.32, 1.35, 0.06, 36),
      new THREE.MeshStandardMaterial({ color: 0xf3f7fc, roughness: 0.88 })
    );
    snowTop.position.y = 0.0;
    this.turntable.add(snowTop);
    this.scene.add(this.turntable);

    this.modelPivot = new THREE.Group();
    this.turntable.add(this.modelPivot);

    this.currentModel = null;
    this.currentEntry = null;
    this.elfWalking = false;

    this.yaw = 0.35;
    this.pitch = 0.16;
    this.autoRotate = true;
    this.isDragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.pinchDist = null;
    this.resumeAutoAt = 0;

    this._bindEvents();
    this.resize();

    this._prevTime = performance.now();
    this._loop = this._loop.bind(this);
    this.rafId = requestAnimationFrame(this._loop);
  }

  _bindEvents() {
    this._onPointerDown = (e) => {
      if (e.pointerType === 'touch') return;
      this.isDragging = true;
      this.autoRotate = false;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.canvas.setPointerCapture?.(e.pointerId);
    };
    this._onPointerMove = (e) => {
      if (!this.isDragging || e.pointerType === 'touch') return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.yaw += dx * 0.011;
      this.pitch = Math.max(-0.22, Math.min(0.65, this.pitch + dy * 0.008));
    };
    this._onPointerUp = () => {
      if (!this.isDragging) return;
      this.isDragging = false;
      this.resumeAutoAt = performance.now() + 2600;
    };
    this._onWheel = (e) => {
      e.preventDefault();
      this.cameraDist = Math.max(2.5, Math.min(6.4, this.cameraDist + Math.sign(e.deltaY) * 0.25));
    };

    this._onTouchStart = (e) => {
      if (e.touches.length === 1) {
        this.isDragging = true;
        this.autoRotate = false;
        this.lastX = e.touches[0].clientX;
        this.lastY = e.touches[0].clientY;
        this.pinchDist = null;
      } else if (e.touches.length === 2) {
        this.isDragging = false;
        this.pinchDist = Math.hypot(
          e.touches[1].clientX - e.touches[0].clientX,
          e.touches[1].clientY - e.touches[0].clientY
        );
      }
    };
    this._onTouchMove = (e) => {
      e.preventDefault();
      if (e.touches.length === 1 && this.isDragging) {
        const dx = e.touches[0].clientX - this.lastX;
        const dy = e.touches[0].clientY - this.lastY;
        this.lastX = e.touches[0].clientX;
        this.lastY = e.touches[0].clientY;
        this.yaw += dx * 0.013;
        this.pitch = Math.max(-0.22, Math.min(0.65, this.pitch + dy * 0.009));
      } else if (e.touches.length === 2 && this.pinchDist) {
        const d = Math.hypot(
          e.touches[1].clientX - e.touches[0].clientX,
          e.touches[1].clientY - e.touches[0].clientY
        );
        this.cameraDist = Math.max(2.5, Math.min(6.4, this.cameraDist - (d - this.pinchDist) * 0.012));
        this.pinchDist = d;
      }
    };
    this._onTouchEnd = () => {
      this.isDragging = false;
      this.pinchDist = null;
      this.resumeAutoAt = performance.now() + 2600;
    };
    this._onResize = () => this.resize();

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    this.canvas.addEventListener('touchstart', this._onTouchStart, { passive: true });
    this.canvas.addEventListener('touchmove', this._onTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this._onTouchEnd);
    window.addEventListener('resize', this._onResize);
  }

  resize() {
    if (this.disposed) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(120, Math.floor(rect.width));
    const h = Math.max(120, Math.floor(rect.height));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setElfWalking(walking) {
    this.elfWalking = Boolean(walking);
    if (this.currentEntry?.id === 'elf' && this.currentModel) {
      this._applyElfAnim();
    }
  }

  _applyElfAnim() {
    const rig = this.currentBuilt;
    if (!rig?.mixer) return;
    const target = this.elfWalking ? 'walk' : 'idle';
    if (rig.activeAnim === target) return;
    const next = target === 'walk' ? rig.walkAction : rig.idleAction;
    const prev = rig.activeAnim === 'walk' ? rig.walkAction : rig.idleAction;
    if (next) {
      next.reset().setEffectiveWeight(1).play();
      if (prev && prev !== next) next.crossFadeFrom(prev, 0.22, false);
      rig.activeAnim = target;
    }
  }

  _fitCurrentModel() {
    if (!this.currentModel) return;
    this.currentModel.scale.setScalar(1);
    this.currentModel.position.set(0, 0, 0);
    this.currentModel.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(this.currentModel);
    if (box.isEmpty()) return;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetSpan = this.currentEntry?.id === 'sleigh' ? 2.15 : 1.75;
    const s = targetSpan / maxDim;
    this.currentModel.scale.setScalar(s);
    this.currentModel.position.set(-center.x * s, -box.min.y * s + 0.03, -center.z * s);
    this.targetY = Math.max(0.55, (size.y * s) * 0.5 + 0.05);
  }

  selectModel(entryId) {
    const entry = GALLERY_ENTRIES.find((e) => e.id === entryId) || GALLERY_ENTRIES[0];
    this.currentEntry = entry;
    this.elfWalking = false;

    while (this.modelPivot.children.length > 0) {
      this.modelPivot.remove(this.modelPivot.children[0]);
    }

    const built = entry.build();
    const root = built?.group || built;
    this.currentBuilt = built;
    this.currentModel = root;
    this.modelPivot.add(root);

    this.yaw = 0.38;
    this.pitch = 0.16;
    this.cameraDist = 4.2;
    this.autoRotate = true;

    this._fitCurrentModel();
    // Re-fit once async cached GLB attaches (microtask/promise)
    const glbPromise = root.userData?.glbPromise || built?.glbPromise;
    if (glbPromise && typeof glbPromise.then === 'function') {
      glbPromise.then(() => {
        if (!this.disposed && this.currentModel === root) {
          this._fitCurrentModel();
          if (entry.id === 'elf') this._applyElfAnim();
        }
      });
    } else {
      // Fallback re-fit after microtask in case GLB attaches on cached promise
      setTimeout(() => {
        if (!this.disposed && this.currentModel === root) {
          this._fitCurrentModel();
          if (entry.id === 'elf') this._applyElfAnim();
        }
      }, 150);
    }
    return entry;
  }

  _loop(now) {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0, (now - this._prevTime) / 1000));
    this._prevTime = now;

    if (!this.isDragging && !this.autoRotate && now >= this.resumeAutoAt) {
      this.autoRotate = true;
    }
    if (this.autoRotate) {
      this.yaw += dt * 0.55;
    }

    this.turntable.rotation.y = this.yaw;

    // Update model animations
    if (this.currentModel) {
      const parts = this.currentBuilt;
      if (parts?.mixer) {
        parts.mixer.update(dt);
        if (this.currentEntry?.id === 'elf') this._applyElfAnim();
      } else if (
        (this.currentEntry?.id === 'helper' ||
          this.currentEntry?.id === 'carpentry_helper' ||
          this.currentEntry?.id === 'sewing_helper') &&
        parts?.rightArm
      ) {
        parts.rightArm.rotation.x = -0.6 + Math.sin(now * 0.008) * 0.45;
      } else if (this.currentEntry?.id === 'reindeer' && parts?.legs) {
        const t = now * 0.006;
        parts.legs.forEach((leg, i) => {
          leg.rotation.x = Math.sin(t + (i % 2 === 0 ? 0 : Math.PI)) * 0.25;
        });
      }
    }

    const camY = this.targetY + Math.sin(this.pitch) * this.cameraDist + 0.35;
    const horiz = Math.cos(this.pitch) * this.cameraDist;
    this.camera.position.set(0, camY, horiz);
    this.camera.lookAt(0, this.targetY, 0);

    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame(this._loop);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.canvas.removeEventListener('wheel', this._onWheel);
    this.canvas.removeEventListener('touchstart', this._onTouchStart);
    this.canvas.removeEventListener('touchmove', this._onTouchMove);
    this.canvas.removeEventListener('touchend', this._onTouchEnd);
    window.removeEventListener('resize', this._onResize);
    this._envRT?.dispose();
    this.renderer.dispose();
  }
}
