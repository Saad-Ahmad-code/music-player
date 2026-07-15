import { state } from './state.js';
import {
  getSongById,
  getCurrentSong,
  getVisibleSongs,
  getPlaybackSequence,
  getActivePlaylist,
} from './songs.js';
import { formatPlayedTime, durationToSeconds, formatTotalDuration } from './utils.js';
import { DEFAULT_COVER, QUEUE_DISPLAY_COUNT, RECENT_DISPLAY_COUNT } from './constants.js';
import { updateLyricsSync, resetLyrics, setTimedLyrics, hasLyrics } from './lyrics.js';
import { showToast } from './toast.js';
import { getGainDisplay, canAnalyse } from './replaygain.js';
import { saveQueue } from './storage.js';
import {
  createSharedPlaylist,
  getShareUrl,
  getSharedPlaylists,
  renderSharedPlaylistsUI,
} from './shared-playlists.js';

// Lazy load images using Intersection Observer
const imageObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        const img = entry.target;
        if (img.dataset.src) {
          img.src = img.dataset.src;
          img.removeAttribute('data-src');
        }
        imageObserver.unobserve(img);
      }
    });
  },
  { rootMargin: '50px' }
);

function observeLazyImage(img) {
  if (img.dataset.src) {
    imageObserver.observe(img);
  }
}

function createLazyImage(src, alt = '') {
  const img = document.createElement('img');
  img.dataset.src = src || DEFAULT_COVER;
  img.src =
    'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"%3E%3C/svg%3E';
  img.classList.add('lazy-img');
  img.alt = alt;
  img.loading = 'lazy';
  observeLazyImage(img);
  return img;
}

let activeDraggedSongId = null;

// Row element pool for virtual scrolling optimization
const rowPool = [];

function getPooledRow() {
  if (rowPool.length > 0) {
    return rowPool.pop();
  }
  const row = document.createElement('article');
  row.className = 'song';
  row.tabIndex = 0;
  return row;
}

let toggleFavoriteFn,
  openPlaylistPickerFn,
  reorderActivePlaylistFn,
  deletePlaylistFn,
  savePlaylistsFn,
  removeUploadedSongFn,
  openTrackEditorFn,
  playSongFn,
  reorderPlaylistsFn;

export function setUIExternalDeps(deps) {
  toggleFavoriteFn = deps.toggleFavorite;
  openPlaylistPickerFn = deps.openPlaylistPicker;
  reorderActivePlaylistFn = deps.reorderActivePlaylist;
  deletePlaylistFn = deps.deletePlaylist;
  savePlaylistsFn = deps.savePlaylists;
  removeUploadedSongFn = deps.removeUploadedSong;
  openTrackEditorFn = deps.openTrackEditor;
  playSongFn = deps.playSong;
  reorderPlaylistsFn = deps.reorderPlaylists;
}

export function emptyMessage(text) {
  const el = document.createElement('p');
  el.className = 'empty-message';
  el.textContent = text;
  return el;
}

export function makeSongActions(song) {
  const actions = document.createElement('div');
  actions.className = 'song-actions';
  const createAction = (label, className, onClick) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.textContent = label;
    btn.setAttribute('aria-label', `${label} ${song.title}`);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  };
  const isFav = state.favoriteIds.includes(song.id);
  const fav = createAction(isFav ? '★' : '☆', 'favorite-btn', () => toggleFavoriteFn(song.id));
  fav.classList.toggle('is-favorite', isFav);
  fav.title = isFav ? 'Remove from favorites' : 'Add to favorites';
  actions.appendChild(fav);
  actions.appendChild(
    createAction('+ List', 'playlist-song-btn', () => openPlaylistPickerFn(song.id))
  );
  actions.appendChild(createAction('Edit', 'edit-song-btn', () => openTrackEditorFn(song.id)));

  const download = document.createElement('a');
  download.className = 'download-btn';
  download.href = song.file;
  const ext = song.file ? song.file.split('.').pop().split('?')[0] : 'mp3';
  download.download = `${song.title}.${ext}`;
  download.textContent = '↓';
  download.title = `Download ${song.title}`;
  download.setAttribute('aria-label', download.title);
  download.addEventListener('click', (e) => e.stopPropagation());
  actions.appendChild(download);

  if (song.source === 'uploaded') {
    actions.appendChild(
      createAction('Remove', 'remove-song-btn', () => removeUploadedSongFn(song.id))
    );
  }
  return actions;
}

