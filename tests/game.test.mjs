// Headless checks for the parts of Fulcrum Isle that do not need a browser: seeded generation,
// weight and torque bookkeeping, the tilt and capsize rule, beacon towers and scoring, the socket
// pull, mining and building, the unbreakable crystal, and the fall limit. Seed seven throughout.

import test from 'node:test';
import assert from 'node:assert/strict';

import { World } from '../game/src/world.js';
import { Balance } from '../game/src/balance.js';
import { BeaconSystem } from '../game/src/beacons.js';
import { Player } from '../game/src/player.js';
import {
  AIR,
  TURF,
  BASALT,
  LEADSTONE,
  PUFFSTONE,
  CRYSTAL,
  weightOf,
  isBreakable,
} from '../game/src/blocks.js';
import { TILT, SOCKET, PLAYER } from '../game/src/config.js';

const SEED = 7;

test('the same seed generates the same island', () => {
  const a = new World(SEED);
  const b = new World(SEED);
  const c = new World(SEED + 1);
  assert.deepEqual(a.voxels, b.voxels);
  assert.notDeepEqual(a.voxels, c.voxels);
});

test('the island is a solid floating mass with a crystal fulcrum', () => {
  const world = new World(SEED);
  assert.ok(world.mass > 1000, 'the island should weigh thousands of blocks');
  assert.ok(world.crystalCells.length > 0, 'the pivot crystal should exist');
  for (const cell of world.crystalCells) {
    assert.equal(isBreakable(world.get(cell.x, cell.y, cell.z)), false);
  }
  assert.notEqual(world.topOfColumn(0, 0), null, 'the shelf is walkable at the pivot');
});

test('mining and placing move mass and torque by the block weight', () => {
  const world = new World(SEED);
  const spot = world.findSpawn();
  const id = world.get(spot.x, spot.y, spot.z);
  const weight = weightOf(id);
  const mass = world.mass;
  const torqueX = world.torque.x;
  const torqueZ = world.torque.z;

  world.setBlock(spot.x, spot.y, spot.z, AIR);
  assert.equal(world.mass, mass - weight);
  assert.equal(world.torque.x, torqueX - weight * spot.x);
  assert.equal(world.torque.z, torqueZ - weight * spot.z);

  world.setBlock(spot.x, spot.y, spot.z, id);
  assert.equal(world.mass, mass);
  assert.equal(world.torque.x, torqueX);
  assert.equal(world.torque.z, torqueZ);
});

test('leadstone is heavier than basalt, and puffstone is almost weightless', () => {
  assert.equal(weightOf(LEADSTONE), 4);
  assert.ok(weightOf(LEADSTONE) > weightOf(BASALT));
  assert.ok(weightOf(PUFFSTONE) < weightOf(TURF));
  assert.equal(weightOf(CRYSTAL), 0);
});

test('a heavy weight on one side tilts the island toward it', () => {
  const world = new World(SEED);
  const balance = new Balance(world);
  balance.extraTorque.x = 300;

  // Keep the two seconds about tilt alone: the loose-block slide uses Math.random, and a slide
  // would change the very torque this test is measuring.
  const random = Math.random;
  Math.random = () => 1;
  try {
    for (let i = 0; i < 120; i++) balance.step(1 / 60);
  } finally {
    Math.random = random;
  }

  const expected = (Math.atan2(300, TILT.stiffness) * 180) / Math.PI;
  assert.ok(balance.tilt > 0, 'the isle should lean');
  assert.ok(Math.cos(balance.leanAngle) > 0.95, 'the lean should point at the weight');
  assert.ok(balance.tilt < TILT.bandCapsize, 'stiffness holds a moderate weight');
  assert.ok(Math.abs(balance.tilt - expected) < 0.5, 'the lean settles on arctangent of torque over stiffness');
});

test('past the capsize angle the isle turns turtle', () => {
  const world = new World(SEED);
  const balance = new Balance(world);
  balance.extraTorque.x = 1e6;
  let capsized = false;
  for (let i = 0; i < 200 && !capsized; i++) {
    balance.step(1 / 60);
    capsized = balance.capsized;
  }
  assert.equal(capsized, true);
  assert.ok(balance.tilt >= TILT.bandCapsize);
});

test('stacking the tower on the socket lights the beacon and starts the next one', () => {
  const world = new World(SEED);
  const balance = new Balance(world);
  const beacons = new BeaconSystem(world, balance);
  const socket = beacons.current();
  assert.ok(socket, 'there should be a socket to build on');
  assert.equal(socket.lit, false);

  let litInfo = null;
  let litSocket = null;
  beacons.onLit = (lit, info) => {
    litSocket = lit;
    litInfo = info;
  };
  for (let i = 1; i <= socket.target; i++) {
    world.setBlock(socket.x, socket.y + i, socket.z, PUFFSTONE);
  }
  beacons.update(1 / 60);

  assert.equal(socket.lit, true);
  assert.equal(litSocket, socket);
  assert.ok(litInfo, 'the run should hear about the lighting');
  assert.ok(beacons.score > 0, 'lighting a beacon scores');
  assert.equal(beacons.litCount, 1);
  assert.equal(beacons.index, 1, 'a fresh socket should be waiting');
  assert.notEqual(beacons.current(), socket);
});

