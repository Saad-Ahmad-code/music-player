import { state } from './state.js';
import { STORAGE } from './constants.js';
import { getStored } from './storage.js';
import { makeSongId, normaliseSongs } from './utils.js';

export function applyTrackOverrides(song) {
  const override = state.trackOverrides[song.id];
  return override ? { ...song, ...override } : { ...song };
}

export function getSongById(id) {
  return state.songs.find((song) => song.id === id);
}

export function getCurrentSong() {
  return state.songs[state.currentIndex];
}

export function getActivePlaylist() {
  const playlist = state.playlists.find((item) => item.id === state.activePlaylistId) || null;
  if (!playlist) state.activePlaylistId = null;
  return playlist;
}

export function getVisibleSongs() {
  const playlist = getActivePlaylist();
  const source = playlist ? playlist.songIds.map(getSongById).filter(Boolean) : state.songs;

  const searchInput = document.getElementById('search');
  if (!searchInput) return source;

  const query = searchInput.value.trim().toLowerCase();
  if (!query) return source;

  return source.filter(
    (song) => song.title.toLowerCase().includes(query) || song.artist.toLowerCase().includes(query)
  );
}

export function getPlaybackSequence() {
  if (!state.songs || !state.songs.length) return [];
  if (state.tempQueue.length > 0) {
    const currentSong = getCurrentSong();
    const queueSongs = state.tempQueue.map((id) => getSongById(id)).filter(Boolean);
    if (currentSong && !state.tempQueue.includes(currentSong.id)) {
      return [currentSong, ...queueSongs];
    }
    return queueSongs.length ? queueSongs : state.songs;
  }
  const playlist = getActivePlaylist();
  if (!playlist) return state.songs;
  const playlistSongs = playlist.songIds.map(getSongById).filter(Boolean);
  const currentSong = getCurrentSong();
  return currentSong && playlistSongs.some((s) => s.id === currentSong.id)
    ? playlistSongs
    : state.songs;
}

export function createRuntimeUploadedSong(record) {
  if (!record || !record.audioFile) return null;
  return {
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
}

export function uploadedRecordFromSong(song) {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    duration: song.duration,
    cover: song.cover || '',
    lyrics: song.lyrics || '',
    audioFile: song.audioFile,
  };
}

export async function loadSongsData() {
  // 1. Try reading the local inline script data first to prevent unnecessary network calls
  const inlineElement = document.getElementById('songs-data');
  if (inlineElement) {
    try {
      const data = JSON.parse(inlineElement.textContent);
      if (Array.isArray(data)) {
        const mapped = data.map((song) => ({
          ...song,
          lyrics: String(song.lyrics || '').replace(/\\n/g, '\n'),
        }));
        return normaliseSongs(mapped);
      }
    } catch (e) {
      console.warn('Inline data parsing failed, falling back to fetch:', e);
    }
  }

  // 2. Fetch from the server only if the inline element is missing or fails to parse
  try {
    const response = await fetch('songs.json', { cache: 'no-store' });
    if (response.ok) {
      return normaliseSongs(await response.json());
    }
  } catch (err) {
    console.error('Failed to load songs data from network:', err);
  }

  return [];
}

export function loadPersistentData() {
  state.favoriteIds = getStored(STORAGE.favorites, []);
  state.recentlyPlayed = getStored(STORAGE.recent, []);
  state.playlists = getStored(STORAGE.playlists, []);
  state.trackOverrides = getStored(STORAGE.overrides, {});
  state.activePlaylistId = getStored(STORAGE.activePlaylist, null);
  state.tempQueue = getStored(STORAGE.queue, []);
  if (!Array.isArray(state.favoriteIds)) state.favoriteIds = [];
  if (!Array.isArray(state.recentlyPlayed)) state.recentlyPlayed = [];
  if (!Array.isArray(state.playlists)) state.playlists = [];
  if (!state.trackOverrides || typeof state.trackOverrides !== 'object') state.trackOverrides = {};
  state.playlists = state.playlists
    .filter((item) => item && typeof item.name === 'string' && Array.isArray(item.songIds))
    .map((item) => ({
      id: String(item.id || makeSongId('playlist')),
      name: item.name.slice(0, 50),
      songIds: [...new Set(item.songIds.map(String))],
    }));
}

let rebuildCallback = null;
export function setRebuildCallback(cb) {
  rebuildCallback = cb;
}

export function rebuildSongLibrary(preserveSongId, loadAudio = false) {
  if (typeof rebuildCallback === 'function') rebuildCallback(preserveSongId, loadAudio);
  else console.warn('rebuild callback not set');
}
