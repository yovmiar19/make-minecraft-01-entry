// Fulcrum Isle — every tuning number lives here.
// The rest of the game only reads from this module, so a single edit retunes the whole isle.

export const WORLD = {
  sizeX: 48,
  sizeZ: 48,
  minX: -24,
  maxX: 23,
  minZ: -24,
  maxZ: 23,
  minY: -18,
  maxY: 33,
  layersY: 52,
  halfExtent: 24,
  radius: 19.2,
  shelfY: 0,
  coastMin: 0.87,
  coastWobble: 0.2,
  minDepth: 2,
  maxDepth: 14,
  moundThreshold: 0.665,
  scatterTries: 26,
  scatterClearance: 6,
};

export const TILT = {
  stiffness: 520,
  maxLean: 74,
  bandSkid: 15,
  bandHard: 25,
  bandCapsize: 35,
  spring: 13,
  damping: 6.4,
  wobble: 0.55,
  wobbleSpeed: 0.9,
  pivotHeight: -1.6,
  slideInterval: 0.5,
  slideChance: 0.55,
  slideChancePerDegree: 0.02,
  capsizeDelay: 0.22,
  slideLimit: 1,
};

export const SOCKET = {
  basePull: 40,
  pullPerBlock: 1,
  pullPerBlockSq: 3.8,
  walkerWeight: 6,
  firstRadius: 4.6,
  radiusStep: 1.6,
  maxRadius: 16.8,
  coastRadius: 17,
  minSeparation: 0.12,
  firstHeight: 4,
  heightStep: 1.5,
  goldenAngle: 2.399963229728653,
  bearingStep: 2.1,
  initialBearing: 1.15,
  searchTries: 220,
  radiusJitter: 1.6,
  spawnAttempts: 5,
  beamHeight: 64,
  calmTilt: 10,
  calmRate: 4,
  calmCap: 220,
  scoreHeight: 10,
  steadyBeacons: 8,
  targetBeacons: 8,
};

export const WIND = {
  startAfterLit: 2,
  warnSeconds: 2.1,
  blowSeconds: 3.4,
  torque: 132,
  idleMin: 6,
  idleMax: 11,
};

export const PLAYER = {
  eyeHeight: 1.62,
  halfWidth: 0.32,
  height: 1.76,
  walkSpeed: 5.1,
  jumpSpeed: 8.2,
  gravity: 26,
  reach: 6.2,
  maxFall: 38,
  startX: 0,
  startZ: 9,
  startTurf: 12,
  fallLimit: -46,
  skidStart: 4.6,
  skidMax: 15.5,
  skidHardBoost: 1.6,
  groundAccel: 16,
  airAccel: 5,
  step: 0.2,
  mineCooldown: 0.22,
  buildCooldown: 0.18,
  bobAmount: 0.045,
  bobSpeed: 9,
  pitchLimit: 1.5533,
  mouseSensitivity: 0.0026,
};

export const CAMERA = {
  fov: 74,
  near: 0.08,
  far: 900,
  overviewDistance: 46,
  overviewHeight: 19,
  overviewFov: 50,
  overviewMin: 26,
  overviewMax: 78,
  orbitDrift: 0.055,
  orbitDrag: 0.0055,
  orbitZoom: 0.018,
};

export const SKY = {
  radius: 520,
  fogNear: 150,
  fogFar: 520,
  cloudY: -46,
  cloudDrop: 0.7,
  cloudRadius: 500,
  cloudBankCount: 14,
};

export const UI = {
  gimbalSize: 352,
  gimbalRing: 128,
  toastSeconds: 2.0,
  beaconToastSeconds: 3.5,
  muteToastSeconds: 1.0,
  vignetteStart: 12,
  readyFrames: 3,
};

export const PALETTE = {
  gold: 0xf4c862,
  goldCss: '#f4c862',
  teal: 0x5fe3c8,
  tealCss: '#5fe3c8',
  amber: 0xffb454,
  red: 0xff5a4e,
  ink: 0x191423,
  inkCss: '#191423',
  skyTop: 0x3b2060,
  skyMid: 0x9a5a9c,
  skyPink: 0xf08bb5,
  skyPeach: 0xffc59a,
  skyHorizon: 0xffe0cf,
  cloud: 0xffd7e2,
  fog: 0xffb9c9,
};

export const DEFAULT_SEED = 7;
export const TITLE_BASE_LEAN = 3;
export const TITLE_ROCK = 7.5;

export const CONFIG = {
  world: WORLD,
  tilt: TILT,
  socket: SOCKET,
  wind: WIND,
  player: PLAYER,
  camera: CAMERA,
  sky: SKY,
  ui: UI,
  palette: PALETTE,
  defaultSeed: DEFAULT_SEED,
};

export default CONFIG;
