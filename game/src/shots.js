// Staged scenes for the four screenshots. Each one poses the real voxels, beacons, balance and
// camera rather than drawing a separate picture, and records what it staged on window.__shotInfo.

import { byKey, LEADSTONE } from './blocks.js';

const SHOT_NAMES = ['cover', 'under', 'title', 'capsized'];

export function shotName() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  return SHOT_NAMES.includes(shot) ? shot : null;
}

function poseIsland(game, degrees, dirX, dirZ) {
  const balance = game.balance;
  balance.frozen = true;
  balance.forceTilt(degrees, Math.atan2(dirZ, dirX));
  game.view.setTilt(degrees, dirX, dirZ);
}

function placeTower(game, x, baseY, z, height, sequence) {
  const order = sequence ?? ['turf', 'clay', 'puffstone', 'turf', 'puffstone', 'turf'];
  for (let i = 1; i <= height; i++) {
    const block = byKey(order[(i - 1) % order.length]);
    if (block) game.world.setBlock(x, baseY + i, z, block.id);
  }
  game.world.dirty = true;
}

function preparePlay(game) {
  game.state = 'play';
  game.hud.setScreen('play');
  game.input.setEnabled(false);
  game.overview = false;
  game.view.setCameraMode('first');
  game.paused = false;
}

function stageHud(game, values) {
  game.hud.updateState({
    windPhase: 'idle',
    windSeconds: 0,
    overview: true,
    steadyHand: false,
    dt: 1,
    player: game.player,
    beacons: game.beacons,
    ...values,
  });
}

function coverShot(game) {
  preparePlay(game);
  const beacons = game.beacons;
  beacons.createSocket();
  beacons.createSocket();

  const first = beacons.sockets[0];
  const second = beacons.sockets[1];
  const third = beacons.current();

  first.lit = true;
  second.lit = true;
  first.glow = 0.4;
  second.glow = 0.4;
  beacons.litCount = 2;
  beacons.score = 1840;

  placeTower(game, first.x, first.y, first.z, 7, ['turf', 'clay', 'puffstone', 'turf', 'puffstone', 'turf', 'puffstone']);
  placeTower(game, second.x, second.y, second.z, 5, ['turf', 'clay', 'puffstone', 'turf', 'turf']);
  first.tower = 7;
  second.tower = 5;

  const rim = game.world.findBeaconSpot(15.6, 0.72, 2.2, 41);
  if (rim) {
    third.x = rim.x;
    third.z = rim.z;
    third.y = rim.y;
    third.angle = rim.angle;
    third.distance = rim.distance;
  }
  placeTower(game, third.x, third.y, third.z, 4, ['puffstone', 'turf', 'puffstone', 'turf']);
  third.tower = 4;

  game.view.rebuildIsland();
  game.view.syncBeacons(beacons);

  const spawn = game.world.findSpawn();
  game.player.pos = { x: spawn.x, y: spawn.y + 0.5, z: spawn.z };
  game.player.velocity = { x: 0, y: 0, z: 0 };

  poseIsland(game, 16, -0.82, 0.57);
  game.overview = true;
  game.input.overview = true;
  game.view.setCameraMode('overview');
  game.view.orbitCamera.position.set(30, 13, 27);
  game.view.orbitCamera.lookAt(0, -4.5, 0);
  game.paused = true;
  game.view.updateAvatar(game.player);

  stageHud(game, {
    score: 1840,
    litCount: 2,
    beaconIndex: 2,
    towerHeight: 4,
    targetHeight: third.target,
    tilt: 16,
    dirX: -0.82,
    dirZ: 0.57,
  });
  window.__shotInfo = { name: 'cover', socket: third, seed: game.seed };
}

function underShot(game) {
  preparePlay(game);
  const beacons = game.beacons;
  beacons.sockets[0].lit = true;
  beacons.sockets[0].glow = 0.4;
  beacons.litCount = 1;
  beacons.score = 960;

  poseIsland(game, 11, -0.7, 0.7);
  game.overview = true;
  game.input.overview = true;
  game.view.setCameraMode('overview');
  game.paused = true;

  const crystalBottom = Math.min(...game.world.crystalCells.map((cell) => cell.y));
  game.view.orbitCamera.position.set(22.5, crystalBottom - 6, 20.5);
  game.view.orbitCamera.lookAt(0, crystalBottom + 5, 0);

  const origin = game.view.orbitCamera.position;
  const dx = 0 - origin.x;
  const dy = crystalBottom + 6 - origin.y;
  const dz = 0 - origin.z;
  const length = Math.hypot(dx, dy, dz) || 1;
  const hit = game.world.raycast(
    origin.x,
    origin.y,
    origin.z,
    dx / length,
    dy / length,
    dz / length,
    70,
  );
  game.view.setHighlight(hit && hit.block === LEADSTONE ? hit : null);

  const socket = beacons.current();
  stageHud(game, {
    score: 960,
    litCount: 1,
    beaconIndex: 1,
    towerHeight: 0,
    targetHeight: socket ? socket.target : 4,
    tilt: 11,
    dirX: -0.7,
    dirZ: 0.7,
  });
  window.__shotInfo = { name: 'under', seed: game.seed };
}

function titleShot(game) {
  game.state = 'title';
  game.hud.setScreen('title');
  game.input.setEnabled(false);
  game.overview = true;
  game.input.overview = true;
  game.view.setCameraMode('overview');
  game.titleTimeOffset = 2.4;
  window.__shotInfo = { name: 'title', seed: game.seed };
}

function capsizedShot(game) {
  game.state = 'capsized';
  game.hud.showCapsized({
    score: 6110,
    beacons: 5,
    calm: 0.58,
    reason: 'The island turned turtle',
  });
  game.input.setEnabled(false);
  game.overview = true;
  game.input.overview = true;
  game.view.setCameraMode('overview');
  game.view.setTilt(158, 0.92, 0.4);
  game.view.orbitCamera.position.set(38, 20, 34);
  game.view.orbitCamera.lookAt(0, -2, 0);
  game.paused = true;
  window.__shotInfo = { name: 'capsized', seed: game.seed };
}

export function setupShot(game, name) {
  const params = new URLSearchParams(window.location.search);
  game.hud.el.hint.style.display = 'none';
  const seedParam = Number(params.get('seed'));
  if (Number.isFinite(seedParam) && seedParam > 0 && seedParam !== game.seed) {
    game.newRun(seedParam);
  }
  if (name === 'cover') coverShot(game);
  else if (name === 'under') underShot(game);
  else if (name === 'title') titleShot(game);
  else if (name === 'capsized') capsizedShot(game);
  document.title = `Fulcrum Isle · ${name}`;
}