export function setupDragReordering(row, songId) {
  row.addEventListener('dragstart', (e) => {
    activeDraggedSongId = songId;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', songId);
    row.classList.add('dragging');
  });
  row.addEventListener('dragend', () => {
    activeDraggedSongId = null;
    row.classList.remove('dragging');
    document.querySelectorAll('.song.drag-over').forEach((el) => el.classList.remove('drag-over'));
  });
  row.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (activeDraggedSongId && activeDraggedSongId !== songId) {
      row.classList.add('drag-over');
    }
  });
  row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
  row.addEventListener('drop', (e) => {
    e.preventDefault();
    row.classList.remove('drag-over');
    const droppedId = e.dataTransfer.getData('text/plain') || activeDraggedSongId;
    if (droppedId && droppedId !== songId) {
      reorderActivePlaylistFn(droppedId, songId);
    }
    activeDraggedSongId = null;
  });
}

export function makeSongRow(song, allowReorder = false) {
  if (!song) {
    const empty = document.createElement('div');
    empty.className = 'song empty';
    empty.textContent = 'Song not found';
    return empty;
  }
  const index = state.songs.findIndex((item) => item.id === song.id);
  if (index === -1) {
    const empty = document.createElement('div');
    empty.className = 'song empty';
    empty.textContent = `"${song.title}" not found`;
    return empty;
  }
  const row = getPooledRow();
  row.dataset.songId = song.id;
  row.draggable = allowReorder;
  row.classList.toggle('active', index === state.currentIndex);

  // Remove existing listeners to avoid duplicates
  row.onclick = null;
  row.onkeydown = null;

  row.onclick = () => {
    if (typeof playSongFn === 'function') playSongFn(index);
  };
  row.onkeydown = (e) => {
    if (e.key === 'Enter' && typeof playSongFn === 'function') playSongFn(index);
  };
  if (allowReorder) setupDragReordering(row, song.id);
  if (allowReorder) row.style.margin = '0';

  const info = document.createElement('div');
  info.className = 'song-info';
  const title = document.createElement('div');
  title.className = 'song-title';
  title.textContent = song.title;
  const artist = document.createElement('div');
  artist.className = 'song-artist';
  artist.textContent = song.artist;
  info.append(title, artist);
  if (song.source === 'uploaded') {
    const source = document.createElement('div');
    source.className = 'song-source';
    source.textContent = 'Added file';
    info.appendChild(source);
  }
  const duration = document.createElement('div');
  duration.className = 'song-duration';
  duration.textContent = song.duration;

  const gainInfo = document.createElement('div');
  gainInfo.className = 'song-gain';
  if (canAnalyse(song)) {
    const display = getGainDisplay(song);
    gainInfo.textContent = display !== '—' ? `🔊 ${display}` : '⏳';
    gainInfo.title = `Volume normalization: ${display}`;
  } else {
    gainInfo.textContent = '—';
    gainInfo.style.opacity = '0.3';
  }

  row.append(info, duration, gainInfo, makeSongActions(song));
  return row;
}

export function updateSongRowFavorite(songId) {
  const row = document.querySelector(`.song[data-song-id="${songId}"]`);
  if (!row) return;
  const favBtn = row.querySelector('.favorite-btn');
  if (!favBtn) return;
  const isFav = state.favoriteIds.includes(songId);
  favBtn.textContent = isFav ? '★' : '☆';
  favBtn.classList.toggle('is-favorite', isFav);
  favBtn.title = isFav ? 'Remove from favorites' : 'Add to favorites';
}

export function updatePlayPauseButtons() {
  document.getElementById('play-pause-btn').textContent = state.isPlaying ? 'Pause' : 'Play';
  updateMiniPlayer();
}

