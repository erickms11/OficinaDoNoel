import { SoundManager } from './audio.js';
import { ToyFactoryGame } from './game.js';
import { preloadAllModels } from './models3d.js';
import { WorkshopRenderer3D } from './renderer3d.js';
import { UIManager } from './ui.js';

const STORAGE_KEY = 'noel_toy_rush_save_v1';
const GFX_STORAGE_KEY = 'noel_graphics_v1';

const canvas = document.getElementById('game-canvas');
const overlayCanvas = document.getElementById('overlay-canvas');
const fpsBadgeEl = document.getElementById('fps-badge');
const sound = new SoundManager();
const renderer = new WorkshopRenderer3D(canvas, overlayCanvas);
const game = new ToyFactoryGame((ev) => {
  sound.play(ev.type);
  renderer.triggerFeedback(ev, game);
});

const isTouchDevice = () =>
  window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

function loadGraphicsSettings() {
  const defaultQuality = isTouchDevice() ? 'medium' : 'high';
  try {
    const raw = localStorage.getItem(GFX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        quality: ['low', 'medium', 'high'].includes(parsed.quality) ? parsed.quality : defaultQuality,
        fpsCap: parsed.fpsCap === 30 ? 30 : 60,
        showFps: Boolean(parsed.showFps),
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { quality: defaultQuality, fpsCap: 60, showFps: false };
}

function saveGraphicsSettings(gfx) {
  try {
    localStorage.setItem(GFX_STORAGE_KEY, JSON.stringify(gfx));
  } catch {
    // Ignore storage errors
  }
}

let graphicsSettings = loadGraphicsSettings();
let settingsReturnStatus = 'title';
game.graphicsSettings = graphicsSettings;
renderer.applyGraphicsSettings(graphicsSettings);
if (fpsBadgeEl) fpsBadgeEl.classList.toggle('hidden', !graphicsSettings.showFps);

let hoveredTarget = null;
let layoutHoverTile = null;
let lastMouseX = 0;
let lastMouseY = 0;
let hasSave = false;

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, game.serialize());
    hasSave = true;
  } catch {
    // Ignore storage quota errors
  }
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw && game.deserialize(raw)) {
      hasSave = true;
    }
  } catch {
    // Ignore storage errors
  }
}

async function requestMobileFullscreenAndLandscape(force = false) {
  if (!force && !isTouchDevice()) return;
  try {
    const docEl = document.documentElement;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen({ navigationUI: 'hide' });
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen();
      }
    }
  } catch {
    // Ignore if browser blocks fullscreen (e.g. iOS Safari)
  }
  try {
    if (screen.orientation?.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch {
    // Ignore if orientation lock is unsupported
  }
  renderer.resize();
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
    } else {
      await requestMobileFullscreenAndLandscape(true);
    }
  } catch {
    // Ignore fullscreen toggle errors
  }
}

loadProgress();
game.status = 'splash';