test('a beacon scores its height times its distance, plus the calm bonus', () => {
  const world = new World(SEED);
  const balance = new Balance(world);
  const beacons = new BeaconSystem(world, balance);
  const socket = beacons.current();
  const distance = socket.distance;

  let info = null;
  beacons.onLit = (lit, gained) => {
    info = gained;
  };
  beacons.calmSeconds = 10;
  for (let i = 1; i <= socket.target; i++) {
    world.setBlock(socket.x, socket.y + i, socket.z, PUFFSTONE);
  }
  beacons.update(0.25);

  assert.ok(info, 'the beacon should light');
  const calmBonus = Math.min(SOCKET.calmCap, Math.round((10 + 0.25) * SOCKET.calmRate));
  assert.equal(info.base, Math.round(socket.target * distance * SOCKET.scoreHeight));
  assert.equal(info.bonus, calmBonus);
  assert.equal(info.gained, info.base + info.bonus);
  assert.equal(beacons.score, info.gained);
});

test('after eight beacons the run stays open in endless mode', () => {
  const world = new World(SEED);
  const balance = new Balance(world);
  const beacons = new BeaconSystem(world, balance);
  let steadyAt = 0;
  let scoreAtEight = 0;
  beacons.onSteady = (count) => {
    steadyAt = count;
  };

  for (let n = 0; n < 10; n++) {
    const socket = beacons.current();
    for (let i = 1; i <= socket.target; i++) {
      world.setBlock(socket.x, socket.y + i, socket.z, PUFFSTONE);
    }
    for (let frame = 0; frame < 30 && !socket.lit; frame++) beacons.update(1 / 60);
    assert.equal(socket.lit, true, `beacon ${n + 1} should light`);
    if (n === 7) scoreAtEight = beacons.score;
  }

  assert.equal(beacons.litCount, 10);
  assert.equal(beacons.steadyHand, true, 'eight lit beacons earn Steady Hand');
  assert.equal(steadyAt, 8, 'the eighth beacon announces it');
  const next = beacons.current();
  assert.equal(next.index, 10, 'sockets keep coming');
  assert.notEqual(world.topOfColumn(next.x, next.z), null, 'endless sockets still stand on the isle');
  assert.ok(beacons.score > scoreAtEight, 'endless beacons keep scoring');
});

test('loose blocks only slide once the tilt passes fifteen degrees', () => {
  const world = new World(SEED);
  const balance = new Balance(world);
  let slides = 0;
  balance.onSlide = () => {
    slides += 1;
  };
  balance.leanAngle = 0;

  const random = Math.random;
  Math.random = () => 0;
  try {
    balance.tilt = 10;
    balance.slideTimer = 0;
    for (let i = 0; i < 200; i++) balance.updateSlides(0.5);
    assert.equal(slides, 0, 'below the first band the shelf holds');

    const mass = world.mass;
    balance.tilt = 20;
    balance.slideTimer = 0;
    for (let i = 0; i < 200; i++) balance.updateSlides(0.5);
    assert.ok(slides > 0, 'past fifteen degrees blocks go over the edge');
    assert.ok(world.mass < mass, 'a slid block leaves the island');
  } finally {
    Math.random = random;
  }
});

test('the socket pulls harder as its tower grows', () => {
  const world = new World(SEED);
  const balance = new Balance(world);
  const beacons = new BeaconSystem(world, balance);
  const socket = beacons.current();
  beacons.update(1 / 60);
  const shallow = Math.hypot(balance.beaconPull.x, balance.beaconPull.z);

  for (let i = 1; i <= 2; i++) {
    world.setBlock(socket.x, socket.y + i, socket.z, PUFFSTONE);
  }
  beacons.update(1 / 60);
  const tall = Math.hypot(balance.beaconPull.x, balance.beaconPull.z);
  assert.ok(tall > shallow, 'progress makes the hazard worse');
});

test('the player mines what they look at and builds it back', () => {
  const world = new World(SEED);
  const player = new Player(world);
  const spawn = world.findSpawn();
  player.pos = { x: spawn.x, y: spawn.y + 3, z: spawn.z };
  player.velocity = { x: 0, y: 0, z: 0 };
  player.yaw = 0;
  player.pitch = -Math.PI / 2 + 0.05;

  const eye = player.eye();
  const aim = player.aim();
  const hit = world.raycast(eye.x, eye.y, eye.z, aim.x, aim.y, aim.z, PLAYER.reach);
  assert.ok(hit, 'looking straight down should find the shelf');

  const id = hit.block;
  const weight = weightOf(id);
  const mass = world.mass;
  const held = { ...player.inventory };
  const mined = player.mine(world);
  assert.equal(mined.status, 'mined');
  assert.equal(world.get(hit.x, hit.y, hit.z), AIR);
  assert.equal(world.mass, mass - weight);
  assert.equal(player.countOf(id), (held[player.world.kindOf(id).key] ?? 0) + 1);

  player.selected = 0;
  const turfBefore = player.inventory.turf;
  const built = player.build(world);
  assert.equal(built.status, 'placed');
  assert.equal(world.get(built.x, built.y, built.z), TURF);
  assert.equal(player.inventory.turf, turfBefore - 1);
});

test('the pivot crystal refuses to be mined', () => {
  const world = new World(SEED);
  const player = new Player(world);
  const cell = world.crystalCells[0];
  player.pos = {
    x: cell.x,
    y: cell.y + 4.5 - PLAYER.eyeHeight,
    z: cell.z,
  };
  player.yaw = 0;
  player.pitch = -Math.PI / 2;

  const result = player.mine(world);
  assert.equal(result.status, 'blocked');
  assert.equal(world.get(cell.x, cell.y, cell.z), CRYSTAL);
});

test('a walker who falls off the rim is lost to the cloud sea', () => {
  const world = new World(SEED);
  const player = new Player(world);
  player.pos = { x: 0, y: PLAYER.fallLimit + 1, z: 0 };
  player.velocity = { x: 0, y: -20, z: 0 };
  for (let i = 0; i < 5 && !player.fallen; i++) {
    player.update(0.05, {}, null);
  }
  assert.equal(player.fallen, true);
});
