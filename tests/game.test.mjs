import test from 'node:test';
import assert from 'node:assert/strict';

import { ITEMS, MAX_QUEUE_LENGTH, TOY_IDS, computeStarRating } from '../src/config.js';
import { ToyFactoryGame, findExactRecipe } from '../src/game.js';
import { computeViewport, findPath, gridToScreen, hitTestStation, screenToGrid, tileKey } from '../src/iso.js';

function stepGame(game, seconds, dt = 0.05) {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) {
    game.update(dt);
  }
}

test('action queue ordering, repeated clicks, max cap, and clearQueue', () => {
  const game = new ToyFactoryGame();
  game.startDay(1);

  assert.equal(game.enqueueStation('wood_source'), true);
  assert.equal(game.enqueueStation('carpentry_1'), true);
  assert.equal(game.enqueueStation('wood_source'), true);
  assert.deepEqual(game.actionQueue, ['wood_source', 'carpentry_1', 'wood_source']);

  // Locked station cannot be queued
  assert.equal(game.enqueueStation('fabric_source'), false);
  assert.equal(game.actionQueue.length, 3);

  // Fill up to MAX_QUEUE_LENGTH
  while (game.actionQueue.length < MAX_QUEUE_LENGTH) {
    assert.equal(game.enqueueStation('paint_source'), true);
  }
  assert.equal(game.actionQueue.length, MAX_QUEUE_LENGTH);
  assert.equal(game.enqueueStation('paint_source'), false);

  // Clear queue resets queue and active path/target
  game.update(0.05);
  assert.ok(game.elf.activeTargetStationId !== null);
  game.clearQueue();
  assert.equal(game.actionQueue.length, 0);
  assert.equal(game.elf.activeTargetStationId, null);
  assert.equal(game.elf.path.length, 0);
});

test('A* pathfinding routes around blocked station tiles without clipping', () => {
  const blocked = new Set([tileKey(4, 4), tileKey(5, 4), tileKey(4, 1)]);
  const path = findPath({ gx: 3, gy: 4 }, { gx: 6, gy: 4 }, blocked);

  assert.ok(path.length > 0);
  for (const step of path) {
    assert.equal(blocked.has(tileKey(step.gx, step.gy)), false);
  }
  const last = path[path.length - 1];
  assert.deepEqual(last, { gx: 6, gy: 4 });
});

test('full Car production loop completes Day 1 order and awards coins', () => {
  const game = new ToyFactoryGame();
  game.startDay(1); // Needs 3 cars

  for (let i = 0; i < 3; i++) {
    game.enqueueStation('wood_source');
    game.enqueueStation('carpentry_1');
    game.enqueueStation('paint_source');
    stepGame(game, 3.0);

    // Pick Car mold from Carpentry menu
    assert.equal(game.chooseProcessorOutput('carpentry_1', 'car_base'), true);
    stepGame(game, 3.5);

    game.enqueueStation('carpentry_1');
    game.enqueueStation('assembly_1');
    stepGame(game, 5.5);

    game.enqueueStation('assembly_1');
    game.enqueueStation('sleigh');
    stepGame(game, 4.5);
  }

  assert.equal(game.orders.car.delivered, 3);
  assert.equal(game.status, 'day_win');
  assert.ok(game.coins > 0);
  assert.ok(game.starsByDay[1] >= 1);
});

