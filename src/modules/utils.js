/**
 * @typedef {Object} Song
 * @property {string} id
 * @property {string} title
 * @property {string} artist
 * @property {string} file
 * @property {string} duration
 * @property {string} cover
 * @property {string} lyrics
 * @property {'starter'|'uploaded'} source
 * @property {File} [audioFile]
 * @property {string} [replayGain]
 */

/**
 * @typedef {Object} Playlist
 * @property {string} id
 * @property {string} name
 * @property {string[]} songIds
 */

import { MAX_IMAGE_SIZE, DEFAULT_DURATION } from './constants.js';

/**
 * @typedef {Object} RecentlyPlayedItem
 * @property {string} id
 * @property {string} playedAt
 */

/**
 * Debounce function - delays invoking func until after wait ms have elapsed
 * @param {Function} func
 * @param {number} wait
 * @returns {Function & {cancel: Function}}
 */
export function debounce(func, wait) {
  let timeout;
  const debounced = function (...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
  debounced.cancel = () => clearTimeout(timeout);
  return debounced;
}

/**
 * Generate a unique song ID
 * @param {string} [prefix='local']
 * @returns {string}
 */
export function makeSongId(prefix = 'local') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Format seconds as MM:SS
 * @param {number|string} seconds
 * @returns {string}
 */
export function formatTime(seconds) {
  if (!Number.isFinite(Number(seconds)) || Number(seconds) < 0) return '00:00';
  const total = Math.floor(Number(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Convert MM:SS duration string to seconds
 * @param {string} duration
 * @returns {number}
 */
export function durationToSeconds(duration) {
  const match = String(duration || '').match(/^(\d+):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

/**
 * Format total duration as human-readable string
 * @param {number} seconds
 * @returns {string}
 */
export function formatTotalDuration(seconds) {
  if (seconds === undefined || seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return 'duration unavailable';
  }
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : `${minutes} min`;
}

/**
 * Format a timestamp as relative time (e.g., "5m ago")
 * @param {string|number|Date} value
 * @returns {string}
 */
export function formatPlayedTime(value) {
  const date = new Date(value);
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (!Number.isFinite(minutes) || minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 10080) return `${Math.floor(minutes / 1440)}d ago`;
  return date.toLocaleDateString();
}

/**
 * Read audio file duration
 * @param {File} file
 * @returns {Promise<string>}
 */
export function readAudioDuration(file) {
  return new Promise((resolve) => {
    const probe = document.createElement('audio');
    const url = URL.createObjectURL(file);
    let complete = false;
    const finish = () => {
      if (complete) return;
      complete = true;
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(probe.duration) ? formatTime(probe.duration) : DEFAULT_DURATION);
    };
    probe.preload = 'metadata';
    probe.addEventListener('loadedmetadata', finish, { once: true });
    probe.addEventListener('error', finish, { once: true });
    probe.src = url;
    setTimeout(finish, 5000);
  });
}

/**
 * Read file as data URL
 * @param {File} file
 * @returns {Promise<string>}
 */
export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Read image file as data URL with size validation
 * @param {File} file
 * @returns {Promise<string|null>}
 */
export function readImageAsDataUrl(file) {
  if (!file) return Promise.resolve(null);
  if (file.size > MAX_IMAGE_SIZE) {
    return Promise.reject(
      new Error(`Choose a cover image smaller than ${MAX_IMAGE_SIZE / 1000000} MB.`)
    );
  }
  return readFileAsDataUrl(file);
}

/**
 * Convert data URL to File
 * @param {string} dataUrl
 * @param {string} name
 * @param {string} [type]
 * @returns {Promise<File>}
 */
export function dataUrlToFile(dataUrl, name, type) {
  return fetch(dataUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to fetch data URL: ${res.status}`);
      return res.blob();
    })
    .then((blob) => new File([blob], name, { type: type || blob.type }))
    .catch((err) => {
      console.warn('dataUrlToFile failed:', err);
      throw err;
    });
}

/**
 * Normalize raw song data into Song objects
 * @param {Array<Object>} data
 * @returns {Song[]}
 */
export function normaliseSongs(data) {
  if (!Array.isArray(data)) throw new Error('The song list must be an array.');
  const usedIds = new Set();
  return data.reduce((result, raw, index) => {
    if (!raw || typeof raw !== 'object' || !String(raw.file || '').trim()) return result;
    const baseId = String(raw.id || `song-${index + 1}`).trim() || `song-${index + 1}`;
    let id = baseId;
    let suffix = 2;
    while (usedIds.has(id)) id = `${baseId}-${suffix++}`;
    usedIds.add(id);
    result.push({
      id,
      title: String(raw.title || `Untitled track ${index + 1}`).trim(),
      artist: String(raw.artist || 'Unknown artist').trim(),
      file: String(raw.file).trim(),
      duration: String(raw.duration || DEFAULT_DURATION).trim(),
      cover: String(raw.cover || '').trim(),
      lyrics: String(raw.lyrics || '').trim(),
      source: 'starter',
    });
    return result;
  }, []);
}
