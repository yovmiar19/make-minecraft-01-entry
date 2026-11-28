// Staged scenes for the four screenshots: a view from partway up a lit beacon tower with the
// horizon rolled, the underside of the isle beside the pivot crystal, the title screen and the
// capsized end screen. Each scene is driven through the real game systems (voxels, beacons,
// balance, tilt group), not by drawing a picture.

import { BEACON, TILT } from './config.js';
import { mulberry32 } from './random.js';

export function shotName() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return null;
  return ['cover', 'under', 'title', 'capsized'].includes(shot) ? shot : null;
}

function poseIsland(game, degrees, dirX, dirZ) {
  const balance = game.balance;
  balance.frozen = true;
  balance.angle = degrees;
  balance.targetAngle = degrees;
  balance.visibleAngle = degrees;
  balance.dirX = dirX;
  balance.dirZ = dirZ;
  game.view.setTilt(degrees, dirX, dirZ);
}

function placeTower(game, x, baseY, z, height, keySequence) {
  const seq = keySequence ?? ['turf', 'turf', 'clay', 'turf', 'puffstone', 'turf', 'puffstone', 'turf', 'puffstone', 'turf'];
  for (let i = 1; i <= height; i++) {
    const key = seq[(i - 1) % seq.length];
    const block = { turf: 1, clay: 2, basalt: 3, leadstone: 4, puffstone: 5 }[key] ?? 1;
    game.world.set(x, baseY + i, z, block);
  }
  game.world.changed = true;
}

function preparePlay(game) {
  game.state = 'play';
  game.hud.setScreen('play');
  game.input.setEnabled(false);
  game.overview = false;
  game.view.setCameraMode('first');
  game.paused = false;
}

function coverShot(game) {
  preparePlay(game);
  const beacons = game.beacons;

  // Three sockets on the isle; two already lit so gold beams stand out of the shelf.
  beacons.createSocket(1);
  beacons.createSocket(2);
  beacons.sockets[0].lit = true;
  beacons.sockets[1].lit = true;
  beacons.index = 2;
  beacons.score = 1840;

  const rng = mulberry32(game.seed + 51);
  const first = beacons.sockets[0];
  const second = beacons.sockets[1];
  placeTower(game, first.x, first.y, first.z, 7, ['turf', 'clay', 'puffstone', 'turf', 'puffstone', 'turf', 'puffstone']);
  first.towerHeight = 7;
  first.glow = 0.4;
  placeTower(game, second.x, second.y, second.z, 5, ['turf', 'clay', 'puffstone', 'turf', 'turf']);
  second.towerHeight = 5;
  second.glow = 0.4;

  // The next socket waits on the rim, its ring visible against the drop.
  const rimSpot = game.world.findBeaconSpot(15.6, 0.72, rng);
  const socket = beacons.current;
  if (rimSpot) {
    socket.x = rimSpot.x;
    socket.z = rimSpot.z;
    socket.y = rimSpot.y;
    socket.angle = Math.atan2(socket.z + 0.5, socket.x + 0.5);
    socket.distance = Math.hypot(socket.x + 0.5, socket.z + 0.5);
  }
  // A half-built puffstone tower already leaning with the island.
  placeTower(game, socket.x, socket.y, socket.z, 4, ['puffstone', 'turf', 'puffstone', 'turf']);
  socket.towerHeight = 4;

  game.view.rebuildIsland();
  game.view.syncBeacons(beacons);

  // The walker stands on the high side, small against the mass, so the scale of the isle reads.
  const spawn = game.world.findSpawnSpot();
  game.player.position = { x: spawn.x + 0.5, y: spawn.y + 0.05, z: spawn.z + 0.5 };
  game.player.velocity = { x: 0, y: 0, z: 0 };

  // Lean the shelf away from the camera, so the whole horizon visibly rolls and the crystal
  // fulcrum swings out underneath.
  poseIsland(game, 16, -0.82, 0.57);
  game.overview = true;
  game.input.overview = true;
  game.view.setCameraMode('overview');
  game.view.orbitCamera.position.set(30, 13, 27);
  game.view.orbitCamera.lookAt(0, -4.5, 0);
  game.paused = true;
  game.view.updateAvatar(game.player);
  game.hud.updateState({
    score: beacons.score,
    litCount: 2,
    beaconIndex: 2,
    towerHeight: 4,
    targetHeight: socket.targetHeight,
    tilt: 16,
    dirX: -0.82,
    dirZ: 0.57,
    windPhase: 'idle',
    windSeconds: 0,
    player: game.player,
    beacons,
    overview: true,
    steadHand: false,
    dt: 1,
  });
  window.__shotInfo = { name: 'cover', socket, seed: game.seed };
}

function underShot(game) {
  preparePlay(game);
  const beacons = game.beacons;
  beacons.sockets[0].lit = true;
  beacons.score = 960;
  poseIsland(game, 11, -0.7, 0.7);
  game.paused = true;
  game.overview = true;
  game.input.overview = true;
  game.view.setCameraMode('overview');

  const crystalY = game.world.crystalY ?? -16;
  game.view.orbitCamera.position.set(22.5, crystalY - 9, 20.5);
  game.view.orbitCamera.lookAt(0.5, crystalY + 1.5, 0.5);

  // Point at a Leadstone pocket in the underside, as if the camera were about to mine it.
  const origin = game.view.orbitCamera.position.clone();
  const aim = new THREE.Vector3(0.5, crystalY + 2, 0.5).sub(origin).normalize();
  const target = game.world.raycast(origin, aim, 70);
  if (target && target.id === 4) game.view.setHighlight(target);

  game.hud.updateState({
    score: beacons.score,
    litCount: 1,
    beaconIndex: 1,
    towerHeight: 0,
    targetHeight: beacons.targetHeight,
    tilt: 11,
    dirX: -0.7,
    dirZ: 0.7,
    windPhase: 'idle',
    windSeconds: 0,
    player: game.player,
    beacons,
    overview: true,
    steadHand: false,
    dt: 1,
  });
  window.__shotInfo = { name: 'under', seed: game.seed };
}

function titleShot(game) {
  game.state = 'title';
  game.hud.setScreen('title');
  game.input.setEnabled(false);
  game.overview = true;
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
  game.view.setCameraMode('overview');
  game.view.setTilt(158, 0.92, 0.4);
  game.view.orbitCamera.position.set(38, 20, 34);
  game.view.orbitCamera.lookAt(0, -2, 0);
  game.paused = true;
  window.__shotInfo = { name: 'capsized', seed: game.seed };
}

export function setupShot(game, name) {
  const params = new URLSearchParams(window.location.search);
  // Staged scenes keep the screen clean: the hint strip sits under the hotbar and reads as noise.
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
