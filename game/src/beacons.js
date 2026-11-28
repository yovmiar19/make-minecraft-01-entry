// Beacon sockets: where they stand, what they want, what they pay, and the wind that arrives
// once the isle has had a couple of successes to lose.

import { SOCKET, WIND } from './config.js';
import { hash2 } from './random.js';

const TAU = Math.PI * 2;

export class BeaconSystem {
  constructor(world, balance, options = {}) {
    this.world = world;
    this.balance = balance;
    this.seed = world.seed;
    this.sockets = [];
    this.index = -1;
    this.nextIndex = 0;
    this.litCount = 0;
    this.score = 0;
    this.calmSeconds = 0;
    this.totalCalm = 0;
    this.totalTime = 0;
    this.steadyHand = false;
    this.steadyAt = 0;
    this.windEnabled = options.windEnabled !== false;
    this.onLit = null;
    this.onSteady = null;
    this.onGust = null;
    this.wind = {
      phase: 'idle',
      timer: WIND.idleMin,
      strength: 0,
      angle: 0,
    };
    this.lastSpot = null;
    this.createSocket();
  }

  current() {
    return this.sockets[this.index] ?? null;
  }

  targetRadiusFor(i) {
    return Math.min(
      SOCKET.maxRadius,
      SOCKET.firstRadius + i * SOCKET.radiusStep,
    );
  }

  targetHeightFor(i) {
    return Math.round(SOCKET.firstHeight + i * SOCKET.heightStep);
  }

  createSocket() {
    const i = this.nextIndex++;
    const targetRadius = this.targetRadiusFor(i);
    const spread = (hash2(i * 3 + 1, 17, this.seed + 811) - 0.5) * 0.36;
    const bearing =
      SOCKET.initialBearing + i * SOCKET.goldenAngle * SOCKET.bearingStep + spread;
    const prev = this.lastSpot;
    let minRadius = prev ? prev.distance + SOCKET.minSeparation : 2.2;
    let spot = null;

    for (let attempt = 0; attempt < SOCKET.spawnAttempts && spot === null; attempt++) {
      const shrink = 1 - attempt * 0.06;
      const tryRadius = Math.max(minRadius + 0.6, targetRadius * shrink);
      const tryBearing = bearing + attempt * 0.73;
      const found = this.world.findBeaconSpot(
        tryRadius,
        tryBearing,
        minRadius,
        i * 13 + attempt,
      );
      if (found && (!prev || found.distance > prev.distance + SOCKET.minSeparation - 1e-6)) {
        spot = found;
      }
    }

    if (spot === null && prev !== null) {
      const relaxed = this.world.findBeaconSpot(
        Math.max(targetRadius, prev.distance + 1.2),
        bearing + 1.9,
        prev.distance + 0.02,
        i * 13 + 97,
      );
      if (relaxed) spot = relaxed;
    }

    if (spot === null) {
      const spawn = this.world.findSpawn();
      spot = {
        x: spawn.x,
        z: spawn.z,
        y: spawn.y,
        distance: Math.hypot(spawn.x, spawn.z),
        angle: Math.atan2(spawn.z, spawn.x),
      };
    }

    const socket = {
      index: i,
      x: spot.x,
      z: spot.z,
      y: spot.y,
      target: this.targetHeightFor(i),
      distance: spot.distance,
      angle: spot.angle,
      targetRadius,
      lit: false,
      tower: 0,
      litAt: 0,
      glow: 0,
    };
    this.sockets.push(socket);
    this.index = this.sockets.length - 1;
    this.lastSpot = socket;

    if (prev) minRadius = prev.distance;
    return socket;
  }

  /** The socket pull for a tower of a given height, before direction. */
  pullMagnitude(height) {
    const h = Math.max(0, height);
    return SOCKET.basePull + h * SOCKET.pullPerBlock + SOCKET.pullPerBlockSq * h * h;
  }

  socketPull() {
    const s = this.current();
    if (!s) return { x: 0, z: 0 };
    const d = Math.max(s.distance, 1e-6);
    const mag = this.pullMagnitude(s.tower);
    return { x: (s.x / d) * mag, z: (s.z / d) * mag };
  }

