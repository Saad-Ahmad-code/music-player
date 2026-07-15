export const DB_NAME = 'music-player-library';
export const DB_STORE = 'uploadedSongs';

export const STORAGE = {
  favorites: 'musicPlayer.favorites',
  recent: 'musicPlayer.recent',
  theme: 'musicPlayer.theme',
  accent: 'musicPlayer.accent',
  playlists: 'musicPlayer.playlists',
  overrides: 'musicPlayer.trackOverrides',
  playback: 'musicPlayer.playback',
  sleep: 'musicPlayer.sleepEndsAt',
  activePlaylist: 'musicPlayer.activePlaylist',
  queue: 'musicPlayer.queue',
};

export const DEFAULT_COVER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#6366f1"/><stop offset="1" stop-color="#c084fc"/></linearGradient></defs><rect width="320" height="320" fill="url(#g)"/><circle cx="160" cy="160" r="96" fill="rgba(10,16,35,.3)"/><circle cx="160" cy="160" r="20" fill="white"/><path d="M185 70v125a40 40 0 1 1-18-32v-63l75-21v97a40 40 0 1 1-18-32V57z" fill="white"/></svg>`;
export const DEFAULT_COVER = `data:image/svg+xml,${encodeURIComponent(DEFAULT_COVER_SVG)}`;

export const PLAYBACK_SAVE_INTERVAL = 5000;
export const MAX_IMAGE_SIZE = 1500000;
export const MAX_RECENT_ITEMS = 20;
export const DEFAULT_DURATION = '—';
export const DEFAULT_TOAST_DURATION = 3500;
export const VOLUME_STEP = 0.05;
export const MAX_TOASTS = 5;

export const CROSSFADE_DURATION = 2.0;
export function getCrossfadeDuration() {
  const val = parseFloat(localStorage.getItem('musicPlayer.crossfadeDuration'));
  return Number.isFinite(val) && val >= 0 ? val : CROSSFADE_DURATION;
}
export function setCrossfadeDuration(val) {
  const v = Math.max(0, Math.min(10, parseFloat(val) || 0));
  localStorage.setItem('musicPlayer.crossfadeDuration', String(v));
  return v;
}
export const ROW_HEIGHT = 72;
export const VISIBLE_OVERSCAN = 5;
export const UPLOAD_ANALYSIS_CONCURRENCY = 3;
export const RECENT_DISPLAY_COUNT = 12;
export const QUEUE_DISPLAY_COUNT = 5;
export const LYRICS_UPDATE_INTERVAL = 80;
export const SWIPE_THRESHOLD = 60;
export const LONG_PRESS_DELAY = 600;
export const EQUALIZER_BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
