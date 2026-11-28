// FULCRUM ISLE: one floating voxel island on a crystal pivot. This file owns the run: it builds a
// fresh island per seed, wires the player, the balance and the beacon loop together, switches
// between the title, play and capsized screens, animates the island going over and stages the
// screenshot scenes (?shot=cover|under|title|capsized).

import { PLAYER, TILT, BEACON } from './config.js';
import { IslandWorld } from './world.js';
import { Balance } from './balance.js';
import { BeaconSystem } from './beacons.js';
import { Player } from './player.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { IsleView } from './render.js';
import { setupShot, shotName } from './shots.js';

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
    this.orbitRadius = 46;
    this.orbitHeight = 19;
    this.mineCooldown = 0;
    this.buildCooldown = 0;
    this.capsizeTimer = 0;
    this.capsizeReason = 'The island went over';
    this.paused = false;
    this.aimTarget = null;
    this.titleTimeOffset = 0;
    this.seed = 1;
    this.run = 0;
    this.shot = shotName();
    this.readyFrames = 0;
    this.frameTimes = [];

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
    const seed = Number.isFinite(seedParam) && seedParam > 0 ? seedParam : 7;
    this.newRun(seed);

    if (this.shot) {
      setupShot(this, this.shot);
    } else {
      this.showTitle();
    }

    window.__fulcrum = {
      game: this,
      state: () => ({
        state: this.state,
        seed: this.seed,
        tilt: this.balance.angle,
        targetAngle: this.balance.targetAngle,
        score: this.beacons.score,
        lit: this.beacons.litCount,
        towerHeight: this.beacons.current ? this.beacons.current.towerHeight : 0,
        targetHeight: this.beacons.targetHeight,
        socket: this.beacons.current ? { x: this.beacons.current.x, y: this.beacons.current.y, z: this.beacons.current.z } : null,
        player: { ...this.player.position },
        inventory: { ...this.player.inventory },
        mass: this.world.mass,
        torque: { x: this.world.torqueX - this.world.baseTorqueX, z: this.world.torqueZ - this.world.baseTorqueZ, ext: this.balance.externalX },
        overview: this.overview,
        fps: this.fps,
      }),
      mine: () => this.mine(),
      build: () => this.build(),
      teleport: (x, y, z) => { this.player.position = { x, y, z }; this.player.velocity = { x: 0, y: 0, z: 0 }; },
      setTilt: (deg, dx, dz) => { this.balance.frozen = true; this.balance.angle = deg; this.balance.targetAngle = deg; this.balance.dirX = dx; this.balance.dirZ = dz; this.view.setTilt(deg, dx, dz); },
      play: () => this.play(),
      restart: () => this.restart(),
    };

    this.lastTime = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  /* ------------------------------------------------------------------ run setup */

  newRun(seed) {
    this.seed = seed >>> 0;
    this.run += 1;
    this.world = new IslandWorld(this.seed);
    this.balance = new Balance(this.world);
    this.beacons = new BeaconSystem(this.world, this.balance, this.seed);
    this.player = new Player(this.world);
    this.player.reset(this.world.findSpawnSpot());
    this.view.attach(this.world, this.seed);
    this.view.syncBeacons(this.beacons);
    this.view.setCameraMode(this.overview ? 'overview' : 'first');
    this.balance.onSlide = (x, y, z, id, dirX, dirZ, weight) => {
      this.view.spawnDebris(x, y, z, id, dirX, dirZ, weight);
    };
    this.beacons.onLit = (info) => this.onBeaconLit(info);
    this.orbitAngle = 0.9;
    this.capsizeTimer = 0;
    this.mineCooldown = 0;
    this.buildCooldown = 0;
    this.hud.toast('', '');
    this.hud.el.toast.classList.remove('on');
  }

  /** A fresh island for every run. */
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

  /* ------------------------------------------------------------------ player actions */

  look(dx, dy) {
    if (this.state !== 'play') return;
    this.player.yaw -= dx;
    this.player.pitch -= dy;
    const limit = Math.PI / 2 - 0.04;
    this.player.pitch = Math.max(-limit, Math.min(limit, this.player.pitch));
  }

  mine() {
    if (this.state !== 'play' || this.overview) return;
    if (this.mineCooldown > 0) return;
    this.mineCooldown = 0.22;
    const result = this.player.mine(this.world);
    if (!result) return;
    if (result.blocked) {
      this.hud.toast('Pivot crystal', 'the fulcrum cannot be broken', 1.4);
      return;
    }
    this.audio.thunk(result.weight);
    this.world.changed = true;
  }

  build() {
    if (this.state !== 'play' || this.overview) return;
    if (this.buildCooldown > 0) return;
    this.buildCooldown = 0.18;
    const result = this.player.build(this.world);
    if (!result) return;
    if (result.empty) {
      this.hud.toast('No blocks', 'mine some first', 1.2);
      return;
    }
    this.audio.place();
    this.world.changed = true;
  }

  selectSlot(index) {
    this.player.selectSlot(index);
    this.audio.uiClick();
  }

  cycleSlot(delta) {
    this.player.cycleSlot(delta);
  }

  toggleOverview(force) {
    if (this.state !== 'play') return;
    const next = force === undefined ? !this.overview : force;
    if (next === this.overview) return;
    this.overview = next;
    this.input.overview = next;
    if (next) {
      this.orbitAngle = Math.atan2(this.player.position.z, this.player.position.x) + 1.2;
      this.input.releaseLock();
      this.view.setCameraMode('overview');
    } else {
      this.view.setCameraMode('first');
      this.input.requestLock();
    }
  }

  overviewLook(dx) {
    this.orbitAngle += dx * 0.005;
  }

  overviewZoom(direction) {
    this.orbitRadius = Math.max(26, Math.min(78, this.orbitRadius + direction * 4));
  }

  toggleMute() {
    this.audio.setMuted(!this.audio.muted);
    this.hud.toast(this.audio.muted ? 'Muted' : 'Sound on', '', 1);
  }

  onBeaconLit(info) {
    this.audio.chime();
    const title = info.steady ? 'STEADY HAND' : `Beacon ${info.index + 1} lit`;
    this.hud.toast(`${title} +${info.gained}`, `height ${info.base} · calm bonus ${info.calmBonus}`, 3.4);
    this.view.syncBeacons(this.beacons);
  }

  /* ------------------------------------------------------------------ end of run */

  triggerCapsize(reason, fell) {
    if (this.state !== 'play') return;
    this.state = 'capsizing';
    this.capsizeReason = reason;
    this.fell = !!fell;
    this.capsizeTimer = 0;
    this.input.releaseLock();
    this.input.setEnabled(false);
    this.view.setCameraMode('overview');
    this.overview = true;
    this.orbitAngle = Math.atan2(this.player.position.z, this.player.position.x) + 0.7;
    if (!fell) this.audio.capsizeSting();
  }

  finishCapsize() {
    this.state = 'capsized';
    this.hud.showCapsized({
      score: this.beacons.score,
      beacons: this.beacons.litCount,
      calm: this.beacons.calmPercent(),
      reason: this.capsizeReason,
    });
    this.input.setEnabled(true);
  }

  /* ------------------------------------------------------------------ frame */

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.time += dt;
    this.fps = this.frameTimes.length ? Math.round(1 / (this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length)) : 60;
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 30) this.frameTimes.shift();

    if (this.state === 'title') this.updateTitle(dt);
    else if (this.state === 'play') this.updatePlay(dt);
    else if (this.state === 'capsizing') this.updateCapsizing(dt);
    else if (this.state === 'capsized') this.updateCapsized(dt);

    this.view.update(dt, this.time, { player: this.player });
    this.view.render();

    this.readyFrames += 1;
    if (this.readyFrames === 3) window.__shotReady = true;

    requestAnimationFrame(this.loop);
  }

  updateTitle(dt) {
    const t = this.time + this.titleTimeOffset;
    const wobble = Math.sin(t * 0.55) * 7.5 + 2.5;
    this.view.setTilt(wobble, 1, Math.sin(t * 0.23) * 0.5);
    const angle = 0.9 + t * 0.06;
    this.view.orbitTo(angle, 44, 13 + Math.sin(t * 0.4) * 2, -10);
    this.balance.angle = wobble;
    this.balance.dirX = 1;
    this.balance.dirZ = Math.sin(t * 0.23) * 0.5;
    this.beacons.balance.dirX = this.balance.dirX;
  }

  updatePlay(dt) {
    if (!this.paused) {
      this.mineCooldown = Math.max(0, this.mineCooldown - dt);
      this.buildCooldown = Math.max(0, this.buildCooldown - dt);

      if (!this.overview) {
        const move = {
          forward: this.input.forward,
          strafe: this.input.strafe,
          jump: this.input.jump,
        };
        this.player.update(dt, move, this.balance);
        this.input.jump = false;
        if (this.input.mouseDown && this.mineCooldown <= 0) this.mine();
        if (this.input.rightDown && this.buildCooldown <= 0) this.build();
        this.view.updateFirstCamera(this.player);
      } else {
        this.orbitAngle += dt * 0.08;
        this.view.orbitTo(this.orbitAngle, this.orbitRadius, this.orbitHeight);
      }

      this.beacons.update(dt);
      this.balance.update(dt, this.player.position);
      if (!this.balance.frozen) {
        this.view.setTilt(this.balance.visibleAngle, this.balance.dirX, this.balance.dirZ);
      }
      this.view.syncBeacons(this.beacons);

      this.aimTarget = this.overview ? null : this.player.target(this.world);
      this.view.setHighlight(this.aimTarget);

      if (this.world.changed) {
        this.world.changed = false;
        this.view.rebuildIsland();
      }

      this.audio.update(dt, this.balance.angle, this.beacons.windIntensity(), this.beacons.wind.phase === 'warn');

      if (this.balance.capsized) {
        this.triggerCapsize('The island turned turtle', false);
      } else if (this.player.fallen) {
        this.triggerCapsize('Lost to the cloud sea', true);
      }
    }

    this.updateHud(dt);
  }

  updateHud(dt) {
    this.hud.updateState({
      score: this.beacons.score,
      litCount: this.beacons.litCount,
      beaconIndex: this.beacons.index,
      towerHeight: this.beacons.current ? this.beacons.current.towerHeight : 0,
      targetHeight: this.beacons.targetHeight,
      tilt: this.balance.angle,
      dirX: this.balance.dirX,
      dirZ: this.balance.dirZ,
      windPhase: this.beacons.wind.phase,
      windSeconds: this.beacons.windSecondsLeft(),
      windWarning: this.beacons.wind.phase === 'warn',
      player: this.player,
      beacons: this.beacons,
      overview: this.overview,
      steadHand: this.beacons.steadHand,
      dt,
    });
    this.hud.el.reticle.classList.toggle('target', !!this.aimTarget && this.aimTarget.id !== 6);
  }

  updateCapsizing(dt) {
    this.capsizeTimer += dt;
    const progress = Math.min(1, this.capsizeTimer / 1.7);
    const eased = progress * progress * (3 - 2 * progress);
    const angle = this.fell ? this.balance.angle : -12 + eased * 186;
    this.view.setTilt(angle, this.balance.dirX, this.balance.dirZ);
    this.view.orbitTo(this.orbitAngle + this.capsizeTimer * 0.25, 52, 16);
    this.audio.update(dt, Math.min(35, 20 + this.capsizeTimer * 20), 0, false);
    if (this.capsizeTimer > 2.1) this.finishCapsize();
  }

  updateCapsized(dt) {
    this.view.orbitTo(this.orbitAngle + dt * 0.05, 50, 14);
    this.audio.update(dt, 0, 0, false);
  }
}

new FulcrumGame();