const ui = new UIManager({
  onPressStart: () => {
    requestMobileFullscreenAndLandscape();
    sound.selectTrackForDay(game.maxUnlockedDay || 1);
    sound.unlockBgm(game.maxUnlockedDay || 1);
    sound.play('click');
    game.status = 'title';
  },
  onOpenCredits: () => {
    sound.play('click');
    game.status = 'credits';
  },
  onCloseCredits: () => {
    sound.play('click');
    game.status = 'title';
  },
  onOpenGallery: () => {
    requestMobileFullscreenAndLandscape();
    sound.play('click');
    game.status = 'gallery';
  },
  onCloseGallery: () => {
    sound.play('click');
    game.status = 'title';
  },
  onGallerySelect: () => {
    sound.play('click');
  },
  onOpenSettings: () => {
    sound.play('click');
    settingsReturnStatus = game.status === 'paused' ? 'paused' : 'title';
    game.status = 'settings';
  },
  onCloseSettings: () => {
    sound.play('click');
    game.status = settingsReturnStatus || 'title';
  },
  onChangeGraphics: (patch) => {
    sound.play('click');
    graphicsSettings = { ...graphicsSettings, ...patch };
    game.graphicsSettings = graphicsSettings;
    saveGraphicsSettings(graphicsSettings);
    renderer.applyGraphicsSettings(graphicsSettings);
    if (fpsBadgeEl) fpsBadgeEl.classList.toggle('hidden', !graphicsSettings.showFps);
  },
  onStartDay: (dayNum) => {
    requestMobileFullscreenAndLandscape();
    sound.selectTrackForDay(dayNum);
    sound.unlockBgm(dayNum);
    game.prepareDay(dayNum);
    saveProgress();
  },
  onStartNewGameWithStory: () => {
    requestMobileFullscreenAndLandscape();
    sound.selectTrackForDay(1);
    sound.unlockBgm(1);
    game.storySlide = 0;
    game.storyTimer = 0;
    game.status = 'intro_story';
  },
  onStoryNext: () => {
    sound.play('click');
    if (game.status === 'outro_story') {
      if ((game.storySlide || 0) < 3) {
        game.storySlide = (game.storySlide || 0) + 1;
        game.storyTimer = 0;
      } else {
        game.status = 'campaign_win';
      }
      return;
    }
    if ((game.storySlide || 0) < 2) {
      game.storySlide = (game.storySlide || 0) + 1;
      game.storyTimer = 0;
    } else {
      game.prepareDay(1);
      saveProgress();
    }
  },
  onStorySkip: () => {
    sound.play('click');
    if (game.status === 'outro_story') {
      game.status = 'campaign_win';
      return;
    }
    game.prepareDay(1);
    saveProgress();
  },
  onReplayEnding: () => {
    sound.unlockBgm(7);
    sound.play('click');
    game.storySlide = 0;
    game.storyTimer = 0;
    game.status = 'outro_story';
  },
  onPreviewIntro: () => {
    sound.unlockBgm(1);
    sound.play('click');
    game.storySlide = 0;
    game.storyTimer = 0;
    game.status = 'intro_story';
  },
  onBeginDay: () => {
    requestMobileFullscreenAndLandscape();
    sound.unlockBgm(game.currentDay);
    game.beginPreparedDay();
  },
  onOpenLayout: () => {
    sound.unlockBgm(game.currentDay);
    game.openLayoutEditor();
  },
  onSelectLayoutStation: (stationId) => {
    game.selectedLayoutStationId = stationId;
    sound.play('click');
  },
  onResetLayout: () => {
    game.resetLayout();
    saveProgress();
  },
  onFinishLayout: () => {
    saveProgress();
    game.finishLayoutAndPlay();
  },
  onTogglePause: () => {
    game.togglePause();
  },
  onOpenRecipes: () => {
    game.openRecipes();
  },
  onCloseRecipes: () => {
    game.closeRecipes();
  },
  onOpenLetters: (toyId) => {
    sound.play('click');
    if (game.status === 'letters') {
      game.lettersFilterToyId = toyId;
    } else {
      game.openLetters(toyId);
    }
  },
  onCloseLetters: () => {
    sound.play('click');
    game.closeLetters();
  },
  onBackdropClick: () => {
    if (game.status === 'recipes') {
      game.closeRecipes();
    } else if (game.status === 'letters') {
      game.closeLetters();
    }
  },
  onToggleMute: () => {
    const muted = sound.toggleMute();
    ui.updateMuteIcon(muted);
  },
  onClearQueue: () => {
    game.clearQueue();
    sound.play('click');
  },
  onChooseProcessor: (stationId, itemId) => {
    const st = game.getStation(stationId);
    if (st?.type === 'assembly') {
      game.chooseAssemblyToy(stationId, itemId);
    } else {
      game.chooseProcessorOutput(stationId, itemId);
    }
  },
  onOpenShop: () => {
    game.status = 'shop';
    saveProgress();
  },
  onBuyUpgrade: (upgradeId) => {
    if (game.buyUpgrade(upgradeId)) {
      saveProgress();
    }
  },
  onGoTitle: () => {
    game.status = 'title';
  },
  onResetGame: () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    hasSave = false;
    game.resetCampaign();
    sound.selectTrackForDay(1);
    sound.unlockBgm(1);
    game.storySlide = 0;
    game.storyTimer = 0;
    game.status = 'intro_story';
  },
});

