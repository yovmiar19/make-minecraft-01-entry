// The walker: first-person movement with voxel collision against the unrotated grid, plus mining
// and building through a ray from the eye. The island around them tilts; the walker stays upright.

import { PLAYER, TILT, SOCKET } from './config.js';
import {
  AIR,
  BLOCKS,
  HOTBAR,
  CRYSTAL,
  isBreakable,
  isPlaceable,
  weightOf,
} from './blocks.js';
import { clamp } from './random.js';

const HW = PLAYER.halfWidth;
const BODY = PLAYER.height;

export class Player {
  constructor(world, spawn = null) {
    this.world = world;
    const at = spawn ?? world.findSpawn();
    this.pos = { x: at.x, y: at.y + 0.5, z: at.z };
    this.spawn = { x: at.x, y: at.y, z: at.z };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = -0.08;
    this.grounded = true;
    this.selected = 0;
    this.inventory = { turf: 0, clay: 0, basalt: 0, leadstone: 0, puffstone: 0 };
    this.inventory.turf = PLAYER.startTurf;
    this.fallen = false;
    this.walkPhase = 0;
    this.bob = 0;
    this.mineFlash = 0;
    this.fallDistance = 0;
  }

  eye() {
    return {
      x: this.pos.x,
      y: this.pos.y + PLAYER.eyeHeight + this.bob,
      z: this.pos.z,
    };
  }

  aim() {
    const cp = Math.cos(this.pitch);
    return {
      x: -Math.sin(this.yaw) * cp,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cp,
    };
  }

  selectedKind() {
    return BLOCKS[HOTBAR[this.selected]];
  }

  countOf(id) {
    const kind = BLOCKS[id];
    if (!kind) return 0;
    return this.inventory[kind.key] ?? 0;
  }

  addBlock(id, n = 1) {
    const kind = BLOCKS[id];
    if (!kind || !kind.placeable) return false;
    this.inventory[kind.key] = (this.inventory[kind.key] ?? 0) + n;
    return true;
  }

  countSelected() {
    return this.inventory[this.selectedKind().key] ?? 0;
  }

  collides(px, py, pz) {
    const x0 = Math.floor(px - HW + 0.5);
    const x1 = Math.floor(px + HW + 0.5);
    const z0 = Math.floor(pz - HW + 0.5);
    const z1 = Math.floor(pz + HW + 0.5);
    const y0 = Math.floor(py + 0.5);
    const y1 = Math.floor(py + BODY + 0.5);
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (this.world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  moveAxis(axis, delta) {
    if (delta === 0) return false;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / PLAYER.step));
    const piece = delta / steps;
    for (let i = 0; i < steps; i++) {
      const before = this.pos[axis];
      this.pos[axis] += piece;
      if (this.collides(this.pos.x, this.pos.y, this.pos.z)) {
        this.pos[axis] = before;
        return true;
      }
    }
    return false;
  }

  update(dt, move = {}, lean = null) {
    if (this.fallen) return;
    const step = Math.min(dt, 0.05);

    const forward = (move.forward ? 1 : 0) - (move.back ? 1 : 0);
    const strafe = (move.right ? 1 : 0) - (move.left ? 1 : 0);
    let dirX = -Math.sin(this.yaw) * forward + Math.cos(this.yaw) * strafe;
    let dirZ = -Math.cos(this.yaw) * forward - Math.sin(this.yaw) * strafe;
    const len = Math.hypot(dirX, dirZ);
    if (len > 1) {
      dirX /= len;
      dirZ /= len;
    }

    const accel = this.grounded ? PLAYER.groundAccel : PLAYER.airAccel;
    const blend = Math.min(1, accel * step);
    this.velocity.x += (dirX * PLAYER.walkSpeed - this.velocity.x) * blend;
    this.velocity.z += (dirZ * PLAYER.walkSpeed - this.velocity.z) * blend;

    // Skid: past fifteen degrees gravity pulls the walker downhill.
    if (lean && lean.tilt > TILT.bandSkid) {
      const over = lean.tilt - TILT.bandSkid;
      let push = PLAYER.skidStart + (PLAYER.skidMax - PLAYER.skidStart) * Math.min(1, (over / 20) ** 2);
      if (lean.tilt > TILT.bandHard) push *= PLAYER.skidHardBoost;
      this.velocity.x += lean.dirX * push * step;
      this.velocity.z += lean.dirZ * push * step;
    }

    const speedCap = PLAYER.walkSpeed + 1.2 + Math.max(0, (lean?.tilt ?? 0) - TILT.bandSkid) * 0.9;
    const horizontal = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizontal > speedCap) {
      this.velocity.x = (this.velocity.x / horizontal) * speedCap;
      this.velocity.z = (this.velocity.z / horizontal) * speedCap;
    }

