// The island: one seeded voxel grid, its mass and its torque about the pivot crystal.
// Generation is a pure function of the seed, so screenshots, tests and replays all see the same coast.

import {
  WORLD,
  SOCKET,
} from './config.js';
import {
  AIR,
  TURF,
  CLAY,
  BASALT,
  LEADSTONE,
  PUFFSTONE,
  CRYSTAL,
  weightOf,
  BLOCKS,
} from './blocks.js';
import { makeRng, noise2, fbm2, fbm3, hash2 } from './random.js';

const W = WORLD.sizeX;
const D = WORLD.sizeZ;
const H = WORLD.layersY;
const MIN_X = WORLD.minX;
const MIN_Z = WORLD.minZ;
const MIN_Y = WORLD.minY;
const MAX_X = WORLD.maxX;
const MAX_Z = WORLD.maxZ;
const MAX_Y = WORLD.maxY;

const inside = (x, y, z) =>
  x >= MIN_X && x <= MAX_X && y >= MIN_Y && y <= MAX_Y && z >= MIN_Z && z <= MAX_Z;

/** One island. Every block lives in a flat byte grid; mass and torque are kept as it changes. */
export class World {
  constructor(seed = 7) {
    this.seed = Math.floor(seed) >>> 0;
    this.voxels = new Uint8Array(W * D * H);
    this.mass = 0;
    this.torque = { x: 0, z: 0 };
    this.startMass = 0;
    this.startTorque = { x: 0, z: 0 };
    this.topCache = new Map();
    this.dirty = true;
    this.crystalCells = [];
    this.pivotBottom = 0;
    this.generate();
  }

  index(x, y, z) {
    return ((y - MIN_Y) * D + (z - MIN_Z)) * W + (x - MIN_X);
  }

  isInside(x, y, z) {
    return inside(x, y, z);
  }

