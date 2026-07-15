import { state } from './state.js';
import { getSongById, rebuildSongLibrary } from './songs.js';
import { showToast } from './toast.js';
import { savePlaylists } from './storage.js';
import { makeSongId } from './utils.js';
import { renderAll } from './rendering.js';

const STORAGE_KEY = 'musicPlayer.sharedPlaylists';
const IMPORTED_SONGS_KEY = 'musicPlayer.importedSongs';
const SYNC_CHANNEL = 'music-player-sync';

export function getSharedPlaylists() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveSharedPlaylists(playlists) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(playlists));
  } catch {}
}

export function createSharedPlaylist(playlistId) {
  const playlist = state.playlists.find((p) => p.id === playlistId);
  if (!playlist) {
    showToast('Playlist not found.', 'error');
    return null;
  }

  const existing = getSharedPlaylists().find((p) => p.playlistId === playlistId);
  if (existing) {
    showToast('This playlist is already shared.', 'info');
    return existing.id;
  }

  const songs = playlist.songIds.map((id) => getSongById(id)).filter(Boolean);
  if (!songs.length) {
    showToast('Cannot share an empty playlist.', 'error');
    return null;
  }

  const shareId = makeSongId('share');

  const shared = {
    id: shareId,
    playlistId: playlist.id,
    name: playlist.name,
    songIds: playlist.songIds.slice(),
    songs: songs.map((song) => ({
      id: song.id,
      title: song.title,
      artist: song.artist,
      duration: song.duration,
      cover: song.cover || '',
      source: song.source || 'starter',
    })),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    fileMap: songs.reduce((acc, song) => {
      if (song.source === 'starter' && song.file) {
        acc[song.id] = song.file;
      }
      return acc;
    }, {}),
  };

  const allShared = getSharedPlaylists();
  allShared.push(shared);
  saveSharedPlaylists(allShared);
  broadcastSync({ type: 'shared-created', data: shared });

  return shareId;
}

export function getSharedPlaylist(shareId) {
  const allShared = getSharedPlaylists();
  return allShared.find((p) => p.id === shareId) || null;
}

export function deleteSharedPlaylist(shareId) {
  const allShared = getSharedPlaylists().filter((p) => p.id !== shareId);
  saveSharedPlaylists(allShared);
  broadcastSync({ type: 'shared-deleted', data: { id: shareId } });
}

export function updateSharedPlaylist(shareId) {
  const allShared = getSharedPlaylists();
  const index = allShared.findIndex((p) => p.id === shareId);
  if (index < 0) return;

  const shared = allShared[index];
  const playlist = state.playlists.find((p) => p.id === shared.playlistId);
  if (!playlist) {
    allShared.splice(index, 1);
    saveSharedPlaylists(allShared);
    return;
  }

  const songs = playlist.songIds.map((id) => getSongById(id)).filter(Boolean);
  shared.songIds = playlist.songIds.slice();
  shared.songs = songs.map((song) => ({
    id: song.id,
    title: song.title,
    artist: song.artist,
    duration: song.duration,
    cover: song.cover || '',
    source: song.source || 'starter',
  }));
  shared.updatedAt = new Date().toISOString();
  shared.fileMap = songs.reduce((acc, song) => {
    if (song.source === 'starter' && song.file) {
      acc[song.id] = song.file;
    }
    return acc;
  }, {});

  allShared[index] = shared;
  saveSharedPlaylists(allShared);
  broadcastSync({ type: 'shared-updated', data: shared });

  return shared;
}

function saveImportedSong(song) {
  try {
    const songs = JSON.parse(localStorage.getItem(IMPORTED_SONGS_KEY) || '[]');
    if (!songs.some((s) => s.id === song.id)) {
      songs.push(song);
      localStorage.setItem(IMPORTED_SONGS_KEY, JSON.stringify(songs));
    }
  } catch {}
}

export function loadImportedSongs() {
  try {
    return JSON.parse(localStorage.getItem(IMPORTED_SONGS_KEY) || '[]');
  } catch {
    return [];
  }
}

export function getShareUrl(shareId) {
  const base = window.location.href.split('?')[0];
  return `${base}?playlist=${shareId}`;
}

