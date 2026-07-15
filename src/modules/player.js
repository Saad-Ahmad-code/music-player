import { state } from './state.js';
import { getCurrentSong, getPlaybackSequence } from './songs.js';
import { formatTime } from './utils.js';
import { STORAGE, PLAYBACK_SAVE_INTERVAL } from './constants.js';
import { getStored, saveQueue, saveRecents } from './storage.js';
import {
  updateNowPlaying,
  updatePlayPauseButtons,
  updateAlbumArtAnimation,
  renderQueue,
  highlightCurrentSong,
  updateLyricsSync,
  renderRecentlyPlayed,
} from './ui.js';
import { showToast } from './toast.js';
import { logger } from './logger.js';
import { connectVisualizer, disconnectVisualizer } from './visualizer.js';
import { prepareCrossfade, abortCrossfade, isCrossfadeActive } from './audio-crossfade.js';
import { applyGain, initReplayGain, getGainNode } from './replaygain.js';
import { initAudioGraph } from './audio-graph.js';
import { savePlaybackState, isGaplessEnabled, activeObjectUrls } from './player-state.js';

const player = document.getElementById('player');
player.preservesPitch = true;
const nextPlayer = document.createElement('audio');

let currentOverrides = {};
nextPlayer.preload = 'metadata';
nextPlayer.style.display = 'none';
nextPlayer.preservesPitch = true;
document.body.appendChild(nextPlayer);

const progress = document.getElementById('progress');
const timeDisplay = document.getElementById('time-display');

let progressRAF = null;
let isDraggingProgress = false;
let lastPlaybackSave = 0;
let isCrossfaded = false;
let replayGainNode = null;
let _audioGraphInited = false;

async function initAudioGraphOnce(audioElement) {
  if (_audioGraphInited) return;
  try {
    await initAudioGraph(audioElement);
    _audioGraphInited = true;
  } catch (e) {
    console.warn('Audio graph init failed:', e);
  }
}

function handleNextPlay() {
  if (!isCrossfaded) return;
  state.isPlaying = true;
  updatePlayPauseButtons();
  updateAlbumArtAnimation();
  connectVisualizer();
  startProgressLoop();
}

function handleNextPause() {
  if (!isCrossfaded) return;
  state.isPlaying = false;
  updatePlayPauseButtons();
  updateAlbumArtAnimation();
  disconnectVisualizer();
  stopProgressLoop();
  savePlaybackState(getActivePlayer());
}

function handleNextEnded() {
  if (!isCrossfaded) return;
  isCrossfaded = false;
  nextPlayer.onplay = null;
  nextPlayer.onpause = null;
  nextPlayer.onended = null;
  nextSong();
}

// ==================== Cleanup Object URL ====================
// (Moved to player-state.js)

function getActivePlayer() {
  return isCrossfaded ? nextPlayer : player;
}

// ==================== Progress Loop ====================
function stopProgressLoop() {
  if (progressRAF !== null) cancelAnimationFrame(progressRAF);
  progressRAF = null;
}

function startProgressLoop() {
  stopProgressLoop();
  const lyricsLines = document.getElementById('lyrics-lines');
  const step = () => {
    updateProgressDisplay();
    if (lyricsLines.children.length) {
      const active = getActivePlayer();
      updateLyricsSync(false, active.currentTime);
    }
    const active = getActivePlayer();
    if (!active.paused && !active.ended) progressRAF = requestAnimationFrame(step);
  };
  progressRAF = requestAnimationFrame(step);
}

let miniProgressEl = null;
let miniTimeEl = null;

function cacheMiniPlayerRefs() {
  if (!miniProgressEl) miniProgressEl = document.getElementById('mini-progress');
  if (!miniTimeEl) miniTimeEl = document.getElementById('mini-time');
}

