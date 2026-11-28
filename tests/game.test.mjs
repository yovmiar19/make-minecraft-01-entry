// Headless checks for the parts of Fulcrum Isle that do not need a browser: the world's weight
// bookkeeping, the tilt it produces, beacon towers and the player's mine/build rules. `npm test`
// runs them with Node's built-in test runner; the renderer and the HUD are exercised by playing the
// game, not here.

import test from 'node:test';
import assert from 'node:assert/strict';

import { IslandWorld } from '../game/src/world.js';
import { Balance } from '../game/src/balance.js';
import { BeaconSystem } from '../game/src/beacons.js';
import { Player } from '../game/src/player.js';
import { BLOCK, blockWeight, isBreakable } from '../game/src/blocks.js';
import { TILT, BALANCE, PLAYER } from '../game/src/config.js';

const SEED = 7;

test('the same seed generates the same island', () => {
  const a = new IslandWorld(SEED);
  const b = new IslandWorld(SEED);
  const c = new IslandWorld(SEED + 1);
  assert.deepEqual(a.voxels, b.voxels);
  assert.notDeepEqual(a.voxels, c.voxels);
});

test('the island is a solid floating mass with a crystal fulcrum', () => {
  const world = new IslandWorld(SEED);
  assert.ok(world.mass > 1000, 'the island should weigh thousands of blocks');
  assert.ok(world.crystalCells.length > 0, 'the pivot crystal should exist');
  for (const cell of world.crystalCells) {
    assert.equal(isBreakable(world.get(cell.x, cell.y, cell.z)), false, 'the fulcrum cannot be broken');
  }
  assert.equal(world.surfaceTop(0, 0) !== null, true, 'the shelf is walkable at the pivot');
});

test('mining and placing move mass and torque by the block weight', () => {
  const world = new IslandWorld(SEED);
  const spot = world.findSpawnSpot();
  const top = world.get(spot.x, spot.y - 1, spot.z);
  const weight = blockWeight(top);
  const mass = world.mass;
  const torqueX = world.torqueX;
  world.set(spot.x, spot.y - 1, spot.z, BLOCK.AIR);
  assert.equal(world.mass, mass - weight);
  assert.equal(world.torqueX, torqueX - weight * spot.x);
  world.set(spot.x, spot.y - 1, spot.z, top);
  assert.equal(world.mass, mass);
  assert.equal(world.torqueX, torqueX);
});

test('leadstone is heavier than basalt, and puffstone is almost weightless', () => {
  assert.equal(blockWeight(BLOCK.LEADSTONE), 4);
  assert.ok(blockWeight(BLOCK.LEADSTONE) > blockWeight(BLOCK.BASALT));
  assert.ok(blockWeight(BLOCK.PUFFSTONE) < blockWeight(BLOCK.TURF));
  assert.equal(blockWeight(BLOCK.CRYSTAL), 0);
});

test('a heavy weight on one side tilts the isle toward it', () => {
  const world = new IslandWorld(SEED);
  const balance = new Balance(world);
  balance.setExternalTorque(300, 0);
  for (let i = 0; i < 120; i++) balance.update(1 / 60, null);
  assert.ok(balance.angle > 0, 'the isle should lean');
  assert.ok(balance.dirX > 0.9, 'the lean should point at the weight');
  assert.ok(balance.angle < TILT.bands.capsize, 'the stiffness should hold a moderate weight');
});

test('past the capsize angle the isle turns turtle', () => {
  const world = new IslandWorld(SEED);
  const balance = new Balance(world);
  balance.setExternalTorque(1e6, 0);
  let capsized = false;
  for (let i = 0; i < 200 && !capsized; i++) {
    balance.update(1 / 60, null);
    capsized = balance.capsized;
  }
  assert.equal(capsized, true);
  assert.ok(balance.angle >= TILT.bands.capsize);
});

test('stacking the tower on the socket lights the beacon and starts the next one', () => {
  const world = new IslandWorld(SEED);
  const balance = new Balance(world);
  const beacons = new BeaconSystem(world, balance, SEED);
  const socket = beacons.current;
  assert.ok(socket, 'there should be a socket to build on');
  assert.equal(socket.lit, false);

  let litInfo = null;
  beacons.onLit = (info) => { litInfo = info; };
  for (let i = 1; i <= socket.targetHeight; i++) {
    world.set(socket.x, socket.y + i, socket.z, BLOCK.PUFFSTONE);
  }
  beacons.update(1 / 60);

  assert.equal(socket.lit, true);
  assert.ok(beacons.score > 0, 'lighting a beacon scores');
  assert.ok(litInfo, 'the run should hear about it');
  assert.equal(beacons.litCount, 1);
  assert.equal(beacons.index, 1, 'a fresh socket should be waiting');
  assert.notEqual(beacons.current, socket);
});

test('a beacon scores its height times its distance, plus the calm bonus', () => {
  const world = new IslandWorld(SEED);
  const balance = new Balance(world);
  const beacons = new BeaconSystem(world, balance, SEED);
  const socket = beacons.current;
  const distance = Math.hypot(socket.x + 0.5, socket.z + 0.5);
  let info = null;
  beacons.onLit = (lit) => { info = lit; };
  for (let i = 1; i <= socket.targetHeight; i++) {
    world.set(socket.x, socket.y + i, socket.z, BLOCK.PUFFSTONE);
  }
  beacons.update(1 / 60);

  assert.ok(info, 'the beacon should light');
  assert.equal(info.base, Math.round(socket.targetHeight * distance * 10), 'the tower height times its distance from the pivot');
  assert.equal(info.gained, info.base + info.calmBonus);
  assert.equal(beacons.score, info.gained);
});

