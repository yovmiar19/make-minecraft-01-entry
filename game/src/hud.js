// The heads-up display: score and beacon count, the beacon arrow with its tower progress, the
// bubble-level gimbal in the bottom right (the most important readout on screen), the hotbar with
// each block's weight, the red edge tint as capsize approaches and the wind warning.

import { HOTBAR_KEYS, BLOCK_BY_KEY, weightLabel } from './blocks.js';
import { TILT, BEACON } from './config.js';

const RING_RADIUS = 128;

export class Hud {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      score: document.getElementById('scoreValue'),
      pips: document.getElementById('beaconPips'),
      count: document.getElementById('beaconCount'),
      runState: document.getElementById('runState'),
      objectiveTitle: document.getElementById('objectiveTitle'),
      objectiveMain: document.getElementById('objectiveMain'),
      towerHeight: document.getElementById('towerHeight'),
      towerTarget: document.getElementById('towerTarget'),
      towerFill: document.getElementById('towerFill'),
      arrow: document.querySelector('#beaconArrow svg'),
      wind: document.getElementById('wind'),
      windLabel: document.getElementById('windLabel'),
      gimbal: document.getElementById('gimbal'),
      hotbar: document.getElementById('hotbar'),
      vignette: document.getElementById('vignette'),
      reticle: document.getElementById('reticle'),
      toast: document.getElementById('toast'),
      hint: document.getElementById('hint'),
      overviewTag: document.getElementById('overviewTag'),
      title: document.getElementById('titleScreen'),
      capsized: document.getElementById('capsizedScreen'),
      finalScore: document.getElementById('finalScore'),
      finalBeacons: document.getElementById('finalBeacons'),
      finalCalm: document.getElementById('finalCalm'),
      capsizedReason: document.getElementById('capsizedReason'),
      play: document.getElementById('playButton'),
      restart: document.getElementById('restartButton'),
      loading: document.getElementById('loading'),
    };
    this.ctx = this.el.gimbal.getContext('2d');
    this.slots = [];
    this.toastTimer = 0;
    this.tiltShown = 0;
    this.buildPips();
  }

  bind(handlers) {
    this.el.play.addEventListener('click', handlers.onPlay);
    this.el.restart.addEventListener('click', handlers.onRestart);
  }

  buildPips() {
    this.el.pips.innerHTML = '';
    this.pips = [];
    for (let i = 0; i < BEACON.targetBeacons; i++) {
      const pip = document.createElement('i');
      this.el.pips.appendChild(pip);
      this.pips.push(pip);
    }
  }

  buildHotbar() {
    this.el.hotbar.innerHTML = '';
    this.slots = HOTBAR_KEYS.map((key, index) => {
      const block = BLOCK_BY_KEY[key];
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.innerHTML = `
        <div class="key">${index + 1}</div>
        <div class="swatch" style="background:${block.color}"></div>
        <div class="name">${block.name}</div>
        <div class="weight">weight ${weightLabel(block.weight)}</div>
        <div class="count">0</div>
      `;
      this.el.hotbar.appendChild(slot);
      return slot;
    });
  }

  setScreen(screen) {
    this.el.title.classList.toggle('hidden', screen !== 'title');
    this.el.capsized.classList.toggle('hidden', screen !== 'capsized');
    this.el.hud.classList.toggle('hidden', screen !== 'play');
    this.el.loading.classList.add('hidden');
  }

  showCapsized({ score, beacons, calm, reason }) {
    this.el.finalScore.textContent = score.toLocaleString('en-US');
    this.el.finalBeacons.textContent = String(beacons);
    this.el.finalCalm.textContent = `${Math.round(calm * 100)}%`;
    this.el.capsizedReason.textContent = reason;
    this.el.hud.classList.add('hidden');
    this.el.title.classList.add('hidden');
    this.el.loading.classList.add('hidden');
    this.el.capsized.classList.remove('hidden');
  }

  toast(main, sub = '', duration = 2.4) {
    this.el.toast.innerHTML = `${main}${sub ? `<small>${sub}</small>` : ''}`;
    this.el.toast.classList.add('on');
    this.toastTimer = duration;
  }

  updateState({
    score, litCount, beaconIndex, towerHeight, targetHeight, tilt, dirX, dirZ,
    windPhase, windSeconds, windWarning, player, beacons, overview, dt, steadHand,
  }) {
    this.el.score.textContent = score.toLocaleString('en-US');
    for (let i = 0; i < this.pips.length; i++) {
      this.pips[i].classList.toggle('lit', i < litCount);
    }
    const beaconLabel = Math.min(beaconIndex + 1, BEACON.targetBeacons);
    this.el.count.textContent = `${Math.min(litCount, BEACON.targetBeacons)} / ${BEACON.targetBeacons}`;
    this.el.runState.textContent = steadHand ? 'Steady hand · endless' : 'Trim the isle';

    this.el.objectiveTitle.textContent = steadHand
      ? `Endless · beacon ${beaconIndex + 1}`
      : `Beacon ${beaconLabel} of ${BEACON.targetBeacons}`;
    this.el.towerHeight.textContent = String(towerHeight);
    this.el.towerTarget.textContent = String(targetHeight);
    const fill = Math.max(0, Math.min(1, targetHeight > 0 ? towerHeight / targetHeight : 0));
    this.el.towerFill.style.width = `${(fill * 100).toFixed(1)}%`;

    if (beacons && beacons.current) {
      const bearing = beacons.bearingFrom(player.position.x, player.position.z, player.yaw);
      this.el.arrow.style.transform = `rotate(${(bearing * 180) / Math.PI}deg)`;
    }

    this.el.wind.classList.toggle('on', windPhase === 'warn' || windPhase === 'blast');
    this.el.wind.classList.toggle('blast', windPhase === 'blast');
    if (windPhase === 'warn') this.el.windLabel.textContent = 'Gust inbound';
    else if (windPhase === 'blast') this.el.windLabel.textContent = `Gust · ${windSeconds.toFixed(1)}s`;

    this.el.overviewTag.classList.toggle('on', !!overview);
    this.el.reticle.classList.toggle('hidden', !!overview);
    this.el.hint.style.opacity = overview ? '0' : '0.5';

    const excess = Math.max(0, tilt - 12);
    const alpha = Math.min(0.92, Math.pow(excess / 23, 1.5) * 0.95);
    this.el.vignette.style.boxShadow = `inset 0 0 ${90 + excess * 5}px rgba(255, 62, 52, ${alpha.toFixed(3)}), inset 0 0 40px rgba(120, 0, 0, ${(alpha * 0.4).toFixed(3)})`;

    this.tiltShown += (tilt - this.tiltShown) * Math.min(1, dt * 8);
    this.drawGimbal(this.tiltShown, dirX, dirZ);

    for (let i = 0; i < this.slots.length; i++) {
      const key = HOTBAR_KEYS[i];
      const count = player.inventory[key] ?? 0;
      const slot = this.slots[i];
      slot.classList.toggle('sel', player.selectedKey === key);
      slot.classList.toggle('empty', count === 0);
      const countEl = slot.querySelector('.count');
      if (countEl.textContent !== String(count)) countEl.textContent = String(count);
    }

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.el.toast.classList.remove('on');
    }
  }

  drawGimbal(tilt, dirX, dirZ) {
    const ctx = this.ctx;
    const size = this.el.gimbal.width;
    const c = size / 2;
    const scale = RING_RADIUS / TILT.bands.capsize;
    ctx.clearRect(0, 0, size, size);

    // faint dial
    ctx.strokeStyle = 'rgba(255,246,238,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c, c, RING_RADIUS + 7, 0, Math.PI * 2);
    ctx.stroke();

    const bands = [
      { angle: TILT.bands.slide, color: 'rgba(255,214,120,0.5)', label: '15' },
      { angle: TILT.bands.hardSlide, color: 'rgba(255,150,90,0.6)', label: '25' },
      { angle: TILT.bands.capsize, color: 'rgba(255,90,80,0.85)', label: '35' },
    ];
    for (const band of bands) {
      ctx.beginPath();
      ctx.arc(c, c, band.angle * scale, 0, Math.PI * 2);
      ctx.strokeStyle = band.color;
      ctx.lineWidth = band.angle === TILT.bands.capsize ? 4 : 2;
      ctx.stroke();
    }

    // tick marks at the four compass points
    ctx.strokeStyle = 'rgba(255,246,238,0.18)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * (RING_RADIUS + 2), c + Math.sin(a) * (RING_RADIUS + 2));
      ctx.lineTo(c + Math.cos(a) * (RING_RADIUS + 10), c + Math.sin(a) * (RING_RADIUS + 10));
      ctx.stroke();
    }

    // cross hair inside the dial
    ctx.strokeStyle = 'rgba(255,246,238,0.1)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(c - RING_RADIUS, c);
    ctx.lineTo(c + RING_RADIUS, c);
    ctx.moveTo(c, c - RING_RADIUS);
    ctx.lineTo(c, c + RING_RADIUS);
    ctx.stroke();

    // ring labels
    ctx.font = '600 17px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const band of bands) {
      ctx.fillStyle = band.color;
      ctx.fillText(band.label, c + 7, c - band.angle * scale);
    }

    const r = Math.min(1, tilt / TILT.bands.capsize) * RING_RADIUS;
    const px = c + dirX * r;
    const py = c + dirZ * r;
    let dotColor = '#57e3cf';
    if (tilt >= TILT.bands.capsize) dotColor = '#ff5d55';
    else if (tilt >= TILT.bands.hardSlide) dotColor = '#ff9b5a';
    else if (tilt >= TILT.bands.slide) dotColor = '#ffd45e';

    ctx.beginPath();
    ctx.arc(px, py, 13, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.shadowColor = dotColor;
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,246,238,0.55)';
    ctx.font = '600 22px "Trebuchet MS", sans-serif';
    ctx.fillText(`${tilt.toFixed(1)}\u00B0`, c, c + 58);
  }
}