export function importSharedPlaylist(shareId, mergeIntoLibrary = true) {
  const shared = getSharedPlaylist(shareId);
  if (!shared) {
    showToast('This shared playlist no longer exists.', 'error');
    return false;
  }

  const existing = state.playlists.find((p) => p.id === shared.playlistId);
  if (existing) {
    showToast(`"${shared.name}" is already in your library.`, 'info');
    return true;
  }

  const importedSongIds = [];

  for (const songData of shared.songs) {
    const existingSong = state.songs.find(
      (s) => s.title === songData.title && s.artist === songData.artist
    );

    let songId;
    if (existingSong) {
      songId = existingSong.id;
    } else if (mergeIntoLibrary) {
      const newId = makeSongId('imported');
      const newSong = {
        id: newId,
        title: songData.title,
        artist: songData.artist,
        duration: songData.duration,
        cover: songData.cover || '',
        file: null,
        audioFile: null,
        source: 'uploaded',
      };
      state.uploadedSongs.push(newSong);
      saveImportedSong(newSong);
      songId = newId;
    } else {
      const found = state.songs.find((s) => s.id === songData.id);
      songId = found ? songData.id : null;
    }

    if (songId) {
      importedSongIds.push(songId);
    }
  }

  if (!importedSongIds.length) {
    showToast('Could not import any songs from this playlist.', 'error');
    return false;
  }

  const newPlaylist = {
    id: makeSongId('playlist'),
    name: `${shared.name} (shared)`,
    songIds: importedSongIds,
  };

  state.playlists.push(newPlaylist);
  savePlaylists();
  rebuildSongLibrary(state.currentIndex, false);
  renderAll();

  showToast(`Imported "${shared.name}" with ${importedSongIds.length} songs.`, 'success');

  state.activePlaylistId = newPlaylist.id;
  savePlaylists();
  renderAll();

  return true;
}

let syncChannel = null;

function getSyncChannel() {
  if (!syncChannel) {
    try {
      syncChannel = new BroadcastChannel(SYNC_CHANNEL);
      syncChannel.onmessage = (event) => {
        handleSyncMessage(event.data);
      };
    } catch (e) {
      console.warn('BroadcastChannel not supported:', e);
    }
  }
  return syncChannel;
}

function broadcastSync(message) {
  const channel = getSyncChannel();
  if (channel) {
    try {
      channel.postMessage(message);
    } catch (e) {}
  }
}

function handleSyncMessage(message) {
  if (!message || !message.type) return;

  switch (message.type) {
    case 'shared-created':
    case 'shared-updated':
      renderSharedPlaylistsUI();
      break;
    case 'shared-deleted':
      renderSharedPlaylistsUI();
      break;
    case 'playlist-changed': {
      const allShared = getSharedPlaylists();
      const changed = allShared.find((p) => p.playlistId === message.data.playlistId);
      if (changed) {
        updateSharedPlaylist(changed.id);
      }
      break;
    }
  }
}

export function initSharedSync() {
  getSyncChannel();
  document.addEventListener('playlistChanged', (e) => {
    broadcastSync({
      type: 'playlist-changed',
      data: { playlistId: e.detail?.playlistId },
    });
  });
}

export function checkForSharedPlaylistInURL() {
  const params = new URLSearchParams(window.location.search);
  const shareId = params.get('playlist');

  if (shareId) {
    const shared = getSharedPlaylist(shareId);
    if (shared) {
      setTimeout(() => {
        promptImportSharedPlaylist(shareId);
      }, 500);
      return shareId;
    } else {
      showToast('This shared playlist could not be found.', 'error');
    }
  }
  return null;
}