function getCanvasCoords(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    sx: clientX - rect.left,
    sy: clientY - rect.top,
  };
}

function updateHover(clientX, clientY) {
  lastMouseX = clientX;
  lastMouseY = clientY;
  const { sx, sy } = getCanvasCoords(clientX, clientY);
  if (game.status === 'layout') {
    hoveredTarget = null;
    ui.updateTooltip(null, 0, 0, null);
    layoutHoverTile = renderer.hitTestGroundTile(sx, sy);
    canvas.style.cursor = layoutHoverTile ? 'pointer' : 'default';
    return;
  }
  layoutHoverTile = null;
  if (game.status !== 'playing') {
    hoveredTarget = null;
    ui.updateTooltip(null, 0, 0, null);
    return;
  }
  const hit = renderer.hitTest(sx, sy, game);
  hoveredTarget = hit ? { stationId: hit.station.id, part: hit.part } : null;
  canvas.style.cursor = hit ? 'pointer' : 'default';
  ui.updateTooltip(hit ? hit.station : null, clientX, clientY, hit ? hit.part : null, Object.keys(game.orders));
}

canvas.addEventListener('mousemove', (e) => {
  updateHover(e.clientX, e.clientY);
});

canvas.addEventListener('mouseleave', () => {
  hoveredTarget = null;
  ui.updateTooltip(null, 0, 0, null);
});

canvas.addEventListener('click', (e) => {
  if (suppressNextMouseClick) return;
  const { sx, sy } = getCanvasCoords(e.clientX, e.clientY);
  if (game.status === 'layout') {
    const tile = renderer.hitTestGroundTile(sx, sy);
    if (tile && game.selectedLayoutStationId) {
      if (game.moveStation(game.selectedLayoutStationId, tile.gx, tile.gy)) {
        saveProgress();
        return;
      }
    }
    const hit = renderer.hitTest(sx, sy, game);
    if (hit?.station?.movable !== false && hit?.station?.unlocked) {
      game.selectedLayoutStationId = hit.station.id;
      sound.play('click');
    }
    return;
  }
  if (game.status !== 'playing') return;
  const hit = renderer.hitTest(sx, sy, game);
  if (hit) {
    const mode = hit.part === 'ready_item' ? 'collect' : 'station_only';
    game.enqueueStation(hit.station.id, mode);
  }
});

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (game.status === 'playing') {
    game.clearQueue();
    sound.play('click');
  }
});

canvas.addEventListener(
  'wheel',
  (e) => {
    if (game.status !== 'playing' && game.status !== 'layout') return;
    e.preventDefault();
    renderer.adjustZoom(e.deltaY);
  },
  { passive: false }
);

// Touch controls: 1-finger tap to play/place, 2-finger pinch-to-zoom
let touchPinchDist = null;
let touchStartPos = null;
let suppressNextMouseClick = false;

function getTouchDistance(t1, t2) {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

canvas.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length === 2) {
      e.preventDefault();
      touchPinchDist = getTouchDistance(e.touches[0], e.touches[1]);
      touchStartPos = null;
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchStartPos = { x: t.clientX, y: t.clientY };
      if (game.status === 'layout') {
        const { sx, sy } = getCanvasCoords(t.clientX, t.clientY);
        layoutHoverTile = renderer.hitTestGroundTile(sx, sy);
      }
    }
  },
  { passive: false }
);

canvas.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length === 2 && touchPinchDist !== null) {
      e.preventDefault();
      if (game.status === 'playing' || game.status === 'layout') {
        const nextDist = getTouchDistance(e.touches[0], e.touches[1]);
        const delta = touchPinchDist - nextDist;
        if (Math.abs(delta) > 4) {
          renderer.adjustZoom(delta > 0 ? 1 : -1);
          touchPinchDist = nextDist;
        }
      }
      return;
    }
    if (e.touches.length === 1 && game.status === 'layout') {
      e.preventDefault();
      const t = e.touches[0];
      const { sx, sy } = getCanvasCoords(t.clientX, t.clientY);
      layoutHoverTile = renderer.hitTestGroundTile(sx, sy);
    }
  },
  { passive: false }
);

