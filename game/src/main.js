// The run: title, play, capsize and the end screen. A fresh island is built per seed, the walker
// and the beacon loop are wired to the same balance, and the view is told how to lean each frame.

import { PLAYER, CAMERA, UI, TITLE_BASE_LEAN, TITLE_ROCK, DEFAULT_SEED } from './config.js';
import { World } from './world.js';
import { Balance } from './balance.js';
import { BeaconSystem } from './beacons.js';
import { Player } from './player.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { IsleView } from './render.js';
import { setupShot, shotName } from './shots.js';
import { weightOf, isBreakable } from './blocks.js';

window.__errors = [];
window.addEventListener('error', (event) => {
  window.__errors.push(String(event.message || event.error));
});
window.addEventListener('unhandledrejection', (event) => {
  window.__errors.push(String(event.reason));
});

class FulcrumGame {
  constructor() {
    this.canvas = document.getElementById('scene');
    this.view = new IsleView(this.canvas);
    this.hud = new Hud();
    this.audio = new AudioEngine();
    this.hud.buildHotbar();

    this.time = 0;
    this.state = 'title';
    this.overview = false;
    this.orbitAngle = 0.9;
    this.orbitRadius = CAMERA.overviewDistance;
    this.orbitHeight = CAMERA.overviewHeight;
    this.mineCooldown = 0;
    this.buildCooldown = 0;
    this.capsizeTimer = 0;
    this.capsizeReason = 'The island turned turtle';
    this.fallTilt = 0;
    this.fell = false;
    this.paused = false;
    this.aimTarget = null;
    this.titleTimeOffset = 0;
    this.seed = DEFAULT_SEED;
    this.run = 0;
    this.shot = shotName();
    this.readyFrames = 0;
    this.frameTimes = [];
    this.fps = 60;

    this.input = new Input(this.canvas, {
      onLook: (dx, dy) => this.look(dx, dy),
      onMine: () => this.mine(),
      onBuild: () => this.build(),
      onSlot: (index) => this.selectSlot(index),
      onCycleSlot: (delta) => this.cycleSlot(delta),
      onToggleOverview: () => this.toggleOverview(),
      onExitOverview: () => this.toggleOverview(false),
      onOverviewLook: (dx) => this.overviewLook(dx),
      onOverviewZoom: (direction) => this.overviewZoom(direction),
      onRestart: () => this.restart(),
      onMute: () => this.toggleMute(),
      onGesture: () => this.audio.unlock(),
      onLockChange: (locked) => this.onLockChange(locked),
    });

    this.hud.bind({
      onPlay: () => this.play(),
      onRestart: () => this.restart(),
    });

    const params = new URLSearchParams(window.location.search);
    const seedParam = Number(params.get('seed'));
    const seed = Number.isFinite(seedParam) && seedParam > 0 ? seedParam : DEFAULT_SEED;
    this.newRun(seed);

    if (this.shot) setupShot(this, this.shot);
    else this.showTitle();

    this.debugHandle();
    this.lastTime = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  /* -------------------------------------------------------------------- run setup */

  newRun(seed) {
    this.seed = Math.floor(seed) >>> 0;
    this.run += 1;
    this.world = new World(this.seed);
    this.balance = new Balance(this.world);
    this.beacons = new BeaconSystem(this.world, this.balance);
    this.player = new Player(this.world, this.world.findSpawn());

    this.view.attach(this.world, this.seed);
    this.view.syncBeacons(this.beacons);
    this.view.setCameraMode(this.overview ? 'overview' : 'first');

    this.balance.onSlide = (block, dirX, dirZ) => {
      this.view.spawnDebris(block.x, block.y, block.z, block.block, dirX, dirZ, weightOf(block.block));
    };
    this.beacons.onLit = (socket, info) => this.onBeaconLit(socket, info);
    this.beacons.onGust = (phase) => {
      if (phase === 'warn') this.audio.gustWarning();
    };

    this.orbitAngle = 0.9;
    this.orbitRadius = CAMERA.overviewDistance;
    this.orbitHeight = CAMERA.overviewHeight;
    this.capsizeTimer = 0;
    this.mineCooldown = 0;
    this.buildCooldown = 0;
    this.aimTarget = null;
    this.hud.toast('', '');
    this.hud.el.toast.classList.remove('on');
  }

  restart() {
    if (this.state === 'play' && this.player && !this.player.fallen) this.input.releaseLock();
    const seed = this.shot ? this.seed : Math.floor(Math.random() * 1e9) + 1;
    this.state = 'play';
    this.overview = false;
    this.input.overview = false;
    this.newRun(seed);
    this.hud.setScreen('play');
    this.input.setEnabled(true);
    this.view.setCameraMode('first');
    this.hud.toast('New isle', 'dig, weigh, balance');
    this.audio.unlock();
    this.input.requestLock();
  }

  play() {
    this.audio.unlock();
    this.audio.uiClick();
    this.restart();
  }

  showTitle() {
    this.state = 'title';
    this.input.setEnabled(false);
    this.input.releaseLock();
    this.view.setCameraMode('overview');
    this.hud.setScreen('title');
  }

  onLockChange(locked) {
    if (this.state === 'play' && !locked && !this.overview) {
      this.hud.el.hint.textContent = 'Click to look around · LMB mine · RMB build';
    } else {
      this.hud.el.hint.textContent = 'WASD move · Space jump · LMB mine · RMB build · C overview · R restart';
    }
  }

  /* -------------------------------------------------------------------- actions */

  look(dx, dy) {
    if (this.state !== 'play' || this.overview) return;
    this.player.look(dx, dy);
  }

  mine() {
    if (this.state !== 'play' || this.overview) return;
    if (this.mineCooldown > 0) return;
    this.mineCooldown = PLAYER.mineCooldown;
    const result = this.player.mine(this.world);
    if (!result || result.status === 'miss') return;
    if (result.status === 'blocked') {
      this.hud.toast('Pivot crystal', 'the fulcrum cannot be broken', 1.4);
      return;
    }
    this.audio.thunk(result.weight);
  }

  build() {
    if (this.state !== 'play' || this.overview) return;
    if (this.buildCooldown > 0) return;
    this.buildCooldown = PLAYER.buildCooldown;
    const result = this.player.build(this.world);
    if (!result || result.status === 'miss') return;
    if (result.status === 'empty') {
      this.hud.toast('No blocks', 'mine some first', 1.2);
      return;
    }
    if (result.status === 'placed') this.audio.place();
  }

  selectSlot(index) {
    if (this.state !== 'play') return;
    this.player.selected = Math.max(0, Math.min(4, index));
    this.audio.uiClick();
  }

  cycleSlot(delta) {
    if (this.state !== 'play') return;
    this.player.selected = (this.player.selected + delta + 5) % 5;
  }

  toggleOverview(force) {
    if (this.state !== 'play') return;
    const next = force === undefined ? !this.overview : force;
    if (next === this.overview) return;
    this.overview = next;
    this.input.overview = next;
    if (next) {
      this.orbitAngle = Math.atan2(this.player.pos.z, this.player.pos.x) + 1.2;
      this.input.releaseLock();
      this.view.setCameraMode('overview');
    } else {
      this.view.setCameraMode('first');
      this.input.requestLock();
    }
  }

  overviewLook(dx) {
    this.orbitAngle += dx * CAMERA.orbitDrag;
  }

  overviewZoom(direction) {
    this.orbitRadius = Math.max(
      CAMERA.overviewMin,
      Math.min(CAMERA.overviewMax, this.orbitRadius + direction * 4),
    );
  }

  toggleMute() {
    this.audio.setMuted(!this.audio.muted);
    this.hud.toast(this.audio.muted ? 'Muted' : 'Sound on', '', 1);
  }

  onBeaconLit(socket, info) {
    this.audio.chime();
    const steady = this.beacons.steadyHand && this.beacons.steadyAt === this.beacons.litCount;
    const title = steady ? 'STEADY HAND' : `Beacon ${socket.index + 1} lit`;
    this.hud.toast(
      `${title} +${info.gained}`,
      `height ${info.base} · calm bonus ${info.bonus}`,
      UI.beaconToastSeconds,
    );
    this.view.syncBeacons(this.beacons);
  }

  /* -------------------------------------------------------------------- end of run */

  triggerCapsize(reason, fell) {
    if (this.state !== 'play') return;
    this.state = 'capsizing';
    this.capsizeReason = reason;
    this.fell = !!fell;
    this.fallTilt = this.balance.tilt;
    this.capsizeTimer = 0;
    this.overview = true;
    this.input.overview = true;
    this.input.releaseLock();
    this.input.setEnabled(false);
    this.view.setCameraMode('overview');
    this.orbitAngle = Math.atan2(this.player.pos.z, this.player.pos.x) + 0.7;
    if (!fell) this.audio.capsizeSting();
  }

  finishCapsize() {
    this.state = 'capsized';
    const calm = this.beacons.totalTime > 0 ? this.beacons.totalCalm / this.beacons.totalTime : 0;
    this.hud.showCapsized({
      score: this.beacons.score,
      beacons: this.beacons.litCount,
      calm,
      reason: this.capsizeReason,
    });
    this.input.setEnabled(true);
  }

  /* -------------------------------------------------------------------- frame */

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.time += dt;

    this.frameTimes.push(dt);
    if (this.frameTimes.length > 30) this.frameTimes.shift();
    const average = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.fps = average > 0 ? Math.round(1 / average) : 60;

    if (this.state === 'title') this.updateTitle(dt);
    else if (this.state === 'play') this.updatePlay(dt);
    else if (this.state === 'capsizing') this.updateCapsizing(dt);
    else if (this.state === 'capsized') this.updateCapsized(dt);

    this.view.update(dt, this.time, { player: this.player });
    this.view.render();

    this.readyFrames += 1;
    if (this.readyFrames === UI.readyFrames) window.__shotReady = true;
    requestAnimationFrame(this.loop);
  }

