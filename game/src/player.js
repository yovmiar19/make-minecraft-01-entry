// The walker on the isle: first-person movement with voxel collision in island-local space, the
// skid that downhill tilt adds, and the mine/build actions. Because the whole island mesh rotates
// as one body, the player is simulated upright against the (unrotated) voxel grid and then drawn
// inside the tilting group, which keeps collision cheap while the horizon still rolls.

import { PLAYER, TILT, WORLD, BALANCE } from './config.js';
import { BLOCK, BLOCK_BY_KEY, HOTBAR_KEYS, blockWeight, isBreakable } from './blocks.js';
import { clamp } from './random.js';

export class Player {
  constructor(world) {
    this.world = world;
    this.position = { x: 0, y: 0, z: 0 };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.yaw = Math.PI;
    this.pitch = -0.06;
    this.grounded = false;
    this.inventory = {};
    this.selectedKey = 'turf';
    this.fallen = false;
    this.walkPhase = 0;
    this.bob = 0;
    this.mineFlash = 0;
    this.lastMine = null;
    this.spawnTimer = 0;
  }

  reset(spot) {
    this.position = { x: spot.x + 0.5, y: spot.y + 0.05, z: spot.z + 0.5 };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.yaw = Math.atan2(spot.x + 0.5, spot.z + 0.5);
    this.pitch = -0.05;
    this.grounded = false;
    this.fallen = false;
    this.inventory = { turf: PLAYER.startInventory.turf ?? 0 };
    for (const key of HOTBAR_KEYS) if (!(key in this.inventory)) this.inventory[key] = 0;
    this.selectedKey = 'turf';
  }

  get eye() {
    return {
      x: this.position.x,
      y: this.position.y + PLAYER.eyeHeight + this.bob,
      z: this.position.z,
    };
  }

  // Yaw follows the camera convention: at yaw 0 the walker faces -Z, and the camera is a child of
  // the island group so the whole horizon rolls when the isle leans.
  aimDirection() {
    const cosPitch = Math.cos(this.pitch);
    return {
      x: -Math.sin(this.yaw) * cosPitch,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cosPitch,
    };
  }

  /* ------------------------------------------------------------------ movement */

  update(dt, input, balance) {
    if (this.fallen) return;

    const forward = input.forward;
    const strafe = input.strafe;
    const dirX = -Math.sin(this.yaw);
    const dirZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    let wishX = dirX * forward + rightX * strafe;
    let wishZ = dirZ * forward + rightZ * strafe;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const targetX = wishX * PLAYER.walkSpeed;
    const targetZ = wishZ * PLAYER.walkSpeed;
    const grip = this.grounded ? 15 : 2.4;
    const blend = Math.min(1, grip * dt);
    this.velocity.x += (targetX - this.velocity.x) * blend;
    this.velocity.z += (targetZ - this.velocity.z) * blend;

    // Skid: gravity down the tilted shelf. Past 15 degrees you drift, past 25 you are a sled.
    if (this.grounded && balance.angle > TILT.bands.skid) {
      const over = Math.min(1, (balance.angle - TILT.bands.skid) / 12);
      const push = PLAYER.skidSoft + (PLAYER.skidHard - PLAYER.skidSoft) * over * over;
      this.velocity.x += balance.dirX * push * dt;
      this.velocity.z += balance.dirZ * push * dt;
      if (balance.angle > TILT.bands.hardSlide) {
        this.velocity.x += balance.dirX * push * 0.6 * dt;
        this.velocity.z += balance.dirZ * push * 0.6 * dt;
      }
      const speed = Math.hypot(this.velocity.x, this.velocity.z);
      const cap = PLAYER.walkSpeed + 6 + over * 12;
      if (speed > cap) {
        this.velocity.x = (this.velocity.x / speed) * cap;
        this.velocity.z = (this.velocity.z / speed) * cap;
      }
    }

    if (input.jump && this.grounded) {
      this.velocity.y = PLAYER.jumpSpeed;
      this.grounded = false;
      input.jump = false;
    }

    this.velocity.y -= PLAYER.gravity * dt;
    if (this.velocity.y < -46) this.velocity.y = -46;

    this.moveWithCollision(dt);

    const horizontal = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.grounded) this.walkPhase += dt * horizontal * 1.9;
    const bobTarget = this.grounded ? Math.sin(this.walkPhase * 2.1) * 0.035 * Math.min(1, horizontal / 4) : 0;
    this.bob += (bobTarget - this.bob) * Math.min(1, dt * 10);
    this.mineFlash = Math.max(0, this.mineFlash - dt * 4);