function updateProgressDisplay() {
  const active = getActivePlayer();
  if (!Number.isFinite(active.duration) || isDraggingProgress) return;
  progress.max = String(Math.max(1, Math.floor(active.duration)));
  progress.value = String(Math.floor(active.currentTime));
  const timeStr = `${formatTime(active.currentTime)} / ${formatTime(active.duration)}`;
  timeDisplay.textContent = timeStr;

  cacheMiniPlayerRefs();
  if (miniProgressEl) {
    miniProgressEl.max = '100';
    miniProgressEl.value = active.duration
      ? String((active.currentTime / active.duration) * 100)
      : '0';
  }
  if (miniTimeEl) miniTimeEl.textContent = timeStr;
}

// ==================== Notifications ====================
function notifySongChanged() {
  document.dispatchEvent(new CustomEvent('songChanged'));
}

// ==================== Next Track Index ====================
function getNextTrackIndex() {
  const sequence = getPlaybackSequence();
  if (!sequence || !sequence.length) return -1;
  const position = sequence.findIndex((song) => song.id === getCurrentSong()?.id);
  if (position < 0) return -1;
  if (state.isShuffle && sequence.length > 1) {
    let next = position;
    while (next === position) next = Math.floor(Math.random() * sequence.length);
    return state.songs.findIndex((song) => song.id === sequence[next].id);
  }
  const next = sequence[(position + 1 + sequence.length) % sequence.length];
  return state.songs.findIndex((song) => song.id === next.id);
}

// ==================== ReplayGain ====================
export function initReplayGainNode() {
  replayGainNode = initReplayGain();
  return replayGainNode;
}

export function getReplayGainNode() {
  return replayGainNode || getGainNode();
}

// ==================== Load / Play ====================
export function loadSong(index) {
  if (index < 0 || index >= state.songs.length || !state.songs[index]) {
    logger.warn('loadSong: Invalid index', { index, songsLength: state.songs.length });
    showToast('Song not found.', 'error');
    return;
  }
  logger.debug('Loading song', { index, songId: state.songs[index].id });
  isCrossfaded = false;
  nextPlayer.onplay = null;
  nextPlayer.onpause = null;
  nextPlayer.onended = null;
  nextPlayer.pause();
  nextPlayer.removeAttribute('src');
  nextPlayer.load();
  if (state._pendingSkip) state._pendingSkip = false;
  if (isCrossfadeActive()) abortCrossfade();
  disconnectVisualizer();

  const song = state.songs[index];

  // Clean up previous object URL if exists
  if (song.source === 'uploaded' && song.audioFile) {
    if (song.file && activeObjectUrls.has(song.file)) {
      URL.revokeObjectURL(song.file);
      activeObjectUrls.delete(song.file);
    }
    song.file = URL.createObjectURL(song.audioFile);
    activeObjectUrls.add(song.file);
  }

  if (!song.file) {
    logger.error('No audio file for song', { songId: song.id, title: song.title });
    showToast(`Audio file not available for “${song.title}”`, 'error');
    return;
  }

  // Apply track overrides
  currentOverrides = state.trackOverrides[song.id] || {};
  applyGain(song);

  const o = currentOverrides;
  const speed = o.speed || parseFloat(document.getElementById('playback-speed').value) || 1;
  player.playbackRate = speed;

  // Preload next track for gapless playback (use current index before updating)
  state.currentIndex = index;
  const nextIdx = getNextTrackIndex();
  if (nextIdx >= 0 && nextIdx !== state.currentIndex) {
    const nextSong = state.songs[nextIdx];
    if (nextSong && nextSong.file) {
      nextPlayer.src = nextSong.file;
      nextPlayer.load();
    }
  }

  player.src = song.file;
  player.load();
  progress.value = '0';
  timeDisplay.textContent = '00:00 / 00:00';
  updateNowPlaying();
  highlightCurrentSong();
  renderQueue();
  notifySongChanged();
}

