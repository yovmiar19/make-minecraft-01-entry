// The six block kinds of the isle and, more importantly, what each one weighs. Weight is the
// whole game: a block's weight times its distance from the pivot is the torque that leans the
// island, so Leadstone is a prize and a hazard, and Puffstone is how you build tall for free.

export const BLOCK = {
  AIR: 0,
  TURF: 1,
  CLAY: 2,
  BASALT: 3,
  LEADSTONE: 4,
  PUFFSTONE: 5,
  CRYSTAL: 6,
};

export const BLOCKS = [
  null,
  {
    id: 1, key: 'turf', name: 'Turf', weight: 1, breakable: true, placeable: true,
    color: '#79c39b', edge: '#5da97f',
    blurb: 'the green crust you walk on',
  },
  {
    id: 2, key: 'clay', name: 'Clay', weight: 1, breakable: true, placeable: true,
    color: '#dda98d', edge: '#c08b73',
    blurb: 'soft shallow layers, easy digging',
  },
  {
    id: 3, key: 'basalt', name: 'Basalt', weight: 2, breakable: true, placeable: true,
    color: '#6f6a92', edge: '#57527a',
    blurb: 'the solid core, twice the weight of turf',
  },
  {
    id: 4, key: 'leadstone', name: 'Leadstone', weight: 4, breakable: true, placeable: true,
    color: '#8b7ad4', edge: '#6b5cb2',
    blurb: 'deep rim pockets, four times the heft',
  },
  {
    id: 5, key: 'puffstone', name: 'Puffstone', weight: 0.25, breakable: true, placeable: true,
    color: '#f4eef9', edge: '#d8cfe6',
    blurb: 'cloud rock: tall towers, almost no pull',
  },
  {
    id: 6, key: 'crystal', name: 'Pivot Crystal', weight: 0, breakable: false, placeable: false,
    color: '#4fe3cf', edge: '#2bb9a8',
    blurb: 'the fulcrum itself: it cannot be broken',
  },
];

export const BLOCK_BY_KEY = Object.fromEntries(BLOCKS.filter(Boolean).map((b) => [b.key, b]));

export const HOTBAR_KEYS = ['turf', 'clay', 'basalt', 'leadstone', 'puffstone'];

export function blockOf(id) {
  return BLOCKS[id] ?? null;
}

export function isSolid(id) {
  return id !== BLOCK.AIR;
}

export function isBreakable(id) {
  const block = BLOCKS[id];
  return !!block && block.breakable;
}

export function blockWeight(id) {
  const block = BLOCKS[id];
  return block ? block.weight : 0;
}

export function weightLabel(weight) {
  return Number.isInteger(weight) ? String(weight) : weight.toFixed(2).replace(/0$/, '');
}

const rgbCache = new Map();

export function hexToRgb(hex) {
  let cached = rgbCache.get(hex);
  if (cached) return cached;
  const n = parseInt(hex.slice(1), 16);
  cached = { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
  rgbCache.set(hex, cached);
  return cached;
}

// Face brightness: a flat-shaded voxel look needs each of the six faces to read as its own
// plane, without any textures at all.
export const FACE_SHADE = {
  top: 1.04,
  bottom: 0.46,
  side: 0.82,
  sideShade: 0.92,
};

export function faceShade(nx, ny, nz) {
  if (ny > 0) return FACE_SHADE.top;
  if (ny < 0) return FACE_SHADE.bottom;
  if (nz !== 0) return FACE_SHADE.side;
  return FACE_SHADE.side * FACE_SHADE.sideShade;
}