    if (this.position.y < BALANCE.fallLimit) {
      this.fallen = true;
    }
  }

  collidesAt(x, y, z) {
    const hw = PLAYER.halfWidth;
    const minX = Math.floor(x - hw + 0.0001);
    const maxX = Math.floor(x + hw - 0.0001);
    const minZ = Math.floor(z - hw + 0.0001);
    const maxZ = Math.floor(z + hw - 0.0001);
    const minY = Math.floor(y + 0.02);
    const maxY = Math.floor(y + PLAYER.height - 0.02);
    for (let bx = minX; bx <= maxX; bx++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let by = minY; by <= maxY; by++) {
          if (this.world.solidAt(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  moveWithCollision(dt) {
    const steps = Math.max(1, Math.ceil((Math.abs(this.velocity.x) + Math.abs(this.velocity.y) + Math.abs(this.velocity.z)) * dt / 0.28));
    const stepDt = dt / steps;
    for (let i = 0; i < steps; i++) {
      // x
      let nx = this.position.x + this.velocity.x * stepDt;
      if (!this.collidesAt(nx, this.position.y, this.position.z)) this.position.x = nx;
      else this.velocity.x = 0;
      // z
      let nz = this.position.z + this.velocity.z * stepDt;
      if (!this.collidesAt(this.position.x, this.position.y, nz)) this.position.z = nz;
      else this.velocity.z = 0;
      // y
      let ny = this.position.y + this.velocity.y * stepDt;
      if (!this.collidesAt(this.position.x, ny, this.position.z)) {
        this.position.y = ny;
        this.grounded = false;
      } else {
        if (this.velocity.y <= 0) {
          this.grounded = true;
          this.position.y = Math.floor(this.position.y + 0.06) + 0.0;
        }
        this.velocity.y = 0;
      }
    }
    // stepped off a ledge: probe just below to keep grounded state honest
    if (!this.grounded && this.velocity.y <= 0) {
      const probe = this.position.y - 0.06;
      if (this.collidesAt(this.position.x, probe, this.position.z)) this.grounded = true;
    }
  }

  /* ------------------------------------------------------------------ mine & build */

  target(world) {
    const eye = this.eye;
    const dir = this.aimDirection();
    return world.raycast(eye, dir, PLAYER.reach);
  }

  canPlace() {
    return (this.inventory[this.selectedKey] ?? 0) > 0;
  }

  mine(world) {
    const hit = this.target(world);
    if (!hit) return null;
    if (!isBreakable(hit.id)) return { blocked: true, cell: hit };
    world.set(hit.x, hit.y, hit.z, BLOCK.AIR);
    const block = BLOCK_BY_KEY[Object.keys(BLOCK_BY_KEY).find((k) => BLOCK_BY_KEY[k].id === hit.id)];
    if (block) this.inventory[block.key] = (this.inventory[block.key] ?? 0) + 1;
    this.mineFlash = 1;
    this.lastMine = hit;
    return { cell: hit, id: hit.id, key: block ? block.key : null, weight: blockWeight(hit.id) };
  }

  build(world) {
    const hit = this.target(world);
    if (!hit) return null;
    const x = hit.x + hit.normal.x;
    const y = hit.y + hit.normal.y;
    const z = hit.z + hit.normal.z;
    if (!this.canPlace()) return { empty: true };
    if (world.solidAt(x, y, z)) return null;
    if (y > WORLD.yMax - 2 || y < WORLD.yMin + 1) return null;
    if (this.blocksPlayer(x, y, z)) return null;
    const block = BLOCK_BY_KEY[this.selectedKey];
    if (!block) return null;
    world.set(x, y, z, block.id);
    this.inventory[this.selectedKey] -= 1;
    return { x, y, z, id: block.id, key: block.key };
  }

  blocksPlayer(x, y, z) {
    const hw = PLAYER.halfWidth;
    const p = this.position;
    return (
      x + 1 > p.x - hw && x < p.x + hw &&
      z + 1 > p.z - hw && z < p.z + hw &&
      y + 1 > p.y && y < p.y + PLAYER.height
    );
  }

  selectSlot(index) {
    const key = HOTBAR_KEYS[index];
    if (key) this.selectedKey = key;
  }

  cycleSlot(delta) {
    const index = HOTBAR_KEYS.indexOf(this.selectedKey);
    const next = (index + delta + HOTBAR_KEYS.length) % HOTBAR_KEYS.length;
    this.selectedKey = HOTBAR_KEYS[next];
  }

  totalTorque() {
    return clamp(this.position.x, -30, 30);
  }
}