export function playSong(index) {
  if (index < 0 || index >= state.songs.length || !state.songs[index]) {
    logger.warn('playSong: Invalid index', { index, songsLength: state.songs.length });
    showToast('Song not found.', 'error');
    return;
  }
  logger.info('Playing song', { index, songId: state.songs[index].id });
  loadSong(index);
  player.play().catch((err) => {
    logger.error('Playback failed', { error: err.message, index });
    showToast('Playback could not start.', 'error');
  });
}

// ==================== Playback Controls ====================
export function togglePlayPause() {
  if (!state.songs.length) return;
  const active = getActivePlayer();
  if (!active.src) loadSong(state.currentIndex);
  initAudioGraphOnce(active);
  if (active.paused) {
    active.play().catch(() => showToast('Playback could not start.', 'error'));
  } else {
    active.pause();
  }
}

export function nextSong() {
  if (isCrossfadeActive()) {
    if (!state._pendingSkip) {
      state._pendingSkip = true;
      document.addEventListener(
        'crossfadeComplete',
        () => {
          state._pendingSkip = false;
          nextSong();
        },
        { once: true }
      );
    }
    return;
  }

  // Check temp queue
  if (state.tempQueue.length > 0) {
    const nextId = state.tempQueue.shift();
    saveQueue();
    const index = state.songs.findIndex((song) => song.id === nextId);
    if (index >= 0) {
      playSong(index);
      renderQueue();
      return;
    }
    state.tempQueue = [];
    renderQueue();
  }

  const sequence = getPlaybackSequence();
  if (!sequence.length) return;
  const position = sequence.findIndex((song) => song.id === getCurrentSong()?.id);
  if (position < 0) {
    // Current song not in sequence, play first song
    playSong(state.songs.findIndex((song) => song.id === sequence[0].id));
    return;
  }
  let nextIndex;
  if (state.isShuffle && sequence.length > 1) {
    let next = position;
    while (next === position) next = Math.floor(Math.random() * sequence.length);
    nextIndex = state.songs.findIndex((song) => song.id === sequence[next].id);
  } else {
    const next = sequence[(position + 1 + sequence.length) % sequence.length];
    nextIndex = state.songs.findIndex((song) => song.id === next.id);
  }

  // Gapless crossfade
  if (isGaplessEnabled && player.src && nextIndex >= 0) {
    const nextSong = state.songs[nextIndex];
    if (nextSong && nextSong.file) {
      nextPlayer.src = nextSong.file;
      nextPlayer.load();
      // Use a flag to ensure loadedmetadata fires
      const handleLoadedMetadata = () => {
        nextPlayer.removeEventListener('loadedmetadata', handleLoadedMetadata);
        prepareCrossfade(player, nextPlayer);
      };
      nextPlayer.addEventListener('loadedmetadata', handleLoadedMetadata);
      // Also handle case where metadata is already loaded
      if (nextPlayer.readyState >= 1) {
        handleLoadedMetadata();
      }
      document.addEventListener(
        'crossfadeComplete',
        () => {
          state.currentIndex = nextIndex;
          if (state.tempQueue.length > 0 && state.tempQueue[0] === nextSong.id) {
            state.tempQueue.shift();
            saveQueue();
          }

          // Route all UI state/controls to nextPlayer until next loadSong()
          isCrossfaded = true;
          nextPlayer.onplay = handleNextPlay;
          nextPlayer.onpause = handleNextPause;
          nextPlayer.onended = handleNextEnded;
          state.isPlaying = !nextPlayer.paused;
          if (state.isPlaying) {
            updatePlayPauseButtons();
            updateAlbumArtAnimation();
            connectVisualizer();
            startProgressLoop();
            // Retry visualizer after audio graph settles (src change can delay MediaElementSource data)
            setTimeout(connectVisualizer, 400);
            setTimeout(() => {
              const active = getActivePlayer();
              updateLyricsSync(true, active.currentTime);
            }, 200);
          }

          updateNowPlaying();
          highlightCurrentSong();
          renderQueue();
          notifySongChanged();
        },
        { once: true }
      );
      return;
    }
  }

  playSong(nextIndex);
}