test('Bear and Train recipes work in any deposit order without colliding with Car', () => {
  const game = new ToyFactoryGame();
  game.startDay(3); // Day 3 unlocks fabric, sewing_1, and spring

  // Bear: deposit fabric FIRST, then plush_part
  game.enqueueStation('fabric_source');
  game.enqueueStation('sewing_1');
  game.enqueueStation('fabric_source');
  game.enqueueStation('assembly_1');
  stepGame(game, 8);

  const asm = game.getStation('assembly_1');
  assert.deepEqual(asm.slots, ['fabric']);

  game.enqueueStation('sewing_1');
  game.enqueueStation('assembly_1');
  stepGame(game, 2.5);
  assert.equal(asm.state, 'processing');
  assert.equal(asm.assemblingToy, 'bear');

  stepGame(game, 3.0);
  assert.equal(asm.state, 'ready');
  assert.equal(asm.readyItem, 'bear');

  // Collect bear and clear bench
  game.enqueueStation('assembly_1');
  game.enqueueStation('sleigh');
  stepGame(game, 5);
  assert.equal(game.orders.bear.delivered, 1);

  // Train: 2x wood at Carpentry -> 1x train_base + spring
  game.enqueueStation('spring_source');
  game.enqueueStation('assembly_1');
  stepGame(game, 5);
  assert.deepEqual(asm.slots, ['spring']);

  // Bring 1 wood first: train_base must NOT appear yet!
  game.enqueueStation('wood_source');
  game.enqueueStation('carpentry_1');
  stepGame(game, 4.0);
  const carp = game.getStation('carpentry_1');
  assert.equal(carp.state, 'choosing');
  assert.equal(carp.chooseOptions.includes('train_base'), false);

  // Bring 2nd wood while choosing: train_base unlocks!
  game.enqueueStation('wood_source');
  game.enqueueStation('carpentry_1');
  stepGame(game, 4.0);
  assert.equal(carp.chooseOptions.includes('train_base'), true);
  assert.equal(game.chooseProcessorOutput('carpentry_1', 'train_base'), true);
  assert.equal(carp.inputBuffer, 0);
  stepGame(game, 6.6);

  game.enqueueStation('carpentry_1');
  game.enqueueStation('assembly_1');
  stepGame(game, 3.0);

  assert.equal(asm.state, 'processing');
  assert.equal(asm.assemblingToy, 'train');
  stepGame(game, 7.2);
  assert.equal(asm.readyItem, 'train');
});

test('Smart Swap at Carpentry prevents full-tray deadlock when tray holds [wood, paint]', () => {
  const game = new ToyFactoryGame();
  game.startDay(1);

  // Carpentry already has car_base ready
  const carp = game.getStation('carpentry_1');
  carp.state = 'ready';
  carp.readyItem = 'car_base';

  // Elf arrives at carpentry holding [wood, paint] (capacity = 2, full!)
  game.elf.gx = carp.interactTile.gx;
  game.elf.gy = carp.interactTile.gy;
  game.elf.tray = ['wood', 'paint'];
  game.enqueueStation('carpentry_1');
  stepGame(game, 0.2);

  // Smart swap: consumes wood, opens mold picker, collects car_base
  assert.deepEqual(game.elf.tray, ['paint', 'car_base']);
  assert.equal(carp.state, 'choosing');
  assert.deepEqual(carp.chooseOptions, ['car_base']);
});

test('short-wait tolerance waits when arriving with <= 1.6s remaining and collects on finish', () => {
  const game = new ToyFactoryGame();
  game.startDay(1);

  const carp = game.getStation('carpentry_1');
  carp.state = 'processing';
  carp.pendingOutput = 'car_base';
  carp.totalTime = 3.0;
  carp.progress = 2.1; // 0.9s remaining (<= 1.6s)

  game.elf.gx = carp.interactTile.gx;
  game.elf.gy = carp.interactTile.gy;
  game.enqueueStation('carpentry_1');

  // Step 0.5s: elf should wait instead of failing/moving on
  stepGame(game, 0.5);
  assert.equal(game.elf.activeTargetStationId, 'carpentry_1');
  assert.equal(game.elf.tray.length, 0);

  // Step another 0.6s: carpentry finishes and elf collects car_base immediately
  stepGame(game, 0.6);
  assert.deepEqual(game.elf.tray, ['car_base']);
  assert.equal(carp.state, 'idle');
});

test('star ratings, day defeat on timeout, and shop upgrades work properly', () => {
  assert.equal(computeStarRating(25, 100), 3);
  assert.equal(computeStarRating(15, 100), 2);
  assert.equal(computeStarRating(5, 100), 1);
  assert.equal(computeStarRating(0, 100), 0);

  const game = new ToyFactoryGame();
  game.startDay(1);
  stepGame(game, 106);
  assert.equal(game.status, 'day_lose');

  // Upgrades
  game.coins = 900;
  assert.equal(game.buyUpgrade('boots'), true);
  assert.ok(game.getElfSpeed() > 3.2);

  assert.equal(game.buyUpgrade('tray'), true);
  assert.equal(game.getTrayCapacity(), 3);

  assert.equal(game.buyUpgrade('speed'), true);
  assert.ok(game.getMachineSpeedMultiplier() < 1);

  assert.equal(game.buyUpgrade('carpentry2'), true);
  game.startDay(1);
  assert.equal(game.getStation('carpentry_2').unlocked, true);
});

