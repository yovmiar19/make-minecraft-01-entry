// Everything the player sees: the pastel sky dome, the cloud sea, the voxel island itself (meshed
// as exposed flat-shaded faces in one geometry, rebuilt whenever the voxels change), the glowing
// teal pivot crystal, the gold beacon beams and the blocks tumbling off a tilting shelf.

import { WORLD, SKY, CAMERA, TILT } from './config.js';
import { BLOCK, BLOCKS, hexToRgb, faceShade } from './blocks.js';
import { sparkle, mulberry32 } from './random.js';

const THREE = window.THREE;

const FACE_DIRS = [
  { n: [1, 0, 0], base: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
  { n: [-1, 0, 0], base: [0, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], base: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] },
  { n: [0, -1, 0], base: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], base: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], base: [0, 0, 0], u: [0, 1, 0], v: [1, 0, 0] },
];

function makeSkyTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0.0, '#5f4bb8');
  gradient.addColorStop(0.2, '#8a63cd');
  gradient.addColorStop(0.38, '#c98dcf');
  gradient.addColorStop(0.5, '#f2a6bd');
  gradient.addColorStop(0.6, '#ffc4ae');
  gradient.addColorStop(0.68, '#ffdcbc');
  gradient.addColorStop(0.76, '#ffe9d4');
  gradient.addColorStop(1.0, '#f6dcea');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