export function prevSong() {
  if (isCrossfadeActive()) abortCrossfade();
  isCrossfaded = false;
  const sequence = getPlaybackSequence();
  if (!sequence.length) return;
  const current = getCurrentSong();
  if (!current) return;
  const position = sequence.findIndex((song) => song.id === current.id);
  if (position < 0) {
    playSong(state.songs.findIndex((song) => song.id === sequence[sequence.length - 1]?.id));
    return;
  }
  const previous = sequence[(position - 1 + sequence.length) % sequence.length];
  if (!previous) return;
  const index = state.songs.findIndex((song) => song.id === previous.id);
  if (index < 0) return;
  playSong(index);
}

// ==================== Shuffle / Repeat / Gapless ====================
export function toggleShuffle() {
  state.isShuffle = !state.isShuffle;
  const button = document.getElementById('shuffle-btn');
  button.textContent = state.isShuffle ? 'Shuffle on' : 'Shuffle off';
  button.setAttribute('aria-pressed', String(state.isShuffle));
  button.classList.toggle('active-toggle', state.isShuffle);
  renderQueue();
  savePlaybackState(getActivePlayer());
  showToast(state.isShuffle ? 'Shuffle on' : 'Shuffle off', 'info', 1000);
}

export function toggleRepeat() {
  state.isRepeat = !state.isRepeat;
  const button = document.getElementById('repeat-btn');
  button.textContent = state.isRepeat ? 'Repeat on' : 'Repeat off';
  button.setAttribute('aria-pressed', String(state.isRepeat));
  button.classList.toggle('active-toggle', state.isRepeat);
  savePlaybackState(getActivePlayer());
  showToast(state.isRepeat ? 'Repeat on' : 'Repeat off', 'info', 1000);
}

export function restorePlaybackState() {
  const stored = getStored(STORAGE.playback, {});
  const volume = Number(stored.volume);
  if (Number.isFinite(volume) && volume >= 0 && volume <= 1) {
    player.volume = volume;
    document.getElementById('volume').value = String(volume);
    if (volume > 0) state.previousVolume = volume;
  }
  const rate = Number(stored.rate);
  if ([0.75, 1, 1.25, 1.5, 2].includes(rate)) {
    document.getElementById('playback-speed').value = String(rate);
  }
  state.isShuffle = Boolean(stored.shuffle);
  state.isRepeat = Boolean(stored.repeat);
  updateToggleButtons();
  const index = state.songs.findIndex((song) => song.id === stored.songId);
  if (index >= 0) {
    state.currentIndex = index;
    state.pendingResumePosition = Math.max(0, Number(stored.position) || 0);
    return true;
  }
  return false;
}

function updateToggleButtons() {
  const shuffle = document.getElementById('shuffle-btn');
  const repeat = document.getElementById('repeat-btn');
  shuffle.textContent = state.isShuffle ? 'Shuffle on' : 'Shuffle off';
  shuffle.setAttribute('aria-pressed', String(state.isShuffle));
  shuffle.classList.toggle('active-toggle', state.isShuffle);
  repeat.textContent = state.isRepeat ? 'Repeat on' : 'Repeat off';
  repeat.setAttribute('aria-pressed', String(state.isRepeat));
  repeat.classList.toggle('active-toggle', state.isRepeat);
}