export function updateAlbumArtAnimation() {
  document.getElementById('album-art').classList.toggle('playing', state.isPlaying);
  document.querySelector('.playing-indicator').classList.toggle('hidden', !state.isPlaying);
  updateMiniPlayer();
}

export function updateMiniPlayer() {
  const btn = document.getElementById('mini-play-btn');
  btn.textContent = state.isPlaying ? 'Pause' : 'Play';
  btn.setAttribute('aria-label', state.isPlaying ? 'Pause' : 'Play');
}

export function updateNowPlaying() {
  const song = getCurrentSong();
  const card = document.getElementById('now-playing-card');
  const mini = document.getElementById('mini-player');
  if (!song) {
    card.hidden = true;
    mini.hidden = true;
    return;
  }
  const cover = song.cover || DEFAULT_COVER;
  const art = document.getElementById('album-art');
  art.style.opacity = '0';
  art.dataset.src = cover;
  art.alt = `${song.title} cover`;
  art.onload = () => {
    art.style.opacity = '1';
  };
  art.onerror = () => {
    art.onerror = null;
    art.src = DEFAULT_COVER;
    art.style.opacity = '1';
  };
  observeLazyImage(art);
  document.getElementById('now-playing-title').textContent = song.title;
  document.getElementById('now-playing-artist').textContent = song.artist;
  const miniCover = document.getElementById('mini-cover');
  miniCover.style.opacity = '0';
  miniCover.dataset.src = cover;
  miniCover.alt = '';
  miniCover.onload = () => {
    miniCover.style.opacity = '1';
  };
  miniCover.onerror = () => {
    miniCover.onerror = null;
    miniCover.src = DEFAULT_COVER;
    miniCover.style.opacity = '1';
  };
  observeLazyImage(miniCover);
  document.getElementById('mini-title').textContent = song.title;
  document.getElementById('mini-artist').textContent = song.artist;
  card.hidden = false;
  mini.hidden = false;
  updateMiniPlayer();

  const lyricsDisplay = document.getElementById('lyrics-display');
  if (song.lyrics) {
    setTimedLyrics(song.id, song.lyrics);
    if (hasLyrics()) {
      lyricsDisplay.classList.remove('hidden');
      updateLyricsSync(true);
    } else {
      lyricsDisplay.classList.add('hidden');
      resetLyrics();
    }
  } else {
    lyricsDisplay.classList.add('hidden');
    resetLyrics();
  }
}

let lastActiveSongId = null;

export function highlightCurrentSong() {
  const current = getCurrentSong();
  const currentId = current?.id;
  if (currentId === lastActiveSongId) return;
  lastActiveSongId = currentId;
  document.querySelectorAll('.song.active').forEach((row) => row.classList.remove('active'));
  if (currentId) {
    const activeRow = document.querySelector(`.song[data-song-id="${currentId}"]`);
    if (activeRow) {
      activeRow.classList.add('active');
    }
  }
}

export function updatePlaylistSummary(displayedSongs) {
  const playlist = getActivePlaylist();
  const totalDuration = displayedSongs.reduce(
    (sum, song) => sum + durationToSeconds(song.duration),
    0
  );
  const searchInput = document.getElementById('search');
  const query = searchInput ? searchInput.value.trim() : '';
  document.getElementById('playlist-title').textContent = playlist ? playlist.name : 'Library';
  document.getElementById('playlist-summary').textContent =
    query && playlist
      ? `${displayedSongs.length} of ${playlist.songIds.length} track${playlist.songIds.length === 1 ? '' : 's'} · ${formatTotalDuration(totalDuration)}`
      : `${displayedSongs.length} track${displayedSongs.length === 1 ? '' : 's'} · ${formatTotalDuration(totalDuration)}${playlist ? ' · drag to reorder' : ''}`;
  document.getElementById('show-all-songs-btn').hidden = !playlist;
}

