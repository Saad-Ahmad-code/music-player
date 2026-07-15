import { state } from './state.js';
import { STORAGE } from './constants.js';
import { setStored } from './storage.js';
import { getCurrentSong } from './songs.js';
import { showToast } from './toast.js';

const GAPLESS_KEY = 'musicPlayer.gapless';
export let isGaplessEnabled = true;
export const activeObjectUrls = new Set();

try {
  const saved = localStorage.getItem(GAPLESS_KEY);
  if (saved !== null) isGaplessEnabled = saved === 'true';
} catch {}

/**
 * Cleans up a created Object URL to prevent memory leaks.
 * @param {string} url - The Object URL to revoke.
 */
export function cleanupObjectUrl(url) {
  if (url && activeObjectUrls.has(url)) {
    URL.revokeObjectURL(url);
    activeObjectUrls.delete(url);
  }
}

/**
 * Toggles the gapless playback setting.
 * @returns {boolean} The new state of gapless playback.
 */
export function toggleGapless() {
  isGaplessEnabled = !isGaplessEnabled;
  try {
    localStorage.setItem(GAPLESS_KEY, String(isGaplessEnabled));
  } catch {}
  showToast(isGaplessEnabled ? 'Gapless: On' : 'Gapless: Off', 'info', 1200);
  return isGaplessEnabled;
}

/**
 * Saves the current playback state (song, position, settings) to storage.
 * @param {HTMLAudioElement} activePlayer - The current active audio element.
 */
export function savePlaybackState(activePlayer) {
  const song = getCurrentSong();
  setStored(STORAGE.playback, {
    songId: song?.id || null,
    position: Number.isFinite(activePlayer.currentTime) ? activePlayer.currentTime : 0,
    shuffle: state.isShuffle,
    repeat: state.isRepeat,
    rate: activePlayer.playbackRate || 1,
    volume: activePlayer.volume,
  });
}