// ==================== Player Events ====================
export function setupPlayerEvents() {
  player.addEventListener('loadedmetadata', () => {
    const trimStart = currentOverrides.trimStart || 0;
    if (state.pendingResumePosition > 0) {
      player.currentTime = Math.min(
        state.pendingResumePosition,
        Math.max(trimStart, player.duration - 1)
      );
      state.pendingResumePosition = 0;
    } else if (trimStart > 0) {
      player.currentTime = trimStart;
    }
    updateProgressDisplay();
    updateNowPlaying();
    dispatchPlaybackEvent();
    if (document.getElementById('lyrics-lines').children.length) {
      updateLyricsSync(true);
    }
  });

  player.addEventListener('timeupdate', () => {
    if (isCrossfaded) return;
    updateProgressDisplay();
    if (Date.now() - lastPlaybackSave > PLAYBACK_SAVE_INTERVAL) {
      lastPlaybackSave = Date.now();
      savePlaybackState(getActivePlayer());
    }
    const o = currentOverrides;
    if (o.trimEnd && player.duration && player.currentTime >= player.duration - o.trimEnd) {
      player.pause();
      nextSong();
    }
  });

  function dispatchPlaybackEvent() {
    document.dispatchEvent(new CustomEvent('playbackStateChanged'));
  }

  player.addEventListener('play', () => {
    if (isCrossfaded) return;
    state.isPlaying = true;
    updatePlayPauseButtons();
    updateAlbumArtAnimation();
    connectVisualizer();
    dispatchPlaybackEvent();

    const song = getCurrentSong();
    if (song) {
      state.recentlyPlayed = state.recentlyPlayed.filter((item) => item.id !== song.id);
      state.recentlyPlayed.unshift({ id: song.id, playedAt: new Date().toISOString() });
      saveRecents();
      renderRecentlyPlayed();
    }
    startProgressLoop();
  });

  player.addEventListener('pause', () => {
    if (isCrossfaded) return;
    state.isPlaying = false;
    updatePlayPauseButtons();
    updateAlbumArtAnimation();
    disconnectVisualizer();
    stopProgressLoop();
    savePlaybackState(getActivePlayer());
    dispatchPlaybackEvent();
  });

  player.addEventListener('ended', () => {
    if (isCrossfadeActive()) return;
    if (state.isRepeat) {
      player.currentTime = 0;
      player.play();
    } else {
      nextSong();
    }
  });

  player.addEventListener('error', () => {
    const song = getCurrentSong();
    if (!song) {
      logger.warn('Player error: No song selected');
      showToast('No song selected.', 'error');
      return;
    }
    if (!song.file && !song.audioFile) {
      logger.error(`Audio file missing for song: ${song.title}`, { songId: song.id });
      showToast(`Audio file is missing for "${song.title}". Try re-uploading the track.`, 'error');
    } else if (song.source === 'uploaded' && !song.audioFile) {
      logger.error(`Uploaded file unavailable: ${song.title}`, { songId: song.id });
      showToast(
        `Uploaded file for "${song.title}" is no longer available. Please re-add it.`,
        'error'
      );
    } else {
      logger.error(`Playback failed: ${song.title}`, { songId: song.id, src: song.file });
      showToast(`Unable to play "${song.title}". The audio format may not be supported.`, 'error');
    }
  });

  progress.addEventListener('input', () => {
    isDraggingProgress = true;
    const active = getActivePlayer();
    timeDisplay.textContent = `${formatTime(progress.value)} / ${formatTime(active.duration)}`;
  });

  progress.addEventListener('change', () => {
    const active = getActivePlayer();
    if (Number.isFinite(active.duration)) active.currentTime = Number(progress.value);
    isDraggingProgress = false;
    updateProgressDisplay();
    updateLyricsSync(true, active.currentTime);
    savePlaybackState(getActivePlayer());
  });

  progress.addEventListener('pointerup', () => {
    isDraggingProgress = false;
  });

  // Clean up object URLs on page unload
  window.addEventListener('beforeunload', () => {
    activeObjectUrls.forEach((url) => URL.revokeObjectURL(url));
    activeObjectUrls.clear();
  });
}

export function cleanupPlayer() {
  nextPlayer.pause();
  nextPlayer.removeAttribute('src');
  nextPlayer.load();
}

export { getActivePlayer };

export { savePlaybackState } from './player-state.js';