function getSortedSongs(songs) {
  const sortSelect = document.getElementById('sort-selector');
  const sortKey = sortSelect ? sortSelect.value : 'default';
  const searchInput = document.getElementById('search');
  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
  const sorted = [...songs];

  if (query && sortKey === 'default') {
    sorted.sort((a, b) => {
      const aTitle = a.title.toLowerCase();
      const bTitle = b.title.toLowerCase();
      const aArtist = a.artist.toLowerCase();
      const bArtist = b.artist.toLowerCase();

      const aExactTitle = aTitle === query;
      const bExactTitle = bTitle === query;
      const aStartTitle = !aExactTitle && aTitle.startsWith(query);
      const bStartTitle = !bExactTitle && bTitle.startsWith(query);
      const aExactArtist = aArtist === query;
      const bExactArtist = bArtist === query;
      const aStartArtist = !aExactArtist && aArtist.startsWith(query);
      const bStartArtist = !bExactArtist && bArtist.startsWith(query);

      const aScore =
        (aExactTitle ? 5 : 0) +
        (aStartTitle ? 3 : 0) +
        (aExactArtist ? 2 : 0) +
        (aStartArtist ? 1 : 0);
      const bScore =
        (bExactTitle ? 5 : 0) +
        (bStartTitle ? 3 : 0) +
        (bExactArtist ? 2 : 0) +
        (bStartArtist ? 1 : 0);

      return bScore - aScore;
    });
    return sorted;
  }

  switch (sortKey) {
    case 'title-asc':
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case 'title-desc':
      sorted.sort((a, b) => b.title.localeCompare(a.title));
      break;
    case 'artist-asc':
      sorted.sort((a, b) => a.artist.localeCompare(b.artist));
      break;
    case 'artist-desc':
      sorted.sort((a, b) => b.artist.localeCompare(a.artist));
      break;
    case 'duration-asc':
      sorted.sort((a, b) => durationToSeconds(a.duration) - durationToSeconds(b.duration));
      break;
    case 'duration-desc':
      sorted.sort((a, b) => durationToSeconds(b.duration) - durationToSeconds(a.duration));
      break;
    default:
      break;
  }
  return sorted;
}

export function renderPlaylistView() {
  const container = document.getElementById('playlist');
  const visibleSongs = getVisibleSongs();
  const query = document.getElementById('search').value.trim();

  const headerRow = document.createElement('div');
  headerRow.className = 'playlist-header-controls';
  headerRow.style.cssText =
    'display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 12px;';

  const summary = document.createElement('span');
  const playlist = getActivePlaylist();
  const totalDuration = visibleSongs.reduce((sum, s) => sum + durationToSeconds(s.duration), 0);
  const totalSongs = playlist ? playlist.songIds.length : state.songs.length;
  summary.textContent = query
    ? `${visibleSongs.length} of ${totalSongs} track${totalSongs === 1 ? '' : 's'} · ${formatTotalDuration(totalDuration)}`
    : `${visibleSongs.length} track${visibleSongs.length === 1 ? '' : 's'} · ${formatTotalDuration(totalDuration)}`;
  summary.style.color = 'var(--muted)';
  summary.style.fontSize = '0.9rem';

  const sortContainer = document.createElement('div');
  sortContainer.style.cssText = 'display: flex; align-items: center; gap: 8px;';

  const sortLabel = document.createElement('label');
  sortLabel.textContent = 'Sort by:';
  sortLabel.style.cssText = 'color: var(--muted); font-size: 0.82rem; font-weight: 600;';
  sortLabel.htmlFor = 'sort-selector';

  const sortSelect = document.createElement('select');
  sortSelect.id = 'sort-selector';
  sortSelect.style.cssText =
    'background: var(--surface-soft); border: 1px solid var(--border); border-radius: 8px; color: var(--text); padding: 6px 10px; font: inherit; font-size: 0.82rem; cursor: pointer;';
  const sortOptions = [
    { value: 'default', label: 'Default' },
    { value: 'title-asc', label: 'Title A→Z' },
    { value: 'title-desc', label: 'Title Z→A' },
    { value: 'artist-asc', label: 'Artist A→Z' },
    { value: 'artist-desc', label: 'Artist Z→A' },
    { value: 'duration-asc', label: 'Duration ↑' },
    { value: 'duration-desc', label: 'Duration ↓' },
  ];
  sortOptions.forEach((opt) => {
    const option = document.createElement('option');
    option.value = opt.value;
    option.textContent = opt.label;
    sortSelect.appendChild(option);
  });

  const prevSortValue = document.getElementById('sort-selector')?.value || 'default';
  sortContainer.append(sortLabel, sortSelect);
  headerRow.append(summary, sortContainer);
  container.replaceChildren();
  container.appendChild(headerRow);
  sortSelect.value = prevSortValue;

  updatePlaylistSummary(visibleSongs);

  if (!visibleSongs.length) {
    container.appendChild(
      emptyMessage(query ? `No songs found for “${query}”.` : 'No songs in your library yet.')
    );
    return;
  }

  const sortedSongs = getSortedSongs(visibleSongs);

  sortedSongs.forEach((song, i) => {
    const row = makeSongRow(song, false);
    row.dataset.index = i;
    row.style.position = 'relative';
    row.style.top = '';
    row.style.left = '';
    row.style.right = '';
    row.style.setProperty('--stagger', i);
    container.appendChild(row);
  });
  highlightCurrentSong();
}

