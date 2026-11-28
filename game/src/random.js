// Deterministic randomness and smooth value noise, all keyed by whole-number seeds.
// The island is rebuilt from these functions alone, so the same seed always finds the same coast.

/** A fast 32-bit integer hash of three values and a seed, as an unsigned 32-bit number. */
export function hashInt(x, y, z, seed) {
  let h = seed | 0;
  h = Math.imul(h ^ (x | 0), 0x27d4eb2d);
  h = Math.imul(h ^ (y | 0), 0x165667b1);
  h = Math.imul(h ^ (z | 0), 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A stable fraction in [0, 1) for a two dimensional grid position. */
export function hash2(x, y, seed = 0) {
  return hashInt(Math.floor(x), Math.floor(y), 0x51ed, seed) / 4294967296;
}

/** A stable fraction in [0, 1) for a three dimensional grid position. */
export function hash3(x, y, z, seed = 0) {
  return hashInt(Math.floor(x), Math.floor(y), Math.floor(z), seed) / 4294967296;
}

/** A tiny per-vertex sparkle value in [0, 1), used to break up flat block faces. */
export function sparkle(x, y, z, seed = 0) {
  return hashInt(x * 73 + 11, y * 131 + 7, z * 197 + 3, seed + 0x2f) / 4294967296;
}

/** A seeded random stream: each call returns a fresh fraction in [0, 1). */
export function makeRng(seed = 1) {
  let a = (seed | 0) || 1;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t) => t * t * (3 - 2 * t);

/** Smooth two dimensional value noise in [0, 1]. */
export function noise2(x, y, seed = 0) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const a = hash2(x0, y0, seed);
  const b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed);
  const d = hash2(x0 + 1, y0 + 1, seed);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

/** Smooth three dimensional value noise in [0, 1]. */
export function noise3(x, y, z, seed = 0) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const fz = smooth(z - z0);
  const c000 = hash3(x0, y0, z0, seed);
  const c100 = hash3(x0 + 1, y0, z0, seed);
  const c010 = hash3(x0, y0 + 1, z0, seed);
  const c110 = hash3(x0 + 1, y0 + 1, z0, seed);
  const c001 = hash3(x0, y0, z0 + 1, seed);
  const c101 = hash3(x0 + 1, y0, z0 + 1, seed);
  const c011 = hash3(x0, y0 + 1, z0 + 1, seed);
  const c111 = hash3(x0 + 1, y0 + 1, z0 + 1, seed);
  const x00 = c000 + (c100 - c000) * fx;
  const x10 = c010 + (c110 - c010) * fx;
  const x01 = c001 + (c101 - c001) * fx;
  const x11 = c011 + (c111 - c011) * fx;
  const y0v = x00 + (x10 - x00) * fy;
  const y1v = x01 + (x11 - x01) * fy;
  return y0v + (y1v - y0v) * fz;
}

/** Fractal two dimensional noise: octaves of value noise, each half as strong and twice as fine. */
export function fbm2(x, y, seed = 0, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x * freq, y * freq, seed + i * 1013) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / (norm || 1);
}

/** Fractal three dimensional noise, layered the same way. */
export function fbm3(x, y, z, seed = 0, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise3(x * freq, y * freq, z * freq, seed + i * 7919) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.01;
  }
  return sum / (norm || 1);
}

/** Choose one entry of a list in proportion to its weight; returns null for an empty list. */
export function weightedPick(items, weights, rng = Math.random) {
  if (!items || items.length === 0) return null;
  let total = 0;
  for (const w of weights) total += Math.max(0, w);
  if (total <= 0) return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
  let roll = rng() * total;
  for (let i = 0; i < items.length; i++) {
    roll -= Math.max(0, weights[i]);
    if (roll <= 0) return items[i];
  }
  return items[items.length - 1];
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;

/** Blend two angles along the shortest way around the circle. */
export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Smoothstep easing on [0, 1]. */
export const smoothstep = (t) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

/** A deterministic angle hashed from a seed and an index, in [0, 2pi). */
export const angleHash = (seed, index) => hash2(seed * 0.37 + 11, index * 1.71 + 5, seed + 23) * Math.PI * 2;

export default {
  hash2,
  hash3,
  sparkle,
  makeRng,
  noise2,
  noise3,
  fbm2,
  fbm3,
  weightedPick,
  clamp,
  lerp,
  lerpAngle,
  smoothstep,
};