function promptImportSharedPlaylist(shareId) {
  const shared = getSharedPlaylist(shareId);
  if (!shared) return;

  const existing = state.playlists.find((p) => p.id === shared.playlistId);
  if (existing) {
    showToast(`"${shared.name}" is already in your library.`, 'info');
    return;
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'app-dialog';

  const dHead = document.createElement('div');
  dHead.className = 'dialog-heading';
  const dH2 = document.createElement('h2');
  dH2.textContent = 'Shared Playlist';
  dHead.appendChild(dH2);
  const dClose = document.createElement('button');
  dClose.className = 'icon-btn close-shared-dialog';
  dClose.type = 'button';
  dClose.textContent = '\u00D7';
  dHead.appendChild(dClose);
  dialog.appendChild(dHead);

  const dBody = document.createElement('div');
  dBody.style.cssText = 'margin: 12px 0;';
  const nameP = document.createElement('p');
  const nameStrong = document.createElement('strong');
  nameStrong.textContent = shared.name;
  nameP.appendChild(nameStrong);
  dBody.appendChild(nameP);
  const metaP = document.createElement('p');
  metaP.style.cssText = 'color: var(--muted); font-size: 0.85rem;';
  metaP.textContent = `${shared.songs.length} songs \u00B7 Created ${new Date(shared.createdAt).toLocaleDateString()}`;
  dBody.appendChild(metaP);
  const songList = document.createElement('div');
  songList.style.cssText =
    'margin-top: 8px; max-height: 200px; overflow-y: auto; background: var(--surface-soft); border-radius: 8px; padding: 8px;';
  shared.songs.slice(0, 10).forEach((s) => {
    const row = document.createElement('div');
    row.style.cssText =
      'display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px solid var(--border); font-size: 0.85rem;';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = s.title;
    row.appendChild(titleSpan);
    const artistSpan = document.createElement('span');
    artistSpan.style.cssText = 'color: var(--muted);';
    artistSpan.textContent = s.artist;
    row.appendChild(artistSpan);
    songList.appendChild(row);
  });
  if (shared.songs.length > 10) {
    const more = document.createElement('div');
    more.style.cssText = 'color: var(--muted); font-size: 0.8rem; padding: 4px 0;';
    more.textContent = `+ ${shared.songs.length - 10} more`;
    songList.appendChild(more);
  }
  dBody.appendChild(songList);
  dialog.appendChild(dBody);

  const dActions = document.createElement('div');
  dActions.className = 'dialog-actions';
  const importBtn = document.createElement('button');
  importBtn.id = 'shared-import-btn';
  importBtn.className = 'control-btn';
  importBtn.type = 'button';
  importBtn.textContent = 'Import playlist';
  dActions.appendChild(importBtn);
  const cancelBtn = document.createElement('button');
  cancelBtn.id = 'shared-cancel-btn';
  cancelBtn.className = 'secondary-btn';
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancel';
  dActions.appendChild(cancelBtn);
  dialog.appendChild(dActions);

  document.body.appendChild(dialog);

  dialog.querySelector('.close-shared-dialog').addEventListener('click', () => {
    dialog.close();
    dialog.remove();
  });

  dialog.querySelector('#shared-cancel-btn').addEventListener('click', () => {
    dialog.close();
    dialog.remove();
  });

  dialog.querySelector('#shared-import-btn').addEventListener('click', () => {
    importSharedPlaylist(shareId);
    dialog.close();
    dialog.remove();
    const url = new URL(window.location);
    url.searchParams.delete('playlist');
    window.history.replaceState({}, '', url);
  });

  dialog.addEventListener('close', () => {
    dialog.remove();
  });

  dialog.showModal();
}

export function renderSharedPlaylistsUI() {
  const container = document.getElementById('shared-playlists-container');
  if (!container) return;

  const allShared = getSharedPlaylists();

  container.innerHTML = '';

  if (!allShared.length) {
    container.innerHTML = `
      <div style="color: var(--muted); font-size: 0.9rem; padding: 12px 0;">
        No shared playlists yet. Share a playlist to get started.
      </div>
    `;
    return;
  }

  const list = document.createElement('div');
  list.style.cssText = 'display: flex; flex-direction: column; gap: 8px;';

  allShared.forEach((shared) => {
    const card = document.createElement('div');
    card.className = 'shared-playlist-card';
    card.style.cssText = `
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 14px;
      transition: border-color 0.2s;
    `;
    card.addEventListener('mouseenter', () => {
      card.style.borderColor = 'var(--primary)';
    });
    card.addEventListener('mouseleave', () => {
      card.style.borderColor = 'var(--border)';
    });

    const info = document.createElement('div');
    info.className = 'shared-info';
    info.style.cssText = 'display: flex; align-items: center; gap: 12px; flex-wrap: wrap; flex: 1;';

    const name = document.createElement('span');
    name.className = 'shared-name';
    name.textContent = shared.name;

    const count = document.createElement('span');
    count.className = 'shared-count';
    count.textContent = `${shared.songs.length} songs`;

    const date = document.createElement('span');
    date.className = 'shared-date';
    date.textContent = `Created ${new Date(shared.createdAt).toLocaleDateString()}`;

    info.append(name, count, date);

    const actions = document.createElement('div');
    actions.className = 'shared-actions';
    actions.style.cssText = 'display: flex; gap: 4px; align-items: center;';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'text-btn';
    copyBtn.textContent = '🔗';
    copyBtn.title = 'Copy share link';
    copyBtn.addEventListener('click', () => {
      const url = getShareUrl(shared.id);
      navigator.clipboard
        .writeText(url)
        .then(() => {
          showToast('Share link copied to clipboard!', 'success');
        })
        .catch(() => {
          const input = document.createElement('input');
          input.value = url;
          document.body.appendChild(input);
          input.select();
          document.execCommand('copy');
          input.remove();
          showToast('Share link copied!', 'success');
        });
    });

    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'text-btn';
    viewBtn.textContent = '👁';
    viewBtn.title = 'View/Import';
    viewBtn.addEventListener('click', () => {
      promptImportSharedPlaylist(shared.id);
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'text-btn';
    deleteBtn.textContent = '×';
    deleteBtn.style.color = 'var(--danger)';
    deleteBtn.title = 'Delete shared playlist';
    deleteBtn.addEventListener('click', () => {
      if (confirm(`Delete the shared playlist "${shared.name}"?`)) {
        deleteSharedPlaylist(shared.id);
        renderSharedPlaylistsUI();
        showToast(`Deleted shared playlist.`, 'info');
      }
    });

    actions.append(copyBtn, viewBtn, deleteBtn);
    card.append(info, actions);
    list.appendChild(card);
  });

  container.appendChild(list);
}
