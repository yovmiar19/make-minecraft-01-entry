// Everything the walker sees. The island is meshed as exposed flat-shaded faces in one geometry,
// rebuilt whenever a voxel changes, and held inside a pivot group so the whole horizon rolls as it
// leans. Flat shading plus a per-vertex sparkle keeps every face from reading as a slab.

import { WORLD, SKY, CAMERA, TILT, PALETTE, SOCKET } from './config.js';
import { AIR, CRYSTAL, BLOCKS } from './blocks.js';
import { makeRng, sparkle, clamp } from './random.js';

const THREE = window.THREE;

// Each face: outward normal n, and two in-plane axes u and v with u x v = n, so the quad
// [base, base+u, base+u+v, base+v] winds outward.
const FACES = [
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], shade: 0.88 },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], shade: 0.72 },
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0], shade: 1.08 },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], shade: 0.5 },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], shade: 0.96 },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], shade: 0.78 },
];

const css = (hex) => `#${hex.toString(16).padStart(6, '0')}`;

function rgbOf(hex) {
  return {
    r: ((hex >> 16) & 255) / 255,
    g: ((hex >> 8) & 255) / 255,
    b: (hex & 255) / 255,
  };
}

function skyTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, css(PALETTE.skyTop));
  gradient.addColorStop(0.36, css(PALETTE.skyMid));
  gradient.addColorStop(0.56, css(PALETTE.skyPink));
  gradient.addColorStop(0.68, css(PALETTE.skyPeach));
  gradient.addColorStop(0.78, css(PALETTE.skyHorizon));
  gradient.addColorStop(1, css(PALETTE.skyPink));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

function cloudTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(4177);

  ctx.fillStyle = '#f7eefb';
  ctx.fillRect(0, 0, size, size);

  const puffs = [];
  for (let i = 0; i < 340; i++) {
    puffs.push({ x: rng() * size, y: rng() * size, r: 12 + rng() * 54 });
  }
  for (const puff of puffs) {
    const shadow = ctx.createRadialGradient(puff.x, puff.y + 8, 0, puff.x, puff.y + 8, puff.r);
    shadow.addColorStop(0, 'rgba(198,176,222,0.5)');
    shadow.addColorStop(0.65, 'rgba(219,200,236,0.22)');
    shadow.addColorStop(1, 'rgba(226,210,240,0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(puff.x, puff.y + 8, puff.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const puff of puffs) {
    const light = ctx.createRadialGradient(puff.x, puff.y - 2, 0, puff.x, puff.y - 2, puff.r * 0.95);
    light.addColorStop(0, 'rgba(255,255,255,0.95)');
    light.addColorStop(0.66, 'rgba(255,252,255,0.62)');
    light.addColorStop(1, 'rgba(253,248,255,0)');
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(puff.x, puff.y - 2, puff.r * 0.95, 0, Math.PI * 2);
    ctx.fill();
  }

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
    this.renderer.setClearColor(PALETTE.skyHorizon, 1);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(PALETTE.fog, SKY.fogNear, SKY.fogFar);

    this.pivot = new THREE.Group();
    this.pivot.position.y = TILT.pivotHeight;
    this.content = new THREE.Group();
    this.content.position.y = -TILT.pivotHeight;
    this.pivot.add(this.content);
    this.scene.add(this.pivot);

    this.cameraMode = 'first';
    this.firstCamera = new THREE.PerspectiveCamera(
      CAMERA.fov,
      window.innerWidth / window.innerHeight,
      CAMERA.near,
      CAMERA.far,
    );
    this.content.add(this.firstCamera);
    this.orbitCamera = new THREE.PerspectiveCamera(
      CAMERA.overviewFov,
      window.innerWidth / window.innerHeight,
      CAMERA.near,
      CAMERA.far,
    );
    this.scene.add(this.orbitCamera);
    this.orbitCamera.position.set(CAMERA.overviewDistance, CAMERA.overviewHeight, CAMERA.overviewDistance);
    this.orbitCamera.lookAt(0, 0, 0);

    this.world = null;
    this.islandMesh = null;
    this.crystalMesh = null;
    this.beaconObjects = [];
    this.debris = [];
    this.debrisPool = [];
    this.time = 0;

    this.buildSky();
    this.buildCloudSea();
    this.buildLights();

    this.highlight = this.createHighlight();
    this.crystalLight = new THREE.PointLight(PALETTE.teal, 2.2, 54, 2);
    this.crystalLight.position.set(0, -10, 0);
    this.content.add(this.crystalLight);
    this.playerAvatar = this.createAvatar();
    this.content.add(this.playerAvatar);

    window.addEventListener('resize', () => this.resize());
  }

  buildSky() {
    const geometry = new THREE.SphereGeometry(SKY.radius, 32, 20);
    const material = new THREE.MeshBasicMaterial({
      map: skyTexture(),
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyDome = new THREE.Mesh(geometry, material);
    this.scene.add(this.skyDome);
  }

  buildCloudSea() {
    const texture = cloudTexture();
    this.cloudPlanes = [];
    const layers = [
      { radius: SKY.cloudRadius, y: SKY.cloudY, opacity: 1, tint: 0xffffff, spin: 0 },
      { radius: SKY.cloudRadius + 40, y: SKY.cloudY - 15, opacity: 0.7, tint: 0xffe4f2, spin: 0.6 },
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

    const puffMaterial = new THREE.MeshLambertMaterial({
      color: 0xfff6fb,
      transparent: true,
      opacity: 0.55,
    });
    const rng = makeRng(991);
    this.cloudPuffs = new THREE.Group();
    for (let i = 0; i < SKY.cloudBankCount; i++) {
      const cluster = new THREE.Group();
      const angle = rng() * Math.PI * 2;
      const radius = 100 + rng() * 160;
      cluster.position.set(
        Math.cos(angle) * radius,
        SKY.cloudY + rng() * 6,
        Math.sin(angle) * radius,
      );
      for (let b = 0; b < 4; b++) {
        const width = 30 + rng() * 40;
        const height = 5 + rng() * 5;
        const depth = 30 + rng() * 36;
        const box = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), puffMaterial);
        box.position.set((rng() - 0.5) * 44, (rng() - 0.5) * 5, (rng() - 0.5) * 44);
        box.rotation.y = rng() * Math.PI;
        cluster.add(box);
      }
      this.cloudPuffs.add(cluster);
    }
    this.scene.add(this.cloudPuffs);
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xffe8dc, 0x5d4f96, 0.72));
    const sun = new THREE.DirectionalLight(0xfff2e2, 0.72);
    sun.position.set(38, 66, 22);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xa89aff, 0.32);
    rim.position.set(-40, 14, -50);
    this.scene.add(rim);
    const bounce = new THREE.DirectionalLight(0xffd8e6, 0.42);
    bounce.position.set(6, -40, 12);
    this.scene.add(bounce);
  }

  createHighlight() {
    const geometry = new THREE.BoxGeometry(1.01, 1.01, 1.01);
    const edges = new THREE.EdgesGeometry(geometry);
    const material = new THREE.LineBasicMaterial({
      color: 0xfff2cf,
      transparent: true,
      opacity: 0.9,
    });
    const lines = new THREE.LineSegments(edges, material);
    lines.visible = false;
    this.content.add(lines);
    return lines;
  }

  createAvatar() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.3, 0.9, 7),
      new THREE.MeshLambertMaterial({ color: 0xff9b6e }),
    );
    body.position.y = 0.62;
    const head = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.26, 0),
      new THREE.MeshLambertMaterial({ color: 0xfff0d6 }),
    );
    head.position.y = 1.28;
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.4, 0.2),
      new THREE.MeshLambertMaterial({ color: PALETTE.teal }),
    );
    pack.position.set(0, 0.78, -0.26);
    group.add(body, head, pack);
    group.visible = false;
    return group;
  }

  /* ----------------------------------------------------------------- island mesh */

  attach(world, seed = world.seed) {
    this.world = world;
    this.seed = seed;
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

    this.islandMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    );
    this.content.add(this.islandMesh);
    this.crystalMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshLambertMaterial({
        vertexColors: true,
        flatShading: true,
        emissive: new THREE.Color(0x1c7f76),
        emissiveIntensity: 1,
      }),
    );
    this.content.add(this.crystalMesh);

    const crystalBottom = world.crystalCells.length
      ? Math.min(...world.crystalCells.map((cell) => cell.y))
      : world.pivotBottom - 8;
    this.crystalLight.position.set(0, crystalBottom + 2, 0);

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
    const seed = world.seed & 0xffff;

    for (let y = WORLD.minY; y <= WORLD.maxY; y++) {
      for (let z = WORLD.minZ; z <= WORLD.maxZ; z++) {
        for (let x = WORLD.minX; x <= WORLD.maxX; x++) {
          const id = world.get(x, y, z);
          if (id === AIR) continue;
          const block = BLOCKS[id];
          const crystal = id === CRYSTAL;
          const baseColor = rgbOf(block.face);
          const sideColor = rgbOf(block.edge);
          const topColor = rgbOf(block.top ?? block.face);

          for (const face of FACES) {
            const [nx, ny, nz] = face.n;
            if (world.get(x + nx, y + ny, z + nz) !== AIR) continue;

            const source = ny > 0 ? topColor : ny < 0 ? sideColor : baseColor;
            const jitter = 0.9 + sparkle(x + nx, y + ny, z + nz, seed) * 0.2;
            const lift = crystal ? 1.25 : 1;
            const r = clamp(source.r * face.shade * jitter * lift, 0, 1);
            const g = clamp(source.g * face.shade * jitter * lift, 0, 1);
            const b = clamp(source.b * face.shade * jitter * lift, 0, 1);

            const [ux, uy, uz] = face.u;
            const [vx, vy, vz] = face.v;
            const bx = x + nx * 0.5 - ux * 0.5 - vx * 0.5;
            const by = y + ny * 0.5 - uy * 0.5 - vy * 0.5;
            const bz = z + nz * 0.5 - uz * 0.5 - vz * 0.5;
            const corners = [
              [bx, by, bz],
              [bx + ux, by + uy, bz + uz],
              [bx + ux + vx, by + uy + vy, bz + uz + vz],
              [bx + vx, by + vy, bz + vz],
            ];
            const pos = crystal ? crystalPositions : positions;
            const nor = crystal ? crystalNormals : normals;
            const col = crystal ? crystalColors : colors;
            for (const index of [0, 1, 2, 0, 2, 3]) {
              pos.push(corners[index][0], corners[index][1], corners[index][2]);
              nor.push(nx, ny, nz);
              col.push(r, g, b);
            }
          }
        }
      }
    }

    const apply = (mesh, pos, nor, col) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geometry.computeBoundingSphere();
      mesh.geometry.dispose();
      mesh.geometry = geometry;
    };
    apply(this.islandMesh, positions, normals, colors);
    apply(this.crystalMesh, crystalPositions, crystalNormals, crystalColors);
  }

  /* ----------------------------------------------------------------- beacons */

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
      this.beaconObjects.push(this.createBeaconMarker(sockets[this.beaconObjects.length]));
    }
    for (let i = 0; i < this.beaconObjects.length; i++) {
      const marker = this.beaconObjects[i];
      const socket = sockets[i];
      if (!socket) continue;
      marker.position.set(socket.x, socket.y + 1, socket.z);
      marker.userData.socket = socket;
    }
  }

  createBeaconMarker(socket) {
    const group = new THREE.Group();
    group.position.set(socket.x, socket.y + 1, socket.z);

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: PALETTE.gold,
      transparent: true,
      opacity: 0.95,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.07, 5, 22), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);

    const discMaterial = new THREE.MeshBasicMaterial({
      color: 0xffd98a,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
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
      const angle = (i / 3) * Math.PI * 2;
      stud.position.set(Math.cos(angle) * 0.94, 0.12, Math.sin(angle) * 0.94);
      group.add(stud);
    }

    const beamGroup = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 1.05, SOCKET.beamHeight, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffb144,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    outer.position.y = SOCKET.beamHeight / 2;
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.5, SOCKET.beamHeight, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfff0bd,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    core.position.y = SOCKET.beamHeight / 2;
    beamGroup.add(outer, core);
    beamGroup.visible = false;
    group.add(beamGroup);

    const light = new THREE.PointLight(PALETTE.gold, 0, 17, 2);
    light.position.y = 1.4;
    group.add(light);

    group.userData = { socket, ring, disc, beamGroup, light, ringMaterial, discMaterial, outer };
    this.content.add(group);
    return group;
  }

  updateBeacons(dt, time) {
    for (const marker of this.beaconObjects) {
      const data = marker.userData;
      const socket = data.socket;
      if (!socket) continue;
      const lit = socket.lit;
      const glow = socket.glow ?? 0;
      data.beamGroup.visible = lit;
      data.beamGroup.scale.y = 0.55 + glow * 0.45;
      data.light.intensity = lit
        ? 0.85 + Math.sin(time * 4.2) * 0.12
        : 0.16 + Math.sin(time * 3.1) * 0.06;
      data.ring.rotation.z += dt * (lit ? 1.4 : 0.5);
      const pulse = lit ? 1 : 0.92 + Math.sin(time * 2.4) * 0.06;
      data.ring.scale.setScalar(pulse);
      data.discMaterial.opacity = lit ? 0.4 : 0.16 + Math.sin(time * 2.4) * 0.05;
      if (data.outer) {
        data.outer.material.opacity = 0.36 + Math.sin(time * 2.1) * 0.06;
      }
    }
  }

  /* ----------------------------------------------------------------- tilt, cameras */

  setTilt(degrees, dirX, dirZ) {
    const radians = (degrees * Math.PI) / 180;
    const axis = new THREE.Vector3(dirZ, 0, -dirX);
    if (axis.lengthSq() < 1e-6) axis.set(0, 0, -1);
    axis.normalize();
    this.pivot.quaternion.setFromAxisAngle(axis, radians);
  }

  setCameraMode(mode) {
    this.cameraMode = mode;
    this.playerAvatar.visible = mode === 'overview';
    this.firstCamera.visible = mode === 'first';
  }

  updateFirstCamera(player) {
    const eye = player.eye();
    this.firstCamera.position.set(eye.x, eye.y, eye.z);
    this.firstCamera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  }

  orbitTo(angle, radius = CAMERA.overviewDistance, height = CAMERA.overviewHeight, lookAtX = 0) {
    this.orbitAngle = angle;
    this.orbitCamera.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    this.orbitCamera.lookAt(lookAtX, -1, 0);
  }

  updateAvatar(player) {
    this.playerAvatar.position.set(player.pos.x, player.pos.y, player.pos.z);
    this.playerAvatar.rotation.y = player.yaw;
  }

  /* ----------------------------------------------------------------- debris */

  spawnDebris(x, y, z, blockId, dirX, dirZ, weight = 1) {
    let mesh = this.debrisPool.pop();
    if (!mesh) {
      mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.9, 0.9),
        new THREE.MeshLambertMaterial({ color: 0xffffff }),
      );
      this.content.add(mesh);
    }
    const block = BLOCKS[blockId];
    mesh.material.color.set(block ? block.face : 0xffffff);
    mesh.position.set(x, y, z);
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
      const velocity = mesh.userData.velocity;
      velocity.y -= 20 * dt;
      mesh.position.x += velocity.x * dt;
      mesh.position.y += velocity.y * dt;
      mesh.position.z += velocity.z * dt;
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

  /* ----------------------------------------------------------------- frame */

  setHighlight(target) {
    if (!target) {
      this.highlight.visible = false;
      return;
    }
    this.highlight.visible = true;
    this.highlight.position.set(target.x, target.y, target.z);
  }

  update(dt, time, state = {}) {
    this.time = time;
    this.updateBeacons(dt, time);
    this.updateDebris(dt);
    if (state.player) this.updateAvatar(state.player);
    if (this.cloudPlanes) {
      for (let i = 0; i < this.cloudPlanes.length; i++) {
        const plane = this.cloudPlanes[i];
        plane.position.x = Math.sin(time * 0.02 + i) * 12;
        plane.position.z = Math.cos(time * 0.017 + i * 2) * 12;
      }
    }
    if (this.cloudPuffs) this.cloudPuffs.rotation.y = time * 0.006;
    if (this.crystalLight) this.crystalLight.intensity = 2.1 + Math.sin(time * 2.3) * 0.35;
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

export default IsleView;
