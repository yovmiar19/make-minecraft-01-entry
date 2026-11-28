// The six block kinds and what each one weighs.
// Weight times distance from the pivot is the torque that leans the island, so these numbers
// are the rules of the game as much as any physics constant.

export const AIR = 0;
export const TURF = 1;
export const CLAY = 2;
export const BASALT = 3;
export const LEADSTONE = 4;
export const PUFFSTONE = 5;
export const CRYSTAL = 6;

export const BLOCKS = [
  {
    id: AIR,
    key: 'air',
    name: 'Air',
    weight: 0,
    face: 0x000000,
    edge: 0x000000,
    flavor: 'nothing at all',
    breakable: false,
    placeable: false,
  },
  {
    id: TURF,
    key: 'turf',
    name: 'Turf',
    weight: 1,
    face: 0x5f9b4e,
    edge: 0x3d6b34,
    top: 0x7dbb5e,
    flavor: 'the green crust you walk on',
    breakable: true,
    placeable: true,
  },
  {
    id: CLAY,
    key: 'clay',
    name: 'Clay',
    weight: 1,
    face: 0xc7a06b,
    edge: 0x94704a,
    top: 0xd9b47f,
    flavor: 'soft tan layers under the turf',
    breakable: true,
    placeable: true,
  },
  {
    id: BASALT,
    key: 'basalt',
    name: 'Basalt',
    weight: 2,
    face: 0x625b78,
    edge: 0x433d54,
    top: 0x746d8c,
    flavor: 'the solid slate-purple core',
    breakable: true,
    placeable: true,
  },
  {
    id: LEADSTONE,
    key: 'leadstone',
    name: 'Leadstone',
    weight: 4,
    face: 0x8d5fb8,
    edge: 0x603d83,
    top: 0x9f74c9,
    flavor: 'a violet pocket that pulls hard',
    breakable: true,
    placeable: true,
  },
  {
    id: PUFFSTONE,
    key: 'puffstone',
    name: 'Puffstone',
    weight: 0.25,
    face: 0xf1ece0,
    edge: 0xcfc7b7,
    top: 0xfffdf4,
    flavor: 'cloud rock: tall towers, tiny pull',
    breakable: true,
    placeable: true,
  },
  {
    id: CRYSTAL,
    key: 'crystal',
    name: 'Pivot Crystal',
    weight: 0,
    face: 0x58e1c6,
    edge: 0x2b8d80,
    top: 0x8ff3e0,
    flavor: 'the fulcrum. it cannot be broken',
    breakable: false,
    placeable: false,
  },
];

/** The five kinds the walker may carry, in hotbar order. */
export const HOTBAR = [TURF, CLAY, BASALT, LEADSTONE, PUFFSTONE];

export const byKey = (key) => BLOCKS.find((b) => b.key === key) ?? null;
export const weightOf = (id) => BLOCKS[id]?.weight ?? 0;
export const isBreakable = (id) => BLOCKS[id]?.breakable === true;
export const isPlaceable = (id) => BLOCKS[id]?.placeable === true;
export const kindName = (id) => BLOCKS[id]?.name ?? 'Air';

export default BLOCKS;