export function initPlaylistViewListeners() {
  document.addEventListener('change', (e) => {
    if (e.target.id === 'sort-selector') {
      renderPlaylistView();
    }
  });
}

export function renderQueue() {
  const container = document.getElementById('queue');
  const sequence = getPlaybackSequence();
  const currentId = getCurrentSong()?.id;
  const currentPosition = sequence.findIndex((song) => song.id === currentId);
  container.replaceChildren();

  const queueHeader = document.createElement('div');
  queueHeader.className = 'queue-header';
  queueHeader.style.cssText =
    'display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;';

  const title = document.createElement('span');
  title.textContent = `Queue (${state.tempQueue.length})`;
  title.style.fontWeight = '700';
  title.style.fontSize = '0.9rem';

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.textContent = 'Clear all';
  clearBtn.className = 'text-btn';
  clearBtn.style.fontSize = '0.78rem';
  clearBtn.addEventListener('click', () => {
    state.tempQueue = [];
    saveQueue();
    renderQueue();
    showToast('Queue cleared', 'info', 1200);
  });
  clearBtn.hidden = state.tempQueue.length === 0;

  queueHeader.append(title, clearBtn);
  container.append(queueHeader);

  if (currentPosition === -1) {
    container.appendChild(emptyMessage('Current song is not in this playlist.'));
    return;
  }

  if (sequence.length < 2) {
    container.appendChild(emptyMessage('No more songs in the queue.'));
    return;
  }
  if (state.isShuffle)
    container.appendChild(emptyMessage('Shuffle is on — the next track is chosen at random.'));
  for (let place = 1; place <= Math.min(QUEUE_DISPLAY_COUNT, sequence.length - 1); place += 1) {
    const song = sequence[(currentPosition + place + sequence.length) % sequence.length];
    const item = document.createElement('button');
    item.className = 'queue-item';
    item.type = 'button';
    item.draggable = true;
    item.dataset.songId = song.id;
    item.addEventListener('click', () =>
      playSongFn(state.songs.findIndex((entry) => entry.id === song.id))
    );
    let dragSrcId = null;
    item.addEventListener('dragstart', (e) => {
      dragSrcId = song.id;
      e.dataTransfer.setData('text/plain', song.id);
      item.classList.add('dragging');
    });
    item.addEventListener('dragend', () => {
      item.classList.remove('dragging');
      dragSrcId = null;
    });
    item.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (!dragSrcId || dragSrcId === song.id) return;
      const from = state.tempQueue.indexOf(dragSrcId);
      const to = state.tempQueue.indexOf(song.id);
      if (from !== -1 && to !== -1 && from !== to) {
        state.tempQueue.splice(from, 1);
        state.tempQueue.splice(to, 0, dragSrcId);
        saveQueue();
        renderQueue();
      }
    });
    const number = document.createElement('span');
    number.className = 'queue-item-index';
    number.textContent = place;
    const info = document.createElement('span');
    info.className = 'queue-item-info';
    const titleEl = document.createElement('span');
    titleEl.className = 'queue-item-title';
    titleEl.textContent = song.title;
    const artistEl = document.createElement('span');
    artistEl.className = 'queue-item-artist';
    artistEl.textContent = song.artist;
    info.append(titleEl, artistEl);
    const duration = document.createElement('span');
    duration.className = 'queue-item-duration';
    duration.textContent = song.duration;
    item.append(number, info, duration);
    container.appendChild(item);
  }
}

