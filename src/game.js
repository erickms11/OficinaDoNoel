import {
  BASE_ELF_SPEED,
  BASE_TRAY_CAPACITY,
  CARPENTRY_MOLDS,
  DAYS,
  GRID_COLS,
  GRID_ROWS,
  ITEMS,
  MAX_QUEUE_LENGTH,
  STATION_DEFS,
  TOY_IDS,
  UPGRADES,
  WAIT_TOLERANCE_SECONDS,
  computeStarRating,
} from './config.js';
import { findPath, tileKey } from './iso.js';

const MAX_BENCH_SLOTS = 6;

function countItems(list) {
  const counts = {};
  for (const id of list) {
    counts[id] = (counts[id] || 0) + 1;
  }
  return counts;
}

/**
 * Given current items placed on an assembly bench, return:
 * - exactToyId if slots contain all ingredients for at least one allowed toy recipe
 * - candidateToys whose recipe uses items on the bench
 * - validNextItems: Set of item IDs still needed to complete candidate recipes
 */
export function analyzeAssemblySlots(slots, allowedToyIds = TOY_IDS) {
  const counts = countItems(slots);
  const candidateToys = [];
  const validNextItems = new Set();
  let exactToyId = null;

  for (const toyId of allowedToyIds) {
    const recipe = ITEMS[toyId]?.ingredients;
    if (!recipe) continue;

    let hasAll = true;
    for (const [reqId, reqQty] of Object.entries(recipe)) {
      if ((counts[reqId] || 0) < reqQty) {
        hasAll = false;
        break;
      }
    }
    if (hasAll && !exactToyId) {
      exactToyId = toyId;
    }

    const relevant =
      slots.length === 0 || Object.keys(counts).some((slotId) => (recipe[slotId] || 0) > 0);
    if (relevant) {
      candidateToys.push(toyId);
      for (const [reqId, reqQty] of Object.entries(recipe)) {
        if ((counts[reqId] || 0) < reqQty) {
          validNextItems.add(reqId);
        }
      }
    }
  }

  return { exactToyId, candidateToys, validNextItems };
}

export function getValidNextAssemblyItems(slots, allowedToyIds = TOY_IDS) {
  return analyzeAssemblySlots(slots, allowedToyIds).validNextItems;
}

export function findExactRecipe(slots, allowedToyIds = TOY_IDS) {
  return analyzeAssemblySlots(slots, allowedToyIds).exactToyId;
}

export class ToyFactoryGame {
  constructor(onEvent = null) {
    this.onEvent = onEvent;
    this.events = [];
    this.resetCampaign();
  }

  resetCampaign() {
    this.currentDay = 1;
    this.coins = 0;
    this.upgrades = {
      boots: 0,
      tray: 0,
      speed: 0,
      carpentry2: 0,
      sewing2: 0,
      assembly2: 0,
    };
    this.starsByDay = {};
    this.customLayout = {};
    this.selectedLayoutStationId = null;
    this.maxUnlockedDay = 1;
    this.status = 'title';
    this._setupDayState(1);
  }

  _emit(type, payload = {}) {
    const ev = { type, ...payload };
    this.events.push(ev);
    if (this.events.length > 50) this.events.shift();
    if (this.onEvent) this.onEvent(ev);
  }

  getTrayCapacity() {
    return BASE_TRAY_CAPACITY + (this.upgrades.tray || 0);
  }

  getElfSpeed() {
    return BASE_ELF_SPEED * (1 + 0.2 * (this.upgrades.boots || 0));
  }

  getMachineSpeedMultiplier() {
    // -18% time per level => duration * (1 - 0.18 * level), clamped safely
    return Math.max(0.35, 1 - 0.18 * (this.upgrades.speed || 0));
  }

  getActiveToyIds() {
    const ids = Object.keys(this.orders || {});
    return ids.length > 0 ? ids : TOY_IDS;
  }

  getAllowedBenchIngredients() {
    const allowed = new Set();
    for (const toyId of this.getActiveToyIds()) {
      const recipe = ITEMS[toyId]?.ingredients;
      if (!recipe) continue;
      for (const ingId of Object.keys(recipe)) {
        allowed.add(ingId);
      }
    }
    return allowed;
  }

  isStationUnlocked(def, day = this.currentDay) {
    if (day < (def.unlockDay || 1)) return false;
    if (def.requiresUpgrade && !(this.upgrades[def.requiresUpgrade] > 0)) return false;
    return true;
  }

  _setupDayState(dayNum) {
    const dayDef = DAYS[Math.min(Math.max(1, dayNum), DAYS.length) - 1];
    this.currentDay = dayDef.day;
    this.dayDuration = dayDef.duration;
    this.timeLeft = dayDef.duration;
    this.dayCoinsEarned = 0;
    this.lastDayBreakdown = null;

    this.orders = {};
    for (const [toyId, target] of Object.entries(dayDef.orders)) {
      this.orders[toyId] = { target, delivered: 0 };
    }

    this.stations = STATION_DEFS.map((def) => {
      const custom = def.movable !== false ? this.customLayout?.[def.id] : null;
      return {
        ...def,
        gx: custom ? custom.gx : def.gx,
        gy: custom ? custom.gy : def.gy,
        interactTile: { ...def.interactTile },
        unlocked: this.isStationUnlocked(def, dayDef.day),
        state: 'idle', // 'idle' | 'choosing' | 'processing' | 'ready'
        progress: 0,
        totalTime: def.duration || 0,
        readyItem: null,
        pendingOutput: null,
        batchOutput: null,
        inputBuffer: 0,
        chooseOptions: [],
        slots: [],
        targetToy: null,
        assemblingToy: null,
      };
    });

    this._rebuildLayoutGrid();

    this.elf = {
      gx: 4,
      gy: 4,
      facing: 's',
      walkPhase: 0,
      bobPhase: 0,
      tray: [],
      path: [],
      activeTargetStationId: null,
      waitTimer: 0,
    };

    this.actionQueue = [];
    this.floatingTexts = [];
    this.particles = [];
  }