canvas.addEventListener(
  'touchend',
  (e) => {
    if (e.touches.length < 2) {
      touchPinchDist = null;
    }
    if (touchStartPos && e.changedTouches.length > 0 && e.touches.length === 0) {
      const t = e.changedTouches[0];
      const moved = Math.hypot(t.clientX - touchStartPos.x, t.clientY - touchStartPos.y);
      touchStartPos = null;
      if (moved < 18) {
        e.preventDefault();
        suppressNextMouseClick = true;
        setTimeout(() => {
          suppressNextMouseClick = false;
        }, 350);
        const { sx, sy } = getCanvasCoords(t.clientX, t.clientY);
        if (game.status === 'layout') {
          const tile = renderer.hitTestGroundTile(sx, sy);
          if (tile && game.selectedLayoutStationId) {
            if (game.moveStation(game.selectedLayoutStationId, tile.gx, tile.gy)) {
              saveProgress();
              return;
            }
          }
          const hit = renderer.hitTest(sx, sy, game);
          if (hit?.station?.movable !== false && hit?.station?.unlocked) {
            game.selectedLayoutStationId = hit.station.id;
            sound.play('click');
          }
        } else if (game.status === 'playing') {
          const hit = renderer.hitTest(sx, sy, game);
          if (hit) {
            const mode = hit.part === 'ready_item' ? 'collect' : 'station_only';
            game.enqueueStation(hit.station.id, mode);
          }
        }
      }
    }
  },
  { passive: false }
);

// Register PWA Service Worker with automatic fresh-version reload
if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloadedForUpdate = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloadedForUpdate) {
        reloadedForUpdate = true;
        window.location.reload();
      }
    });
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  });
}

window.addEventListener('keydown', (e) => {
  if (game.status === 'splash' && (e.code === 'Enter' || e.code === 'Space')) {
    e.preventDefault();
    sound.selectTrackForDay(game.maxUnlockedDay || 1);
    sound.unlockBgm(game.maxUnlockedDay || 1);
    sound.play('click');
    game.status = 'title';
  } else if ((game.status === 'intro_story' || game.status === 'outro_story') && (e.code === 'Enter' || e.code === 'Space')) {
    e.preventDefault();
    sound.play('click');
    const maxSlide = game.status === 'outro_story' ? 3 : 2;
    if ((game.storySlide || 0) < maxSlide) {
      game.storySlide = (game.storySlide || 0) + 1;
      game.storyTimer = 0;
    } else if (game.status === 'outro_story') {
      game.status = 'campaign_win';
    } else {
      game.prepareDay(1);
      saveProgress();
    }
  } else if ((game.status === 'intro_story' || game.status === 'outro_story') && e.code === 'Escape') {
    e.preventDefault();
    if (game.status === 'outro_story') {
      game.status = 'campaign_win';
    } else {
      game.prepareDay(1);
      saveProgress();
    }
  } else if ((game.status === 'credits' || game.status === 'gallery') && e.code === 'Escape') {
    e.preventDefault();
    game.status = 'title';
  } else if (game.status === 'settings' && e.code === 'Escape') {
    e.preventDefault();
    game.status = settingsReturnStatus || 'title';
  } else if (game.status === 'letters' && (e.code === 'Escape' || e.code === 'Enter')) {
    e.preventDefault();
    game.closeLetters();
  } else if (game.status === 'recipes' && (e.code === 'Escape' || e.code === 'Enter')) {
    e.preventDefault();
    game.closeRecipes();
  } else if (game.status === 'day_intro' && (e.code === 'Enter' || e.code === 'Space')) {
    e.preventDefault();
    game.beginPreparedDay();
  } else if (e.code === 'Escape' && game.status === 'playing') {
    game.clearQueue();
    sound.play('click');
  } else if (e.code === 'Space' && (game.status === 'playing' || game.status === 'paused')) {
    e.preventDefault();
    game.togglePause();
  }
});

window.addEventListener('resize', () => {
  renderer.resize();
});
window.addEventListener('orientationchange', () => {
  setTimeout(() => renderer.resize(), 150);
});
document.addEventListener('fullscreenchange', () => {
  setTimeout(() => renderer.resize(), 100);
});

