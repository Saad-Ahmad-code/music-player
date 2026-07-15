import { getCurrentSong } from './songs.js';
import { getTimedLyrics, getCurrentLyricIndex, hasTimedLyricsData, hasLyrics } from './lyrics.js';
import { showToast } from './toast.js';
import { DEFAULT_COVER } from './constants.js';

const overlay = document.getElementById('karaoke-overlay');
const linesContainer = document.getElementById('karaoke-lines');
const progressFill = document.getElementById('karaoke-progress');
const bgEl = document.getElementById('karaoke-bg');
const closeBtn = document.getElementById('karaoke-close-btn');
const titleEl = document.getElementById('karaoke-title');
const artistEl = document.getElementById('karaoke-artist');
const fontSizeInput = document.getElementById('karaoke-font-size');
const speedSelect = document.getElementById('karaoke-speed');

const SPACER_HEIGHT = '40vh';

let isActive = false;
let rafId = null;
let preloadedCover = null;

function getCoverUrl() {
  const song = getCurrentSong();
  return song && song.cover ? song.cover : DEFAULT_COVER;
}

function preloadImage(url) {
  if (preloadedCover === url) return;
  preloadedCover = url;
  const img = new Image();
  img.src = url;
}

function updateSongInfo() {
  const song = getCurrentSong();
  if (titleEl) titleEl.textContent = song?.title || '';
  if (artistEl) artistEl.textContent = song?.artist || '';
}

function createSpacer() {
  const spacer = document.createElement('div');
  spacer.style.cssText = `min-height:${SPACER_HEIGHT};pointer-events:none;flex-shrink:0;`;
  return spacer;
}

function buildLineContent(div, line) {
  if (line.words && line.words.length > 1) {
    line.words.forEach((w, wi) => {
      const span = document.createElement('span');
      span.className = 'kw';
      span.textContent = w.word;
      span.dataset.wi = wi;
      span.dataset.start = w.start;
      div.appendChild(span);
    });
  } else {
    div.textContent = line.text || '\u00A0';
  }
}

function buildLines() {
  const lyrics = getTimedLyrics();
  linesContainer.innerHTML = '';
  if (!lyrics || !lyrics.length) {
    const empty = document.createElement('p');
    empty.className = 'karaoke-line current';
    empty.textContent = 'No lyrics available';
    linesContainer.appendChild(empty);
    return;
  }
  linesContainer.appendChild(createSpacer());
  lyrics.forEach((line, i) => {
    const div = document.createElement('div');
    div.className = 'karaoke-line dim';
    div.dataset.index = i;
    buildLineContent(div, line);
    linesContainer.appendChild(div);
  });
  linesContainer.appendChild(createSpacer());
}

function applyFontSize(size) {
  const root = document.querySelector('.karaoke-content');
  if (root) root.style.setProperty('--karaoke-font-size', `${size}rem`);
}

function applySpeed(speed) {
  const player = document.getElementById('player');
  if (player) player.playbackRate = Number(speed);
}

function updateDisplay() {
  if (!isActive) return;
  const index = getCurrentLyricIndex();
  const timed = hasTimedLyricsData();
  const player = document.getElementById('player');

  if (player && Number.isFinite(player.duration) && player.duration > 0) {
    const pct = (player.currentTime / player.duration) * 100;
    progressFill.style.width = `${Math.min(100, Math.max(0, pct))}%`;
  }

  const lines = linesContainer.querySelectorAll('.karaoke-line');
  if (!lines.length) return;

  const actualLines = Array.from(lines);

  if (timed && actualLines.length > 0) {
    actualLines.forEach((el, i) => {
      el.classList.remove('current', 'prev', 'next', 'dim');
      if (i === index) {
        el.classList.add('current');
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (player && Number.isFinite(player.currentTime)) {
          const words = el.querySelectorAll('.kw');
          words.forEach((w) => {
            const start = Number(w.dataset.start);
            w.classList.toggle('kw-active', Number.isFinite(start) && player.currentTime >= start);
          });
        }
      } else if (i === index - 1) el.classList.add('prev');
      else if (i === index + 1) el.classList.add('next');
      else el.classList.add('dim');
    });
  } else if (actualLines.length > 0) {
    const pos =
      player && Number.isFinite(player.currentTime) && Number.isFinite(player.duration)
        ? Math.floor((player.currentTime / player.duration) * actualLines.length)
        : 0;
    actualLines.forEach((el, i) => {
      el.classList.remove('current', 'prev', 'next', 'dim');
      if (i === pos) {
        el.classList.add('current');
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      } else if (i === pos - 1 || i === pos + 1) el.classList.add('dim');
      else el.classList.add('dim');
    });
  }
}

function loop() {
  if (!isActive) return;
  updateDisplay();
  rafId = requestAnimationFrame(loop);
}

export function enterKaraoke() {
  const song = getCurrentSong();
  if (!song) {
    showToast('No song playing.', 'error');
    return false;
  }
  if (!hasLyrics()) {
    showToast('This song has no lyrics.', 'warning');
    return false;
  }
  isActive = true;
  overlay.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  updateSongInfo();

  const cover = getCoverUrl();
  if (bgEl) bgEl.style.backgroundImage = `url("${cover}")`;

  if (fontSizeInput) {
    applyFontSize(fontSizeInput.value);
  }
  if (speedSelect) {
    applySpeed(speedSelect.value);
  }

  buildLines();
  updateDisplay();
  loop();

  preloadImage(cover);
  return true;
}

export function exitKaraoke() {
  isActive = false;
  overlay.classList.add('hidden');
  document.body.style.overflow = '';
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

export function toggleKaraoke() {
  if (isActive) {
    exitKaraoke();
  } else {
    enterKaraoke();
  }
  return isActive;
}

export function isKaraokeActive() {
  return isActive;
}

if (overlay) {
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) exitKaraoke();
  });
}

if (closeBtn) {
  closeBtn.addEventListener('click', exitKaraoke);
}

if (fontSizeInput) {
  fontSizeInput.addEventListener('input', () => {
    applyFontSize(fontSizeInput.value);
  });
}

if (speedSelect) {
  speedSelect.addEventListener('change', () => {
    applySpeed(speedSelect.value);
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isActive) exitKaraoke();
});

document.addEventListener('songChanged', () => {
  if (!isActive) return;
  const song = getCurrentSong();
  if (!song || !hasLyrics()) {
    showToast('Next song has no lyrics, exiting karaoke.', 'info');
    exitKaraoke();
    return;
  }
  updateSongInfo();
  const cover = getCoverUrl();
  if (bgEl) bgEl.style.backgroundImage = `url("${cover}")`;
  preloadImage(cover);
  buildLines();
  updateDisplay();
});