  prepareDay(dayNum = this.currentDay) {
    this._setupDayState(dayNum);
    this.status = 'day_intro';
  }

  openLayoutEditor() {
    if (this.status === 'day_intro' || this.status === 'playing' || this.status === 'paused') {
      this.clearQueue();
      this.status = 'layout';
      const firstMovable = this.stations.find((s) => s.unlocked && s.movable !== false);
      this.selectedLayoutStationId = firstMovable ? firstMovable.id : null;
    }
  }

  finishLayoutAndPlay() {
    if (this.status === 'layout') {
      this.selectedLayoutStationId = null;
      this.status = 'playing';
    }
  }

  getStationFootprintCells(st, gx = st.gx, gy = st.gy) {
    const w = st?.footprint?.w || 1;
    const h = st?.footprint?.h || 1;
    const cells = [];
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        cells.push({ gx: gx + dx, gy: gy + dy });
      }
    }
    return cells;
  }

  isBuildableTile(gx, gy) {
    if (gx < 0 || gx >= GRID_COLS || gy < 2 || gy > 7) return false;
    // Keep Delivery House entrance & Elf spawn open
    if ((gx === 3 && gy === 2) || (gx === 4 && gy === 4)) return false;
    return true;
  }

  _getOccupiedTilesSet(excludeStationId = null) {
    const occ = new Set();
    for (const st of this.stations) {
      if (!st.unlocked || st.id === excludeStationId) continue;
      if (this.customLayout?.[st.id]) {
        for (const c of this.getStationFootprintCells(st)) {
          occ.add(tileKey(c.gx, c.gy));
        }
      } else {
        occ.add(tileKey(st.gx, st.gy));
      }
    }
    return occ;
  }

  _findInteractTileFor(st, gx, gy, occupied) {
    const cells = this.customLayout?.[st.id] ? this.getStationFootprintCells(st, gx, gy) : [{ gx, gy }];
    const ownSet = new Set(cells.map((c) => tileKey(c.gx, c.gy)));
    // Prefer directly in front (+y), then sides, then behind
    const dirs = [
      { dx: 0, dy: 1 },
      { dx: -1, dy: 0 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: -1 },
    ];
    for (const { dx, dy } of dirs) {
      for (const c of cells) {
        const nx = c.gx + dx;
        const ny = c.gy + dy;
        const k = tileKey(nx, ny);
        if (nx >= 0 && nx < GRID_COLS && ny >= 1 && ny < GRID_ROWS && !ownSet.has(k) && !occupied.has(k)) {
          return { gx: nx, gy: ny };
        }
      }
    }
    return null;
  }

  _rebuildLayoutGrid() {
    this.blockedTiles = new Set();
    for (const st of this.stations) {
      if (!st.unlocked) continue;
      if (this.customLayout?.[st.id]) {
        for (const c of this.getStationFootprintCells(st)) {
          this.blockedTiles.add(tileKey(c.gx, c.gy));
        }
      } else {
        this.blockedTiles.add(tileKey(st.gx, st.gy));
      }
    }

    for (const st of this.stations) {
      if (!st.unlocked) continue;
      if (this.customLayout?.[st.id]) {
        const otherOcc = this._getOccupiedTilesSet(st.id);
        const best = this._findInteractTileFor(st, st.gx, st.gy, otherOcc);
        if (best) {
          st.interactTile = best;
        }
      }
    }
  }

  canPlaceStation(stationId, gx, gy) {
    const st = this.getStation(stationId);
    if (!st || !st.unlocked || st.movable === false) return false;
    const cells = this.getStationFootprintCells(st, gx, gy);
    const otherOcc = this._getOccupiedTilesSet(stationId);
    for (const c of cells) {
      if (!this.isBuildableTile(c.gx, c.gy)) return false;
      if (otherOcc.has(tileKey(c.gx, c.gy))) return false;
    }
    // Ensure there is at least one open adjacent interactTile
    const ownSet = new Set(cells.map((c) => tileKey(c.gx, c.gy)));
    const dirs = [
      { dx: 0, dy: 1 },
      { dx: -1, dy: 0 },
      { dx: 1, dy: 0 },
      { dx: 0, dy: -1 },
    ];
    for (const { dx, dy } of dirs) {
      for (const c of cells) {
        const nx = c.gx + dx;
        const ny = c.gy + dy;
        const k = tileKey(nx, ny);
        if (nx >= 0 && nx < GRID_COLS && ny >= 1 && ny < GRID_ROWS && !ownSet.has(k) && !otherOcc.has(k)) {
          return true;
        }
      }
    }
    return false;
  }

  moveStation(stationId, gx, gy) {
    if (!this.canPlaceStation(stationId, gx, gy)) {
      this._emit('error');
      return false;
    }
    const st = this.getStation(stationId);
    st.gx = gx;
    st.gy = gy;
    if (!this.customLayout) this.customLayout = {};
    this.customLayout[stationId] = { gx, gy };
    this._rebuildLayoutGrid();
    this._emit('place', { stationId });
    return true;
  }

  resetLayout() {
    this.customLayout = {};
    for (const st of this.stations) {
      const def = STATION_DEFS.find((d) => d.id === st.id);
      if (def) {
        st.gx = def.gx;
        st.gy = def.gy;
        st.interactTile = { ...def.interactTile };
      }
    }
    this._rebuildLayoutGrid();
    this._emit('click');
  }

  beginPreparedDay() {
    if (this.status === 'day_intro') {
      this.status = 'playing';
    }
  }

  startDay(dayNum = this.currentDay) {
    this._setupDayState(dayNum);
    this.status = 'playing';
  }

  togglePause() {
    if (this.status === 'playing') {
      this.status = 'paused';
    } else if (this.status === 'paused') {
      this.status = 'playing';
    }
  }

  openRecipes() {
    if (this.status === 'playing') {
      this.status = 'recipes';
    }
  }

  closeRecipes() {
    if (this.status === 'recipes') {
      this.status = 'playing';
    }
  }

  openLetters(toyId = null) {
    if (this.status === 'playing' || this.status === 'day_intro') {
      this._returnStatusFromLetters = this.status;
      this.lettersFilterToyId = toyId;
      this.status = 'letters';
    }
  }

  closeLetters() {
    if (this.status === 'letters') {
      this.status = this._returnStatusFromLetters || 'playing';
      this._returnStatusFromLetters = null;
      this.lettersFilterToyId = null;
    }
  }

  getStation(stationId) {
    return this.stations.find((s) => s.id === stationId) || null;
  }

  addFloatingText(gx, gy, text, color = '#fff7d6') {
    this.floatingTexts.push({
      gx,
      gy,
      text,
      color,
      age: 0,
      duration: 1.25,
    });
  }

  spawnParticles(gx, gy, color = '#ffd166', count = 10) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 0.6 + Math.random() * 1.3;
      this.particles.push({
        gx,
        gy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        vz: 1.5 + Math.random() * 1.8,
        z: 0.4,
        color,
        size: 2.5 + Math.random() * 2.5,
        age: 0,
        duration: 0.55 + Math.random() * 0.3,
      });
    }
  }

  enqueueStation(stationId, clickSource = 'auto') {
    if (this.status !== 'playing') return false;
    const st = this.getStation(stationId);
    if (!st) return false;

    if (!st.unlocked) {
      const msg =
        this.currentDay < (st.unlockDay || 1)
          ? `Desbloqueia no Dia ${st.unlockDay}`
          : 'Compre na Loja!';
      this.addFloatingText(st.gx + 0.5, st.gy + 0.5, msg, '#ff8b7b');
      this._emit('error');
      return false;
    }

    if (clickSource === 'station_only' && st.state === 'ready') {
      this.addFloatingText(st.gx + 0.5, st.gy + 0.5, 'Clique no item pronto!', '#ffe066');
      this._emit('error');
      return false;
    }

    if (this.actionQueue.length >= MAX_QUEUE_LENGTH) {
      this.addFloatingText(st.gx + 0.5, st.gy + 0.5, 'Fila cheia!', '#ff8b7b');
      this._emit('error');
      return false;
    }

    this.actionQueue.push(stationId);
    this._emit('click', { stationId });
    return true;
  }

  clearQueue() {
    this.actionQueue = [];
    this.elf.path = [];
    this.elf.activeTargetStationId = null;
    this.elf.waitTimer = 0;
  }

  _findBestPathToStation(startTile, st) {
    const candidates = [];
    const seen = new Set();
    const addCandidate = (gx, gy) => {
      const k = tileKey(gx, gy);
      if (seen.has(k)) return;
      if (gx < 0 || gx >= GRID_COLS || gy < 1 || gy >= GRID_ROWS) return;
      if (this.blockedTiles.has(k)) return;
      seen.add(k);
      candidates.push({ gx, gy });
    };

    if (st.interactTile) addCandidate(st.interactTile.gx, st.interactTile.gy);

    const cells = this.customLayout?.[st.id]
      ? this.getStationFootprintCells(st)
      : [{ gx: st.gx, gy: st.gy }];
    for (const c of cells) {
      addCandidate(c.gx, c.gy - 1);
      addCandidate(c.gx, c.gy + 1);
      addCandidate(c.gx - 1, c.gy);
      addCandidate(c.gx + 1, c.gy);
    }

    // If the elf is already standing directly adjacent to the station, interact immediately (zero detour!)
    if (candidates.some((t) => t.gx === startTile.gx && t.gy === startTile.gy)) {
      return [];
    }

    let bestPath = null;
    for (const goal of candidates) {
      const p = findPath(startTile, goal, this.blockedTiles);
      if (p.length > 0 && (!bestPath || p.length < bestPath.length)) {
        bestPath = p;
      }
    }
    if (bestPath) return bestPath;

    const fallback = st.interactTile;
    if (fallback && (startTile.gx !== fallback.gx || startTile.gy !== fallback.gy)) {
      return findPath(startTile, fallback, this.blockedTiles);
    }
    return [];
  }

  _assignNextQueueTarget() {
    if (this.elf.activeTargetStationId || this.actionQueue.length === 0) return;
    const nextId = this.actionQueue.shift();
    const st = this.getStation(nextId);
    if (!st || !st.unlocked) return;

    this.elf.activeTargetStationId = nextId;
    this.elf.waitTimer = 0;
    const startTile = { gx: Math.round(this.elf.gx), gy: Math.round(this.elf.gy) };
    this.elf.path = this._findBestPathToStation(startTile, st);
  }

  _updateStations(dt) {
    for (const st of this.stations) {
      if (!st.unlocked) continue;
      if (st.state === 'processing') {
        st.progress += dt;
        if (st.progress >= st.totalTime) {
          st.progress = st.totalTime;
          st.state = 'ready';
          if (st.type === 'processor') {
            st.readyItem = st.pendingOutput || st.output;
            st.pendingOutput = null;
          } else if (st.type === 'assembly') {
            st.readyItem = st.assemblingToy;
            st.assemblingToy = null;
          }
          this.spawnParticles(st.gx + 0.5, st.gy + 0.5, '#ffe066', 12);
          this._emit('ready', { stationId: st.id, itemId: st.readyItem });
        }
      }
    }
  }

  getPendingToyIds() {
    const pending = Object.entries(this.orders || {})
      .filter(([, ord]) => (ord.delivered || 0) < (ord.target || 0))
      .map(([toyId]) => toyId);
    return pending.length > 0 ? pending : this.getActiveToyIds();
  }

  getProcessorChoices(st) {
    if (!st || !st.outputChoices) return [];
    const availableWood = Math.max(1, st.inputBuffer || 0);
    const pending = new Set(this.getPendingToyIds());
    const pendingList = CARPENTRY_MOLDS.filter(
      (m) => pending.has(m.toyId) && (ITEMS[m.itemId]?.woodCost || 1) <= availableWood
    ).map((m) => m.itemId);
    if (pendingList.length > 0) return pendingList;
    const active = new Set(this.getActiveToyIds());
    return CARPENTRY_MOLDS.filter(
      (m) => active.has(m.toyId) && (ITEMS[m.itemId]?.woodCost || 1) <= availableWood
    ).map((m) => m.itemId);
  }

  _beginProcessorInput(st) {
    if (st.outputChoices) {
      st.state = 'choosing';
      st.progress = 0;
      st.readyItem = null;
      st.pendingOutput = null;
      st.chooseOptions = this.getProcessorChoices(st);
      return 'choosing';
    }
    this._startProcessor(st, st.output);
    return 'processing';
  }

  chooseProcessorOutput(stationId, itemId) {
    const st = this.getStation(stationId);
    if (!st || st.state !== 'choosing') return false;
    const opts = st.chooseOptions || [];
    if (!opts.includes(itemId)) return false;
    const cost = ITEMS[itemId]?.woodCost || 1;
    const avail = Math.max(1, st.inputBuffer || 1);
    if (avail < cost) return false;
    st.chooseOptions = [];
    st.batchOutput = itemId;
    const totalCrafts = Math.floor(avail / cost);
    st.inputBuffer = Math.max(0, avail - cost);
    this._startProcessor(st, itemId);
    const shortName = ITEMS[itemId].shortName || ITEMS[itemId].name;
    this.addFloatingText(
      st.gx + 0.5,
      st.gy + 0.3,
      totalCrafts > 1 ? `Esculpindo ${totalCrafts}× ${shortName}!` : `Esculpindo ${shortName}...`,
      '#ffd166'
    );
    this._emit('place', { itemId, stationId: st.id });
    return true;
  }

  _startProcessor(st, outputItemId = null) {
    const outId = outputItemId || st.output;
    const baseDur = ITEMS[outId]?.craftTime ?? st.duration;
    st.state = 'processing';
    st.progress = 0;
    st.totalTime = baseDur * this.getMachineSpeedMultiplier();
    st.readyItem = null;
    st.pendingOutput = outId;
    st.chooseOptions = [];
  }

  _startAssembly(st, toyId) {
    const recipe = ITEMS[toyId]?.ingredients || {};
    for (const [reqId, reqQty] of Object.entries(recipe)) {
      for (let q = 0; q < reqQty; q++) {
        const idx = st.slots.indexOf(reqId);
        if (idx !== -1) st.slots.splice(idx, 1);
      }
    }
    st.assemblingToy = toyId;
    st.targetToy = null;
    st.chooseOptions = [];
    st.state = 'processing';
    st.progress = 0;
    st.totalTime = ITEMS[toyId].assembleTime * this.getMachineSpeedMultiplier();
    st.readyItem = null;
  }

  getAssemblyChoices(st, depositedItems = null) {
    if (!st || st.type !== 'assembly' || !st.slots || st.slots.length === 0) return [];
    const filterItems = depositedItems && depositedItems.length > 0 ? depositedItems : st.slots;
    const filterSet = new Set(filterItems);
    const matchesItem = (toyId) => {
      const recipe = ITEMS[toyId]?.ingredients || {};
      return Object.keys(recipe).some((ing) => filterSet.has(ing));
    };
    const pendingMatches = this.getPendingToyIds().filter(matchesItem);
    if (pendingMatches.length > 0) return pendingMatches;
    return this.getActiveToyIds().filter(matchesItem);
  }

  getMissingIngredientsForToy(st, toyId) {
    const recipe = ITEMS[toyId]?.ingredients || {};
    const slotCounts = countItems(st.slots || []);
    const missing = [];
    for (const [ingId, reqQty] of Object.entries(recipe)) {
      const need = reqQty - (slotCounts[ingId] || 0);
      for (let i = 0; i < need; i++) missing.push(ingId);
    }
    return missing;
  }

  chooseAssemblyToy(stationId, toyId) {
    const st = this.getStation(stationId);
    if (!st || st.type !== 'assembly' || st.state !== 'choosing') return false;
    if (!(st.chooseOptions || []).includes(toyId)) return false;
    st.targetToy = toyId;
    st.chooseOptions = [];
    st.state = 'idle';

    // If all required ingredients for the chosen toy are already on the bench, start immediately!
    if (this.getMissingIngredientsForToy(st, toyId).length === 0) {
      this._startAssembly(st, toyId);
      this.addFloatingText(st.gx + 0.5, st.gy + 0.3, `Montando ${ITEMS[toyId].name}!`, '#a8f0c6');
    } else {
      const missing = this.getMissingIngredientsForToy(st, toyId);
      this.addFloatingText(
        st.gx + 0.5,
        st.gy + 0.3,
        `${ITEMS[toyId].name}: falta ${ITEMS[missing[0]].name}!`,
        '#ffd166'
      );
    }
    this._emit('place', { itemId: toyId, stationId: st.id });
    return true;
  }

  _tryStartAssemblyFromSlots(st) {
    if (st.state !== 'idle') return false;
    // If a specific targetToy was chosen, prioritize completing it first
    if (st.targetToy) {
      if (this.getMissingIngredientsForToy(st, st.targetToy).length === 0) {
        this._startAssembly(st, st.targetToy);
        return true;
      }
      return false;
    }
    const exactToy = findExactRecipe(st.slots, this.getActiveToyIds());
    if (exactToy) {
      this._startAssembly(st, exactToy);
      return true;
    }
    return false;
  }

  _interactWithStation(st) {
    const cap = this.getTrayCapacity();
    const tray = this.elf.tray;

    if (st.type === 'source') {
      if (tray.length < cap) {
        tray.push(st.output);
        this.addFloatingText(st.gx + 0.5, st.gy + 0.3, `+1 ${ITEMS[st.output].name}`, '#d8f3dc');
        this._emit('pickup', { itemId: st.output });
      } else {
        this.addFloatingText(st.gx + 0.5, st.gy + 0.3, 'Bandeja cheia!', '#ff8b7b');
        this._emit('error');
      }
      return;
    }

    if (st.type === 'processor') {
      const takeAllInputs = () => {
        let count = 0;
        for (let i = tray.length - 1; i >= 0; i--) {
          if (tray[i] === st.input) {
            tray.splice(i, 1);
            count += 1;
          }
        }
        return count;
      };
      const inputIdx = tray.indexOf(st.input);

      if (st.state === 'ready' && st.readyItem) {
        const collected = st.readyItem;

        // If batch queue still has enough wood buffered for the same mold, auto-start next immediately on collect
        const batchCost = ITEMS[st.batchOutput]?.woodCost || 1;
        if (st.inputBuffer >= batchCost && st.batchOutput) {
          if (tray.length < cap) {
            tray.push(collected);
            st.inputBuffer -= batchCost;
            this._startProcessor(st, st.batchOutput);
            this.addFloatingText(st.gx + 0.5, st.gy + 0.3, `+1 ${ITEMS[collected].name}`, '#ffe066');
            this._emit('pickup', { itemId: collected, stationId: st.id });
            return;
          }
          // Full tray with extra wood -> Smart Swap also adds wood to batch
          if (inputIdx !== -1) {
            const extra = st.outputChoices ? takeAllInputs() : (tray.splice(inputIdx, 1), 1);
            tray.push(collected);
            st.inputBuffer += extra - batchCost;
            this._startProcessor(st, st.batchOutput);
            this.addFloatingText(st.gx + 0.5, st.gy + 0.3, `Troca: +1 ${ITEMS[collected].name}`, '#ffe066');
            this._emit('pickup', { itemId: collected, stationId: st.id });
            return;
          }
          this.addFloatingText(st.gx + 0.5, st.gy + 0.3, 'Bandeja cheia!', '#ff8b7b');
          this._emit('error');
          return;
        }

        // Smart Swap: take readyItem and immediately insert all matching input even if tray is full
        if (inputIdx !== -1) {
          const taken = st.outputChoices ? takeAllInputs() : (tray.splice(inputIdx, 1), 1);
          tray.push(collected);
          st.inputBuffer = st.outputChoices ? (st.inputBuffer || 0) + taken : 0;
          const nextState = this._beginProcessorInput(st);
          const msg =
            nextState === 'choosing'
              ? `Pegou ${ITEMS[collected].name} • Escolha o molde!`
              : `Troca: +1 ${ITEMS[collected].name}`;
          this.addFloatingText(st.gx + 0.5, st.gy + 0.3, msg, '#ffe066');
          this._emit('pickup', { itemId: collected, stationId: st.id });
          return;
        }
        if (tray.length < cap) {
          tray.push(collected);
          if (st.outputChoices && st.inputBuffer > 0) {
            // Leftover wood (e.g. 1 wood remaining after crafting a 2-wood mold) -> open picker
            this._beginProcessorInput(st);
          } else {
            st.state = 'idle';
            st.progress = 0;
            st.readyItem = null;
            st.batchOutput = null;
          }
          this.addFloatingText(st.gx + 0.5, st.gy + 0.3, `+1 ${ITEMS[collected].name}`, '#ffe066');
          this._emit('pickup', { itemId: collected, stationId: st.id });
          return;
        }
        this.addFloatingText(st.gx + 0.5, st.gy + 0.3, 'Bandeja cheia!', '#ff8b7b');
        this._emit('error');
        return;
      }

      if (st.state === 'choosing') {
        if (st.outputChoices && inputIdx !== -1) {
          const extra = takeAllInputs();
          st.inputBuffer = (st.inputBuffer || 0) + extra;
          st.chooseOptions = this.getProcessorChoices(st);
          this.addFloatingText(
            st.gx + 0.5,
            st.gy + 0.3,
            `+${extra} Madeira (${st.inputBuffer}× no lote)!`,
            '#ffd166'
          );
          this._emit('place', { itemId: st.input, stationId: st.id });
          return;
        }
        this.addFloatingText(st.gx + 0.5, st.gy + 0.3, 'Escolha o molde acima!', '#ffd166');
        this._emit('click');
        return;
      }

      if (st.state === 'idle') {
        if (inputIdx !== -1) {
          const taken = st.outputChoices ? takeAllInputs() : (tray.splice(inputIdx, 1), 1);
          st.inputBuffer = st.outputChoices ? taken : 0;
          const nextState = this._beginProcessorInput(st);
          this.addFloatingText(
            st.gx + 0.5,
            st.gy + 0.3,
            nextState === 'choosing'
              ? taken > 1
                ? `${taken}× Madeira! Escolha o molde!`
                : 'Escolha o molde!'
              : 'Produzindo...',
            '#ffd166'
          );
          this._emit('place', { itemId: st.input, stationId: st.id });
        } else {
          this.addFloatingText(st.gx + 0.5, st.gy + 0.3, `Precisa de ${ITEMS[st.input].name}`, '#ff8b7b');
          this._emit('error');
        }
        return;
      }

      // While processing Carpentry, allow buffering extra wood right away without waiting!
      if (st.state === 'processing' && st.outputChoices && inputIdx !== -1) {
        const extra = takeAllInputs();
        st.inputBuffer = (st.inputBuffer || 0) + extra;
        this.addFloatingText(
          st.gx + 0.5,
          st.gy + 0.3,
          `+${extra} Madeira na fila!`,
          '#d8f3dc'
        );
        this._emit('place', { itemId: st.input, stationId: st.id });
        return;
      }

      this.addFloatingText(st.gx + 0.5, st.gy + 0.3, 'Ainda produzindo...', '#ffd166');
      this._emit('error');
      return;
    }

    if (st.type === 'assembly') {
      if (st.state === 'ready' && st.readyItem) {
        if (tray.length < cap) {
          const toy = st.readyItem;
          tray.push(toy);
          st.state = 'idle';
          st.progress = 0;
          st.readyItem = null;
          this._tryStartAssemblyFromSlots(st);
          this.addFloatingText(st.gx + 0.5, st.gy + 0.3, `+1 ${ITEMS[toy].name}!`, '#ffe066');
          this._emit('pickup', { itemId: toy });
          return;
        }
        // Smart Swap when tray is full: swap a valid ingredient from tray into bench
        const allowed = this.getAllowedBenchIngredients();
        const starterIdx = tray.findIndex((id) => allowed.has(id));
        if (starterIdx !== -1 && st.slots.length < MAX_BENCH_SLOTS) {
          const toy = st.readyItem;
          const dropped = tray[starterIdx];
          tray.splice(starterIdx, 1);
          tray.push(toy);
          st.state = 'idle';
          st.progress = 0;
          st.readyItem = null;
          st.slots.push(dropped);
          this._depositCompatibleFromTray(st);
          this._tryStartAssemblyFromSlots(st);
          this.addFloatingText(st.gx + 0.5, st.gy + 0.3, `Troca: +1 ${ITEMS[toy].name}`, '#ffe066');
          this._emit('pickup', { itemId: toy });
          return;
        }
        this.addFloatingText(st.gx + 0.5, st.gy + 0.3, 'Bandeja cheia!', '#ff8b7b');
        this._emit('error');
        return;
      }

      if (st.state === 'idle' || st.state === 'choosing') {
        const wasChoosing = st.state === 'choosing';
        const prevTarget = st.targetToy;
        if (wasChoosing) {
          st.state = 'idle';
          st.chooseOptions = [];
        }
        const prevSlotCount = st.slots.length;
        const deposited = this._depositCompatibleFromTray(st);
        const newlyDeposited = deposited > 0 ? st.slots.slice(prevSlotCount) : [];
        if (deposited > 0) {
          if (st.state === 'processing') {
            this.addFloatingText(
              st.gx + 0.5,
              st.gy + 0.3,
              `Montando ${ITEMS[st.assemblingToy].name}!`,
              '#a8f0c6'
            );
          } else {
            // Filter choices strictly by the item(s) just deposited and pending (incomplete) orders
            const choices = this.getAssemblyChoices(st, newlyDeposited);
            const targetStillNeeds =
              prevTarget &&
              this.getPendingToyIds().includes(prevTarget) &&
              this.getMissingIngredientsForToy(st, prevTarget).length > 0;
            const depositedMatchesOther =
              !prevTarget ||
              (choices.length > 1 &&
                newlyDeposited.some((id) => !(id in (ITEMS[prevTarget]?.ingredients || {}))));

            if (choices.length > 1 && (!targetStillNeeds || depositedMatchesOther)) {
              st.state = 'choosing';
              st.targetToy = null;
              st.chooseOptions = choices;
              this.addFloatingText(st.gx + 0.5, st.gy + 0.3, 'Escolha o brinquedo!', '#ffd166');
            } else {
              if (choices.length === 1) {
                st.targetToy = choices[0];
              }
              const target = st.targetToy;
              const missing = target ? this.getMissingIngredientsForToy(st, target) : [];
              const msg =
                target && missing.length > 0
                  ? `${ITEMS[target].name}: falta ${ITEMS[missing[0]].name}!`
                  : 'Peça adicionada!';
              this.addFloatingText(st.gx + 0.5, st.gy + 0.3, msg, '#d8f3dc');
            }
          }
          this._emit('place', { stationId: st.id });
        } else if (this._tryStartAssemblyFromSlots(st)) {
          this.addFloatingText(
            st.gx + 0.5,
            st.gy + 0.3,
            `Montando ${ITEMS[st.assemblingToy].name}!`,
            '#a8f0c6'
          );
          this._emit('place', { stationId: st.id });
        } else {
          if (wasChoosing) {
            st.state = 'choosing';
            st.chooseOptions = this.getAssemblyChoices(st);
          }
          let msg = 'Traga peças prontas!';
          if (st.state === 'choosing') {
            msg = 'Escolha o brinquedo acima!';
          } else if (tray.includes('wood')) {
            msg = 'Passe a Madeira na Carpintaria!';
          } else if (tray.some((id) => ITEMS[id]?.category === 'toy')) {
            msg = 'Entregue na Casa de Entrega!';
          } else if (st.targetToy) {
            const missing = this.getMissingIngredientsForToy(st, st.targetToy);
            msg = missing.length > 0 ? `Falta ${ITEMS[missing[0]].name}!` : 'Bancada cheia!';
          } else if (st.slots.length > 0) {
            const missing = [...getValidNextAssemblyItems(st.slots, this.getActiveToyIds())]
              .map((id) => ITEMS[id].name)
              .join(' ou ');
            msg = missing ? `Falta ${missing}!` : 'Bancada cheia!';
          }
          this.addFloatingText(st.gx + 0.5, st.gy + 0.3, msg, '#ff8b7b');
          this._emit('error');
        }
        return;
      }

      // While processing, still allow buffering extra valid ingredients onto the bench
      if (st.state === 'processing') {
        const deposited = this._depositCompatibleFromTray(st);
        if (deposited > 0) {
          this.addFloatingText(st.gx + 0.5, st.gy + 0.3, 'Peça reservada!', '#d8f3dc');
          this._emit('place');
          return;
        }
      }

      this.addFloatingText(st.gx + 0.5, st.gy + 0.3, 'Montando...', '#ffd166');
      this._emit('error');
      return;
    }

    if (st.type === 'sleigh') {
      let deliveredCount = 0;
      let earnedNow = 0;
      const remainingTray = [];

      for (const itemId of tray) {
        const item = ITEMS[itemId];
        if (item && item.category === 'toy') {
          const order = this.orders[itemId];
          if (order && order.delivered < order.target) {
            order.delivered += 1;
            earnedNow += item.value;
            deliveredCount += 1;
          } else {
            // Extra toy accepted for bonus coins so it never deadlocks the tray
            const bonus = Math.round(item.value * 0.4);
            earnedNow += bonus;
            deliveredCount += 1;
          }
        } else {
          remainingTray.push(itemId);
        }
      }

      this.elf.tray = remainingTray;

      if (deliveredCount > 0) {
        this.coins += earnedNow;
        this.dayCoinsEarned += earnedNow;
        this.spawnParticles(st.gx + 0.5, st.gy + 0.5, '#ffd166', 16);
        this.addFloatingText(st.gx + 0.5, st.gy + 0.2, `+${earnedNow} moedas!`, '#ffe066');
        this._emit('deliver', { count: deliveredCount, coins: earnedNow });
        this._checkDayCompletion();
      } else {
        this.addFloatingText(st.gx + 0.5, st.gy + 0.3, 'Traga brinquedos prontos!', '#ff8b7b');
        this._emit('error');
      }
      return;
    }

    if (st.type === 'trash') {
      if (tray.length > 0) {
        const count = tray.length;
        const first = tray[0];
        tray.length = 0;
        const msg = count === 1 ? `Descartado ${ITEMS[first].name}` : `Descartado tudo (${count}×)!`;
        this.addFloatingText(st.gx + 0.5, st.gy + 0.3, msg, '#ced4da');
        this._emit('place', { stationId: st.id });
      } else {
        this.addFloatingText(st.gx + 0.5, st.gy + 0.3, 'Bandeja vazia', '#ced4da');
      }
    }
  }

  _depositCompatibleFromTray(st) {
    const allowed = this.getAllowedBenchIngredients();
    let deposited = 0;

    while (st.slots.length < MAX_BENCH_SLOTS) {
      const idx = this.elf.tray.findIndex((itemId) => allowed.has(itemId));
      if (idx === -1) break;
      const itemId = this.elf.tray.splice(idx, 1)[0];
      st.slots.push(itemId);
      deposited += 1;
    }

    if (st.state === 'idle') {
      this._tryStartAssemblyFromSlots(st);
    }

    return deposited;
  }

  areAllOrdersComplete() {
    return Object.values(this.orders).every((o) => o.delivered >= o.target);
  }

  _checkDayCompletion() {
    if (!this.areAllOrdersComplete()) return;
    const dayDef = DAYS[this.currentDay - 1];
    const stars = computeStarRating(this.timeLeft, this.dayDuration);
    const timeBonus = Math.round(this.timeLeft * 0.3);
    const completionBonus = dayDef.completionBonus;
    const totalBonus = completionBonus + timeBonus;

    this.coins += totalBonus;
    this.dayCoinsEarned += totalBonus;

    const prevStars = this.starsByDay[this.currentDay] || 0;
    this.starsByDay[this.currentDay] = Math.max(prevStars, stars);

    if (this.currentDay < DAYS.length) {
      this.maxUnlockedDay = Math.max(this.maxUnlockedDay, this.currentDay + 1);
      this.status = 'day_win';
    } else {
      this.status = 'campaign_win';
    }

    this.lastDayBreakdown = {
      day: this.currentDay,
      stars,
      timeLeft: this.timeLeft,
      completionBonus,
      timeBonus,
      totalEarned: this.dayCoinsEarned,
    };

    this.clearQueue();
    this._emit('win', { stars, day: this.currentDay });
  }

  _updateElf(dt) {
    const elf = this.elf;
    elf.bobPhase += dt * 4.2;

    if (!elf.activeTargetStationId) {
      this._assignNextQueueTarget();
    }

    if (!elf.activeTargetStationId) return;

    const targetStation = this.getStation(elf.activeTargetStationId);
    if (!targetStation) {
      elf.activeTargetStationId = null;
      elf.path = [];
      return;
    }

    // Move along path if any waypoints remain
    if (elf.path.length > 0) {
      let remainingMove = this.getElfSpeed() * dt;
      while (remainingMove > 0 && elf.path.length > 0) {
        const nextTile = elf.path[0];
        const dx = nextTile.gx - elf.gx;
        const dy = nextTile.gy - elf.gy;
        const dist = Math.hypot(dx, dy);

        if (dist > 0.001) {
          this._updateFacing(dx, dy);
        }

        if (dist <= remainingMove) {
          elf.gx = nextTile.gx;
          elf.gy = nextTile.gy;
          remainingMove -= dist;
          elf.path.shift();
        } else {
          elf.gx += (dx / dist) * remainingMove;
          elf.gy += (dy / dist) * remainingMove;
          remainingMove = 0;
        }
        elf.walkPhase += dt * 11;
      }
      return;
    }

    // Arrived at interactTile; face toward station
    this._updateFacing(targetStation.gx - elf.gx, targetStation.gy - elf.gy);

    // Wait tolerance if machine is nearly done
    if (targetStation.state === 'processing') {
      const remaining = targetStation.totalTime - targetStation.progress;
      if (remaining <= WAIT_TOLERANCE_SECONDS) {
        elf.waitTimer += dt;
        return;
      }
    }

    this._interactWithStation(targetStation);
    elf.activeTargetStationId = null;
    elf.waitTimer = 0;
    this._assignNextQueueTarget();
  }

  _updateFacing(dx, dy) {
    if (Math.abs(dy) >= Math.abs(dx) * 0.85) {
      this.elf.facing = dy >= 0 ? 's' : 'n';
    } else {
      this.elf.facing = dx >= 0 ? 'e' : 'w';
    }
  }

  _updateEffects(dt) {
    this.floatingTexts = this.floatingTexts.filter((ft) => {
      ft.age += dt;
      return ft.age < ft.duration;
    });

    this.particles = this.particles.filter((p) => {
      p.age += dt;
      p.gx += p.vx * dt;
      p.gy += p.vy * dt;
      p.z += p.vz * dt;
      p.vz -= 5.5 * dt;
      if (p.z < 0) p.z = 0;
      return p.age < p.duration;
    });
  }

  update(dt) {
    if (this.status !== 'playing') return;

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this._updateStations(dt);
    this._updateElf(dt);
    this._updateEffects(dt);

    if (this.status === 'playing' && this.timeLeft <= 0 && !this.areAllOrdersComplete()) {
      this.status = 'day_lose';
      this.clearQueue();
      this._emit('lose', { day: this.currentDay });
    }
  }

  getUpgradeCost(upgradeId) {
    const def = UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return Infinity;
    const level = this.upgrades[upgradeId] || 0;
    if (level >= def.maxLevel) return Infinity;
    return def.costs[level];
  }

  canBuyUpgrade(upgradeId) {
    const def = UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return false;
    const level = this.upgrades[upgradeId] || 0;
    if (level >= def.maxLevel) return false;
    if (def.minCompletedDay && !(this.starsByDay[def.minCompletedDay] > 0)) return false;
    return this.coins >= def.costs[level];
  }

  buyUpgrade(upgradeId) {
    if (!this.canBuyUpgrade(upgradeId)) return false;
    const cost = this.getUpgradeCost(upgradeId);
    this.coins -= cost;
    this.upgrades[upgradeId] = (this.upgrades[upgradeId] || 0) + 1;
    this._emit('buy', { upgradeId, level: this.upgrades[upgradeId] });
    return true;
  }

  serialize() {
    return JSON.stringify({
      currentDay: this.currentDay,
      coins: this.coins,
      upgrades: this.upgrades,
      starsByDay: this.starsByDay,
      customLayout: this.customLayout || {},
      maxUnlockedDay: this.maxUnlockedDay,
    });
  }

  deserialize(raw) {
    try {
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return false;
      this.currentDay = Math.min(DAYS.length, Math.max(1, Number(data.currentDay) || 1));
      this.coins = Math.max(0, Number(data.coins) || 0);
      this.upgrades = {
        boots: Number(data.upgrades?.boots) || 0,
        tray: Number(data.upgrades?.tray) || 0,
        speed: Number(data.upgrades?.speed) || 0,
        carpentry2: Number(data.upgrades?.carpentry2) || 0,
        sewing2: Number(data.upgrades?.sewing2) || 0,
        assembly2: Number(data.upgrades?.assembly2) || 0,
      };
      this.starsByDay = data.starsByDay && typeof data.starsByDay === 'object' ? { ...data.starsByDay } : {};
      this.customLayout =
        data.customLayout && typeof data.customLayout === 'object' ? { ...data.customLayout } : {};
      this.maxUnlockedDay = Math.min(DAYS.length, Math.max(1, Number(data.maxUnlockedDay) || 1));
      return true;
    } catch {
      return false;
    }
  }
}