export function renderFavorites() {
  const container = document.getElementById('favorites');
  const favorites = state.favoriteIds.map(getSongById).filter(Boolean);
  container.replaceChildren();
  if (!favorites.length) {
    container.appendChild(emptyMessage('No favorites yet.'));
    return;
  }
  favorites.forEach((song) => container.appendChild(makeSongRow(song)));
}

export function renderRecentlyPlayed() {
  const container = document.getElementById('recently-played');
  container.replaceChildren();
  const entries = state.recentlyPlayed
    .map((item) => ({ song: getSongById(item.id), playedAt: item.playedAt }))
    .filter((item) => item.song);
  if (!entries.length) {
    container.appendChild(emptyMessage('No recently played songs.'));
    return;
  }
  entries.slice(0, RECENT_DISPLAY_COUNT).forEach(({ song, playedAt }) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'recent-item';
    card.addEventListener('click', () =>
      playSongFn(state.songs.findIndex((item) => item.id === song.id))
    );
    const img = createLazyImage(song.cover, '');
    img.className = 'recent-item-cover';
    img.onerror = () => {
      img.onerror = null;
      img.src = DEFAULT_COVER;
    };

    const titleEl = document.createElement('span');
    titleEl.className = 'recent-item-title';
    titleEl.textContent = song.title;
    const artistEl = document.createElement('span');
    artistEl.className = 'recent-item-artist';
    artistEl.textContent = song.artist;
    const time = document.createElement('span');
    time.className = 'recent-item-time';
    time.textContent = formatPlayedTime(playedAt);
    card.append(img, titleEl, artistEl, time);
    container.appendChild(card);
  });
}

