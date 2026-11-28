// The balance of the isle: center of mass, the tilt it produces, loose blocks sliding off the high
// side and the capsize check. Torque is summed in weight-blocks from the world's own bookkeeping,
// plus the beacon's pull, the wind and the player's own weight, then turned into a lean with an
// arctangent so the island gives way quickly and then stiffens up.

import { WORLD, TILT, BALANCE, BEACON } from './config.js';
import { blockWeight } from './blocks.js';

const RAD2DEG = 180 / Math.PI;

export class Balance {
  constructor(world) {
    this.world = world;
    this.angle = 0;          // smoothed, visible tilt in degrees
    this.targetAngle = 0;
    this.tiltVel = 0;
    this.dirX = 1;
    this.dirZ = 0;
    this.torqueX = 0;
    this.torqueZ = 0;
    this.externalX = 0;      // beacon pull, added by the beacon system each frame
    this.externalZ = 0;
    this.windX = 0;
    this.windZ = 0;
    this.wobbleTime = 0;
    this.slideTimer = 0;
    this.capsizeTimer = 0;
    this.capsized = false;
    this.frozen = false;
    this.forcedAngle = null;
    this.onSlide = null;
    this.calmTime = 0;
    this.totalTime = 0;
  }

  reset() {
    this.angle = 0;
    this.targetAngle = 0;
    this.tiltVel = 0;
    this.externalX = 0;
    this.externalZ = 0;
    this.windX = 0;
    this.windZ = 0;
    this.capsizeTimer = 0;
    this.capsized = false;
    this.frozen = false;
    this.forcedAngle = null;
    this.calmTime = 0;
    this.totalTime = 0;
  }

  setExternalTorque(x, z) {
    this.externalX = x;
    this.externalZ = z;
  }

  setWind(x, z) {
    this.windX = x;
    this.windZ = z;
  }

  // The number the HUD, the audio and the screenshots all read.
  get tilt() {
    return this.angle;
  }

  get band() {
    if (this.angle >= TILT.bands.capsize) return 'capsize';
    if (this.angle >= TILT.bands.hardSlide) return 'hard';
    if (this.angle >= TILT.bands.slide) return 'skid';
    return 'calm';
  }

  get downhill() {
    return { x: this.dirX, z: this.dirZ };
  }

  update(dt, playerPosition) {
    if (this.frozen) return;
    if (this.forcedAngle !== null) {
      const target = this.forcedAngle;
      this.angle += (target - this.angle) * Math.min(1, dt * 8);
      return;
    }

    const world = this.world;
    const playerTorqueX = playerPosition ? playerPosition.x * BALANCE.playerWeight : 0;
    const playerTorqueZ = playerPosition ? playerPosition.z * BALANCE.playerWeight : 0;

    const tx =
      world.torqueX - world.baseTorqueX + this.externalX + this.windX + playerTorqueX;
    const tz =
      world.torqueZ - world.baseTorqueZ + this.externalZ + this.windZ + playerTorqueZ;

    this.torqueX = tx;
    this.torqueZ = tz;

    const magnitude = Math.hypot(tx, tz);
    if (magnitude > 1e-4) {
      this.dirX = tx / magnitude;
      this.dirZ = tz / magnitude;
    }

    const raw = Math.atan(magnitude / TILT.stiffness) * RAD2DEG;
    this.targetAngle = Math.min(raw, TILT.maxAngle);

    // Spring, so the island rocks into a new lean instead of snapping to it.
    const springAccel = (this.targetAngle - this.angle) * TILT.spring;
    this.tiltVel += springAccel * dt;
    this.tiltVel *= Math.exp(-TILT.damping * dt);
    this.angle += this.tiltVel * dt;

    // A slow breathing wobble keeps the shelf alive when the player stands still.
    this.wobbleTime += dt;
    const wobble = Math.sin(this.wobbleTime * 1.35) * TILT.wobble;

    this.totalTime += dt;
    if (this.angle < BEACON.calmAngle) this.calmTime += dt;

    this.visibleAngle = Math.max(0, this.angle + wobble);
    this.checkCapsize(dt);
    this.slideLooseBlocks(dt);
  }

  checkCapsize(dt) {
    if (this.angle >= TILT.bands.capsize) {
      this.capsizeTimer += dt;
      if (this.capsizeTimer >= BALANCE.capsizeHold) this.capsized = true;
    } else {
      this.capsizeTimer = Math.max(0, this.capsizeTimer - dt * 2);
    }
  }

  slideLooseBlocks(dt) {
    if (this.angle < TILT.bands.slide) return;
    this.slideTimer -= dt;
    if (this.slideTimer > 0) return;
    this.slideTimer = BALANCE.slideInterval;
    if (Math.random() > BALANCE.slideChance + (this.angle - TILT.bands.slide) * 0.02) return;

    const count = this.angle > TILT.bands.hardSlide ? 2 : 1;
    const loose = this.world.looseBlocks(this.dirX, this.dirZ, count);
    for (const cell of loose) {
      const weight = blockWeight(cell.id);
      this.world.set(cell.x, cell.y, cell.z, 0);
      if (this.onSlide) this.onSlide(cell.x, cell.y, cell.z, cell.id, this.dirX, this.dirZ, weight);
    }
  }

  // Shove torque used by the capsize animation and the title screen's slow rocking.
  setForcedAngle(degrees) {
    this.forcedAngle = degrees;
  }

  clearForced() {
    this.forcedAngle = null;
  }
}

export function torqueForPosition(weight, x, z) {
  return { x: weight * x, z: weight * z };
}

export { RAD2DEG, WORLD };
