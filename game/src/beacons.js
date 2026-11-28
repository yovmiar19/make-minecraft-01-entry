// Beacon sockets: where the next tower has to go, how tall it has to be, the pull it adds to the
// island, the score a lit beacon is worth and the wind gusts that arrive from the third beacon on.
// The socket pulls harder as the tower rises, which is the whole reason the isle has to be trimmed.

import { BEACON, BALANCE, TILT } from './config.js';
import { mulberry32, clamp } from './random.js';

const GOLDEN = 2.399963229728653;

export class BeaconSystem {
  constructor(world, balance, seed) {
    this.world = world;
    this.balance = balance;
    this.seed = seed >>> 0;
    this.onLit = null;
    this.sockets = [];
    this.index = 0;
    this.score = 0;
    this.calmLog = [];
    this.calmSinceBeacon = 0;
    this.totalCalm = 0;
    this.totalTime = 0;
    this.wind = { phase: 'idle', timer: 4.2, dirX: 1, dirZ: 0, strength: 0 };
    this.steadHand = false;
    this.createSocket(0);
  }

  get current() {
    return this.sockets[this.index] ?? null;
  }

  get litCount() {
    return this.sockets.filter((s) => s.lit).length;
  }

  get targetHeight() {
    return this.current ? this.current.targetHeight : 0;
  }

  createSocket(index) {
    const rng = mulberry32(this.seed + index * 7919 + 13);
    // Each socket sits a step further out than the last, so scoring grows with distance. The
    // radius is capped at the coastline because endless runs keep asking for sockets forever.
    const radius = Math.min(BEACON.maxRadius, BEACON.firstRadius + index * BEACON.radiusStep);
    const targetAngle = index * GOLDEN * 2.1 + rng() * 0.9;
    const previous = this.sockets[index - 1] ?? null;
    const floor = previous ? previous.distance + 0.12 : 0;
    let use = null;
    for (let attempt = 0; attempt < 5 && !use; attempt++) {
      const target = Math.max(BEACON.firstRadius, radius - attempt * 1.4);
      use = this.world.findBeaconSpot(target, targetAngle + attempt * 0.55, rng, floor);
    }
    // In an endless run the rim runs out of room for a strictly further socket: take any flat
    // shelf rather than dropping a socket into thin air.
    for (let attempt = 0; attempt < 5 && !use; attempt++) {
      const target = Math.max(BEACON.firstRadius, radius - attempt * 1.4);
      use = this.world.findBeaconSpot(target, targetAngle + attempt * 0.55, rng, 0);
    }
    if (!use) {
      const spawn = this.world.findSpawnSpot();
      use = { x: spawn.x, z: spawn.z, y: spawn.y - 1 };
    }
    const distance = Math.hypot(use.x + 0.5, use.z + 0.5);
    const socket = {
      index,
      x: use.x,
      z: use.z,
      y: use.y,
      targetHeight: Math.round(BEACON.firstHeight + index * BEACON.heightStep),
      distance,
      angle: Math.atan2(use.z + 0.5, use.x + 0.5),
      lit: false,
      towerHeight: 0,
      litAt: 0,
      glow: 0,
    };
    this.sockets[index] = socket;
    return socket;
  }

  reset() {
    this.sockets = [];
    this.index = 0;
    this.score = 0;
    this.calmSinceBeacon = 0;
    this.totalCalm = 0;
    this.totalTime = 0;
    this.steadHand = false;
    this.wind = { phase: 'idle', timer: 4.4, dirX: 1, dirZ: 0, strength: 0 };
    this.createSocket(0);
  }

  update(dt) {
    const socket = this.current;
    if (!socket) return;
    this.totalTime += dt;

    if (this.balance.angle < BEACON.calmAngle) {
      this.calmSinceBeacon += dt;
      this.totalCalm += dt;
    }

    this.updateTower(socket);
    this.updateWind(dt);
    this.applyPull(dt, socket);
  }

