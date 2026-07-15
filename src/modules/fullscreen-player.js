import { state } from './state.js';
import { getCurrentSong } from './songs.js';
import { togglePlayPause, nextSong, prevSong } from './player.js';

let overlay = null;
let isOpen = false;

export function initFullscreenPlayer() {
  const art = document.getElementById('album-art');
  if (!art) return;
  art.addEventListener('click', open);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) close();
  });
  document.addEventListener('playbackStateChanged', () => {
    if (isOpen) syncContent();
  });
}

function buildOverlay() {
  overlay = document.createElement('div');
  overlay.className = 'fullscreen-player hidden';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Now playing fullscreen');
  overlay.innerHTML = `
    <div class="fullscreen-bg"></div>
    <button class="fullscreen-close" type="button" aria-label="Close">&times;</button>
    <div class="fullscreen-content">
      <div class="fullscreen-art-wrap">
        <div class="fullscreen-art-glow"></div>
        <img id="fullscreen-art" class="fullscreen-art" alt="" />
      </div>
      <div class="fullscreen-meta">
        <div class="fullscreen-title" id="fullscreen-title"></div>
        <div class="fullscreen-artist" id="fullscreen-artist"></div>
      </div>
      <div class="fullscreen-controls">
        <button id="fullscreen-prev" type="button" class="fullscreen-btn" aria-label="Previous">⏮</button>
        <button id="fullscreen-play" type="button" class="fullscreen-btn fullscreen-play-btn" aria-label="Play">▶</button>
        <button id="fullscreen-next" type="button" class="fullscreen-btn" aria-label="Next">⏭</button>
      </div>
    </div>
  `;

  overlay.querySelector('.fullscreen-close').addEventListener('click', close);
  overlay.querySelector('#fullscreen-play').addEventListener('click', () => {
    togglePlayPause();
    updatePlayBtn();
  });
  overlay.querySelector('#fullscreen-prev').addEventListener('click', prevSong);
  overlay.querySelector('#fullscreen-next').addEventListener('click', nextSong);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  document.body.appendChild(overlay);
}

function open() {
  if (!overlay) buildOverlay();
  syncContent();
  overlay.classList.remove('hidden');
  isOpen = true;
  document.body.style.overflow = 'hidden';
}

function close() {
  if (!overlay) return;
  overlay.classList.add('hidden');
  isOpen = false;
  document.body.style.overflow = '';
}

function syncContent() {
  const song = getCurrentSong();
  if (!song) return;
  const cover = song.cover || '';

  const bg = overlay.querySelector('.fullscreen-bg');
  bg.style.backgroundImage = cover ? `url(${cover})` : 'none';

  const art = overlay.querySelector('#fullscreen-art');
  art.src = cover || '';
  art.alt = `${song.title} cover`;
  art.onerror = () => {
    art.onerror = null;
    art.src = '';
  };

  overlay.querySelector('#fullscreen-title').textContent = song.title;
  overlay.querySelector('#fullscreen-artist').textContent = song.artist;

  updatePlayBtn();
}

function updatePlayBtn() {
  const btn = overlay?.querySelector('#fullscreen-play');
  if (btn) btn.textContent = state.isPlaying ? '⏸' : '▶';
}

export function syncFullscreenPlayer() {
  if (isOpen) syncContent();
}
