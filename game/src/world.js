// The island itself: a single floating voxel mass, generated from one seed into a dense grid.
// It knows its own weight distribution (mass and torque about the pivot), so mining one block or
// placing one block immediately changes how the island wants to lean. Beacons and spawning ask
// this class where the ground is flat and where the rim drops away.

import { WORLD } from './config.js';
import { BLOCK, blockWeight, isSolid } from './blocks.js';
import { mulberry32, fbm2, fbm3, valueNoise2, hash2 } from './random.js';

const W = WORLD.width;
const D = WORLD.depth;
const H = WORLD.yMax - WORLD.yMin;
const OFFSET_X = WORLD.halfExtent;
const OFFSET_Z = WORLD.halfExtent;
const OFFSET_Y = -WORLD.yMin;

export class IslandWorld {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.voxels = new Uint8Array(W * D * H);
    this.mass = 0;
    this.torqueX = 0;
    this.torqueZ = 0;
    this.baseTorqueX = 0;
    this.baseTorqueZ = 0;
    this.surfaceCache = new Int16Array(W * D).fill(-9999);
    this.crystalCells = [];
    this.changed = true;
    this.columnDepth = new Int16Array(W * D);
    this.generate();
    this.baseTorqueX = this.torqueX;
    this.baseTorqueZ = this.torqueZ;
    this.baseMass = this.mass;
  }

  /* ---------------------------------------------------------------- grid access */

  index(x, y, z) {
    return ((y + OFFSET_Y) * D + (z + OFFSET_Z)) * W + (x + OFFSET_X);
  }

  inBounds(x, y, z) {
    return x >= -OFFSET_X && x < W - OFFSET_X && z >= -OFFSET_Z && z < D - OFFSET_Z && y >= WORLD.yMin && y < WORLD.yMax;
  }

  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return BLOCK.AIR;
    return this.voxels[this.index(x, y, z)];
  }

  set(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return;
    const i = this.index(x, y, z);
    const previous = this.voxels[i];
    if (previous === id) return;
    if (previous !== BLOCK.AIR) {
      const w = blockWeight(previous);
      this.mass -= w;
      this.torqueX -= w * x;
      this.torqueZ -= w * z;
    }
    this.voxels[i] = id;
    if (id !== BLOCK.AIR) {
      const w = blockWeight(id);
      this.mass += w;
      this.torqueX += w * x;
      this.torqueZ += w * z;
    }
    this.surfaceCache[(z + OFFSET_Z) * W + (x + OFFSET_X)] = -9999;
    this.changed = true;
  }

  solidAt(x, y, z) {
    return this.get(x, y, z) !== BLOCK.AIR;
  }

  /* ---------------------------------------------------------------- generation */

  generate() {
    const baseSeed = (this.seed % 100000) + 7;
    const rng = mulberry32(this.seed);
    const R = WORLD.radius;

    for (let x = -OFFSET_X; x < W - OFFSET_X; x++) {
      for (let z = -OFFSET_Z; z < D - OFFSET_Z; z++) {
        const cx = x + 0.5;
        const cz = z + 0.5;
        const d = Math.hypot(cx, cz);

        // A wobbling coastline, sampled around the compass so the rim stays continuous.
        const theta = Math.atan2(cz, cx);
        const coast = fbm2(Math.cos(theta) * 2.6 + 8.3, Math.sin(theta) * 2.6 + 4.1, baseSeed + 31, 3);
        const edge = R * (0.87 + 0.2 * coast);
        if (d > edge) continue;

        const inland = 1 - d / edge;
        const rimness = d / edge;
        const depthNoise = fbm2(x * 0.075 + 11.3, z * 0.075 - 4.7, baseSeed + 13, 3);
        let columnDepth = 1.6 + 12.2 * Math.pow(inland, 0.72) + (depthNoise - 0.5) * 2.2;
        columnDepth = Math.max(2, Math.round(columnDepth));

        const mound = fbm2(x * 0.16 + 61.2, z * 0.16 + 28.9, baseSeed + 71, 2);
        const top = WORLD.surfaceY + (mound > 0.665 ? 1 : 0);
        this.columnDepth[(z + OFFSET_Z) * W + (x + OFFSET_X)] = columnDepth;

        for (let i = 0; i < columnDepth; i++) {
          const y = top - i;
          let id;
          if (i === 0) id = BLOCK.TURF;
          else if (i <= 2) id = BLOCK.CLAY;
          else id = BLOCK.BASALT;

          // Patches of bare clay near the rim, so the shelf is not one flat green sheet.
          if (i === 0 && rimness > 0.62 && fbm2(x * 0.3 + 41.7, z * 0.3 + 12.9, baseSeed + 331, 2) > 0.53) {
            id = BLOCK.CLAY;
          }

          // Leadstone: blobby pockets tucked near the rim, deep down, sometimes breaking the surface.
          const pocket = fbm2(x * 0.17 + 3.4, z * 0.17 + 90.1, baseSeed + 201, 2);
          if (rimness > 0.56 && i >= 3 && pocket > 0.5) {
            id = BLOCK.LEADSTONE;
          } else if (rimness > 0.66 && i <= 2 && i >= 1 && pocket > 0.63) {
            id = BLOCK.LEADSTONE;
          }

          // Puffstone: the underside of the cone is cloud rock, so the island is lightest at its base.
          if (i >= 3 && i >= columnDepth - 4) {
            const puff = fbm3(x * 0.24, y * 0.4, z * 0.24, baseSeed + 401, 2);
            if (puff > 0.44) id = BLOCK.PUFFSTONE;
          }

          this.set(x, y, z, id);
        }
      }
    }

    this.carvePivotCrystal();
    this.placeShelfRocks(rng);
  }

  // The fulcrum: a glowing crystal flare in the middle of the underside, hung from a short seam of
  // crystal that runs up into the core, then tapering to a single point below the island.
  carvePivotCrystal() {
    const bottom = this.lowestY(0, 0);
    this.crystalBottom = bottom;
    for (let x = -1; x <= 1; x++) {
      for (let z = -1; z <= 1; z++) {
        for (let y = bottom - 2; y <= bottom + 3; y++) this.set(x, y, z, BLOCK.CRYSTAL);
        for (let y = bottom + 4; y <= -1; y++) this.set(x, y, z, BLOCK.CRYSTAL);
      }
    }
    // The hanging point, narrowing as it goes, so the fulcrum reads from far away.
    for (let y = bottom - 5; y <= bottom - 3; y++) {
      this.set(0, y, 0, BLOCK.CRYSTAL);
      if (y >= bottom - 4) {
        this.set(1, y, 0, BLOCK.CRYSTAL);
        this.set(-1, y, 0, BLOCK.CRYSTAL);
        this.set(0, y, 1, BLOCK.CRYSTAL);
        this.set(0, y, -1, BLOCK.CRYSTAL);
      }
    }
    this.set(0, bottom - 8, 0, BLOCK.CRYSTAL);
    this.set(0, bottom - 7, 0, BLOCK.CRYSTAL);
    this.set(0, bottom - 6, 0, BLOCK.CRYSTAL);
    for (let x = -1; x <= 1; x++) {
      for (let z = -1; z <= 1; z++) {
        for (let y = bottom - 8; y <= -1; y++) {
          if (this.get(x, y, z) === BLOCK.CRYSTAL) this.crystalCells.push({ x, y, z });
        }
      }
    }
    this.crystalY = bottom - 3;
    this.crystalBottom = bottom - 8;
  }

  // A handful of grit and boulders on the shelf, so the surface is not a perfect plate.
  placeShelfRocks(rng) {
    for (let i = 0; i < 26; i++) {
      const angle = rng() * Math.PI * 2;
      const radius = 4 + rng() * 12;
      const x = Math.round(Math.cos(angle) * radius);
      const z = Math.round(Math.sin(angle) * radius);
      const y = this.surfaceTop(x, z);
      if (y === null) continue;
      if (this.get(x, y, z) === BLOCK.CRYSTAL) continue;
      if (radius < 6) continue;
      this.set(x, y + 1, z, rng() > 0.55 ? BLOCK.BASALT : BLOCK.CLAY);
    }
  }

  /* ---------------------------------------------------------------- queries */

  surfaceTop(x, z) {
    if (x < -OFFSET_X || x >= W - OFFSET_X || z < -OFFSET_Z || z >= D - OFFSET_Z) return null;
    const key = (z + OFFSET_Z) * W + (x + OFFSET_X);
    const cached = this.surfaceCache[key];
    if (cached !== -9999) return cached === -1 ? null : cached;
    for (let y = WORLD.yMax - 1; y >= WORLD.yMin; y--) {
      if (this.solidAt(x, y, z)) {
        this.surfaceCache[key] = y;
        return y;
      }
    }
    this.surfaceCache[key] = -1;
    return null;
  }

  lowestY(x, z) {
    if (x < -OFFSET_X || x >= W - OFFSET_X || z < -OFFSET_Z || z >= D - OFFSET_Z) return null;
    for (let y = WORLD.yMin; y < WORLD.yMax; y++) {
      if (this.solidAt(x, y, z)) return y;
    }
    return null;
  }

  groundHeightAt(x, z) {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    for (let y = WORLD.yMax - 1; y >= WORLD.yMin; y--) {
      if (this.solidAt(cx, y, cz)) return y + 1;
    }
    return WORLD.yMin;
  }

  isFlatArea(x, z, size = 1) {
    let height = null;
    for (let dx = -size; dx <= size; dx++) {
      for (let dz = -size; dz <= size; dz++) {
        const h = this.surfaceTop(x + dx, z + dz);
        if (h === null) return null;
        if (height === null) height = h;
        else if (h !== height) return null;
      }
    }
    return height;
  }

  // Finds a flat patch roughly at a given distance from the pivot, scanning outward from a target
  // bearing so the sockets march around the island instead of stacking up in one place.
  findBeaconSpot(targetRadius, targetAngle, random, minRadius = 0) {
    let best = null;
    let bestScore = -Infinity;
    for (let attempt = 0; attempt < 220; attempt++) {
      const angle = targetAngle + (random() - 0.5) * 1.5 + (attempt / 220) * Math.PI * 2;
      const radius = targetRadius + (random() - 0.5) * 3.2;
      if (radius < minRadius) continue;
      const x = Math.round(Math.cos(angle) * radius);
      const z = Math.round(Math.sin(angle) * radius);
      const height = this.isFlatArea(x, z, 1);
      if (height === null) continue;
      const topBlock = this.get(x, height, z);
      if (topBlock !== BLOCK.TURF && topBlock !== BLOCK.CLAY) continue;
      const score = -Math.abs(radius - targetRadius) - Math.abs(height);
      if (score > bestScore) {
        bestScore = score;
        best = { x, z, angle, radius, y: height };
      }
    }
    return best;
  }

  findSpawnSpot() {
    for (let radius = 2; radius < 12; radius++) {
      for (let a = 0; a < 12; a++) {
        const angle = (a / 12) * Math.PI * 2;
        const x = Math.round(Math.cos(angle) * radius);
        const z = Math.round(Math.sin(angle) * radius);
        const h = this.isFlatArea(x, z, 1);
        if (h !== null && h >= 0) return { x, z, y: h + 1 };
      }
    }
    const top = this.surfaceTop(0, 0) ?? 0;
    return { x: 0, z: 0, y: top + 1 };
  }

  /* ---------------------------------------------------------------- mining support */

  // Amanatides & Woo voxel walk. Returns the first solid cell and the face normal we hit.
  raycast(origin, direction, maxDistance) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = direction.x > 0 ? 1 : -1;
    const stepY = direction.y > 0 ? 1 : -1;
    const stepZ = direction.z > 0 ? 1 : -1;
    const invX = direction.x !== 0 ? Math.abs(1 / direction.x) : Infinity;
    const invY = direction.y !== 0 ? Math.abs(1 / direction.y) : Infinity;
    const invZ = direction.z !== 0 ? Math.abs(1 / direction.z) : Infinity;
    const boundX = stepX > 0 ? x + 1 - origin.x : origin.x - x;
    const boundY = stepY > 0 ? y + 1 - origin.y : origin.y - y;
    const boundZ = stepZ > 0 ? z + 1 - origin.z : origin.z - z;
    let tMaxX = boundX * invX;
    let tMaxY = boundY * invY;
    let tMaxZ = boundZ * invZ;
    let normal = { x: 0, y: 0, z: 0 };
    let travelled = 0;

    while (travelled <= maxDistance) {
      const id = this.get(x, y, z);
      if (isSolid(id)) {
        return { x, y, z, id, normal, distance: travelled };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        travelled = tMaxX;
        tMaxX += invX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        travelled = tMaxY;
        tMaxY += invY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        z += stepZ;
        travelled = tMaxZ;
        tMaxZ += invZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
    }
    return null;
  }

  // How many stacked blocks sit on a socket, counting up from the shelf it rests on.
  towerHeightAt(x, baseY, z) {
    let height = 0;
    for (let i = 1; i < 40; i++) {
      if (!this.solidAt(x, baseY + i, z)) break;
      height += 1;
    }
    return height;
  }

  // Blocks on the high, downhill side that gravity is about to take. Used above 15 degrees.
  looseBlocks(towardX, towardZ, limit) {
    const found = [];
    for (let x = -OFFSET_X; x < W - OFFSET_X; x++) {
      for (let z = -OFFSET_Z; z < D - OFFSET_Z; z++) {
        const h = this.surfaceTop(x, z);
        if (h === null) continue;
        const id = this.get(x, h, z);
        if (id === BLOCK.CRYSTAL) continue;
        if (hash2(x, z, this.seed) > 0.985) {
          const push = (x + 0.5) * towardX + (z + 0.5) * towardZ;
          if (push > 3) found.push({ x, y: h, z, id, push });
        }
        if (found.length > limit * 3) break;
      }
    }
    found.sort((a, b) => b.push - a.push);
    return found.slice(0, limit);
  }
}

export { W as GRID_W, D as GRID_D, H as GRID_H };