test('after eight beacons the run stays open in endless mode', () => {
  const world = new IslandWorld(SEED);
  const balance = new Balance(world);
  const beacons = new BeaconSystem(world, balance, SEED);
  const seen = [];
  beacons.onLit = (info) => seen.push(info);

  for (let n = 0; n < 10; n++) {
    const socket = beacons.current;
    for (let i = 1; i <= socket.targetHeight; i++) {
      world.set(socket.x, socket.y + i, socket.z, BLOCK.PUFFSTONE);
    }
    for (let f = 0; f < 30 && !socket.lit; f++) beacons.update(1 / 60);
    assert.equal(socket.lit, true, `beacon ${n + 1} should light`);
  }

  assert.equal(beacons.litCount, 10);
  assert.equal(beacons.steadHand, true, 'eight lit beacons earn Steady Hand');
  assert.equal(seen[7].steady, true, 'the eighth beacon announces it');
  const next = beacons.current;
  assert.equal(next.index, 10, 'sockets keep coming');
  assert.notEqual(world.surfaceTop(next.x, next.z), null, 'endless sockets still stand on the isle');
  assert.ok(beacons.score > seen[7].score, 'endless beacons keep scoring');
});

test('loose blocks only slide once the tilt passes fifteen degrees', () => {
  const world = new IslandWorld(SEED);
  const balance = new Balance(world);
  let slides = 0;
  balance.onSlide = () => { slides += 1; };
  balance.dirX = 1;
  balance.dirZ = 0;

  balance.angle = 10;
  balance.slideTimer = 0;
  for (let i = 0; i < 200; i++) balance.slideLooseBlocks(0.5);
  assert.equal(slides, 0, 'below the first band the shelf holds');

  const mass = world.mass;
  balance.angle = 20;
  balance.slideTimer = 0;
  for (let i = 0; i < 200; i++) balance.slideLooseBlocks(0.5);
  assert.ok(slides > 0, 'past fifteen degrees blocks go over the edge');
  assert.ok(world.mass < mass, 'a slid block leaves the island');
});

test('the socket pulls harder as its tower grows', () => {
  const world = new IslandWorld(SEED);
  const balance = new Balance(world);
  const beacons = new BeaconSystem(world, balance, SEED);
  const socket = beacons.current;
  beacons.update(1 / 60);
  const shallow = Math.hypot(balance.externalX, balance.externalZ);
  for (let i = 1; i <= 2; i++) world.set(socket.x, socket.y + i, socket.z, BLOCK.PUFFSTONE);
  beacons.update(1 / 60);
  const tall = Math.hypot(balance.externalX, balance.externalZ);
  assert.ok(tall > shallow, 'progress makes the hazard worse');
});

test('the player mines what they look at and builds it back', () => {
  const world = new IslandWorld(SEED);
  const player = new Player(world);
  const spawn = world.findSpawnSpot();
  player.reset(spawn);
  player.position.y = spawn.y + 3;
  player.pitch = -Math.PI / 2 + 0.05;
  player.yaw = 0;

  const hit = player.target(world);
  assert.ok(hit, 'looking straight down should find the shelf');
  const id = hit.id;
  const weight = blockWeight(id);
  const mass = world.mass;
  const held = { ...player.inventory };
  const mined = player.mine(world);
  assert.ok(mined && mined.key, 'mining should identify the block');
  assert.equal(world.get(hit.x, hit.y, hit.z), BLOCK.AIR);
  assert.equal(world.mass, mass - weight);
  assert.equal(player.inventory[mined.key], (held[mined.key] ?? 0) + 1, 'mining should add one block to the hotbar');

  player.selectSlot(0);
  const turfBefore = player.inventory.turf;
  const built = player.build(world);
  assert.ok(built, 'the block should go back into the hole');
  assert.equal(world.get(built.x, built.y, built.z), BLOCK.TURF);
  assert.equal(player.inventory.turf, turfBefore - 1);
});

test('the pivot crystal refuses to be mined', () => {
  const world = new IslandWorld(SEED);
  const player = new Player(world);
  const cell = world.crystalCells[0];
  const eye = { x: cell.x + 0.5, y: cell.y + 4.5, z: cell.z + 0.5 };
  player.position = { x: eye.x, y: eye.y - PLAYER.eyeHeight, z: eye.z };
  player.pitch = -Math.PI / 2;
  const result = player.mine(world);
  assert.ok(result && result.blocked, 'the crystal is unbreakable');
  assert.equal(world.get(cell.x, cell.y, cell.z), BLOCK.CRYSTAL);
});

test('a walker who falls off the rim is lost to the cloud sea', () => {
  const world = new IslandWorld(SEED);
  const player = new Player(world);
  player.reset(world.findSpawnSpot());
  player.position.y = BALANCE.fallLimit + 1;
  player.velocity.y = -20;
  player.update(0.25, { forward: 0, strafe: 0, jump: false }, new Balance(world));
  assert.equal(player.fallen, true);
});