  lightSocket(socket) {
    if (socket.lit) return;
    socket.lit = true;
    socket.litAt = this.totalTime;
    socket.glow = 1;
    this.litCount++;
    const base = Math.round(socket.target * socket.distance * SOCKET.scoreHeight);
    const bonus = Math.min(SOCKET.calmCap, Math.round(this.calmSeconds * SOCKET.calmRate));
    const gained = base + bonus;
    this.score += gained;
    this.calmSeconds = 0;

    if (this.litCount >= SOCKET.steadyBeacons && !this.steadyHand) {
      this.steadyHand = true;
      this.steadyAt = this.litCount;
      if (typeof this.onSteady === 'function') this.onSteady(this.litCount);
    }
    if (typeof this.onLit === 'function') {
      this.onLit(socket, { base, bonus, gained, score: this.score });
    }
    this.createSocket();
  }

  update(dt, walkerHeading = 0) {
    this.totalTime += dt;
    const calm = this.balance.tilt < SOCKET.calmTilt;
    if (calm) {
      this.calmSeconds += dt;
      this.totalCalm += dt;
    }

    const socket = this.current();
    if (socket) {
      socket.tower = this.world.towerHeight(socket.x, socket.z, socket.y);
      if (!socket.lit && socket.tower >= socket.target) this.lightSocket(socket);
      socket.glow += ((socket.lit ? 1 : 0.18) - socket.glow) * Math.min(1, dt * 2.2);
    }

    const pull = this.socketPull();
    this.balance.beaconPull.x = pull.x;
    this.balance.beaconPull.z = pull.z;

    this.updateWind(dt);
    this.balance.windTorque.x = Math.cos(this.wind.angle) * WIND.torque * this.wind.strength;
    this.balance.windTorque.z = Math.sin(this.wind.angle) * WIND.torque * this.wind.strength;

    return {
      calm,
      pull,
      calmShare: this.totalTime > 0 ? this.totalCalm / this.totalTime : 0,
      bearingToSocket: socket ? this.bearingToSocket(socket, walkerHeading) : 0,
    };
  }

  bearingToSocket(socket, walkerHeading) {
    // The yaw that would face the socket, given forward = (-sin yaw, -cos yaw).
    const worldBearing = Math.atan2(-socket.x, -socket.z);
    let delta = worldBearing - walkerHeading;
    while (delta > Math.PI) delta -= TAU;
    while (delta < -Math.PI) delta += TAU;
    return delta;
  }

  windInfo() {
    return {
      phase: this.wind.phase,
      seconds: Math.max(0, this.wind.timer),
      strength: this.wind.strength,
      angle: this.wind.angle,
    };
  }

  startGust(angle = null) {
    this.wind.phase = 'blow';
    this.wind.timer = WIND.blowSeconds;
    this.wind.strength = 0;
    if (angle !== null) this.wind.angle = angle;
    if (typeof this.onGust === 'function') this.onGust('blow', this.wind.angle);
  }

  updateWind(dt) {
    if (!this.windEnabled || this.litCount < WIND.startAfterLit) {
      this.wind.phase = 'idle';
      this.wind.strength = 0;
      this.wind.timer = Math.max(0, WIND.idleMin - this.totalTime * 0.01);
      return;
    }
    this.wind.timer -= dt;
    if (this.wind.phase === 'idle') {
      this.wind.strength = 0;
      if (this.wind.timer <= 0) {
        this.wind.phase = 'warn';
        this.wind.timer = WIND.warnSeconds;
        this.wind.angle = Math.random() * TAU;
        if (typeof this.onGust === 'function') this.onGust('warn', this.wind.angle);
      }
    } else if (this.wind.phase === 'warn') {
      this.wind.strength = 0;
      if (this.wind.timer <= 0) {
        this.wind.phase = 'blow';
        this.wind.timer = WIND.blowSeconds;
        if (typeof this.onGust === 'function') this.onGust('blow', this.wind.angle);
      }
    } else {
      const progress = Math.min(1, Math.max(0, 1 - this.wind.timer / WIND.blowSeconds));
      this.wind.strength = Math.sin(progress * Math.PI);
      if (this.wind.timer <= 0) {
        this.wind.phase = 'idle';
        this.wind.strength = 0;
        this.wind.timer = WIND.idleMin + Math.random() * (WIND.idleMax - WIND.idleMin);
      }
    }
  }
}

export default BeaconSystem;