test('top-down computeViewport, gridToScreen, and hitTestStation hit every station cleanly', () => {
  const game = new ToyFactoryGame();
  game.startDay(3);
  const vp = computeViewport(1280, 720);

  assert.ok(vp.tileW > 0 && vp.tileH > 0);
  assert.ok(Math.abs(vp.tileH / vp.tileW - 0.86) < 0.001);

  for (const st of game.stations) {
    const center = gridToScreen(st.gx + 0.5, st.gy + 0.5, vp);
    const roundTrip = screenToGrid(center.x, center.y, vp);
    assert.equal(roundTrip.gx, st.gx);
    assert.equal(roundTrip.gy, st.gy);

    const hit = hitTestStation(center.x, center.y, game.stations, vp);
    assert.equal(hit?.id, st.id, `Expected ${st.id} to be hit at its tile center`);
  }
});

test('prepareDay pauses timer on day_intro and beginPreparedDay starts playing', () => {
  const game = new ToyFactoryGame();
  game.prepareDay(2);
  assert.equal(game.status, 'day_intro');
  const initialTime = game.timeLeft;

  // Timer and queue should not advance while in day_intro
  stepGame(game, 2.0);
  assert.equal(game.timeLeft, initialTime);
  assert.equal(game.enqueueStation('wood_source'), false);

  game.beginPreparedDay();
  assert.equal(game.status, 'playing');
  assert.equal(game.enqueueStation('wood_source'), true);
  stepGame(game, 1.0);
  assert.ok(game.timeLeft < initialTime);
});

test('elf directional facing updates properly for up (n), down (s), right (e), and left (w)', () => {
  const game = new ToyFactoryGame();
  game.startDay(1);

  const sleigh = game.getStation('sleigh');
  const paint = game.getStation('paint_source');
  const asm = game.getStation('assembly_1');

  // Move up directly below Casa de Entrega
  game.elf.gx = sleigh.interactTile.gx;
  game.elf.gy = sleigh.interactTile.gy + 2;
  game.enqueueStation('sleigh');
  game.update(0.1);
  assert.equal(game.elf.facing, 'n');

  // Move down along open lane (1,3) -> paint_source interactTile (1,5)
  game.clearQueue();
  game.elf.gx = paint.interactTile.gx;
  game.elf.gy = paint.interactTile.gy - 2;
  game.enqueueStation('paint_source');
  game.update(0.1);
  assert.equal(game.elf.facing, 's');

  // Move right directly to the left of Bancada de Montagem 1
  game.clearQueue();
  game.elf.gx = asm.interactTile.gx - 3;
  game.elf.gy = asm.interactTile.gy;
  game.enqueueStation('assembly_1');
  game.update(0.1);
  assert.equal(game.elf.facing, 'e');

  // Move left directly to the right of Bancada de Pintura
  game.clearQueue();
  game.elf.gx = paint.interactTile.gx + 3;
  game.elf.gy = paint.interactTile.gy;
  game.enqueueStation('paint_source');
  game.update(0.1);
  assert.equal(game.elf.facing, 'w');
});

test('ready machines require clicking the ready item (collect) rather than station base (station_only)', () => {
  const game = new ToyFactoryGame();
  game.startDay(1);

  const carp = game.getStation('carpentry_1');
  carp.state = 'ready';
  carp.readyItem = 'car_base';

  game.elf.gx = carp.interactTile.gx;
  game.elf.gy = carp.interactTile.gy;

  assert.equal(game.enqueueStation('carpentry_1', 'station_only'), false);
  assert.equal(game.actionQueue.length, 0);
  assert.equal(game.floatingTexts[game.floatingTexts.length - 1]?.text, 'Clique no item pronto!');

  assert.equal(game.enqueueStation('carpentry_1', 'collect'), true);
  stepGame(game, 0.2);
  assert.deepEqual(game.elf.tray, ['car_base']);
  assert.equal(carp.state, 'idle');
});