  get(x, y, z) {
    if (!inside(x, y, z)) return AIR;
    return this.voxels[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    return this.get(x, y, z) !== AIR;
  }

  /** Solid at a continuous point, with each block spanning its centre plus or minus half. */
  solidAtPoint(px, py, pz) {
    return this.isSolid(
      Math.floor(px + 0.5),
      Math.floor(py + 0.5),
      Math.floor(pz + 0.5),
    );
  }

  setRaw(x, y, z, id) {
    if (!inside(x, y, z)) return;
    this.voxels[this.index(x, y, z)] = id;
  }

  /** Place or remove a block, keeping mass and torque exactly in step. */
  setBlock(x, y, z, id) {
    if (!inside(x, y, z)) return false;
    const at = this.index(x, y, z);
    const prev = this.voxels[at];
    if (prev === id) return false;
    const before = weightOf(prev);
    const after = weightOf(id);
    this.voxels[at] = id;
    this.mass += after - before;
    this.torque.x += (after - before) * x;
    this.torque.z += (after - before) * z;
    this.topCache.delete(`${x},${z}`);
    this.dirty = true;
    return true;
  }

  recomputeMass() {
    let mass = 0;
    let tx = 0;
    let tz = 0;
    for (let y = MIN_Y; y <= MAX_Y; y++) {
      for (let z = MIN_Z; z <= MAX_Z; z++) {
        const row = ((y - MIN_Y) * D + (z - MIN_Z)) * W;
        for (let x = MIN_X; x <= MAX_X; x++) {
          const id = this.voxels[row + (x - MIN_X)];
          const w = weightOf(id);
          if (w === 0) continue;
          mass += w;
          tx += w * x;
          tz += w * z;
        }
      }
    }
    this.mass = mass;
    this.torque.x = tx;
    this.torque.z = tz;
  }

  topOfColumn(x, z) {
    const key = `${x},${z}`;
    if (this.topCache.has(key)) return this.topCache.get(key);
    let top = null;
    for (let y = MAX_Y; y >= MIN_Y; y--) {
      if (this.voxels[this.index(x, y, z)] !== AIR) {
        top = y;
        break;
      }
    }
    this.topCache.set(key, top);
    return top;
  }

  bottomOfColumn(x, z) {
    for (let y = MIN_Y; y <= MAX_Y; y++) {
      if (this.voxels[this.index(x, y, z)] !== AIR) return y;
    }
    return null;
  }

  groundHeight(x, z) {
    if (x < MIN_X || x > MAX_X || z < MIN_Z || z > MAX_Z) return null;
    return this.topOfColumn(x, z);
  }

  /** A three by three patch whose tops are all at `y` and whose surface is turf or soft clay. */
  isFlat(x, z, y) {
    if (x - 1 < MIN_X || x + 1 > MAX_X || z - 1 < MIN_Z || z + 1 > MAX_Z) return false;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = x + dx;
        const cz = z + dz;
        if (this.topOfColumn(cx, cz) !== y) return false;
        const id = this.get(cx, y, cz);
        if (id !== TURF && id !== CLAY) return false;
      }
    }
    return true;
  }

  generate() {
    this.voxels.fill(AIR);
    const edgeFor = (angle) => {
      const n = fbm2(Math.cos(angle) * 2.3 + 11.7, Math.sin(angle) * 2.3 + 4.3, this.seed + 101, 3);
      return WORLD.radius * (WORLD.coastMin + WORLD.coastWobble * n);
    };

    for (let z = MIN_Z; z <= MAX_Z; z++) {
      for (let x = MIN_X; x <= MAX_X; x++) {
        const d = Math.hypot(x, z);
        const edge = edgeFor(Math.atan2(z, x));
        if (d > edge || d > WORLD.radius) continue;
        const inland = Math.max(0, 1 - d / Math.max(edge, 0.001));
        const depthNoise = noise2(x * 0.31 + 3.1, z * 0.31 + 7.7, this.seed + 211);
        let depth = Math.round(
          2 + 11.4 * Math.pow(inland, 0.72) + (depthNoise - 0.5) * 2.6,
        );
        depth = Math.max(WORLD.minDepth, Math.min(WORLD.maxDepth, depth));
        const mound = noise2(x * 0.19 + 5.5, z * 0.19 + 1.2, this.seed + 307);
        const top = mound > WORLD.moundThreshold ? 1 : 0;
        const bottom = top - depth + 1;

        const shore = noise2(x * 0.37 + 21.4, z * 0.37 + 9.8, this.seed + 409);
        const bare = inland < 0.38 && shore > 0.57;

        for (let y = bottom; y <= top; y++) {
          let id = BASALT;
          if (y === top) id = bare ? CLAY : TURF;
          else if (y >= top - 2) id = CLAY;
          if (y <= bottom + 1 && y < top - 1) id = PUFFSTONE;
          if (y < top - 2) {
            const pocket = fbm3(x * 0.26 + 3.3, y * 0.3 + 5.1, z * 0.26 + 8.6, this.seed + 613, 3);
            if (inland < 0.55 && pocket > 0.635) id = LEADSTONE;
          }
          this.setRaw(x, y, z, id);
        }
      }
    }

    // A handful of grit and boulders on the shelf, never on the pivot itself.
    const rng = makeRng(this.seed + 977);
    for (let i = 0; i < WORLD.scatterTries; i++) {
      const a = rng() * Math.PI * 2;
      const r = WORLD.scatterClearance + rng() * (WORLD.radius - WORLD.scatterClearance - 2);
      const x = Math.round(Math.cos(a) * r);
      const z = Math.round(Math.sin(a) * r);
      const g = this.topOfColumn(x, z);
      if (g === null) continue;
      const id = this.get(x, g, z);
      if (id !== TURF && id !== CLAY) continue;
      const kind = rng() < 0.55 ? BASALT : CLAY;
      if (!this.isSolid(x, g + 1, z)) this.setRaw(x, g + 1, z, kind);
    }

    // The crystal fulcrum: a three by three cluster in the underside, a seam up to the surface,
    // and a long point tapering into the cloud sea.
    const base = this.bottomOfColumn(0, 0) ?? -10;
    this.pivotBottom = base;
    const surface = this.topOfColumn(0, 0) ?? 0;
    const put = (x, y, z) => {
      if (!inside(x, y, z)) return;
      this.setRaw(x, y, z, CRYSTAL);
      this.crystalCells.push({ x, y, z });
    };
    for (let y = base - 2; y <= base + 3; y++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) put(dx, y, dz);
      }
    }
    for (let y = base + 4; y <= surface; y++) put(0, y, 0);
    for (let y = base - 3; y >= base - 8; y--) {
      const half = y >= base - 4 ? 1 : 0;
      for (let dz = -half; dz <= half; dz++) {
        for (let dx = -half; dx <= half; dx++) put(dx, y, dz);
      }
    }
    this.crystalCells.sort((a, b) => a.y - b.y || a.x - b.x || a.z - b.z);

    this.topCache.clear();
    this.recomputeMass();
    this.startMass = this.mass;
    this.startTorque = { x: this.torque.x, z: this.torque.z };
    this.dirty = true;
  }

  /** Tower height standing on a column: solid blocks above the shelf it stands on. */
  towerHeight(x, z, base = null) {
    const ground = base === null ? this.groundHeight(x, z) : base;
    if (ground === null) return 0;
    let h = 0;
    for (let y = ground + 1; y <= MAX_Y; y++) {
      if (!this.isSolid(x, y, z)) break;
      h++;
    }
    return h;
  }

  /**
   * A flat patch near a target distance and bearing for a beacon socket.
   * Candidates sweep once around the compass with a jittered radius; the best is the one closest
   * to the target radius, lowest in height. Deterministic for a given seed and salt.
   */
  findBeaconSpot(targetRadius, bearing, minRadius = 2.2, salt = 0) {
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < SOCKET.searchTries; i++) {
      const angle = bearing + (i / SOCKET.searchTries) * Math.PI * 2;
      const jitter = (hash2(i + 1, salt * 31 + 7, this.seed + 404) * 2 - 1) * SOCKET.radiusJitter;
      const r = Math.max(minRadius, targetRadius + jitter);
      if (r > WORLD.radius + 2) continue;
      const x = Math.round(Math.cos(angle) * r);
      const z = Math.round(Math.sin(angle) * r);
      if (!inside(x, 0, z)) continue;
      const actual = Math.hypot(x, z);
      if (actual < minRadius || actual > WORLD.radius + 1.4) continue;
      const top = this.topOfColumn(x, z);
      if (top === null || top < -1) continue;
      if (!this.isFlat(x, z, top)) continue;
      const score = Math.abs(actual - targetRadius) + Math.max(0, top) * 0.06;
      if (score < bestScore) {
        bestScore = score;
        const spot = { x, z, y: top, distance: actual, angle: Math.atan2(z, x) };
        best = spot;
      }
    }
    return best;
  }

  /** Rings outward from the middle; the first flat patch at shelf height wins. */
  findSpawn() {
    for (let r = 2; r <= 11; r += 1) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const x = Math.round(Math.cos(a) * r);
        const z = Math.round(Math.sin(a) * r);
        const top = this.topOfColumn(x, z);
        if (top === null || top < 0) continue;
        if (!this.isFlat(x, z, top)) continue;
        return { x, z, y: top };
      }
    }
    const top = this.topOfColumn(0, 0) ?? 0;
    return { x: 0, z: 0, y: top };
  }

  /**
   * Voxel walk along a ray: returns the first solid cell, the face that was hit, and the distance.
   * Cells span their centre plus or minus half.
   */
  raycast(ox, oy, oz, dx, dy, dz, maxDist = 6.2) {
    const len = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const uz = dz / len;
    let px = ox + 0.5;
    let py = oy + 0.5;
    let pz = oz + 0.5;
    let x = Math.floor(px);
    let y = Math.floor(py);
    let z = Math.floor(pz);
    const stepX = ux >= 0 ? 1 : -1;
    const stepY = uy >= 0 ? 1 : -1;
    const stepZ = uz >= 0 ? 1 : -1;
    const tDeltaX = Math.abs(ux) < 1e-9 ? Infinity : 1 / Math.abs(ux);
    const tDeltaY = Math.abs(uy) < 1e-9 ? Infinity : 1 / Math.abs(uy);
    const tDeltaZ = Math.abs(uz) < 1e-9 ? Infinity : 1 / Math.abs(uz);
    let tMaxX = Math.abs(ux) < 1e-9 ? Infinity : (stepX > 0 ? x + 1 - px : px - x) / Math.abs(ux);
    let tMaxY = Math.abs(uy) < 1e-9 ? Infinity : (stepY > 0 ? y + 1 - py : py - y) / Math.abs(uy);
    let tMaxZ = Math.abs(uz) < 1e-9 ? Infinity : (stepZ > 0 ? z + 1 - pz : pz - z) / Math.abs(uz);
    let normal = { x: 0, y: 0, z: 0 };
    let t = 0;

    if (this.isSolid(x, y, z)) {
      return { x, y, z, block: this.get(x, y, z), normal: { x: 0, y: 1, z: 0 }, dist: 0 };
    }
    for (let guard = 0; guard < 512; guard++) {
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        t = tMaxX;
        tMaxX += tDeltaX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        t = tMaxY;
        tMaxY += tDeltaY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        z += stepZ;
        t = tMaxZ;
        tMaxZ += tDeltaZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
      if (t > maxDist) return null;
      if (y > MAX_Y + 1) return null;
      if (this.isSolid(x, y, z)) {
        return { x, y, z, block: this.get(x, y, z), normal, dist: t };
      }
    }
    return null;
  }

  /**
   * Loose surface blocks on the high downhill side that gravity is about to take.
   * Only columns with a high per-column hash are loose, and only where the downhill push is over three.
   */
  looseBlocks(tiltDeg, dirX, dirZ, limit = 5) {
    const len = Math.hypot(dirX, dirZ) || 1;
    const ux = dirX / len;
    const uz = dirZ / len;
    const overshoot = tiltDeg - 15;
    if (overshoot <= 0) return [];
    const found = [];
    for (let z = MIN_Z; z <= MAX_Z; z++) {
      for (let x = MIN_X; x <= MAX_X; x++) {
        const top = this.topOfColumn(x, z);
        if (top === null) continue;
        if (hash2(x, z, this.seed + 5150) <= 0.985) continue;
        const push = (x * ux + z * uz) * (overshoot / 5);
        if (push <= 3) continue;
        const block = this.get(x, top, z);
        if (block === CRYSTAL) continue;
        found.push({ x, y: top, z, block, push });
      }
    }
    found.sort((a, b) => b.push - a.push);
    return found.slice(0, Math.max(0, limit));
  }

  /** Cells whose block is a given kind, for tests and the aim helper. */
  cellsOfKind(id) {
    const out = [];
    for (let y = MIN_Y; y <= MAX_Y; y++) {
      for (let z = MIN_Z; z <= MAX_Z; z++) {
        for (let x = MIN_X; x <= MAX_X; x++) {
          if (this.voxels[this.index(x, y, z)] === id) out.push({ x, y, z });
        }
      }
    }
    return out;
  }

  weightOf(id) {
    return weightOf(id);
  }

  kindOf(id) {
    return BLOCKS[id] ?? null;
  }
}

export default World;
