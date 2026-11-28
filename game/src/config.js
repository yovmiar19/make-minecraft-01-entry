// Tuning for FULCRUM ISLE: every number that shapes how the island tips, how the player moves,
// how a run is scored and how the sky is lit lives here, so the balance can be adjusted in one place.

export const WORLD = {
  width: 48,        // voxels along x, coordinates -24 .. 23
  depth: 48,        // voxels along z
  yMin: -18,        // lowest voxel layer (the crystal spike reaches down here)
  yMax: 34,         // highest voxel layer (towers stack up into the sky)
  halfExtent: 24,
  radius: 19.2,     // nominal island radius in blocks
  surfaceY: 0,      // the flat shelf the player walks on
};

// The twist. Torque is measured in "weight blocks" (weight x distance from the pivot). A tilt is
// the arctangent of applied torque over stiffness, so the island leans quickly at first and then
// fights back, the way a real floating rock would.
export const TILT = {
  stiffness: 520,       // torque that produces a 45 degree lean
  bands: { slide: 15, skid: 15, hardSlide: 25, capsize: 35 },
  maxAngle: 74,         // beyond this the run is already over
  spring: 13,           // how fast the island settles toward its target lean (a block lands, it leans)
  damping: 6.4,         // rocking damping, tuned just short of critical so the isle still rocks
  wobble: 0.55,         // idle breathing wobble, degrees
  pivotY: -1.6,         // the island rotates about this height, not its very bottom
};

export const BALANCE = {
  // A beacon socket pulls the island toward itself as the tower rises: the designed hazard. The
  // pull grows with the square of the tower height, because a tall stack is a lever as well as a
  // weight, so early towers only brush the first band while late ones can turn the isle over.
  socketPullBase: 40,
  socketPullPerBlock: 1,
  socketPullPerBlockSquared: 3.8,
  playerWeight: 6,        // walking to the rim alone is worth a couple of degrees
  slideInterval: 0.5,      // seconds between loose-block slides above 15 degrees
  slideChance: 0.55,
  capsizeHold: 0.22,       // seconds above 35 degrees before it goes over
  fallLimit: -46,          // local y below which the player is lost in the cloud sea
};

export const PLAYER = {
  eyeHeight: 1.62,
  halfWidth: 0.32,
  height: 1.76,
  walkSpeed: 5.1,
  jumpSpeed: 8.2,
  gravity: 26,
  reach: 6.2,
  spawn: { x: 0, z: 9 },
  startInventory: { turf: 12 },
  skidSoft: 4.6,           // downhill drift just past the first band
  skidHard: 15.5,          // downhill drift past 25 degrees
};

export const BEACON = {
  targetBeacons: 8,        // "Steady Hand" at eight
  firstHeight: 4,
  heightStep: 1.5,
  firstRadius: 4.6,
  radiusStep: 1.6,
  maxRadius: 16.8,       // the coastline is ~17 blocks out; endless sockets walk the outer ring
  beamHeight: 64,
  calmAngle: 10,           // degrees of tilt under which time counts toward the calm bonus
  calmRate: 4,             // score per calm second
  calmCap: 220,
  windFromBeacon: 3,       // 1-based beacon index where gusts start
  gustWarn: 2.1,
  gustLength: 3.4,
  gustTorque: 132,
};

export const CAMERA = {
  fov: 74,
  near: 0.08,
  far: 900,
  orbitRadius: 46,
  orbitHeight: 19,
  orbitFov: 50,
};

export const SKY = {
  top: '#8f6bd6',
  mid: '#f0a7b8',
  horizon: '#ffd6b4',
  fog: '#f2b6c4',
  fogNear: 150,
  fogFar: 520,
  cloudY: -46,
};

export const COLORS = {
  gold: '#ffc85e',
  teal: '#57e3cf',
  warn: '#ffb648',
  danger: '#ff5d55',
  ink: '#211a3a',
};

// Settings that only staged screenshot scenes change.
export const SHOT = {
  readyFrames: 3,
};
