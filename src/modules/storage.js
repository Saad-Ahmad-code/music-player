import { state } from './state.js';
import { STORAGE, MAX_RECENT_ITEMS, DB_NAME, DB_STORE } from './constants.js';
import { notify } from './store.js';

let uploadDatabasePromise = null;

export function getStored(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function setStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function openUploadDatabase() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB unavailable.'));
  if (uploadDatabasePromise) return uploadDatabasePromise;
  uploadDatabasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(DB_STORE))
        request.result.createObjectStore(DB_STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return uploadDatabasePromise;
}

export async function getUploadedRecords() {
  try {
    const db = await openUploadDatabase();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch (error) {
    console.warn('Could not read added songs:', error);
    return [];
  }
}

export async function saveUploadedRecord(record) {
  if (!record || !record.id || !record.audioFile) {
    console.warn('Invalid record for saving');
    return false;
  }
  try {
    const db = await openUploadDatabase();
    await new Promise((resolve, reject) => {
      const req = db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return true;
  } catch (error) {
    console.warn('Could not save added song:', error);
    return false;
  }
}

export async function deleteUploadedRecord(id) {
  try {
    const db = await openUploadDatabase();
    await new Promise((resolve, reject) => {
      const req = db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (error) {
    console.warn('Could not delete uploaded song:', error);
  }
}

export async function clearUploadedRecords() {
  try {
    const db = await openUploadDatabase();
    await new Promise((resolve, reject) => {
      const req = db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (error) {
    console.warn('Could not clear added songs:', error);
  }
}

export function saveFavorites() {
  setStored(STORAGE.favorites, state.favoriteIds);
  notify('favorites', state.favoriteIds);
}

export function savePlaylists() {
  setStored(STORAGE.playlists, state.playlists);
  setStored(STORAGE.activePlaylist, state.activePlaylistId);
  notify('playlists', state.playlists);
  document.dispatchEvent(new CustomEvent('playlistChanged'));
}

export function saveOverrides() {
  setStored(STORAGE.overrides, state.trackOverrides);
}

export function saveRecents() {
  setStored(STORAGE.recent, state.recentlyPlayed.slice(0, MAX_RECENT_ITEMS));
  notify('recent', state.recentlyPlayed);
}

export function saveQueue() {
  setStored(STORAGE.queue, state.tempQueue);
}
