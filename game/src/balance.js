// Balance: centre of mass in, lean and capsize out.
// The visible tilt is a damped spring chasing the target angle the total torque asks for, so the
// island rocks and settles rather than snapping between poses.

import { TILT, SOCKET } from './config.js';
import { clamp } from './random.js';

const RAD = Math.PI / 180;

export class Balance {
  constructor(world) {
    this.world = world;
    this.tilt = 0;
    this.targetTilt = 0;
    this.tiltVel = 0;
    this.leanAngle = 0;
    this.worldTorque = { x: 0, z: 0 };
    this.beaconPull = { x: 0, z: 0 };
    this.windTorque = { x: 0, z: 0 };
    this.extraTorque = { x: 0, z: 0 };
    this.walkerTorque = { x: 0, z: 0 };
    this.totalTorque = { x: 0, z: 0 };
    this.wobbleClock = 0;
    this.slideTimer = 0;
    this.capsizeTimer = 0;
    this.time = 0;
    this.calmTime = 0;
    this.slides = 0;
    this.capsized = false;
    this.frozen = false;
    this.forcedAngle = null;
    this.onSlide = null;
  }

  /** The torque of a weight at a horizontal position, as a pair of components. */
  static torqueAt(weight, x, z) {
    return { x: weight * x, z: weight * z };
  }

  forceTilt(deg, angle = null) {
    this.forcedAngle = deg;
    this.tilt = deg;
    this.tiltVel = 0;
    if (angle !== null) this.leanAngle = angle;
  }

  releaseForce() {
    this.forcedAngle = null;
  }

  band() {
    if (this.tilt >= TILT.bandCapsize) return 'capsize';
    if (this.tilt >= TILT.bandHard) return 'hard';
    if (this.tilt >= TILT.bandSkid) return 'skid';
    return 'calm';
  }

  /** The tilt the island actually shows, breathing gently around the spring value. */
  displayTilt() {
    if (this.forcedAngle !== null) return this.forcedAngle;
    return Math.max(0, this.tilt + Math.sin(this.wobbleClock * TILT.wobbleSpeed) * TILT.wobble);
  }

  slideChance() {
    return TILT.slideChance + (this.tilt - TILT.bandSkid) * TILT.slideChancePerDegree;
  }

  step(dt) {
    if (this.frozen) return;
    const step = Math.min(dt, 0.05);
    this.time += step;
    this.wobbleClock += step;

    if (this.forcedAngle !== null) {
      this.tilt = this.forcedAngle;
      this.tiltVel = 0;
      this.trackCalm(0);
      return;
    }

    const w = this.world;
    this.worldTorque.x = w.torque.x - w.startTorque.x;
    this.worldTorque.z = w.torque.z - w.startTorque.z;

    const tx =
      this.worldTorque.x +
      this.beaconPull.x +
      this.windTorque.x +
      this.extraTorque.x +
      this.walkerTorque.x;
    const tz =
      this.worldTorque.z +
      this.beaconPull.z +
      this.windTorque.z +
      this.extraTorque.z +
      this.walkerTorque.z;
    this.totalTorque.x = tx;
    this.totalTorque.z = tz;

    const magnitude = Math.hypot(tx, tz);
    if (magnitude > 1e-5) this.leanAngle = Math.atan2(tz, tx);
    this.targetTilt = Math.min(
      TILT.maxLean,
      Math.atan2(magnitude, TILT.stiffness) / RAD,
    );

    const acc = (this.targetTilt - this.tilt) * TILT.spring - this.tiltVel * TILT.damping;
    this.tiltVel += acc * step;
    this.tilt = clamp(this.tilt + this.tiltVel * step, 0, TILT.maxLean);

    this.trackCalm(step);
    this.updateSlides(step);
    this.updateCapsize(step);
  }

  trackCalm(dt) {
    if (this.tilt < SOCKET.calmTilt) this.calmTime += dt;
  }

  updateSlides(dt) {
    if (this.tilt < TILT.bandSkid) {
      this.slideTimer = 0;
      return;
    }
    this.slideTimer += dt;
    while (this.slideTimer >= TILT.slideInterval) {
      this.slideTimer -= TILT.slideInterval;
      const dirX = Math.cos(this.leanAngle);
      const dirZ = Math.sin(this.leanAngle);
      const loose = this.world.looseBlocks(this.tilt, dirX, dirZ, TILT.slideLimit);
      if (loose.length === 0) continue;
      const chance = this.slideChance();
      for (const block of loose) {
        if (Math.random() > chance) continue;
        this.world.setBlock(block.x, block.y, block.z, 0);
        this.slides++;
        if (typeof this.onSlide === 'function') this.onSlide(block, dirX, dirZ);
      }
    }
  }

  updateCapsize(dt) {
    if (this.tilt >= TILT.bandCapsize) {
      this.capsizeTimer += dt;
      if (this.capsizeTimer > TILT.capsizeDelay) this.capsized = true;
    } else {
      this.capsizeTimer = 0;
    }
  }

  /** Degrees still available before the island turns turtle. */
  degreesToCapsize() {
    return Math.max(0, TILT.bandCapsize - this.tilt);
  }
}

export default Balance;
