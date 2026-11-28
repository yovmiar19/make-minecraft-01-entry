// The heads-up display: score and pips, the objective arrow and tower bar, the wind warning, the
// bubble-level gimbal, the five-slot hotbar, the edge vignette, toasts and the two overlay screens.

import { BLOCKS, HOTBAR } from './blocks.js';
import { TILT, SOCKET } from './config.js';

const RING_RADIUS = 128;
const TAU = Math.PI * 2;

function cssColor(hex) {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function weightLabel(weight) {
  return Number.isInteger(weight) ? String(weight) : weight.toFixed(2).replace(/0$/, '');
}

export class Hud {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      score: document.getElementById('scoreValue'),
      pips: document.getElementById('beaconPips'),
      count: document.getElementById('beaconCount'),
      runState: document.getElementById('runState'),
      objectiveTitle: document.getElementById('objectiveTitle'),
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
    this.pips = [];
    this.slots = [];
    this.toastTimer = 0;
    this.tiltShown = 0;
    this.buildPips();
  }

  bind({ onPlay, onRestart }) {
    this.el.play.addEventListener('click', onPlay);
    this.el.restart.addEventListener('click', onRestart);
  }

  buildPips() {
    this.el.pips.innerHTML = '';
    this.pips = [];
    for (let i = 0; i < SOCKET.targetBeacons; i++) {
      const pip = document.createElement('i');
      this.el.pips.appendChild(pip);
      this.pips.push(pip);
    }
  }

  buildHotbar() {
    this.el.hotbar.innerHTML = '';
    this.slots = HOTBAR.map((id, index) => {
      const block = BLOCKS[id];
      const slot = document.createElement('div');
      slot.className = 'slot';
      const swatch = document.createElement('div');
      swatch.className = 'swatch';
      swatch.style.background = cssColor(block.face);
      const key = document.createElement('div');
      key.className = 'key';
      key.textContent = String(index + 1);
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = block.name;
      const weight = document.createElement('div');
      weight.className = 'weight';
      weight.textContent = `weight ${weightLabel(block.weight)}`;
      const count = document.createElement('div');
      count.className = 'count';
      count.textContent = '0';
      slot.append(key, swatch, name, weight, count);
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
    this.el.toast.innerHTML = '';
    this.el.toast.append(document.createTextNode(main));
    if (sub) {
      const small = document.createElement('small');
      small.textContent = sub;
      this.el.toast.appendChild(small);
    }
    this.el.toast.classList.add('on');
    this.toastTimer = duration;
  }

  updateState({
    score,
    litCount,
    beaconIndex,
    towerHeight,
    targetHeight,
    tilt,
    dirX,
    dirZ,
    windPhase,
    windSeconds,
    player,
    beacons,
    overview,
    steadyHand,
    dt,
  }) {
    this.el.score.textContent = score.toLocaleString('en-US');
    for (let i = 0; i < this.pips.length; i++) {
      this.pips[i].classList.toggle('lit', i < litCount);
    }
    this.el.count.textContent = `${Math.min(litCount, SOCKET.targetBeacons)} / ${SOCKET.targetBeacons}`;
    this.el.runState.textContent = steadyHand ? 'Steady hand · endless' : 'Trim the isle';

    const beaconLabel = Math.min(beaconIndex + 1, SOCKET.targetBeacons);
    this.el.objectiveTitle.textContent = steadyHand
      ? `Endless · beacon ${beaconIndex + 1}`
      : `Beacon ${beaconLabel} of ${SOCKET.targetBeacons}`;
    this.el.towerHeight.textContent = String(towerHeight);
    this.el.towerTarget.textContent = String(targetHeight);
    const fill = targetHeight > 0 ? Math.max(0, Math.min(1, towerHeight / targetHeight)) : 0;
    this.el.towerFill.style.width = `${(fill * 100).toFixed(1)}%`;

    const socket = beacons.current();
    if (socket) {
      const delta = beacons.bearingToSocket(socket, player.yaw);
      this.el.arrow.style.transform = `rotate(${(-delta * 180) / Math.PI}deg)`;
    }

    this.el.wind.classList.toggle('on', windPhase === 'warn' || windPhase === 'blow');
    this.el.wind.classList.toggle('blast', windPhase === 'blow');
    if (windPhase === 'warn') this.el.windLabel.textContent = 'Gust inbound';
    else if (windPhase === 'blow') this.el.windLabel.textContent = `Gust · ${windSeconds.toFixed(1)}s`;

    this.el.overviewTag.classList.toggle('on', !!overview);
    this.el.reticle.classList.toggle('hidden', !!overview);
    this.el.hint.style.opacity = overview ? '0' : '0.5';

    const excess = Math.max(0, tilt - 12);
    const alpha = Math.min(0.92, Math.pow(excess / 23, 1.5) * 0.95);
    this.el.vignette.style.boxShadow =
      `inset 0 0 ${90 + excess * 5}px rgba(255, 62, 52, ${alpha.toFixed(3)}), ` +
      `inset 0 0 40px rgba(120, 0, 0, ${(alpha * 0.4).toFixed(3)})`;

    this.tiltShown += (tilt - this.tiltShown) * Math.min(1, dt * 8);
    this.drawGimbal(this.tiltShown, dirX, dirZ);

    for (let i = 0; i < this.slots.length; i++) {
      const id = HOTBAR[i];
      const block = BLOCKS[id];
      const count = player.inventory[block.key] ?? 0;
      const slot = this.slots[i];
      slot.classList.toggle('sel', player.selected === i);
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
    const scale = RING_RADIUS / TILT.bandCapsize;
    ctx.clearRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255,244,230,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c, c, RING_RADIUS + 7, 0, TAU);
    ctx.stroke();

    const bands = [
      { angle: TILT.bandSkid, color: 'rgba(255,214,120,0.5)', label: '15' },
      { angle: TILT.bandHard, color: 'rgba(255,150,90,0.6)', label: '25' },
      { angle: TILT.bandCapsize, color: 'rgba(255,90,80,0.85)', label: '35' },
    ];
    for (const band of bands) {
      ctx.beginPath();
      ctx.arc(c, c, band.angle * scale, 0, TAU);
      ctx.strokeStyle = band.color;
      ctx.lineWidth = band.angle === TILT.bandCapsize ? 4 : 2;
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255,244,230,0.18)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * (RING_RADIUS + 2), c + Math.sin(a) * (RING_RADIUS + 2));
      ctx.lineTo(c + Math.cos(a) * (RING_RADIUS + 10), c + Math.sin(a) * (RING_RADIUS + 10));
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255,244,230,0.1)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(c - RING_RADIUS, c);
    ctx.lineTo(c + RING_RADIUS, c);
    ctx.moveTo(c, c - RING_RADIUS);
    ctx.lineTo(c, c + RING_RADIUS);
    ctx.stroke();

    ctx.font = '600 17px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const band of bands) {
      ctx.fillStyle = band.color;
      ctx.fillText(band.label, c + 7, c - band.angle * scale);
    }

    const r = Math.min(1, tilt / TILT.bandCapsize) * RING_RADIUS;
    const px = c + dirX * r;
    const py = c + dirZ * r;
    let dotColor = '#5fe3c8';
    if (tilt >= TILT.bandCapsize) dotColor = '#ff5a4e';
    else if (tilt >= TILT.bandHard) dotColor = '#ff9b5a';
    else if (tilt >= TILT.bandSkid) dotColor = '#ffd45e';

    ctx.beginPath();
    ctx.arc(px, py, 13, 0, TAU);
    ctx.fillStyle = dotColor;
    ctx.shadowColor = dotColor;
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,244,230,0.55)';
    ctx.font = '600 22px "Trebuchet MS", sans-serif';
    ctx.fillText(`${tilt.toFixed(1)}\u00B0`, c, c + 58);
  }
}

export default Hud;
