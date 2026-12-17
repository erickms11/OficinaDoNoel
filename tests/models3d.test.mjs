import test from 'node:test';
import assert from 'node:assert/strict';

import { ITEMS, STATION_DEFS } from '../src/config.js';
import {
  createDeliveryCottage3D,
  createElf3D,
  createEnvironment3D,
  createItemMesh3D,
  createSleigh3D,
  createStationModel3D,
  gridToWorld,
} from '../src/models3d.js';

test('createElf3D, createDeliveryCottage3D, createSleigh3D, and createEnvironment3D build cleanly', () => {
  const elf = createElf3D();
  assert.ok(elf.group.isObject3D);
  assert.ok(elf.leftArm && elf.rightArm && elf.leftLeg && elf.rightLeg && elf.holdAnchor && elf.basketGroup);
  assert.equal(elf.holdAnchor.parent, elf.basketGroup);

  const cottage = createDeliveryCottage3D();
  assert.ok(cottage.isObject3D);
  assert.ok(cottage.userData.chimneyTop);

  const sleigh = createSleigh3D();
  assert.ok(sleigh.isObject3D);

  const env = createEnvironment3D(null);
  assert.ok(env.isObject3D);
  assert.ok(env.children.length > 10);
});

test('every station in STATION_DEFS produces a valid 3D model with hitbox and ringMesh', () => {
  for (const def of STATION_DEFS) {
    const model = createStationModel3D(def);
    assert.ok(model.isObject3D, `Station ${def.id} must return a THREE.Object3D`);
    assert.equal(model.userData.stationId, def.id);
    assert.ok(model.userData.hitbox, `Station ${def.id} needs a raycast hitbox`);
    assert.ok(model.userData.ringMesh, `Station ${def.id} needs a ground highlight ring`);

    const worldPos = gridToWorld(def.gx + 0.5, def.gy + 0.5);
    assert.equal(typeof worldPos.x, 'number');
    assert.equal(typeof worldPos.z, 'number');
  }
});

test('every item in ITEMS produces a valid 3D mesh group', () => {
  for (const itemId of Object.keys(ITEMS)) {
    const mesh = createItemMesh3D(itemId);
    assert.ok(mesh.isObject3D, `Item ${itemId} must return a THREE.Object3D`);
    assert.ok(mesh.children.length > 0, `Item ${itemId} mesh should have geometry children`);
  }
});