  updateTitle(dt) {
    const t = this.time + this.titleTimeOffset;
    const wobble = TITLE_BASE_LEAN + Math.sin(t * 0.55) * TITLE_ROCK;
    this.view.setTilt(wobble, 1, Math.sin(t * 0.23) * 0.5);
    this.view.orbitTo(0.9 + t * 0.06, 44, 14 + Math.sin(t * 0.4) * 2, -10);
  }

  updatePlay(dt) {
    if (this.paused) return;
    this.mineCooldown = Math.max(0, this.mineCooldown - dt);
    this.buildCooldown = Math.max(0, this.buildCooldown - dt);
    const dirX = Math.cos(this.balance.leanAngle);
    const dirZ = Math.sin(this.balance.leanAngle);

    if (!this.overview) {
      const move = {
        forward: this.input.forward > 0,
        back: this.input.forward < 0,
        left: this.input.strafe < 0,
        right: this.input.strafe > 0,
        jump: this.input.jump,
      };
      this.player.update(dt, move, { tilt: this.balance.tilt, dirX, dirZ });
      this.input.jump = false;
      if (this.input.mouseDown) this.mine();
      if (this.input.rightDown) this.build();
      this.view.updateFirstCamera(this.player);
    } else {
      this.orbitAngle += dt * CAMERA.orbitDrift;
      this.view.orbitTo(this.orbitAngle, this.orbitRadius, this.orbitHeight);
    }

    this.beacons.update(dt, this.player.yaw);
    this.balance.walkerTorque = this.player.torque();
    this.balance.step(dt);
    this.view.setTilt(this.balance.displayTilt(), dirX, dirZ);
    this.view.syncBeacons(this.beacons);

    if (this.overview) {
      this.aimTarget = null;
    } else {
      const eye = this.player.eye();
      const aim = this.player.aim();
      this.aimTarget = this.world.raycast(eye.x, eye.y, eye.z, aim.x, aim.y, aim.z, PLAYER.reach);
    }
    this.view.setHighlight(this.aimTarget);

    if (this.world.dirty) {
      this.world.dirty = false;
      this.view.rebuildIsland();
    }

    this.audio.update(
      dt,
      this.balance.tilt,
      this.beacons.wind.strength,
      this.beacons.wind.phase === 'warn',
    );

    this.updateHud(dt);

    if (this.balance.capsized) this.triggerCapsize('The island turned turtle', false);
    else if (this.player.fallen) this.triggerCapsize('Lost to the cloud sea', true);
  }