export function renderPlaylists() {
  const container = document.getElementById('playlists');
  container.replaceChildren();
  if (!state.playlists.length) {
    container.appendChild(
      emptyMessage('No playlists yet. Create one, then use + List on any track.')
    );
    return;
  }
  state.playlists.forEach((playlist) => {
    const card = document.createElement('div');
    card.className = 'playlist-card';
    card.dataset.playlistId = playlist.id;
    card.draggable = true;
    card.classList.toggle('open', playlist.id === state.activePlaylistId);

    const nameContainer = document.createElement('span');
    nameContainer.className = 'playlist-name-container';
    nameContainer.style.display = 'inline-flex';
    nameContainer.style.alignItems = 'center';
    nameContainer.style.gap = '4px';

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'open-playlist';
    const nameSpan = document.createElement('span');
    nameSpan.className = 'playlist-name-text';
    nameSpan.textContent = playlist.name;
    open.appendChild(nameSpan);
    open.title = `Open ${playlist.name}`;
    open.addEventListener('click', () => {
      state.activePlaylistId = playlist.id;
      savePlaylistsFn();
      renderAll();
    });

    open.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      const currentName = playlist.name;
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'playlist-rename-input';
      input.value = currentName;
      input.maxLength = 50;
      input.style.width = `${Math.max(60, Math.min(200, currentName.length * 10 + 20))}px`;
      input.style.background = 'var(--surface-soft)';
      input.style.border = '1px solid var(--border)';
      input.style.borderRadius = '6px';
      input.style.color = 'var(--text)';
      input.style.padding = '2px 6px';
      input.style.font = 'inherit';

      const saveRename = () => {
        const newName = input.value.trim().replace(/\s+/g, ' ');
        if (newName && newName !== currentName) {
          if (
            state.playlists.some(
              (p) => p.id !== playlist.id && p.name.toLowerCase() === newName.toLowerCase()
            )
          ) {
            showToast('A playlist with that name already exists.', 'error');
            renderAll();
            return;
          }
          playlist.name = newName.slice(0, 50);
          savePlaylistsFn();
          showToast(`Renamed to “${newName}”`, 'success', 1200);
        } else if (!newName) {
          showToast('Playlist name cannot be empty.', 'error');
          renderAll();
          return;
        }
        renderAll();
      };

      const cancelRename = () => renderAll();

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveRename();
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          cancelRename();
        }
      });
      input.addEventListener('blur', saveRename);

      nameSpan.replaceWith(input);
      input.focus();
      input.select();
    });

    nameContainer.appendChild(open);

    const count = document.createElement('span');
    count.className = 'playlist-count';
    count.textContent = playlist.songIds.length;

    const actions = document.createElement('div');
    actions.className = 'playlist-actions';
    actions.style.cssText = 'display: flex; align-items: center; gap: 4px;';

    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'text-btn';
    shareBtn.textContent = '🔗';
    shareBtn.title = `Share ${playlist.name}`;
    shareBtn.style.fontSize = '0.85rem';
    shareBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const songs = playlist.songIds
        .map((id) => state.songs.find((s) => s.id === id))
        .filter(Boolean);
      if (!songs.length) {
        showToast('Cannot share an empty playlist.', 'error');
        return;
      }
      const allShared = getSharedPlaylists();
      const existing = allShared.find((p) => p.playlistId === playlist.id);
      if (existing) {
        const url = getShareUrl(existing.id);
        navigator.clipboard
          .writeText(url)
          .then(() => {
            showToast(`Link for "${playlist.name}" copied!`, 'success');
          })
          .catch(() => {
            showToast(`Share link: ${url}`, 'info', 5000);
          });
        return;
      }
      const shareId = createSharedPlaylist(playlist.id);
      if (shareId) {
        const url = getShareUrl(shareId);
        navigator.clipboard
          .writeText(url)
          .then(() => {
            showToast(`"${playlist.name}" shared!`, 'success');
          })
          .catch(() => {
            showToast(`Share link: ${url}`, 'info', 5000);
          });
        renderSharedPlaylistsUI();
      }
    });
    actions.appendChild(shareBtn);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'delete-playlist';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Delete ${playlist.name}`);
    remove.addEventListener('click', () => deletePlaylistFn(playlist.id));
    actions.appendChild(remove);

    card.append(nameContainer, count, actions);

    card.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', playlist.id);
      e.dataTransfer.effectAllowed = 'move';
      card.classList.add('dragging');
      card.style.opacity = '0.5';
      setTimeout(() => card.classList.add('drag-animating'), 0);
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging', 'drag-animating');
      card.style.opacity = '';
      document.querySelectorAll('.playlist-card').forEach((c) => {
        c.classList.remove('drag-over', 'drag-before', 'drag-after');
      });
    });
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const rect = card.getBoundingClientRect();
      const midpoint = rect.top + rect.height / 2;
      if (e.clientY < midpoint) {
        card.classList.add('drag-before');
        card.classList.remove('drag-after');
      } else {
        card.classList.add('drag-after');
        card.classList.remove('drag-before');
      }
    });
    card.addEventListener('dragleave', () => {
      card.classList.remove('drag-over', 'drag-before', 'drag-after');
    });
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('drag-over', 'drag-before', 'drag-after');
      const movedId = e.dataTransfer.getData('text/plain');
      if (movedId && movedId !== playlist.id) {
        reorderPlaylistsFn(movedId, playlist.id);
      }
    });

    container.appendChild(card);
  });
}

let renderAllDebouncedTimer = null;

export function renderAll() {
  renderPlaylistView();
  renderPlaylists();
  renderQueue();
  renderRecentlyPlayed();
  renderFavorites();
}

export function scheduleRenderAll() {
  if (renderAllDebouncedTimer) return;
  renderAllDebouncedTimer = requestAnimationFrame(() => {
    renderAllDebouncedTimer = null;
    renderAll();
  });
}

export function toggleLyricsDisplay() {
  const container = document.getElementById('lyrics-display');
  if (container) {
    container.classList.toggle('hidden');
    const visible = !container.classList.contains('hidden');
    if (visible) updateLyricsSync(true);
    return visible;
  }
  return false;
}

export function toggleFavoriteForCurrentSong() {
  const song = getCurrentSong();
  if (!song) return;
  toggleFavoriteFn(song.id);
}

export { updateLyricsSync };