const btnFullscreen = document.getElementById('btn-fullscreen');
if (btnFullscreen) {
  btnFullscreen.addEventListener('click', () => {
    sound.play('click');
    toggleFullscreen();
  });
}

const btnRotateFullscreen = document.getElementById('btn-rotate-fullscreen');
if (btnRotateFullscreen) {
  btnRotateFullscreen.addEventListener('click', () => {
    requestMobileFullscreenAndLandscape(true);
  });
}

renderer.resize();

// Preload all 3D GLB models before fading out the loading screen (zero pop-in!)
const loadingScreen = document.getElementById('loading-screen');
const loadingBarFill = document.getElementById('loading-bar-fill');
const loadingPct = document.getElementById('loading-pct');
const loadingStatusText = document.getElementById('loading-status-text');

preloadAllModels((loaded, total) => {
  const pct = total > 0 ? Math.round((loaded / total) * 100) : 100;
  if (loadingBarFill) loadingBarFill.style.width = `${pct}%`;
  if (loadingPct) loadingPct.textContent = `${pct}%`;
  if (loadingStatusText) {
    if (pct < 45) loadingStatusText.textContent = '🎄 Carregando a oficina e as bancadas...';
    else if (pct < 90) loadingStatusText.textContent = '🎁 Preparando os brinquedos de Natal...';
    else loadingStatusText.textContent = '✨ Tudo pronto! Abrindo as portas...';
  }
}).then(() => {
  // Let 2 frames render with all GLBs attached before fading out
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (loadingScreen) {
        loadingScreen.classList.add('fade-out');
        setTimeout(() => loadingScreen.remove(), 500);
      }
    });
  });
});

let prevTime = performance.now();
let prevRenderTime = prevTime;
let prevStatus = game.status;
let fpsFrames = 0;
let fpsWindowStart = prevTime;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - prevTime) / 1000));
  prevTime = now;

  game.update(dt);
  if (game.status === 'intro_story' || game.status === 'outro_story') {
    game.storyTimer = (game.storyTimer || 0) + dt;
    if (game.storyTimer >= 6.5) {
      const maxSlide = game.status === 'outro_story' ? 3 : 2;
      if ((game.storySlide || 0) < maxSlide) {
        game.storySlide = (game.storySlide || 0) + 1;
        game.storyTimer = 0;
      } else if (game.status === 'outro_story') {
        game.status = 'campaign_win';
      } else {
        game.prepareDay(1);
        saveProgress();
      }
    }
  }
  sound.syncBgm(game, dt);

  if (game.status !== prevStatus) {
    if (game.status === 'day_win') {
      saveProgress();
    } else if (game.status === 'campaign_win' && prevStatus === 'playing') {
      saveProgress();
      game.storySlide = 0;
      game.storyTimer = 0;
      game.status = 'outro_story';
    }
    prevStatus = game.status;
  }

  const minRenderInterval = graphicsSettings.fpsCap === 30 ? 1000 / 31 : 0;
  if (now - prevRenderTime >= minRenderInterval) {
    prevRenderTime = now;
    renderer.render(game, hoveredTarget, now / 1000, layoutHoverTile);
    fpsFrames += 1;
    if (now - fpsWindowStart >= 500) {
      const fps = Math.round((fpsFrames * 1000) / (now - fpsWindowStart));
      if (fpsBadgeEl && graphicsSettings.showFps) {
        fpsBadgeEl.textContent = `${fps} FPS`;
      }
      fpsFrames = 0;
      fpsWindowStart = now;
    }
  }
  ui.renderHUD(game);
  ui.renderLayoutBar(game);
  ui.renderCarpentryPickers(game, (st, y) => renderer.projectStationToScreen(st, y));
  ui.renderOverlay(game, hasSave);

  if (hoveredTarget && game.status === 'playing') {
    const hoveredSt = game.getStation(hoveredTarget.stationId);
    ui.updateTooltip(hoveredSt, lastMouseX, lastMouseY, hoveredTarget.part, Object.keys(game.orders));
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
