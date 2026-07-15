import { state } from './state.js';
import {
  prevSong,
  togglePlayPause,
  nextSong,
  toggleShuffle,
  toggleRepeat,
  savePlaybackState,
  setupPlayerEvents,
  getActivePlayer,
} from './player.js';
import { toggleGapless } from './player-state.js';
import { toggleTheme, toggleMute, setSleepTimer, applyAccent, updateVolumeUI } from './settings.js';
import { showAllSongs, createPlaylist } from './playlists.js';
import {
  addSelectedFiles,
  removeAllUploadedSongs,
  exportLibraryBackup,
  importLibraryBackup,
  initDragDropUpload,
} from './upload.js';
import { setStored } from './storage.js';
import {
  STORAGE,
  SWIPE_THRESHOLD,
  setCrossfadeDuration,
  getCrossfadeDuration,
} from './constants.js';
import { scheduleRenderAll } from './ui.js';
import { setupEditorFormHandler } from './editor.js';
import { formatTime, debounce } from './utils.js';
import { logger } from './logger.js';
import { toggleKaraoke } from './lazy-modules.js';
import { initContextMenu } from './context-menu.js';
import { handleKeyboardShortcuts } from './keyboard-shortcuts.js';

export function setupAllEventListeners() {
  const searchInput = document.getElementById('search');
  const clearBtn = document.getElementById('search-clear');

  function updateLibrary() {
    const query = searchInput.value.trim();
    clearBtn.hidden = !query;
    if (query) logger.debug('Search query', { query });
    scheduleRenderAll();
  }

  const debouncedUpdate = debounce(updateLibrary, 200);

  searchInput.addEventListener('input', debouncedUpdate);

  clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    clearBtn.hidden = true;
    debouncedUpdate.cancel();
    searchInput.focus();
    scheduleRenderAll();
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      searchInput.value = '';
      clearBtn.hidden = true;
      searchInput.blur();
      scheduleRenderAll();
      e.preventDefault();
    }
  });

  document.getElementById('music-files').addEventListener('change', async (e) => {
    await addSelectedFiles(e.target.files);
    e.target.value = '';
  });
  document.getElementById('clear-uploaded-btn').addEventListener('click', removeAllUploadedSongs);
  document.getElementById('export-library-btn').addEventListener('click', exportLibraryBackup);
  document.getElementById('import-library-file').addEventListener('change', async (e) => {
    if (e.target.files[0]) await importLibraryBackup(e.target.files[0]);
    e.target.value = '';
  });

  const volume = document.getElementById('volume');
  volume.addEventListener('input', () => {
    const player = document.getElementById('player');
    player.volume = Number(volume.value);
    if (player.volume > 0) state.previousVolume = player.volume;
    updateVolumeUI();
    savePlaybackState(getActivePlayer());
  });

  document.getElementById('playback-speed').addEventListener('change', (e) => {
    document.getElementById('player').playbackRate = Number(e.target.value);
    savePlaybackState(getActivePlayer());
  });

  document.getElementById('sleep-timer').addEventListener('change', (e) => {
    setSleepTimer(Number(e.target.value));
  });

  const crossfadeSlider = document.getElementById('crossfade-duration');
  const crossfadeDisplay = document.getElementById('crossfade-duration-display');
  if (crossfadeSlider && crossfadeDisplay) {
    crossfadeSlider.value = String(getCrossfadeDuration());
    crossfadeDisplay.textContent = `${getCrossfadeDuration().toFixed(1)}s`;
    crossfadeSlider.addEventListener('input', (e) => {
      const val = setCrossfadeDuration(e.target.value);
      crossfadeDisplay.textContent = `${val.toFixed(1)}s`;
    });
  }

  document.getElementById('accent-picker').addEventListener('change', (e) => {
    setStored(STORAGE.accent, e.target.value);
    applyAccent();
  });

  document.getElementById('gapless-btn').addEventListener('click', () => {
    const enabled = toggleGapless();
    const btn = document.getElementById('gapless-btn');
    btn.textContent = enabled ? 'Gapless on' : 'Gapless off';
    btn.setAttribute('aria-pressed', String(enabled));
    btn.classList.toggle('active-toggle', enabled);
  });

  document.getElementById('karaoke-btn').addEventListener('click', toggleKaraoke);

  document.getElementById('close-picker-btn').addEventListener('click', () => {
    document.getElementById('playlist-picker').close();
  });

  // Playback controls
  document.getElementById('previous-btn').addEventListener('click', prevSong);
  document.getElementById('play-pause-btn').addEventListener('click', togglePlayPause);
  document.getElementById('next-btn').addEventListener('click', nextSong);
  document.getElementById('shuffle-btn').addEventListener('click', toggleShuffle);
  document.getElementById('repeat-btn').addEventListener('click', toggleRepeat);

  // Theme toggle
  document.getElementById('theme-toggle').addEventListener('click', toggleTheme);

  // Volume mute toggle
  document.getElementById('mute-toggle-btn').addEventListener('click', toggleMute);

  // Mini player controls
  document.getElementById('mini-play-btn').addEventListener('click', togglePlayPause);
  document.getElementById('mini-next-btn').addEventListener('click', nextSong);

  // Playlist actions
  document.getElementById('create-playlist-btn').addEventListener('click', createPlaylist);
  document.getElementById('show-all-songs-btn').addEventListener('click', showAllSongs);

  // Shortcuts dialog
  document.getElementById('shortcuts-toggle').addEventListener('click', () => {
    document.getElementById('shortcuts-dialog').showModal();
  });
  document.getElementById('close-shortcuts-btn').addEventListener('click', () => {
    document.getElementById('shortcuts-dialog').close();
  });

  setupEditorFormHandler();

  const miniProgress = document.getElementById('mini-progress');
  const miniTime = document.getElementById('mini-time');
  const miniVolumeBtn = document.getElementById('mini-volume-btn');

  miniProgress.addEventListener('input', () => {
    const player = document.getElementById('player');
    if (Number.isFinite(player.duration)) {
      player.currentTime = (miniProgress.value / 100) * player.duration;
      miniTime.textContent = `${formatTime(player.currentTime)} / ${formatTime(player.duration)}`;
    }
  });

  miniVolumeBtn.addEventListener('click', toggleMute);

  const miniVolume = document.getElementById('mini-volume');
  if (miniVolume) {
    miniVolume.addEventListener('input', () => {
      const player = document.getElementById('player');
      player.volume = Number(miniVolume.value);
      if (player.volume > 0) state.previousVolume = player.volume;
      updateVolumeUI();
      savePlaybackState(getActivePlayer());
    });
  }

  document.addEventListener('keydown', handleKeyboardShortcuts);

  initDragDropUpload();
  initContextMenu();
  setupPlayerEvents();

  // Swipe gestures for mobile
  let touchStartX = 0;
  let touchStartY = 0;
  let swiping = false;

  document.addEventListener(
    'touchstart',
    (e) => {
      if (
        e.target.closest('.karaoke-overlay') ||
        e.target.closest('.app-dialog') ||
        e.target.closest('.ctx-menu')
      )
        return;
      touchStartX = e.changedTouches[0].screenX;
      touchStartY = e.changedTouches[0].screenY;
      swiping = true;
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (!swiping) return;
      const dx = Math.abs(e.changedTouches[0].screenX - touchStartX);
      const dy = Math.abs(e.changedTouches[0].screenY - touchStartY);
      if (dy > dx) swiping = false;
    },
    { passive: true }
  );

  document.addEventListener(
    'touchend',
    (e) => {
      if (!swiping) return;
      swiping = false;
      const dx = e.changedTouches[0].screenX - touchStartX;
      if (Math.abs(dx) > SWIPE_THRESHOLD) {
        if (dx > 0) prevSong();
        else nextSong();
      }
    },
    { passive: true }
  );
}