  updateHud(dt) {
    const socket = this.beacons.current();
    const wind = this.beacons.windInfo();
    this.hud.updateState({
      score: this.beacons.score,
      litCount: this.beacons.litCount,
      beaconIndex: this.beacons.index,
      towerHeight: socket ? socket.tower : 0,
      targetHeight: socket ? socket.target : 0,
      tilt: this.balance.tilt,
      dirX: Math.cos(this.balance.leanAngle),
      dirZ: Math.sin(this.balance.leanAngle),
      windPhase: wind.phase,
      windSeconds: wind.seconds,
      player: this.player,
      beacons: this.beacons,
      overview: this.overview,
      steadyHand: this.beacons.steadyHand,
      dt,
    });
    const target = this.aimTarget;
    this.hud.el.reticle.classList.toggle(
      'target',
      !!target && target.block !== undefined && isBreakable(target.block),
    );
  }

  updateCapsizing(dt) {
    this.capsizeTimer += dt;
    const progress = Math.min(1, this.capsizeTimer / 1.7);
    const eased = progress * progress * (3 - 2 * progress);
    const angle = this.fell ? this.fallTilt : -12 + eased * 186;
    const dirX = Math.cos(this.balance.leanAngle);
    const dirZ = Math.sin(this.balance.leanAngle);
    this.view.setTilt(angle, dirX, dirZ);
    this.view.orbitTo(this.orbitAngle + this.capsizeTimer * 0.25, 52, 16);
    this.audio.update(dt, Math.min(35, 20 + this.capsizeTimer * 20), 0, false);
    if (this.capsizeTimer > 2.1) this.finishCapsize();
  }

