import { state } from './state.js';
import { getCurrentSong } from './songs.js';
import { showToast } from './toast.js';
import { LONG_PRESS_DELAY } from './constants.js';

let menuEl = null;
let targetSongId = null;
let openPlaylistPickerFn = null;
let openTrackEditorFn = null;
let contextMenuInitialized = false;

export function setCtxMenuDeps(deps) {
  openPlaylistPickerFn = deps.openPlaylistPicker;
  openTrackEditorFn = deps.openTrackEditor;
}

const actions = [
  {
    label: 'Play next',
    fn: () => {
      const current = getCurrentSong();
      if (current) {
        state.tempQueue.unshift(targetSongId);
        showToast('Added to play next.', 'info');
      }
    },
  },
  {
    label: 'Add to queue',
    fn: () => {
      state.tempQueue.push(targetSongId);
      showToast('Added to queue.', 'info');
    },
  },
  {
    label: 'Add to playlist',
    fn: () => {
      if (openPlaylistPickerFn) openPlaylistPickerFn(targetSongId);
    },
  },
  {
    label: 'Edit',
    fn: () => {
      if (openTrackEditorFn) openTrackEditorFn(targetSongId);
    },
  },
  {
    label: 'Share',
    fn: async () => {
      const song = state.songs.find((s) => s.id === targetSongId);
      if (!song) return;
      if (navigator.share) {
        try {
          await navigator.share({ title: song.title, text: `${song.title} - ${song.artist}` });
        } catch {}
      } else {
        await navigator.clipboard?.writeText(`${song.title} - ${song.artist}`);
        showToast('Copied to clipboard.', 'info');
      }
    },
  },
];

function buildMenu() {
  menuEl = document.createElement('div');
  menuEl.className = 'ctx-menu hidden';
  menuEl.setAttribute('role', 'menu');
  actions.forEach((a) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ctx-item';
    btn.textContent = a.label;
    btn.setAttribute('role', 'menuitem');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      a.fn();
      hide();
    });
    menuEl.appendChild(btn);
  });
  document.body.appendChild(menuEl);

  document.addEventListener('click', (e) => {
    if (menuEl && !menuEl.contains(e.target)) hide();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
  });
}

function show(x, y) {
  if (!menuEl) buildMenu();
  menuEl.classList.remove('hidden');
  const isMobile = window.innerWidth < 600;
  if (isMobile) {
    menuEl.classList.add('ctx-bottom-sheet');
    menuEl.style.left = '10px';
    menuEl.style.right = '10px';
    menuEl.style.bottom = '10px';
    menuEl.style.top = 'auto';
    menuEl.style.transform = 'none';
  } else {
    menuEl.classList.remove('ctx-bottom-sheet');
    const w = menuEl.offsetWidth;
    const h = menuEl.offsetHeight;
    const maxX = window.innerWidth;
    const maxY = window.innerHeight;
    let left = Math.min(x, maxX - w - 8);
    let top = Math.min(y, maxY - h - 8);
    left = Math.max(8, left);
    top = Math.max(8, top);
    menuEl.style.left = `${left}px`;
    menuEl.style.top = `${top}px`;
    menuEl.style.right = 'auto';
    menuEl.style.bottom = 'auto';
  }
}

function hide() {
  if (!menuEl) return;
  menuEl.classList.add('hidden');
  targetSongId = null;
}

export function showContextMenu(songId, x, y) {
  targetSongId = songId;
  show(x, y);
}

export function initContextMenu() {
  if (contextMenuInitialized) return;
  contextMenuInitialized = true;

  // Long-press support for mobile
  let longPressTimer = null;
  let touchStartPos = null;

  document.addEventListener(
    'touchstart',
    (e) => {
      const row = e.target.closest('.song');
      if (!row) return;
      const songId = row.dataset.songId;
      if (!songId) return;
      touchStartPos = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      const sx = touchStartPos.x;
      const sy = touchStartPos.y;
      longPressTimer = setTimeout(() => {
        showContextMenu(songId, sx, sy);
      }, LONG_PRESS_DELAY);
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (!touchStartPos) return;
      const dx = Math.abs(e.touches[0].clientX - touchStartPos.x);
      const dy = Math.abs(e.touches[0].clientY - touchStartPos.y);
      if (dx > 10 || dy > 10) {
        clearTimeout(longPressTimer);
        touchStartPos = null;
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchend',
    () => {
      clearTimeout(longPressTimer);
      touchStartPos = null;
    },
    { passive: true }
  );

  // Right-click on song rows
  document.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('.song');
    if (!row) return;
    e.preventDefault();
    const songId = row.dataset.songId;
    if (!songId) return;
    showContextMenu(songId, e.clientX, e.clientY);
  });
}