// The cloud sea: one big radial sheet with soft puffs baked in and an alpha fade at the rim, so it
// meets the pastel sky in a real horizon line. That line is what visibly rolls when the isle leans.
function makeCloudTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const rng = mulberry32(4177);
  // An opaque deck, not a haze: the sea is a solid sheet of cloud with light and shadow on it, so
  // its far edge is a crisp horizon against the sky.
  ctx.fillStyle = '#f6eefb';
  ctx.fillRect(0, 0, size, size);
  const puffs = [];
  for (let i = 0; i < 320; i++) {
    puffs.push({ x: rng() * size, y: rng() * size, r: 12 + rng() * 52 });
  }
  for (const puff of puffs) {
    const g = ctx.createRadialGradient(puff.x, puff.y + 8, 0, puff.x, puff.y + 8, puff.r);
    g.addColorStop(0, 'rgba(199,178,224,0.5)');
    g.addColorStop(0.65, 'rgba(219,200,236,0.24)');
    g.addColorStop(1, 'rgba(226,210,240,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(puff.x, puff.y + 8, puff.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const puff of puffs) {
    const g = ctx.createRadialGradient(puff.x, puff.y - 2, 0, puff.x, puff.y - 2, puff.r * 0.95);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.66, 'rgba(255,252,255,0.62)');
    g.addColorStop(1, 'rgba(253,248,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(puff.x, puff.y - 2, puff.r * 0.95, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fade the very outer ring to transparent so the sheet meets the sky in a soft horizon.
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.5);
  mask.addColorStop(0, 'rgba(0,0,0,1)');
  mask.addColorStop(0.9, 'rgba(0,0,0,1)');
  mask.addColorStop(0.97, 'rgba(0,0,0,0.7)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

export class IsleView {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.setClearColor(0xf0b6c6, 1);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xf4bfcb, SKY.fogNear, SKY.fogFar);

    this.pivot = new THREE.Group();
    this.pivot.position.y = TILT.pivotY;
    this.content = new THREE.Group();
    this.content.position.y = -TILT.pivotY;
    this.pivot.add(this.content);
    this.scene.add(this.pivot);

    this.cameraMode = 'first';
    this.firstCamera = new THREE.PerspectiveCamera(CAMERA.fov, window.innerWidth / window.innerHeight, CAMERA.near, CAMERA.far);
    this.content.add(this.firstCamera);
    this.orbitCamera = new THREE.PerspectiveCamera(CAMERA.orbitFov, window.innerWidth / window.innerHeight, CAMERA.near, CAMERA.far);
    this.scene.add(this.orbitCamera);
    this.orbitCamera.position.set(CAMERA.orbitRadius, CAMERA.orbitHeight, CAMERA.orbitRadius);
    this.orbitCamera.lookAt(0, 0, 0);

    this.buildSky();
    this.buildCloudSea();
    this.buildLights();

    this.islandMesh = null;
    this.crystalMesh = null;
    this.beaconObjects = [];
    this.debris = [];
    this.debrisPool = [];
    this.time = 0;
    this.highlight = this.createHighlight();
    this.crystalLight = new THREE.PointLight(0x4fe3cf, 2.4, 44, 2);
    this.crystalLight.position.set(0, -9, 0);
    this.content.add(this.crystalLight);
    this.playerAvatar = this.createAvatar();
    this.content.add(this.playerAvatar);
    this.avatarVisible = false;

    window.addEventListener('resize', () => this.resize());
  }

  buildSky() {
    const geometry = new THREE.SphereGeometry(520, 32, 20);
    const material = new THREE.MeshBasicMaterial({
      map: makeSkyTexture(),
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyDome = new THREE.Mesh(geometry, material);
    this.scene.add(this.skyDome);
  }

  buildCloudSea() {
    const texture = makeCloudTexture();
    this.cloudPlanes = [];
    const layers = [
      { radius: 430, y: SKY.cloudY, opacity: 1, tint: 0xffffff, spin: 0 },
      { radius: 470, y: SKY.cloudY - 15, opacity: 0.7, tint: 0xffe4f2, spin: 0.6 },
    ];
    for (const layer of layers) {
      const geometry = new THREE.CircleGeometry(layer.radius, 72);
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: layer.opacity,
        depthWrite: false,
        fog: false,
        color: layer.tint,
        side: THREE.DoubleSide,
      });
      const plane = new THREE.Mesh(geometry, material);
      plane.rotation.x = -Math.PI / 2;
      plane.rotation.z = layer.spin;
      plane.position.y = layer.y;
      this.scene.add(plane);
      this.cloudPlanes.push(plane);
    }

    // A handful of big soft cloud banks far out, for parallax under the horizon.
    const puffMaterial = new THREE.MeshLambertMaterial({ color: 0xfff6fb, transparent: true, opacity: 0.55 });
    const rng = mulberry32(991);
    this.cloudPuffs = new THREE.Group();
    for (let i = 0; i < 14; i++) {
      const cluster = new THREE.Group();
      const angle = rng() * Math.PI * 2;
      const radius = 90 + rng() * 150;
      cluster.position.set(Math.cos(angle) * radius, SKY.cloudY + rng() * 6, Math.sin(angle) * radius);
      for (let b = 0; b < 4; b++) {
        const w = 30 + rng() * 40;
        const h = 5 + rng() * 5;
        const d = 30 + rng() * 36;
        const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), puffMaterial);
        box.position.set((rng() - 0.5) * 44, (rng() - 0.5) * 5, (rng() - 0.5) * 44);
        box.rotation.y = rng() * Math.PI;
        cluster.add(box);
      }
      this.cloudPuffs.add(cluster);
    }
    this.scene.add(this.cloudPuffs);
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight(0xffe8dc, 0x5d4f96, 0.72);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff2e2, 0.72);
    sun.position.set(38, 66, 22);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xa89aff, 0.32);
    rim.position.set(-40, 14, -50);
    this.scene.add(rim);
    // A soft bounce from the cloud sea, so the underside of the isle is not a black slab.
    const under = new THREE.DirectionalLight(0xffd8e6, 0.42);
    under.position.set(6, -40, 12);
    this.scene.add(under);
  }

  createHighlight() {
    const geometry = new THREE.BoxGeometry(1.01, 1.01, 1.01);
    const edges = new THREE.EdgesGeometry(geometry);
    const material = new THREE.LineBasicMaterial({ color: 0xfff2cf, transparent: true, opacity: 0.9 });
    const lines = new THREE.LineSegments(edges, material);
    lines.visible = false;
    this.content.add(lines);
    return lines;
  }

  createAvatar() {
    const group = new THREE.Group();
    const bodyMaterial = new THREE.MeshLambertMaterial({ color: 0xff9b6e });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.9, 7), bodyMaterial);
    body.position.y = 0.62;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), new THREE.MeshLambertMaterial({ color: 0xfff0d6 }));
    head.position.y = 1.28;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.2), new THREE.MeshLambertMaterial({ color: 0x57e3cf }));
    pack.position.set(0, 0.78, -0.26);
    group.add(body, head, pack);
    group.visible = false;
    return group;
  }

  /* ------------------------------------------------------------------- island mesh */

  attach(world, seed) {
    this.world = world;
    this.seed = seed ?? world.seed;
    if (this.crystalLight) {
      this.crystalLight.position.set(0, (world.crystalY ?? -14) + 1.5, 0);
      this.crystalLight.distance = 52;
    }
    this.clearBeacons();
    for (const mesh of this.debris) {
      mesh.visible = false;
      this.debrisPool.push(mesh);
    }
    this.debris.length = 0;
    if (this.islandMesh) {
      this.content.remove(this.islandMesh);
      this.islandMesh.geometry.dispose();
    }
    if (this.crystalMesh) {
      this.content.remove(this.crystalMesh);
      this.crystalMesh.geometry.dispose();
    }
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.islandMaterial = material;
    this.islandMesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.content.add(this.islandMesh);
    const crystalMaterial = new THREE.MeshLambertMaterial({
      vertexColors: true,
      flatShading: true,
      emissive: new THREE.Color(0x1c7f76),
      emissiveIntensity: 1,
    });
    this.crystalMaterial = crystalMaterial;
    this.crystalMesh = new THREE.Mesh(new THREE.BufferGeometry(), crystalMaterial);
    this.content.add(this.crystalMesh);
    this.rebuildIsland();
  }

  rebuildIsland() {
    const world = this.world;
    if (!world) return;
    const positions = [];
    const normals = [];
    const colors = [];
    const crystalPositions = [];
    const crystalNormals = [];
    const crystalColors = [];

    const yMin = WORLD.yMin;
    const yMax = WORLD.yMax;
    for (let y = yMin; y < yMax; y++) {
      for (let z = -WORLD.halfExtent; z < WORLD.halfExtent; z++) {
        for (let x = -WORLD.halfExtent; x < WORLD.halfExtent; x++) {
          const id = world.get(x, y, z);
          if (id === BLOCK.AIR) continue;
          const isCrystal = id === BLOCK.CRYSTAL;
          const block = BLOCKS[id];
          const rgb = hexToRgb(block.color);
          const noiseSeed = world.seed & 0xffff;
          for (const face of FACE_DIRS) {
            const nx = x + face.n[0];
            const ny = y + face.n[1];
            const nz = z + face.n[2];
            if (world.get(nx, ny, nz) !== BLOCK.AIR) continue;
            const shade = faceShade(face.n[0], face.n[1], face.n[2]);
            const jitter = 0.9 + sparkle(x + face.n[0], y + face.n[1], z + face.n[2], noiseSeed) * 0.2;
            const r = Math.min(1, rgb.r * shade * jitter);
            const g = Math.min(1, rgb.g * shade * jitter);
            const b = Math.min(1, rgb.b * shade * jitter);
            const bx = x + face.base[0];
            const by = y + face.base[1];
            const bz = z + face.base[2];
            const ux = face.u[0], uy = face.u[1], uz = face.u[2];
            const vx = face.v[0], vy = face.v[1], vz = face.v[2];
            const corners = [
              [bx, by, bz],
              [bx + ux, by + uy, bz + uz],
              [bx + ux + vx, by + uy + vy, bz + uz + vz],
              [bx + vx, by + vy, bz + vz],
            ];
            const target = isCrystal ? crystalPositions : positions;
            const targetNormals = isCrystal ? crystalNormals : normals;
            const targetColors = isCrystal ? crystalColors : colors;
            for (const index of [0, 1, 2, 0, 2, 3]) {
              target.push(corners[index][0], corners[index][1], corners[index][2]);
              targetNormals.push(face.n[0], face.n[1], face.n[2]);
              const lift = isCrystal ? 1.25 : 1;
              targetColors.push(Math.min(1, r * lift), Math.min(1, g * lift), Math.min(1, b * lift));
            }
          }
        }
      }
    }

    const applyGeometry = (mesh, pos, nor, col) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geometry.computeBoundingSphere();
      mesh.geometry.dispose();
      mesh.geometry = geometry;
    };
    applyGeometry(this.islandMesh, positions, normals, colors);
    applyGeometry(this.crystalMesh, crystalPositions, crystalNormals, crystalColors);
    this.scene.fog.far = SKY.fogFar;
  }

  /* ------------------------------------------------------------------- beacons */

  clearBeacons() {
    for (const marker of this.beaconObjects) {
      this.content.remove(marker);
      marker.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
    }
    this.beaconObjects = [];
  }

  syncBeacons(beacons) {
    const sockets = beacons.sockets;
    while (this.beaconObjects.length < sockets.length) {
      const index = this.beaconObjects.length;
      const socket = sockets[index];
      this.beaconObjects.push(this.createBeaconMarker(socket));
    }
    for (let i = 0; i < this.beaconObjects.length; i++) {
      const marker = this.beaconObjects[i];
      const socket = sockets[i];
      if (!socket) continue;
      marker.position.set(socket.x + 0.5, socket.y + 1.0, socket.z + 0.5);
      marker.userData.socket = socket;
    }
  }

  createBeaconMarker(socket) {
    const group = new THREE.Group();
    group.position.set(socket.x + 0.5, socket.y + 1.0, socket.z + 0.5);

    const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xffc85e, transparent: true, opacity: 0.95 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.07, 5, 22), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);

    const discMaterial = new THREE.MeshBasicMaterial({
      color: 0xffd98a, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.82, 20), discMaterial);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.02;
    group.add(disc);

    for (let i = 0; i < 3; i++) {
      const stud = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.14, 0.14),
        new THREE.MeshBasicMaterial({ color: 0xfff0c4 }),
      );
      const a = (i / 3) * Math.PI * 2;
      stud.position.set(Math.cos(a) * 0.94, 0.12, Math.sin(a) * 0.94);
      group.add(stud);
    }

    const beamGroup = new THREE.Group();
    const outerMaterial = new THREE.MeshBasicMaterial({
      color: 0xffb144, transparent: true, opacity: 0.42, depthWrite: false,
      side: THREE.DoubleSide,
    });
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 1.05, 64, 12, 1, true), outerMaterial);
    outer.position.y = 32;
    const coreMaterial = new THREE.MeshBasicMaterial({
      color: 0xfff0bd, transparent: true, opacity: 0.75, depthWrite: false,
    });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.5, 64, 8, 1, true), coreMaterial);
    core.position.y = 32;
    beamGroup.add(outer, core);
    beamGroup.visible = false;
    group.add(beamGroup);

    const light = new THREE.PointLight(0xffc85e, 0, 17, 2);
    light.position.y = 1.4;
    group.add(light);

    group.userData = { socket, ring, disc, beamGroup, light, ringMaterial, discMaterial };
    this.content.add(group);
    return group;
  }

  updateBeacons(dt, time) {
    for (const marker of this.beaconObjects) {
      const data = marker.userData;
      const socket = data.socket;
      if (!socket) continue;
      const lit = socket.lit;
      data.beamGroup.visible = lit;
      data.light.intensity = lit ? 0.85 + Math.sin(time * 4.2) * 0.12 : 0.16 + Math.sin(time * 3.1) * 0.06;
      data.ring.rotation.z += dt * (lit ? 1.4 : 0.5);
      const pulse = lit ? 1 : 0.92 + Math.sin(time * 2.4) * 0.06;
      data.ring.scale.setScalar(pulse);
      data.discMaterial.opacity = lit ? 0.4 : 0.16 + Math.sin(time * 2.4) * 0.05;
      const height = 1 + (socket.glow || 0) * 0.5;
      data.beamGroup.scale.y = height;
      if (lit && data.beamGroup.children[0]) {
        data.beamGroup.children[0].material.opacity = 0.36 + Math.sin(time * 2.1) * 0.06;
      }
    }
  }

  /* ------------------------------------------------------------------- tilt & camera */

  setTilt(degrees, dirX, dirZ) {
    const rad = (degrees * Math.PI) / 180;
    const axis = new THREE.Vector3(dirZ, 0, -dirX);
    if (axis.lengthSq() < 1e-6) axis.set(0, 0, -1);
    axis.normalize();
    this.pivot.quaternion.setFromAxisAngle(axis, rad);
  }

  setCameraMode(mode) {
    this.cameraMode = mode;
    this.avatarVisible = mode === 'overview';
    this.playerAvatar.visible = this.avatarVisible;
    this.firstCamera.visible = mode === 'first';
  }

  updateFirstCamera(player) {
    const eye = player.eye;
    this.firstCamera.position.set(eye.x, eye.y, eye.z);
    this.firstCamera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  }

  orbitTo(angle, radius = CAMERA.orbitRadius, height = CAMERA.orbitHeight, lookAtX = 0) {
    this.orbitAngle = angle;
    this.orbitCamera.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    this.orbitCamera.lookAt(lookAtX, -1, 0);
  }

  updateAvatar(player) {
    this.playerAvatar.position.set(player.position.x, player.position.y, player.position.z);
    this.playerAvatar.rotation.y = player.yaw;
  }

  /* ------------------------------------------------------------------- debris */

  spawnDebris(x, y, z, blockId, dirX, dirZ, weight = 1) {
    let mesh = this.debrisPool.pop();
    if (!mesh) {
      const geometry = new THREE.BoxGeometry(0.9, 0.9, 0.9);
      mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: 0xffffff }));
      this.content.add(mesh);
    }
    const block = BLOCKS[blockId];
    mesh.material.color.set(block ? block.color : '#ffffff');
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    mesh.visible = true;
    mesh.userData.velocity = {
      x: dirX * (2.2 + weight * 0.4) + (Math.random() - 0.5) * 1.4,
      y: 0.6 + Math.random() * 1.2,
      z: dirZ * (2.2 + weight * 0.4) + (Math.random() - 0.5) * 1.4,
    };
    mesh.userData.life = 0;
    mesh.userData.spin = (Math.random() - 0.5) * 6;
    this.debris.push(mesh);
  }

  updateDebris(dt) {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const mesh = this.debris[i];
      const v = mesh.userData.velocity;
      v.y -= 20 * dt;
      mesh.position.x += v.x * dt;
      mesh.position.y += v.y * dt;
      mesh.position.z += v.z * dt;
      mesh.rotation.x += mesh.userData.spin * dt;
      mesh.rotation.z += mesh.userData.spin * 0.6 * dt;
      mesh.userData.life += dt;
      if (mesh.position.y < SKY.cloudY - 6 || mesh.userData.life > 6) {
        mesh.visible = false;
        this.debris.splice(i, 1);
        this.debrisPool.push(mesh);
      }
    }
  }

  /* ------------------------------------------------------------------- frame */

  setHighlight(target) {
    if (!target) {
      this.highlight.visible = false;
      return;
    }
    this.highlight.visible = true;
    this.highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
  }

  update(dt, time, state) {
    this.time = time;
    this.updateBeacons(dt, time);
    this.updateDebris(dt);
    if (state && state.player) this.updateAvatar(state.player);
    if (this.cloudPlanes) {
      for (let i = 0; i < this.cloudPlanes.length; i++) {
        const plane = this.cloudPlanes[i];
        plane.position.x = Math.sin(time * 0.02 + i) * 12;
        plane.position.z = Math.cos(time * 0.017 + i * 2) * 12;
      }
    }
    if (this.cloudPuffs) this.cloudPuffs.rotation.y = time * 0.006;
    if (this.crystalLight) {
      this.crystalLight.intensity = 2.1 + Math.sin(time * 2.3) * 0.35;
    }
  }

  render() {
    const camera = this.cameraMode === 'first' ? this.firstCamera : this.orbitCamera;
    this.renderer.render(this.scene, camera);
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    for (const camera of [this.firstCamera, this.orbitCamera]) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
  }
}
