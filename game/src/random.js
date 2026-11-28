// Deterministic randomness and smooth value noise. Every island is generated from one integer
// seed, so the same seed always rebuilds the same coast, the same pockets of Leadstone and the
// same beacon sockets: that is what makes the screenshot scenes repeatable.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hash3(x, y, z, seed) {
  let h =
    Math.imul(x | 0, 374761393) ^
    Math.imul(y | 0, 1103515245) ^
    Math.imul(z | 0, 668265263) ^
    Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 15), 1274126177);
  h = Math.imul(h ^ (h >>> 12), 2654435761);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

export function valueNoise2(x, y, seed = 1) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = smooth(xf);
  const v = smooth(yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

export function valueNoise3(x, y, z, seed = 1) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const zf = smooth(z - zi);
  const near = (dz) =>
    (hash3(xi, yi, zi + dz, seed) * (1 - xf) + hash3(xi + 1, yi, zi + dz, seed) * xf) * (1 - yf) +
    (hash3(xi, yi + 1, zi + dz, seed) * (1 - xf) + hash3(xi + 1, yi + 1, zi + dz, seed) * xf) * yf;
  return near(0) * (1 - zf) + near(1) * zf;
}

export function fbm2(x, y, seed = 1, octaves = 3) {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    total += valueNoise2(x * freq, y * freq, seed + i * 977) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return total / norm;
}

export function fbm3(x, y, z, seed = 1, octaves = 2) {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    total += valueNoise3(x * freq, y * freq, z * freq, seed + i * 613) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.11;
  }
  return total / norm;
}

// A tiny sparkle used for per-vertex colour noise on every block face.
export function sparkle(x, y, z, seed) {
  return hash3(x * 8 + 3, y * 8 + 5, z * 8 + 11, seed);
}

export function pickWeighted(random, entries, weightOf) {
  let total = 0;
  for (const entry of entries) total += weightOf(entry);
  let roll = random() * total;
  for (const entry of entries) {
    roll -= weightOf(entry);
    if (roll <= 0) return entry;
  }
  return entries[entries.length - 1];
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function angleLerp(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
