import { state } from './state.js';
import {
  loadSongsData,
  loadPersistentData,
  rebuildSongLibrary,
  getCurrentSong,
  setRebuildCallback,
} from './songs.js';
import {
  restorePlaybackState,
  loadSong,
  playSong,
  savePlaybackState,
  cleanupPlayer,
  getActivePlayer,
} from './player.js';
import { renderAll, updateNowPlaying, setUIExternalDeps } from './ui.js';
import {
  deletePlaylist,
  openPlaylistPicker,
  reorderActivePlaylist,
  reorderPlaylists,
} from './playlists.js';
import { removeUploadedSong } from './upload.js';
import { applyTheme, applyAccent, restoreSleepTimer, updateVolumeUI } from './settings.js';
import { getUploadedRecords, saveFavorites, saveRecents, savePlaylists } from './storage.js';
import { makeSongId } from './utils.js';
import { showToast } from './toast.js';
import { setupMediaSession } from './mediaSession.js';
import { setupAllEventListeners } from './event-handlers.js';
import { initEQUI } from './eq-ui.js';
import { initReverbUI } from './reverb-ui.js';
import { initReplayGainUI } from './replaygain-ui.js';
import { initSmartPlaylistUI } from './smart-playlist-ui.js';
import { initVoiceUI } from './voice-control.js';
import { initLyrics } from './lyrics.js';
import { loadImportedSongs } from './shared-playlists.js';
import { openTrackEditor, initSharedPlaylistUI, exitKaraoke } from './lazy-modules.js';
import { initPlaylistViewListeners } from './rendering.js';
import { setCtxMenuDeps } from './context-menu.js';
import { initWaveformSeek, setWaveformPlayer } from './waveform-seek.js';
import { initFullscreenPlayer } from './fullscreen-player.js';
import { initViewSwitcher } from './view-switcher.js';

setRebuildCallback((preserveSongId, loadAudio) => {
  const starterMapped = state.starterSongs.map((song) => {
    const override = state.trackOverrides[song.id];
    return override ? { ...song, ...override } : { ...song };
  });
  state.songs = [...starterMapped, ...state.uploadedSongs];
  const matchingIndex = state.songs.findIndex((song) => song.id === preserveSongId);
  if (matchingIndex >= 0) state.currentIndex = matchingIndex;
  else if (state.currentIndex >= state.songs.length)
    state.currentIndex = Math.max(0, state.songs.length - 1);
  else if (state.songs.length === 0) state.currentIndex = 0;
  state.favoriteIds = state.favoriteIds.filter((id) => state.songs.some((s) => s.id === id));
  state.recentlyPlayed = state.recentlyPlayed.filter((item) =>
    state.songs.some((s) => s.id === item.id)
  );
  state.playlists.forEach((pl) => {
    pl.songIds = pl.songIds.filter((id) => state.songs.some((s) => s.id === id));
  });
  saveFavorites();
  saveRecents();
  savePlaylists();
  document.getElementById('clear-uploaded-btn').disabled = state.uploadedSongs.length === 0;
  if (!state.songs.length) {
    document.getElementById('player').pause();
    document.getElementById('player').removeAttribute('src');
    document.getElementById('player').load();
    document.getElementById('now-playing-card').hidden = true;
    document.getElementById('mini-player').hidden = true;
    renderAll();
    return;
  }
  if (loadAudio || !document.getElementById('player').src || matchingIndex < 0) {
    loadSong(state.currentIndex);
  } else {
    updateNowPlaying();
    renderAll();
    document
      .querySelectorAll('.song')
      .forEach((row) =>
        row.classList.toggle('active', row.dataset.songId === state.songs[state.currentIndex]?.id)
      );
  }
  renderAll();
});

setUIExternalDeps({
  toggleFavorite: (id) => {
    state.favoriteIds = state.favoriteIds.includes(id)
      ? state.favoriteIds.filter((fid) => fid !== id)
      : [...state.favoriteIds, id];
    saveFavorites();
    renderAll();
    showToast(
      state.favoriteIds.includes(id) ? 'Added to favorites' : 'Removed from favorites',
      'success',
      1200
    );
  },
  openPlaylistPicker,
  reorderActivePlaylist,
  deletePlaylist,
  savePlaylists,
  removeUploadedSong,
  openTrackEditor,
  playSong,
  reorderPlaylists,
});

setCtxMenuDeps({ openPlaylistPicker, openTrackEditor });

export async function initialisePlayer() {
  applyTheme();
  applyAccent();
  loadPersistentData();
  updateVolumeUI();
  setupMediaSession();

  try {
    state.starterSongs = await loadSongsData();
    const records = await getUploadedRecords();
    state.uploadedSongs = records
      .map((record) => {
        const song = {
          id: record.id,
          title: record.title || 'Untitled track',
          artist: record.artist || 'Local file',
          duration: record.duration || '—',
          cover: record.cover || '',
          lyrics: record.lyrics || '',
          file: null,
          audioFile: record.audioFile,
          source: 'uploaded',
        };
        return song;
      })
      .filter(Boolean);

    const importedSongs = loadImportedSongs();
    state.uploadedSongs.push(...importedSongs);

    const existingIds = new Set(state.starterSongs.map((s) => s.id));
    state.uploadedSongs.forEach((song) => {
      if (existingIds.has(song.id)) {
        song.id = makeSongId();
        existingIds.add(song.id);
      }
    });

    rebuildSongLibrary(undefined, false);
    const restored = restorePlaybackState();
    rebuildSongLibrary(restored ? getCurrentSong()?.id : undefined, true);
    restoreSleepTimer();
    if (restored) showToast('Restored your last track and position.', 'info', 2500);
    if (!state.songs.length)
      showToast('No songs found. Add audio files to get started.', 'error', 3000);
  } catch (error) {
    console.error(error);
    showToast('The starter playlist could not be loaded.', 'error');
  }

  try {
    initPlaylistViewListeners();
    setupAllEventListeners();
    initEQUI();
    initReverbUI();
    initReplayGainUI();
    initSmartPlaylistUI();
    initVoiceUI();
    await initSharedPlaylistUI();
    initLyrics();
    const progressInput = document.getElementById('progress');
    if (progressInput) {
      initWaveformSeek(progressInput);
      setWaveformPlayer(document.getElementById('player'));
    }
    initFullscreenPlayer();
    initViewSwitcher();
  } catch (e) {
    console.error('UI initialisation failed:', e);
    showToast('Some UI features could not be loaded.', 'error');
  }

  window.addEventListener('beforeunload', () => {
    exitKaraoke();
    savePlaybackState(getActivePlayer());
    cleanupPlayer();
    state.uploadedSongs.forEach((s) => {
      if (s.file) URL.revokeObjectURL(s.file);
    });
  });
}
