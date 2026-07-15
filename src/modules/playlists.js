// src/modules/playlists.js
import { state } from './state.js';
import { getSongById } from './songs.js';
import { makeSongId } from './utils.js';
import { savePlaylists as savePlaylistsStorage } from './storage.js';
import { renderAll, scheduleRenderAll } from './ui.js';
import { showToast } from './toast.js'; // added

export function createPlaylist() {
  const input = document.getElementById('playlist-name');
  const name = input.value.trim().replace(/\s+/g, ' ');
  if (!name) {
    input.focus();
    showToast('Please enter a playlist name.', 'error');
    return;
  }

  // Check for duplicate names (case-insensitive)
  if (state.playlists.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    showToast('A playlist with that name already exists.', 'error');
    return;
  }

  state.playlists.push({ id: makeSongId('playlist'), name, songIds: [] });
  input.value = '';
  savePlaylistsStorage();
  renderAll();
  document.dispatchEvent(new CustomEvent('playlistChanged'));
  showToast(`Created "${name}".`, 'success');
}

export function deletePlaylist(id) {
  const playlist = state.playlists.find((p) => p.id === id);
  if (!playlist || !window.confirm(`Delete “${playlist.name}”?`)) return;
  state.playlists = state.playlists.filter((p) => p.id !== id);
  if (state.activePlaylistId === id) state.activePlaylistId = null;
  savePlaylistsStorage();
  renderAll();
  showToast(`Deleted “${playlist.name}”.`, 'info');
}

export function reorderActivePlaylist(movedId, beforeId) {
  const playlist = state.playlists.find((p) => p.id === state.activePlaylistId);
  if (!playlist) return;
  const from = playlist.songIds.indexOf(movedId);
  const to = playlist.songIds.indexOf(beforeId);
  if (from < 0 || to < 0) return;
  playlist.songIds.splice(from, 1);
  playlist.songIds.splice(to, 0, movedId);
  savePlaylistsStorage();
  renderAll();
}

export function reorderPlaylists(movedId, beforeId) {
  const from = state.playlists.findIndex((p) => p.id === movedId);
  const to = state.playlists.findIndex((p) => p.id === beforeId);
  if (from < 0 || to < 0 || from === to) return;
  const [moved] = state.playlists.splice(from, 1);
  state.playlists.splice(to, 0, moved);
  savePlaylistsStorage();
  scheduleRenderAll();
}

export function openPlaylistPicker(songId) {
  if (!state.playlists.length) {
    showToast('Create a playlist first, then add tracks.', 'info');
    document.getElementById('playlist-name').focus();
    return;
  }
  const song = getSongById(songId);
  if (!song) return;
  document.getElementById('playlist-picker-track').textContent = `${song.title} — ${song.artist}`;
  const container = document.getElementById('playlist-picker-options');
  container.replaceChildren();
  state.playlists.forEach((playlist) => {
    const included = playlist.songIds.includes(songId);
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'picker-option';
    const name = document.createElement('span');
    name.textContent = playlist.name;
    const stateLabel = document.createElement('span');
    stateLabel.className = 'picker-state';
    stateLabel.textContent = included ? 'Remove' : 'Add';
    option.append(name, stateLabel);
    option.addEventListener('click', () => {
      if (included) playlist.songIds = playlist.songIds.filter((id) => id !== songId);
      else playlist.songIds.push(songId);
      savePlaylistsStorage();
      renderAll();
      openPlaylistPicker(songId); // refresh list
    });
    container.appendChild(option);
  });
  document.getElementById('playlist-picker').showModal();
}

export function showAllSongs() {
  state.activePlaylistId = null;
  savePlaylistsStorage();
  renderAll();
}
