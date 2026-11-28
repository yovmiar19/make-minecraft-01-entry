// Keyboard and mouse. WASD and the arrows walk, space jumps, the left button mines while held and
// the right builds. The wheel and 1-5 pick a block, C swaps to the overview, R restarts, M mutes.
// Pointer lock is requested on the first click, the way a first-person game expects.

import { PLAYER } from './config.js';

const MOVE_KEYS = new Set([
  'w', 'a', 's', 'd', ' ',
  'arrowup', 'arrowdown', 'arrowleft', 'arrowright',
]);

export class Input {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.keys = new Set();
    this.forward = 0;
    this.strafe = 0;
    this.jump = false;
    this.sprinting = false;
    this.mouseDown = false;
    this.rightDown = false;
    this.locked = false;
    this.enabled = true;
    this.overview = false;
    this.sensitivity = PLAYER.mouseSensitivity;

    this.handlersByEvent = {
      keydown: (event) => this.onKeyDown(event),
      keyup: (event) => this.onKeyUp(event),
      mousemove: (event) => this.onMouseMove(event),
      mousedown: (event) => this.onMouseDown(event),
      mouseup: (event) => this.onMouseUp(event),
      wheel: (event) => this.onWheel(event),
      lock: () => this.onLockChange(),
      menu: (event) => event.preventDefault(),
    };

    window.addEventListener('keydown', this.handlersByEvent.keydown);
    window.addEventListener('keyup', this.handlersByEvent.keyup);
    window.addEventListener('mousemove', this.handlersByEvent.mousemove);
    window.addEventListener('mouseup', this.handlersByEvent.mouseup);
    canvas.addEventListener('mousedown', this.handlersByEvent.mousedown);
    canvas.addEventListener('wheel', this.handlersByEvent.wheel, { passive: false });
    canvas.addEventListener('contextmenu', this.handlersByEvent.menu);
    document.addEventListener('pointerlockchange', this.handlersByEvent.lock);
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.forward = 0;
      this.strafe = 0;
      this.jump = false;
      this.mouseDown = false;
      this.rightDown = false;
    }
  }

  requestLock() {
    if (!this.locked && this.canvas.requestPointerLock) this.canvas.requestPointerLock();
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  onLockChange() {
    this.locked = document.pointerLockElement === this.canvas;
    if (!this.locked) {
      this.mouseDown = false;
      this.rightDown = false;
    }
    if (this.handlers.onLockChange) this.handlers.onLockChange(this.locked);
  }

  onKeyDown(event) {
    if (!this.enabled) return;
    const key = event.key.toLowerCase();
    if (MOVE_KEYS.has(key)) event.preventDefault();
    if (this.keys.has(key)) return;
    this.keys.add(key);
    this.refreshAxes();

    if (key === ' ') {
      this.jump = true;
      if (this.handlers.onJump) this.handlers.onJump();
    } else if (key === 'c') {
      if (this.handlers.onToggleOverview) this.handlers.onToggleOverview();
    } else if (key === 'r') {
      if (this.handlers.onRestart) this.handlers.onRestart();
    } else if (key === 'm') {
      if (this.handlers.onMute) this.handlers.onMute();
    } else if (key === 'p') {
      if (this.handlers.onScreenshot) this.handlers.onScreenshot();
    } else if (key >= '1' && key <= '5') {
      if (this.handlers.onSlot) this.handlers.onSlot(Number(key) - 1);
    }
  }

  onKeyUp(event) {
    this.keys.delete(event.key.toLowerCase());
    this.refreshAxes();
  }

  refreshAxes() {
    const keys = this.keys;
    let forward = 0;
    let strafe = 0;
    if (keys.has('w') || keys.has('arrowup')) forward += 1;
    if (keys.has('s') || keys.has('arrowdown')) forward -= 1;
    if (keys.has('d') || keys.has('arrowright')) strafe += 1;
    if (keys.has('a') || keys.has('arrowleft')) strafe -= 1;
    this.forward = forward;
    this.strafe = strafe;
    this.sprinting = keys.has('shift');
  }

  onMouseMove(event) {
    if (!this.locked) return;
    const dx = event.movementX || 0;
    const dy = event.movementY || 0;
    if (this.overview) {
      if (this.handlers.onOverviewLook) this.handlers.onOverviewLook(dx, dy);
      return;
    }
    if (this.handlers.onLook) this.handlers.onLook(dx, dy);
  }

  onMouseDown(event) {
    if (!this.enabled) return;
    if (this.handlers.onGesture) this.handlers.onGesture();
    if (event.button === 0) {
      if (this.overview) {
        if (this.handlers.onExitOverview) this.handlers.onExitOverview();
        return;
      }
      this.requestLock();
      this.mouseDown = true;
      if (this.handlers.onMine) this.handlers.onMine();
    } else if (event.button === 2) {
      this.rightDown = true;
      if (this.handlers.onBuild) this.handlers.onBuild();
    }
  }

  onMouseUp(event) {
    if (event.button === 0) this.mouseDown = false;
    if (event.button === 2) this.rightDown = false;
  }

  onWheel(event) {
    if (!this.enabled) return;
    event.preventDefault();
    if (this.overview) {
      if (this.handlers.onOverviewZoom) this.handlers.onOverviewZoom(Math.sign(event.deltaY));
      return;
    }
    if (this.handlers.onCycleSlot) this.handlers.onCycleSlot(Math.sign(event.deltaY));
  }
}

export default Input;