test('Day 1 assembly buffers multiple car_bases, leaves excess on bench, and auto-starts 2nd car', () => {
  const game = new ToyFactoryGame();
  game.startDay(1); // Only car is active

  const asm = game.getStation('assembly_1');
  game.elf.gx = asm.interactTile.gx;
  game.elf.gy = asm.interactTile.gy;
  game.elf.tray = ['car_base', 'car_base'];

  game.enqueueStation('assembly_1');
  stepGame(game, 0.1);

  assert.deepEqual(asm.slots, ['car_base', 'car_base']);
  assert.deepEqual(game.elf.tray, []);

  // Empty tray reports missing piece
  game.enqueueStation('assembly_1');
  stepGame(game, 0.1);
  assert.equal(game.floatingTexts[game.floatingTexts.length - 1]?.text, 'Falta Tinta!');

  // Bringing 2 paints starts car #1 and buffers ['car_base', 'paint'] for car #2
  game.elf.tray = ['paint', 'paint'];
  game.enqueueStation('assembly_1');
  stepGame(game, 0.1);
  assert.equal(asm.state, 'processing');
  assert.equal(asm.assemblingToy, 'car');
  assert.deepEqual(asm.slots, ['car_base', 'paint']);
  assert.deepEqual(game.elf.tray, []);

  // Wait for car #1 to finish, collect it -> car #2 starts automatically!
  stepGame(game, 2.3);
  assert.equal(asm.state, 'ready');
  game.enqueueStation('assembly_1', 'collect');
  stepGame(game, 0.1);
  assert.deepEqual(game.elf.tray, ['car']);
  assert.equal(asm.state, 'processing');
  assert.equal(asm.assemblingToy, 'car');
  assert.deepEqual(asm.slots, []);
});

test('Day 3 smart recipe recovery builds car from bench holding two car_bases plus paint', () => {
  const game = new ToyFactoryGame();
  game.startDay(3);

  const asm = game.getStation('assembly_1');
  asm.slots = ['car_base', 'car_base'];
  game.elf.gx = asm.interactTile.gx;
  game.elf.gy = asm.interactTile.gy;
  game.elf.tray = ['paint'];

  game.enqueueStation('assembly_1');
  stepGame(game, 0.1);

  assert.equal(asm.state, 'processing');
  assert.equal(asm.assemblingToy, 'car');
  assert.deepEqual(asm.slots, ['car_base']);
  assert.deepEqual(game.elf.tray, []);
});

test('Carpentry mold picker lists only active day wooden molds (Day 1: car, Day 2: car + horse)', () => {
  const game = new ToyFactoryGame();
  game.startDay(1);
  const carp = game.getStation('carpentry_1');
  game.elf.gx = carp.interactTile.gx;
  game.elf.gy = carp.interactTile.gy;
  game.elf.tray = ['wood'];
  game.enqueueStation('carpentry_1');
  stepGame(game, 0.1);
  assert.equal(carp.state, 'choosing');
  assert.deepEqual(carp.chooseOptions, ['car_base']);

  game.startDay(2);
  const carp2 = game.getStation('carpentry_1');
  game.elf.gx = carp2.interactTile.gx;
  game.elf.gy = carp2.interactTile.gy;
  game.elf.tray = ['wood'];
  game.enqueueStation('carpentry_1');
  stepGame(game, 0.1);
  assert.equal(carp2.state, 'choosing');
  assert.deepEqual(carp2.chooseOptions, ['car_base', 'horse_base']);
  assert.equal(game.chooseProcessorOutput('carpentry_1', 'horse_base'), true);
  assert.equal(carp2.state, 'processing');
  stepGame(game, 4.0);
  assert.equal(carp2.state, 'ready');
  assert.equal(carp2.readyItem, 'horse_base');
});