  updateTower(socket) {
    const baseY = this.world.surfaceTop(socket.x, socket.z);
    if (baseY === null) {
      socket.towerHeight = 0;
      return;
    }
    // The tower counts from the shelf the socket sits on, so any stack in that column counts.
    let height = 0;
    for (let i = 1; i < 42; i++) {
      if (this.world.solidAt(socket.x, socket.y + i, socket.z)) height += 1;
      else break;
    }
    socket.towerHeight = height;
    if (!socket.lit && height >= socket.targetHeight) this.lightBeacon(socket);
  }

  lightBeacon(socket) {
    socket.lit = true;
    socket.litAt = this.totalTime;
    const distance = Math.hypot(socket.x + 0.5, socket.z + 0.5);
    const base = Math.round(socket.targetHeight * distance * 10);
    const calmBonus = Math.min(BEACON.calmCap, Math.round(this.calmSinceBeacon * BEACON.calmRate));
    const gained = base + calmBonus;
    this.score += gained;
    this.calmLog.push(calmBonus);
    this.calmSinceBeacon = 0;

    const wasSteady = this.steadHand;
    if (this.litCount >= BEACON.targetBeacons) this.steadHand = true;

    if (this.onLit) {
      this.onLit({
        index: socket.index,
        base,
        calmBonus,
        gained,
        score: this.score,
        litCount: this.litCount,
        steady: this.steadHand && !wasSteady,
        endless: this.steadHand,
        x: socket.x,
        z: socket.z,
      });
    }

    this.index += 1;
    this.createSocket(this.index);
  }

  // The socket's own torque: it grows as the tower grows, so progress is the danger.
  applyPull(dt, socket) {
    const height = socket.towerHeight;
    const magnitude =
      BALANCE.socketPullBase +
      height * BALANCE.socketPullPerBlock +
      height * height * BALANCE.socketPullPerBlockSquared;
    const cx = Math.cos(socket.angle);
    const cz = Math.sin(socket.angle);
    let x = cx * magnitude;
    let z = cz * magnitude;
    x += this.wind.dirX * this.wind.strength;
    z += this.wind.dirZ * this.wind.strength;
    this.balance.setExternalTorque(x, z);
  }

  updateWind(dt) {
    const active = this.index + 1 >= BEACON.windFromBeacon;
    const wind = this.wind;
    if (!active) {
      wind.phase = 'idle';
      wind.strength = 0;
      return;
    }
    wind.timer -= dt;
    if (wind.phase === 'idle' && wind.timer <= 0) {
      wind.phase = 'warn';
      wind.timer = BEACON.gustWarn;
      const rng = mulberry32(this.seed + Math.floor(this.totalTime * 1000));
      const angle = rng() * Math.PI * 2;
      wind.dirX = Math.cos(angle);
      wind.dirZ = Math.sin(angle);
      wind.strength = 0;
    } else if (wind.phase === 'warn' && wind.timer <= 0) {
      wind.phase = 'blast';
      wind.timer = BEACON.gustLength;
    } else if (wind.phase === 'blast' && wind.timer <= 0) {
      wind.phase = 'idle';
      wind.timer = 6 + Math.random() * 5;
      wind.strength = 0;
    }
    if (wind.phase === 'blast') {
      const progress = 1 - wind.timer / BEACON.gustLength;
      const envelope = Math.sin(Math.min(1, progress) * Math.PI);
      wind.strength = BEACON.gustTorque * envelope;
    } else {
      wind.strength = 0;
    }
  }

  windIntensity() {
    return this.wind.strength / BEACON.gustTorque;
  }

  windSecondsLeft() {
    return Math.max(0, this.wind.timer);
  }

  calmPercent() {
    return this.totalTime > 0 ? clamp(this.totalCalm / this.totalTime, 0, 1) : 0;
  }

  // Used by the HUD arrow: where the active socket is relative to the player's heading.
  bearingFrom(x, z, yaw) {
    const socket = this.current;
    if (!socket) return 0;
    const dx = socket.x + 0.5 - x;
    const dz = socket.z + 0.5 - z;
    return yaw - Math.atan2(-dx, -dz);
  }

  angleToCapsize() {
    return Math.max(0, TILT.bands.capsize - this.balance.angle);
  }
}