    if (move.jump && this.grounded) {
      this.velocity.y = PLAYER.jumpSpeed;
      this.grounded = false;
    }

    this.velocity.y = Math.max(-PLAYER.maxFall, this.velocity.y - PLAYER.gravity * step);

    this.moveAxis('x', this.velocity.x * step);
    this.moveAxis('z', this.velocity.z * step);
    const blockedY = this.moveAxis('y', this.velocity.y * step);
    if (blockedY) {
      if (this.velocity.y < 0) this.grounded = true;
      this.velocity.y = 0;
    }

    const probe = this.collides(this.pos.x, this.pos.y - 0.045, this.pos.z);
    this.grounded = probe && this.velocity.y <= 0.001;
    if (this.grounded && this.velocity.y < 0) this.velocity.y = 0;

    const hspeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.grounded && hspeed > 0.4) {
      this.walkPhase += step * PLAYER.bobSpeed * Math.min(1.4, hspeed / PLAYER.walkSpeed);
      this.bob = Math.sin(this.walkPhase) * PLAYER.bobAmount;
    } else {
      this.bob += (0 - this.bob) * Math.min(1, step * 8);
    }

    if (this.mineFlash > 0) this.mineFlash = Math.max(0, this.mineFlash - step);

    if (this.pos.y < PLAYER.fallLimit) {
      this.fallen = true;
      this.velocity = { x: 0, y: 0, z: 0 };
    }
  }

  look(dx, dy, sensitivity = PLAYER.mouseSensitivity) {
    this.yaw -= dx * sensitivity;
    this.pitch -= dy * sensitivity;
    this.pitch = clamp(this.pitch, -PLAYER.pitchLimit, PLAYER.pitchLimit);
    while (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    while (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
  }

  /** Mine the block under the aim. Returns a status the game can toast about. */
  mine(world = this.world) {
    const e = this.eye();
    const a = this.aim();
    const hit = world.raycast(e.x, e.y, e.z, a.x, a.y, a.z, PLAYER.reach);
    if (!hit) return { status: 'miss' };
    if (hit.block === CRYSTAL || !isBreakable(hit.block)) {
      this.mineFlash = 0.18;
      return { status: 'blocked', hit, reason: hit.block === CRYSTAL ? 'crystal' : 'unbreakable' };
    }
    const weight = weightOf(hit.block);
    world.setBlock(hit.x, hit.y, hit.z, AIR);
    this.addBlock(hit.block, 1);
    this.mineFlash = 0.24;
    return { status: 'mined', hit, block: hit.block, weight };
  }

  /** Place the selected block against the aimed face. */
  build(world = this.world) {
    const e = this.eye();
    const a = this.aim();
    const hit = world.raycast(e.x, e.y, e.z, a.x, a.y, a.z, PLAYER.reach);
    if (!hit) return { status: 'miss' };
    const kind = this.selectedKind();
    if (!isPlaceable(kind.id)) return { status: 'blocked' };
    if (this.countSelected() <= 0) return { status: 'empty', kind };
    const tx = hit.x + hit.normal.x;
    const ty = hit.y + hit.normal.y;
    const tz = hit.z + hit.normal.z;
    if (!world.isInside(tx, ty, tz)) return { status: 'outside' };
    if (world.isSolid(tx, ty, tz)) return { status: 'occupied' };
    if (this.overlapsCell(tx, ty, tz)) return { status: 'self' };
    world.setBlock(tx, ty, tz, kind.id);
    this.inventory[kind.key] -= 1;
    return { status: 'placed', x: tx, y: ty, z: tz, kind };
  }

  overlapsCell(cx, cy, cz) {
    const minX = cx - 0.5;
    const maxX = cx + 0.5;
    const minY = cy - 0.5;
    const maxY = cy + 0.5;
    const minZ = cz - 0.5;
    const maxZ = cz + 0.5;
    return !(
      maxX <= this.pos.x - HW ||
      minX >= this.pos.x + HW ||
      maxY <= this.pos.y ||
      minY >= this.pos.y + BODY ||
      maxZ <= this.pos.z - HW ||
      minZ >= this.pos.z + HW
    );
  }

  /** The walker's share of torque, clamped so a stroll to the rim cannot flip the isle alone. */
  torque() {
    return {
      x: clamp(this.pos.x, -30, 30) * SOCKET.walkerWeight,
      z: clamp(this.pos.z, -30, 30) * SOCKET.walkerWeight,
    };
  }
}

export default Player;