test('Carpentry batch delivery consumes all wood from tray and auto-carves remaining pieces of chosen mold', () => {
  const game = new ToyFactoryGame();
  game.startDay(2);
  const carp = game.getStation('carpentry_1');
  game.elf.gx = carp.interactTile.gx;
  game.elf.gy = carp.interactTile.gy;
  game.elf.tray = ['wood', 'wood'];

  // Deliver both woods at once
  game.enqueueStation('carpentry_1');
  stepGame(game, 0.1);
  assert.deepEqual(game.elf.tray, []);
  assert.equal(carp.state, 'choosing');
  assert.equal(carp.inputBuffer, 2);

  // Pick horse_base -> starts 1st, keeps 1 buffered
  assert.equal(game.chooseProcessorOutput('carpentry_1', 'horse_base'), true);
  assert.equal(carp.state, 'processing');
  assert.equal(carp.inputBuffer, 1);

  // 1st finishes -> collect it -> 2nd horse_base starts automatically!
  stepGame(game, 4.0);
  assert.equal(carp.state, 'ready');
  assert.equal(carp.readyItem, 'horse_base');

  game.enqueueStation('carpentry_1', 'collect');
  stepGame(game, 0.1);
  assert.deepEqual(game.elf.tray, ['horse_base']);
  assert.equal(carp.state, 'processing');
  assert.equal(carp.inputBuffer, 0);

  // 2nd finishes -> collect it -> carpentry returns to idle
  stepGame(game, 4.0);
  assert.equal(carp.state, 'ready');
  assert.equal(carp.readyItem, 'horse_base');
  game.enqueueStation('carpentry_1', 'collect');
  stepGame(game, 0.1);
  assert.deepEqual(game.elf.tray, ['horse_base', 'horse_base']);
  assert.equal(carp.state, 'idle');
});

test('Trash empties entire tray and Assembly opens toy picker when shared ingredient like fabric is deposited', () => {
  const game = new ToyFactoryGame();
  game.startDay(2); // Orders: car, bear (plush_part + fabric), horse (horse_base + fabric)

  // Trash empties entire tray in one visit
  const trash = game.getStation('trash');
  game.elf.gx = trash.interactTile.gx;
  game.elf.gy = trash.interactTile.gy;
  game.elf.tray = ['wood', 'paint'];
  game.enqueueStation('trash');
  stepGame(game, 0.1);
  assert.deepEqual(game.elf.tray, []);

  // Deposit fabric on Assembly -> opens toy picker with bear & horse
  const asm = game.getStation('assembly_1');
  game.elf.gx = asm.interactTile.gx;
  game.elf.gy = asm.interactTile.gy;
  game.elf.tray = ['fabric'];
  game.enqueueStation('assembly_1');
  stepGame(game, 0.1);
  assert.equal(asm.state, 'choosing');
  assert.deepEqual(asm.chooseOptions, ['bear', 'horse']);

  // Pick horse -> waits for horse_base
  assert.equal(game.chooseAssemblyToy('assembly_1', 'horse'), true);
  assert.equal(asm.state, 'idle');
  assert.equal(asm.targetToy, 'horse');

  // Bring horse_base -> immediately starts assembling horse!
  game.elf.tray = ['horse_base'];
  game.enqueueStation('assembly_1');
  stepGame(game, 0.1);
  assert.equal(asm.state, 'processing');
  assert.equal(asm.assemblingToy, 'horse');
});

test('Workshop Layout Editor moves stations by 2/3/4-block footprint, persists in save, and resets cleanly', () => {
  const game = new ToyFactoryGame();
  game.prepareDay(1);
  game.openLayoutEditor();
  assert.equal(game.status, 'layout');

  // Verify footprints (2, 3, 4 blocks)
  const wood = game.getStation('wood_source');
  const carp = game.getStation('carpentry_1');
  const asm = game.getStation('assembly_1');
  const sleigh = game.getStation('sleigh');
  assert.equal(game.getStationFootprintCells(wood).length, 2);
  assert.equal(game.getStationFootprintCells(carp).length, 3);
  assert.equal(game.getStationFootprintCells(asm).length, 2);
  assert.equal(game.getStationFootprintCells(sleigh).length, 4);

  // Cannot place out of buildable bounds or on Delivery House
  assert.equal(game.canPlaceStation('wood_source', 3, 1), false);
  assert.equal(game.canPlaceStation('carpentry_1', 8, 5), false); // 3-wide overflows x=10

  // Move carpentry_1 (3 blocks) to (0, 4) -> occupies (0,4),(1,4),(2,4)
  assert.equal(game.moveStation('carpentry_1', 0, 4), true);
  assert.equal(carp.gx, 0);
  assert.equal(carp.gy, 4);

  // Save & reload preserves customLayout
  const saved = game.serialize();
  const game2 = new ToyFactoryGame();
  assert.equal(game2.deserialize(saved), true);
  game2.prepareDay(1);
  assert.equal(game2.getStation('carpentry_1').gx, 0);
  assert.equal(game2.getStation('carpentry_1').gy, 4);

  // Reset restores defaults
  game2.resetLayout();
  assert.equal(game2.getStation('carpentry_1').gx, 3);
  assert.equal(game2.getStation('carpentry_1').gy, 6);

  game.finishLayoutAndPlay();
  assert.equal(game.status, 'playing');
});

