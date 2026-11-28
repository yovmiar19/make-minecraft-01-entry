// Keyboard and mouse: WASD and space for the walker, left button mines, right button builds,
// wheel and 1-6 pick a block, C swaps to the overview camera, R restarts, M mutes. Pointer lock is
// requested on the first click so mouse look works the way a first-person game expects.

export class Input {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.keys = new Set();
    this.forward = 0;
    this.strafe = 0;
    this.jump = false;
    this.mouseDown = false;
    this.rightDown = false;
    this.locked = false;
    this.enabled = true;
    this.overview = false;
    this.sensitivity = 0.0026;

    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onMouseDown = this.onMouseDown.bind(this);
    this.onMouseUp = this.onMouseUp.bind(this);
    this.onWheel = this.onWheel.bind(this);
    this.onPointerLockChange = this.onPointerLockChange.bind(this);
    this.onContextMenu = (event) => event.preventDefault();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.forward = 0;
      this.strafe = 0;
      this.mouseDown = false;
      this.rightDown = false;
    }
  }

  requestLock() {
    if (!this.locked && this.canvas.requestPointerLock) {
      this.canvas.requestPointerLock();
    }
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  onPointerLockChange() {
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
    if (['w', 'a', 's', 'd', ' ', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      event.preventDefault();
    }
    if (this.keys.has(key)) {
      this.refreshAxes();
      return;
    }
    this.keys.add(key);
    this.refreshAxes();

    if (key === ' ') {
      this.jump = true;
      if (this.handlers.onJump) this.handlers.onJump();
    }
    if (key === 'c' && this.handlers.onToggleOverview) this.handlers.onToggleOverview();
    if (key === 'r' && this.handlers.onRestart) this.handlers.onRestart();
    if (key === 'm' && this.handlers.onMute) this.handlers.onMute();
    if (key === 'p' && this.handlers.onScreenshot) this.handlers.onScreenshot();
    if (key >= '1' && key <= '6' && this.handlers.onSlot) this.handlers.onSlot(Number(key) - 1);
  }

  onKeyUp(event) {
    const key = event.key.toLowerCase();
    this.keys.delete(key);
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
    if (this.handlers.onLook) this.handlers.onLook(dx * this.sensitivity, dy * this.sensitivity);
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
      if (this.handlers.onMine) this.handlers.onMine(true);
    } else if (event.button === 2) {
      this.rightDown = true;
      if (this.handlers.onBuild) this.handlers.onBuild(true);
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
