import {
  parseSmartQuery,
  filterSongs,
  getSavedSmartPlaylists,
  saveSmartPlaylist,
  deleteSmartPlaylist,
  addTag,
  removeTag,
  clearTags,
  getTagsForDisplay,
  suggestTags,
  AVAILABLE_MOODS,
  AVAILABLE_GENRES,
  AVAILABLE_DECADES,
  AVAILABLE_TEMPOS,
} from './smart-playlist.js';
import { state } from './state.js';
import { playSong } from './player.js';
import { makeSongRow, renderQueue } from './rendering.js';
import { showToast } from './toast.js';

export function initSmartPlaylistUI() {
  const container = document.getElementById('smart-playlist-container');
  if (!container) {
    console.warn('Smart playlist container not found');
    return;
  }

  container.innerHTML = `
    <div class="smart-playlist-header">
      <h2>🧠 Smart Playlists</h2>
      <p class="section-summary">Describe what you want to hear — we'll find it.</p>
    </div>

    <div class="smart-playlist-input-area">
      <div class="smart-input-wrapper">
        <input type="text" id="smart-query-input" placeholder='e.g. "chill acoustic under 4 minutes" or "upbeat rock from the 90s"' autocomplete="off" />
        <button id="smart-search-btn" class="control-btn" type="button">Search</button>
        <button id="smart-save-btn" class="secondary-btn" type="button" title="Save this search as a smart playlist">💾</button>
      </div>
      <div id="smart-suggestions" class="smart-suggestions"></div>
    </div>

    <div id="smart-results" class="smart-results">
      <div class="empty-message">Enter a description above to find songs.</div>
    </div>

    <div class="smart-playlists-section">
      <h3>Saved Smart Playlists</h3>
      <div id="smart-saved-list" class="smart-saved-list">
        <div class="empty-message">No saved smart playlists yet.</div>
      </div>
    </div>
  `;

  const queryInput = document.getElementById('smart-query-input');
  const searchBtn = document.getElementById('smart-search-btn');
  const saveBtn = document.getElementById('smart-save-btn');
  const resultsContainer = document.getElementById('smart-results');

  function performSearch() {
    const query = queryInput.value.trim();
    if (!query) {
      resultsContainer.innerHTML = `<div class="empty-message">Enter a description to find songs.</div>`;
      return;
    }

    const results = filterSongs(query);

    if (results.length === 0) {
      const msg = document.createElement('div');
      msg.className = 'empty-message';
      const strong = document.createElement('strong');
      strong.textContent = query;
      msg.append(
        document.createTextNode('No songs found for "'),
        strong,
        document.createTextNode('".\nTry adding tags to your songs or using different keywords.')
      );
      resultsContainer.replaceChildren(msg);
      return;
    }

    renderSmartResults(results, query);
    showToast(`Found ${results.length} song${results.length > 1 ? 's' : ''}`, 'success', 1500);
    showSuggestions(query);
  }

  function renderSmartResults(results, query) {
    const container = document.getElementById('smart-results');
    container.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'smart-results-header';
    const headerSpan = document.createElement('span');
    headerSpan.textContent = `${results.length} song${results.length > 1 ? 's' : ''} for "${query}"`;
    header.appendChild(headerSpan);
    const playAllBtn = document.createElement('button');
    playAllBtn.id = 'smart-play-all-btn';
    playAllBtn.className = 'text-btn';
    playAllBtn.type = 'button';
    playAllBtn.textContent = 'Play all';
    header.appendChild(playAllBtn);
    container.appendChild(header);

    const list = document.createElement('div');
    list.className = 'smart-results-list';

    results.forEach((song) => {
      const row = makeSongRow(song, false);
      row.style.position = 'relative';
      row.style.top = 'auto';
      row.style.left = 'auto';
      row.style.right = 'auto';
      row.style.height = 'auto';
      const actions = row.querySelector('.song-actions');
      if (actions) {
        const tagBtn = document.createElement('button');
        tagBtn.type = 'button';
        tagBtn.className = 'tag-btn';
        tagBtn.textContent = '🏷️';
        tagBtn.title = 'Edit tags';
        tagBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openTagEditor(song.id);
        });
        actions.prepend(tagBtn);
      }
      list.appendChild(row);
    });

    container.appendChild(list);

    if (playAllBtn) {
      playAllBtn.addEventListener('click', () => {
        if (results.length) {
          const index = state.songs.findIndex((s) => s.id === results[0].id);
          if (index >= 0) playSong(index);
          for (let i = 1; i < results.length; i++) {
            const idx = state.songs.findIndex((s) => s.id === results[i].id);
            if (idx >= 0) {
              if (!state.tempQueue.includes(results[i].id)) {
                state.tempQueue.push(results[i].id);
              }
            }
          }
          showToast(`Playing ${results.length} songs`, 'success', 1500);
          renderQueue();
        }
      });
    }
  }

  function showSuggestions(query) {
    const container = document.getElementById('smart-suggestions');
    const parsed = parseSmartQuery(query);

    if (!parsed.filters.length && query.trim()) {
      const allTags = [
        ...AVAILABLE_MOODS,
        ...AVAILABLE_GENRES,
        ...AVAILABLE_DECADES,
        ...AVAILABLE_TEMPOS,
      ];
      const matches = allTags.filter((tag) => query.toLowerCase().includes(tag));
      if (matches.length) {
        const hint = document.createElement('span');
        hint.className = 'suggestion-hint';
        hint.textContent = 'Try: ' + matches.join(', ');
        container.replaceChildren(hint);
        container.style.display = 'block';
      } else {
        container.style.display = 'none';
      }
    } else {
      container.style.display = 'none';
    }
  }

  searchBtn.addEventListener('click', performSearch);
  queryInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') performSearch();
  });

  saveBtn.addEventListener('click', () => {
    const query = queryInput.value.trim();
    if (!query) {
      showToast('Enter a description first.', 'error');
      return;
    }
    const name = prompt('Name this smart playlist:', query.slice(0, 30));
    if (name && name.trim()) {
      const saved = saveSmartPlaylist(name.trim(), query);
      if (saved) {
        renderSavedPlaylists();
        showToast(`Smart playlist "${name.trim()}" saved!`, 'success');
      }
    }
  });

  renderSavedPlaylists();

  const urlParams = new URLSearchParams(window.location.search);
  const queryParam = urlParams.get('q');
  if (queryParam) {
    queryInput.value = queryParam;
    performSearch();
  }
}