test('openRecipes pauses timer in recipes status and closeRecipes resumes playing', () => {
  const game = new ToyFactoryGame();
  game.startDay(1);
  const t0 = game.timeLeft;

  game.openRecipes();
  assert.equal(game.status, 'recipes');
  stepGame(game, 1.5);
  assert.equal(game.timeLeft, t0);

  game.closeRecipes();
  assert.equal(game.status, 'playing');
  stepGame(game, 0.5);
  assert.ok(game.timeLeft < t0);
});

test('all 10 toy recipes are strictly prefix-free and match uniquely', () => {
  assert.equal(TOY_IDS.length, 10);

  for (const toyId of TOY_IDS) {
    const recipe = ITEMS[toyId].ingredients;
    const slots = [];
    for (const [ingId, qty] of Object.entries(recipe)) {
      for (let i = 0; i < qty; i++) slots.push(ingId);
    }
    assert.equal(findExactRecipe(slots, TOY_IDS), toyId, `Exact slots for ${toyId} should match ${toyId}`);

    // Removing any single ingredient must NOT accidentally match another toy
    for (let i = 0; i < slots.length; i++) {
      const partial = slots.slice(0, i).concat(slots.slice(i + 1));
      assert.equal(
        findExactRecipe(partial, TOY_IDS),
        null,
        `Partial slots for ${toyId} (${partial.join(',')}) must not match another recipe`
      );
    }
  }
});

test('Assembly and Carpentry filter strictly by newly deposited item and hide completed orders', () => {
  const game = new ToyFactoryGame();
  game.startDay(2); // Orders: car, bear, horse
  const asm = game.getStation('assembly_1');
  game.elf.gx = asm.interactTile.gx;
  game.elf.gy = asm.interactTile.gy;

  // Suppose leftover paint is already on the bench, and player drops plush_part
  asm.slots = ['paint'];
  game.elf.tray = ['plush_part'];
  game.enqueueStation('assembly_1');
  stepGame(game, 0.1);
  // plush_part only matches bear on Day 2 (NOT car!), so it auto-selects bear without showing car
  assert.equal(asm.state, 'idle');
  assert.equal(asm.targetToy, 'bear');

  // Now mark car as completely delivered (2/2)
  game.orders.car.delivered = game.orders.car.target;
  const carp = game.getStation('carpentry_1');
  game.elf.gx = carp.interactTile.gx;
  game.elf.gy = carp.interactTile.gy;
  game.elf.tray = ['wood'];
  game.enqueueStation('carpentry_1');
  stepGame(game, 0.1);
  // Carpentry should hide car_base since car is already complete, leaving only horse_base
  assert.deepEqual(carp.chooseOptions, ['horse_base']);

  // Also test fabric on Day 2 when bear is already complete: only horse should remain
  game.orders.bear.delivered = game.orders.bear.target;
  asm.slots = [];
  asm.targetToy = null;
  asm.state = 'idle';
  game.elf.gx = asm.interactTile.gx;
  game.elf.gy = asm.interactTile.gy;
  game.elf.tray = ['fabric'];
  game.enqueueStation('assembly_1');
  stepGame(game, 0.1);
  assert.equal(asm.state, 'idle');
  assert.equal(asm.targetToy, 'horse');
});
