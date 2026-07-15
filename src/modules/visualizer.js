if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, radii) {
    const r = typeof radii === 'number' ? radii : Array.isArray(radii) ? radii[0] : 0;
    const radius = Math.min(r || 0, w / 2, h / 2);
    if (radius === 0) {
      this.rect(x, y, w, h);
      return this;
    }
    this.moveTo(x + radius, y);
    this.lineTo(x + w - radius, y);
    this.quadraticCurveTo(x + w, y, x + w, y + radius);
    this.lineTo(x + w, y + h - radius);
    this.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    this.lineTo(x + radius, y + h);
    this.quadraticCurveTo(x, y + h, x, y + h - radius);
    this.lineTo(x, y + radius);
    this.quadraticCurveTo(x, y, x + radius, y);
    this.closePath();
    return this;
  };
}

import { getAnalyser } from './eq.js';

const canvas = document.getElementById('visualizer-canvas');
const ctx = canvas ? canvas.getContext('2d') : null;
const visualizerPanel = canvas ? canvas.closest('.visualizer-panel') : null;
const visualizerToggle = document.getElementById('visualizer-toggle-btn');
const player = document.getElementById('player');

let animationId = null;
let isEnabled = true;
let dimensions = { width: 0, height: 0, pixelRatio: 1 };
let lastFrameTime = 0;
const FRAME_INTERVAL = 1000 / 30;
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let resizeObserverInstance = null;

function getAnalyserNode() {
  return getAnalyser();
}

function updateToggleUI() {
  if (!canvas || !visualizerPanel || !visualizerToggle) return;
  canvas.classList.toggle('hidden', !isEnabled);
  visualizerPanel.classList.toggle('is-disabled', !isEnabled);
  visualizerToggle.textContent = isEnabled ? 'Visuals on' : 'Visuals off';
  visualizerToggle.setAttribute('aria-pressed', String(isEnabled));
}

function getAccentColor() {
  const primary = getComputedStyle(document.body).getPropertyValue('--primary').trim();
  return primary || '#818cf8';
}

function resizeCanvas() {
  if (!canvas || !ctx) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  if (
    dimensions.width === width &&
    dimensions.height === height &&
    dimensions.pixelRatio === pixelRatio
  )
    return;

  dimensions = { width, height, pixelRatio };
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
}

function drawRoundedBar(x, y, width, height, radius) {
  if (!ctx) return;
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, r);
  ctx.fill();
}

function drawFrame({ animate = false } = {}) {
  if (!isEnabled || !ctx || !canvas) return;
  const now = performance.now();
  if (now - lastFrameTime < FRAME_INTERVAL && animate) {
    animationId = requestAnimationFrame(() => drawFrame({ animate: true }));
    return;
  }
  lastFrameTime = now;
  resizeCanvas();
  const { width, height } = dimensions;
  ctx.clearRect(0, 0, width, height);

  const analyser = getAnalyserNode();
  let dataArray = null;
  if (analyser) {
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    dataArray = data;
  }

  if (!dataArray) {
    ctx.fillStyle = getAccentColor();
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No audio data', width / 2, height / 2);
    return;
  }

  const accent = getAccentColor();
  const barCount = Math.max(20, Math.min(42, Math.floor(width / 8)));
  const gap = Math.max(2, width / (barCount * 8));
  const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);
  const baseline = height - 8;
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, accent);
  gradient.addColorStop(1, `${accent}33`);
  ctx.fillStyle = gradient;
  ctx.shadowColor = accent;
  ctx.shadowBlur = player.paused ? 0 : 12;

  for (let i = 0; i < barCount; i += 1) {
    const sampleIndex = dataArray
      ? Math.min(
          dataArray.length - 1,
          Math.floor(Math.pow(i / (barCount - 1), 1.8) * (dataArray.length - 1))
        )
      : 0;
    const energy = dataArray ? dataArray[sampleIndex] / 255 : 0;
    const idleWave = 0.035 + (Math.sin(i * 0.72) + 1) * 0.012;
    const barHeight = Math.max(3, (energy * 0.86 + idleWave) * (height - 18));
    drawRoundedBar(i * (barWidth + gap), baseline - barHeight, barWidth, barHeight, barWidth / 2);
  }

  ctx.shadowBlur = 0;
  ctx.strokeStyle = `${accent}55`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, baseline + 0.5);
  ctx.lineTo(width, baseline + 0.5);
  ctx.stroke();

  if (animate && !prefersReducedMotion.matches) {
    animationId = requestAnimationFrame(() => drawFrame({ animate: true }));
  }
}

function stopAnimation() {
  if (animationId !== null) cancelAnimationFrame(animationId);
  animationId = null;
}

export function connectVisualizer() {
  if (!isEnabled) return;
  const analyser = getAnalyserNode();
  if (!analyser) {
    console.warn('Analyser not available for visualizer');
    return;
  }
  stopAnimation();
  drawFrame({ animate: true });
  updateToggleUI();
}

export function disconnectVisualizer() {
  stopAnimation();
  if (isEnabled) drawFrame();
}

export function toggleVisualizer() {
  isEnabled = !isEnabled;
  stopAnimation();
  updateToggleUI();
  if (isEnabled) connectVisualizer();
  else drawFrame();
}

if (visualizerToggle) {
  visualizerToggle.addEventListener('click', toggleVisualizer);
}

const handleResize = () => {
  resizeCanvas();
  if (isEnabled) drawFrame();
};

if (canvas) {
  if ('ResizeObserver' in window) {
    resizeObserverInstance = new ResizeObserver(handleResize);
    resizeObserverInstance.observe(canvas);
  } else {
    window.addEventListener('resize', handleResize);
  }
}
