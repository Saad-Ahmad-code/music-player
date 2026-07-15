import { getAnalyser } from './eq.js';

let canvas = null;
let ctx = null;
let container = null;
let hiddenInput = null;
let animationId = null;
let barData = [];
let isDragging = false;
let playerRef = null;

const BAR_COUNT = 64;
const DECAY = 0.92;

export function initWaveformSeek(inputEl) {
  hiddenInput = inputEl;

  container = document.createElement('div');
  container.className = 'waveform-container';
  container.setAttribute('role', 'slider');
  container.setAttribute('aria-label', 'Song progress');
  container.tabIndex = 0;

  canvas = document.createElement('canvas');
  canvas.className = 'waveform-canvas';
  ctx = canvas.getContext('2d');

  container.appendChild(canvas);
  hiddenInput.parentNode.insertBefore(container, hiddenInput);
  hiddenInput.style.display = 'none';

  const label = hiddenInput.previousElementSibling;
  if (label && label.tagName === 'LABEL') label.style.display = 'none';

  barData = new Array(BAR_COUNT).fill(0);

  requestAnimationFrame(() => {
    const rect = container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) resizeCanvas(rect.width, rect.height);
  });

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerUp);
  container.addEventListener('wheel', onWheel, { passive: false });

  const ro = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (width > 0 && height > 0) resizeCanvas(width, height);
  });
  ro.observe(container);

  startLoop();
}

function resizeCanvas(width, height) {
  if (!canvas || !ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  ctx.scale(dpr, dpr);
  canvas.dataset.w = String(width);
  canvas.dataset.h = String(height);
}

function updateBars() {
  const analyser = getAnalyser();
  if (!analyser) {
    decayBars();
    return;
  }
  const bufferLength = analyser.frequencyBinCount;
  const data = new Uint8Array(bufferLength);
  analyser.getByteFrequencyData(data);

  if (playerRef && playerRef.paused) {
    decayBars();
    return;
  }

  for (let i = 0; i < BAR_COUNT; i++) {
    const start = Math.floor((i / BAR_COUNT) * bufferLength);
    const end = Math.floor(((i + 1) / BAR_COUNT) * bufferLength);
    let sum = 0;
    for (let j = start; j < end; j++) sum += data[j];
    barData[i] = Math.max(barData[i] * 0.3, sum / (end - start));
  }
}

function decayBars() {
  for (let i = 0; i < BAR_COUNT; i++) {
    barData[i] *= DECAY;
    if (barData[i] < 0.5) barData[i] = 0;
  }
}

function getAccent() {
  return getComputedStyle(document.body).getPropertyValue('--primary').trim() || '#818cf8';
}

function draw() {
  if (!ctx || !canvas) return;
  const w = parseFloat(canvas.dataset.w);
  const h = parseFloat(canvas.dataset.h);
  if (!w || !h || w < 1 || h < 1) return;

  updateBars();
  ctx.clearRect(0, 0, w, h);

  const accent = getAccent();
  const barW = Math.max(2, (w - BAR_COUNT) / BAR_COUNT);
  const gap = 1;
  const mid = h / 2;
  const pct = hiddenInput ? parseFloat(hiddenInput.value) / parseFloat(hiddenInput.max || 1) : 0;
  const fillTo = pct * w;

  for (let i = 0; i < BAR_COUNT; i++) {
    const val = barData[i] / 255;
    const x = i * (barW + gap);
    const barH = Math.max(1, val * (h - 6) * 0.5);
    const isPlayed = x <= fillTo;

    ctx.fillStyle = isPlayed
      ? `${accent}${Math.round(Math.min((0.5 + val * 0.5) * 255, 255))
          .toString(16)
          .padStart(2, '0')}`
      : `${accent}${Math.round(Math.min((0.15 + val * 0.35) * 255, 255))
          .toString(16)
          .padStart(2, '0')}`;
    ctx.fillRect(x, mid - barH, barW, Math.max(1, barH * 2));
  }

  if (pct > 0 && pct < 1) {
    const thumbX = pct * w;
    const r = 7;
    ctx.beginPath();
    ctx.arc(thumbX, mid, r, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(thumbX, mid, r - 2, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
}

function getSeekPct(clientX) {
  if (!canvas) return 0;
  const rect = canvas.getBoundingClientRect();
  return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
}

function seekToPct(pct) {
  if (!hiddenInput || !playerRef) return;
  const max = parseFloat(hiddenInput.max);
  if (!max) return;
  hiddenInput.value = String(Math.round(pct * max));
  hiddenInput.dispatchEvent(new Event('input', { bubbles: true }));
}

function onPointerDown(e) {
  if (e.button !== 0) return;
  isDragging = true;
  canvas.setPointerCapture(e.pointerId);
  seekToPct(getSeekPct(e.clientX));
}

function onPointerMove(e) {
  if (!isDragging) return;
  seekToPct(getSeekPct(e.clientX));
}

function onPointerUp(e) {
  if (!isDragging) return;
  isDragging = false;
  try {
    canvas.releasePointerCapture(e.pointerId);
  } catch {}
  if (hiddenInput) {
    hiddenInput.dispatchEvent(new Event('change', { bubbles: true }));
    hiddenInput.dispatchEvent(new Event('pointerup', { bubbles: true }));
  }
}

function onWheel(e) {
  e.preventDefault();
  if (!hiddenInput || !playerRef) return;
  const max = parseFloat(hiddenInput.max);
  if (!max) return;
  const delta = e.deltaY > 0 ? 5 : -5;
  const cur = parseFloat(hiddenInput.value) + delta;
  hiddenInput.value = String(Math.max(0, Math.min(max, cur)));
  hiddenInput.dispatchEvent(new Event('input', { bubbles: true }));
  setTimeout(() => {
    hiddenInput.dispatchEvent(new Event('change', { bubbles: true }));
  }, 50);
}

function startLoop() {
  let running = true;
  function loop() {
    if (!running) return;
    draw();
    animationId = requestAnimationFrame(loop);
  }
  animationId = requestAnimationFrame(loop);

  return () => {
    running = false;
  };
}

export function stopWaveform() {
  if (animationId) cancelAnimationFrame(animationId);
  animationId = null;
}

export function setWaveformPlayer(player) {
  playerRef = player;
}