function renderSavedPlaylists() {
  const container = document.getElementById('smart-saved-list');
  const playlists = getSavedSmartPlaylists();

  if (!playlists.length) {
    container.innerHTML = `<div class="empty-message">No saved smart playlists yet.</div>`;
    return;
  }

  container.innerHTML = '';
  playlists.forEach((pl) => {
    const card = document.createElement('div');
    card.className = 'smart-playlist-card';

    const info = document.createElement('div');
    info.className = 'smart-playlist-info';

    const name = document.createElement('span');
    name.className = 'smart-playlist-name';
    name.textContent = pl.name;
    name.title = pl.query;

    const queryDisplay = document.createElement('span');
    queryDisplay.className = 'smart-playlist-query';
    queryDisplay.textContent = `"${pl.query}"`;

    const count = document.createElement('span');
    count.className = 'smart-playlist-count';
    const results = filterSongs(pl.query);
    count.textContent = `${results.length} songs`;

    info.append(name, queryDisplay, count);

    const actions = document.createElement('div');
    actions.className = 'smart-playlist-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'text-btn';
    playBtn.textContent = '▶ Play';
    playBtn.addEventListener('click', () => {
      const filtered = filterSongs(pl.query);
      if (filtered.length) {
        const idx = state.songs.findIndex((s) => s.id === filtered[0].id);
        if (idx >= 0) playSong(idx);
        for (let i = 1; i < filtered.length; i++) {
          if (!state.tempQueue.includes(filtered[i].id)) {
            state.tempQueue.push(filtered[i].id);
          }
        }
        showToast(`Playing ${filtered.length} songs`, 'success', 1500);
        renderQueue();
      }
    });

    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'text-btn';
    viewBtn.textContent = '🔍';
    viewBtn.title = 'View results';
    viewBtn.addEventListener('click', () => {
      document.getElementById('smart-query-input').value = pl.query;
      document.getElementById('smart-search-btn').click();
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'text-btn';
    deleteBtn.textContent = '×';
    deleteBtn.style.color = 'var(--danger)';
    deleteBtn.title = 'Delete';
    deleteBtn.addEventListener('click', () => {
      if (confirm(`Delete "${pl.name}"?`)) {
        deleteSmartPlaylist(pl.id);
        renderSavedPlaylists();
        showToast(`Deleted "${pl.name}"`, 'info');
      }
    });

    actions.append(playBtn, viewBtn, deleteBtn);
    card.append(info, actions);
    container.appendChild(card);
  });
}

function openTagEditor(songId) {
  const song = state.songs.find((s) => s.id === songId);
  if (!song) return;

  const tags = getTagsForDisplay(songId);
  const allMoods = [...AVAILABLE_MOODS];
  const allGenres = [...AVAILABLE_GENRES];
  const allDecades = [...AVAILABLE_DECADES];
  const allTempos = [...AVAILABLE_TEMPOS];

  const dialog = document.createElement('dialog');
  dialog.className = 'app-dialog tag-editor-dialog';

  const dialogHeading = document.createElement('div');
  dialogHeading.className = 'dialog-heading';
  const h2 = document.createElement('h2');
  h2.textContent = `Tags for ${song.title}`;
  dialogHeading.appendChild(h2);
  const closeBtn = document.createElement('button');
  closeBtn.className = 'icon-btn close-tag-editor';
  closeBtn.type = 'button';
  closeBtn.textContent = '\u00D7';
  dialogHeading.appendChild(closeBtn);
  dialog.appendChild(dialogHeading);

  const content = document.createElement('div');
  content.className = 'tag-editor-content';

  function makeTagSection(labelText, items, selected, type) {
    const section = document.createElement('div');
    section.className = 'tag-section';
    const label = document.createElement('label');
    label.textContent = labelText;
    section.appendChild(label);
    const chips = document.createElement('div');
    chips.className = 'tag-chips';
    chips.id = `tag-${type}`;
    items.forEach((item) => {
      const chip = document.createElement('span');
      chip.className = 'tag-chip' + (selected.includes(item) ? ' active' : '');
      chip.dataset.tag = item;
      chip.dataset.type = type;
      chip.textContent = selected.includes(item) ? `${item} ✓` : item;
      chips.appendChild(chip);
    });
    section.appendChild(chips);
    return section;
  }

  content.appendChild(makeTagSection('Moods', allMoods, tags.moods, 'moods'));
  content.appendChild(makeTagSection('Genres', allGenres, tags.genres, 'genres'));
  content.appendChild(makeTagSection('Decades', allDecades, tags.decades, 'decades'));
  content.appendChild(makeTagSection('Tempos', allTempos, tags.tempos, 'tempos'));

  const actions = document.createElement('div');
  actions.className = 'tag-editor-actions';
  const suggestBtn = document.createElement('button');
  suggestBtn.id = 'tag-suggest-btn';
  suggestBtn.className = 'secondary-btn';
  suggestBtn.type = 'button';
  suggestBtn.textContent = 'Suggest tags';
  actions.appendChild(suggestBtn);
  const clearBtn = document.createElement('button');
  clearBtn.id = 'tag-clear-btn';
  clearBtn.className = 'danger-btn';
  clearBtn.type = 'button';
  clearBtn.textContent = 'Clear all tags';
  actions.appendChild(clearBtn);
  content.appendChild(actions);

  dialog.appendChild(content);

  document.body.appendChild(dialog);

  const chips = dialog.querySelectorAll('.tag-chip');
  chips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const tag = chip.dataset.tag;
      const type = chip.dataset.type;
      const isActive = chip.classList.contains('active');

      if (isActive) {
        removeTag(songId, type, tag);
        chip.classList.remove('active');
        chip.textContent = tag;
      } else {
        addTag(songId, type, tag);
        chip.classList.add('active');
        chip.textContent = `${tag} ✓`;
      }

      updateTagDisplay(songId);
    });
  });

  dialog.querySelector('.close-tag-editor').addEventListener('click', () => {
    dialog.close();
    dialog.remove();
  });

  dialog.querySelector('#tag-suggest-btn').addEventListener('click', () => {
    const suggestions = suggestTags(song);
    let added = 0;
    for (const [type, values] of Object.entries(suggestions)) {
      for (const value of values) {
        if (addTag(songId, type, value)) added++;
      }
    }
    if (added) {
      showToast(`Added ${added} suggested tags`, 'success', 1500);
      dialog.close();
      dialog.remove();
      openTagEditor(songId);
      updateTagDisplay(songId);
    } else {
      showToast('No new tags to suggest', 'info', 1500);
    }
  });

  dialog.querySelector('#tag-clear-btn').addEventListener('click', () => {
    if (confirm(`Remove all tags from "${song.title}"?`)) {
      clearTags(songId);
      dialog.close();
      dialog.remove();
      openTagEditor(songId);
      updateTagDisplay(songId);
      showToast('Tags cleared', 'info', 1200);
    }
  });

  dialog.addEventListener('close', () => {
    dialog.remove();
  });

  dialog.showModal();
}

function updateTagDisplay(songId) {
  const row = document.querySelector(`.song[data-song-id="${songId}"]`);
  if (!row) return;
  const tagBtn = row.querySelector('.tag-btn');
  if (tagBtn) {
    const tags = getTagsForDisplay(songId);
    const total = tags.moods.length + tags.genres.length + tags.decades.length + tags.tempos.length;
    tagBtn.textContent = total ? `🏷️${total}` : '🏷️';
    tagBtn.title = total ? `${total} tags` : 'No tags';
  }
}

export function focusSmartSearch() {
  const input = document.getElementById('smart-query-input');
  if (input) {
    input.focus();
    input.select();
  }
}