  updateCapsized(dt) {
    if (this.paused) return;
    this.view.orbitTo(this.orbitAngle + dt * 0.05, 50, 14);
    this.audio.update(dt, 0, 0, false);
  }

  /* -------------------------------------------------------------------- debug */

  debugHandle() {
    window.__fulcrum = {
      game: this,
      state: () => ({
        state: this.state,
        seed: this.seed,
        tilt: this.balance.tilt,
        targetTilt: this.balance.targetTilt,
        score: this.beacons.score,
        lit: this.beacons.litCount,
        towerHeight: this.beacons.current() ? this.beacons.current().tower : 0,
        targetHeight: this.beacons.current() ? this.beacons.current().target : 0,
        socket: this.beacons.current()
          ? {
            x: this.beacons.current().x,
            y: this.beacons.current().y,
            z: this.beacons.current().z,
          }
          : null,
        player: { ...this.player.pos },
        inventory: { ...this.player.inventory },
        mass: this.world.mass,
        torque: {
          x: this.world.torque.x - this.world.startTorque.x,
          z: this.world.torque.z - this.world.startTorque.z,
          ext: this.balance.beaconPull.x,
        },
        overview: this.overview,
        fps: this.fps,
      }),
      mine: () => this.mine(),
      build: () => this.build(),
      teleport: (x, y, z) => {
        this.player.pos = { x, y, z };
        this.player.velocity = { x: 0, y: 0, z: 0 };
      },
      setTilt: (deg, dx, dz) => {
        this.balance.frozen = true;
        this.balance.forceTilt(deg, Math.atan2(dz, dx));
        this.view.setTilt(deg, dx, dz);
      },
      play: () => this.play(),
      restart: () => this.restart(),
    };
  }
}

new FulcrumGame();
