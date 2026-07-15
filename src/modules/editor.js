import { state } from './state.js';
import {
  getSongById,
  getCurrentSong,
  rebuildSongLibrary,
  uploadedRecordFromSong,
} from './songs.js';
import { saveUploadedRecord, saveOverrides } from './storage.js';
import { DEFAULT_COVER } from './constants.js';
import { readImageAsDataUrl } from './utils.js';
import { showToast } from './toast.js';
import { trapDialogFocus } from './dialog-focus.js';

let editingSongId = null;
let editorCoverValue = '';
let editorCoverChanged = false;
let editHistory = [];
let historyIndex = -1;
let debounceTimer = null;
let levelMeterRAF = null;
let levelAnalyser = null;
let levelDataArray = null;
let levelAudioCtx = null;
let waveformOffscreen = null;
let escapeHandler = null;
let resizeHandler = null;

function snapshotOverrides() {
  return {
    title: document.getElementById('lib-editor-title').value,
    artist: document.getElementById('lib-editor-artist').value,
    coverUrl: document.getElementById('lib-editor-cover-url').value,
    lyrics: document.getElementById('lib-editor-lyrics').value,
    trimStart: parseFloat(document.getElementById('lib-editor-trim-start').value) || 0,
    trimEnd: parseFloat(document.getElementById('lib-editor-trim-end').value) || 0,
    fadeIn: parseFloat(document.getElementById('lib-editor-fade-in').value) || 0,
    fadeOut: parseFloat(document.getElementById('lib-editor-fade-out').value) || 0,
    gain: parseFloat(document.getElementById('lib-editor-gain').value) || 0,
    speed: parseFloat(document.getElementById('lib-editor-speed').value) || 1,
    _coverChanged: editorCoverChanged,
    _coverValue: editorCoverValue,
  };
}

function restoreSnapshot(snap) {
  if (!snap) return;
  document.getElementById('lib-editor-title').value = snap.title;
  document.getElementById('lib-editor-artist').value = snap.artist;
  document.getElementById('lib-editor-cover-url').value = snap.coverUrl;
  document.getElementById('lib-editor-lyrics').value = snap.lyrics;
  document.getElementById('lib-editor-trim-start').value = snap.trimStart;
  document.getElementById('lib-editor-trim-end').value = snap.trimEnd;
  document.getElementById('lib-editor-fade-in').value = snap.fadeIn;
  document.getElementById('lib-editor-fade-out').value = snap.fadeOut;
  document.getElementById('lib-editor-gain').value = snap.gain;
  document.getElementById('lib-editor-gain-label').textContent = `${snap.gain} dB`;
  document.getElementById('lib-editor-speed').value = snap.speed;
  editorCoverChanged = snap._coverChanged || false;
  editorCoverValue = snap._coverValue || '';
  updateDirtyIndicator();
  validateTrim();
  updateWaveformOverlay();
}

const MAX_HISTORY = 50;

function pushHistory() {
  const snap = snapshotOverrides();
  editHistory = editHistory.slice(0, historyIndex + 1);
  editHistory.push(snap);
  if (editHistory.length > MAX_HISTORY) {
    editHistory.shift();
  }
  historyIndex = editHistory.length - 1;
  updateUndoRedoButtons();
  updateDirtyIndicator();
}

function updateUndoRedoButtons() {
  document.getElementById('lib-editor-undo').disabled = historyIndex <= 0;
  document.getElementById('lib-editor-redo').disabled = historyIndex >= editHistory.length - 1;
  const pos = document.getElementById('lib-editor-history-position');
  if (editHistory.length > 1) {
    pos.textContent = `${historyIndex + 1} / ${editHistory.length}`;
  } else {
    pos.textContent = '';
  }
}

function isDirty() {
  if (editHistory.length < 1) return false;
  const cur = snapshotOverrides();
  const init = editHistory[0];
  return JSON.stringify(cur) !== JSON.stringify(init);
}

function updateDirtyIndicator() {
  const dot = document.getElementById('lib-editor-dirty');
  if (isDirty()) {
    dot.classList.remove('hidden');
  } else {
    dot.classList.add('hidden');
  }
}

function updateEditorCoverPreview() {
  const preview = document.getElementById('editor-cover-preview');
  preview.src = editorCoverValue || DEFAULT_COVER;
  preview.onerror = () => {
    preview.onerror = null;
    preview.src = DEFAULT_COVER;
  };
}

function validateTrim() {
  const warning = document.getElementById('lib-editor-trim-warning');
  const start = parseFloat(document.getElementById('lib-editor-trim-start').value) || 0;
  const end = parseFloat(document.getElementById('lib-editor-trim-end').value) || 0;
  const player = document.getElementById('player');
  const duration = player && player.duration && isFinite(player.duration) ? player.duration : 0;
  const msgs = [];
  if (start > 0 && duration > 0 && start >= duration) {
    msgs.push('Trim start exceeds track duration.');
  }
  if (end > 0 && duration > 0 && end >= duration) {
    msgs.push('Trim end exceeds track duration.');
  }
  if (start > 0 && end > 0 && start + end >= duration && duration > 0) {
    msgs.push('Trim start + end leaves no audible portion.');
  }
  if (msgs.length) {
    warning.textContent = msgs.join(' ');
    warning.classList.remove('hidden');
  } else {
    warning.classList.add('hidden');
  }
}

function confirmDiscard() {
  if (!isDirty()) return true;
  return confirm('You have unsaved changes. Discard them?');
}

function closeEditor() {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  const section = document.getElementById('library-editor');
  if (!section.classList.contains('hidden') && !confirmDiscard()) return;
  section.classList.add('hidden');
  stopLevelMeter();
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler);
    resizeHandler = null;
  }
  waveformOffscreen = null;
}

function editChanged(immediate) {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (immediate) {
    pushHistory();
    validateTrim();
  } else {
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      pushHistory();
      validateTrim();
    }, 400);
  }
  updateDirtyIndicator();
  updateWaveformOverlay();
}

function decodeWaveform(song) {
  const canvas = document.getElementById('lib-editor-waveform');
  if (!canvas || !song || !song.file) return;
  waveformOffscreen = null;
  canvas.setAttribute('data-decoded', 'false');
  const dpr = window.devicePixelRatio || 1;
  const displayW = canvas.clientWidth || 300;
  const displayH = canvas.clientHeight || 100;
  canvas.width = Math.round(displayW * dpr);
  canvas.height = Math.round(displayH * dpr);
  const audioCtx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(
    1,
    1,
    44100
  );
  fetch(song.file)
    .then((r) => r.arrayBuffer())
    .then((buf) => audioCtx.decodeAudioData(buf))
    .then((audioBuf) => {
      const data = audioBuf.getChannelData(0);
      const w = canvas.width;
      const h = canvas.height;
      const step = Math.max(1, Math.floor(data.length / w));
      waveformOffscreen = document.createElement('canvas');
      waveformOffscreen.width = w;
      waveformOffscreen.height = h;
      const offCtx = waveformOffscreen.getContext('2d');
      offCtx.scale(dpr, dpr);
      offCtx.strokeStyle = 'var(--primary)';
      offCtx.lineWidth = 1.5;
      offCtx.beginPath();
      offCtx.moveTo(0, h / 2);
      for (let x = 0; x < w; x++) {
        let min = 0,
          max = 0;
        const offset = Math.floor(x * step);
        for (let i = 0; i < step && offset + i < data.length; i++) {
          const v = data[offset + i];
          if (v < min) min = v;
          if (v > max) max = v;
        }
        offCtx.moveTo(x, h / 2 - max * (h / 2));
        offCtx.lineTo(x, h / 2 - min * (h / 2));
      }
      offCtx.stroke();
      canvas.setAttribute('data-decoded', 'true');
      updateWaveformOverlay();
    })
    .catch((err) => {
      console.warn('Waveform decode failed:', err);
    });
}

function redrawWaveform() {
  const canvas = document.getElementById('lib-editor-waveform');
  if (!canvas || canvas.getAttribute('data-decoded') !== 'true') return;
  const dpr = window.devicePixelRatio || 1;
  const displayW = canvas.clientWidth || 300;
  const displayH = canvas.clientHeight || 100;
  canvas.width = Math.round(displayW * dpr);
  canvas.height = Math.round(displayH * dpr);
  if (waveformOffscreen) {
    waveformOffscreen.width = canvas.width;
    waveformOffscreen.height = canvas.height;
    const offCtx = waveformOffscreen.getContext('2d');
    offCtx.scale(dpr, dpr);
  }
  updateWaveformOverlay();
}

function updateWaveformOverlay() {
  const canvas = document.getElementById('lib-editor-waveform');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx || !waveformOffscreen || canvas.getAttribute('data-decoded') !== 'true') return;

  const start = parseFloat(document.getElementById('lib-editor-trim-start').value) || 0;
  const end = parseFloat(document.getElementById('lib-editor-trim-end').value) || 0;
  const player = document.getElementById('player');
  const dur = player && player.duration && isFinite(player.duration) ? player.duration : 1;
  const w = canvas.width;
  const h = canvas.height;

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(waveformOffscreen, 0, 0);

  const sx = (start / dur) * w;
  const ex = end > 0 ? w - (end / dur) * w : w;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, sx, h);
  ctx.fillRect(ex, 0, w - ex, h);

  if (player && !player.paused) {
    const pct = player.currentTime / dur;
    ctx.strokeStyle = 'var(--accent)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pct * w, 0);
    ctx.lineTo(pct * w, h);
    ctx.stroke();
  }
}

export function openTrackEditor(id) {
  const song = getSongById(id);
  if (!song) {
    showToast('Track not found.', 'error');
    return;
  }
  editingSongId = id;
  editorCoverValue = song.cover || '';
  editorCoverChanged = false;

  const activeView = state.activeView;
  if (activeView === 'library') {
    populateLibraryEditor(song);
    return;
  }

  document.getElementById('editor-title').value = song.title;
  document.getElementById('editor-artist').value = song.artist;
  document.getElementById('editor-cover-url').value = /^https?:/i.test(song.cover || '')
    ? song.cover
    : '';
  document.getElementById('editor-cover-file').value = '';
  document.getElementById('editor-lyrics').value = song.lyrics || '';
  updateEditorCoverPreview();
  const dialog = document.getElementById('track-editor');
  dialog.showModal();
  trapDialogFocus(dialog);
}

function populateLibraryEditor(song) {
  const override = state.trackOverrides[song.id] || {};
  const ovCover = override.cover || song.cover || '';
  document.getElementById('lib-editor-title').value = override.title || song.title;
  document.getElementById('lib-editor-artist').value = override.artist || song.artist;
  document.getElementById('lib-editor-cover-url').value = /^https?:/i.test(ovCover) ? ovCover : '';
  document.getElementById('lib-editor-cover-file').value = '';
  document.getElementById('lib-editor-lyrics').value = override.lyrics || song.lyrics || '';
  document.getElementById('lib-editor-trim-start').value = override.trimStart || 0;
  document.getElementById('lib-editor-trim-end').value = override.trimEnd || 0;
  document.getElementById('lib-editor-fade-in').value = override.fadeIn || 0;
  document.getElementById('lib-editor-fade-out').value = override.fadeOut || 0;
  document.getElementById('lib-editor-gain').value = override.gain || 0;
  document.getElementById('lib-editor-gain-label').textContent = `${override.gain || 0} dB`;
  document.getElementById('lib-editor-speed').value = override.speed || 1;
  editorCoverValue = ovCover;
  editorCoverChanged = false;
  editHistory = [snapshotOverrides()];
  historyIndex = 0;
  updateUndoRedoButtons();
  updateDirtyIndicator();
  const preview = document.getElementById('lib-editor-cover-preview');
  preview.src = ovCover || DEFAULT_COVER;
  preview.onerror = () => {
    preview.onerror = null;
    preview.src = DEFAULT_COVER;
  };
  document.getElementById('library-editor').classList.remove('hidden');
  document.getElementById('library-editor-summary').textContent = `Editing: ${song.title}`;
  document
    .getElementById('library-editor')
    .scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  validateTrim();
  decodeWaveform(song);
  startLevelMeter();
  if (!resizeHandler) {
    resizeHandler = () => redrawWaveform();
    window.addEventListener('resize', resizeHandler);
  }
}

export function setupEditorFormHandler() {
  const form = document.getElementById('track-editor-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!editingSongId) {
      showToast('No track is being edited.', 'error');
      return;
    }
    const song = getSongById(editingSongId);
    if (!song) {
      showToast('The track no longer exists.', 'error');
      return;
    }
    const title = document.getElementById('editor-title').value.trim();
    const artist = document.getElementById('editor-artist').value.trim();
    const coverUrl = document.getElementById('editor-cover-url').value.trim();
    const lyrics = document.getElementById('editor-lyrics').value.trim();
    if (!title || !artist) return;
    const cover = editorCoverChanged ? editorCoverValue : coverUrl || song.cover || '';
    if (song.source === 'uploaded') {
      song.title = title;
      song.artist = artist;
      song.cover = cover;
      song.lyrics = lyrics;
      await saveUploadedRecord(uploadedRecordFromSong(song));
    } else {
      state.trackOverrides[song.id] = { title, artist, cover, lyrics };
      saveOverrides();
    }
    document.getElementById('track-editor').close();
    const currentId = getCurrentSong()?.id;
    rebuildSongLibrary(currentId, false);
    showToast(`Updated "${title}"`, 'success');
  });

  document.getElementById('remove-cover-btn').addEventListener('click', () => {
    editorCoverChanged = true;
    editorCoverValue = '';
    document.getElementById('editor-cover-url').value = '';
    updateEditorCoverPreview();
  });
  document.getElementById('editor-cover-url').addEventListener('input', (e) => {
    const value = e.target.value.trim();
    if (value) {
      editorCoverChanged = true;
      editorCoverValue = value;
      updateEditorCoverPreview();
    } else {
      const song = getSongById(editingSongId);
      if (song) {
        editorCoverValue = song.cover || '';
        editorCoverChanged = false;
        updateEditorCoverPreview();
      }
    }
  });
  document.getElementById('editor-cover-file').addEventListener('change', async (e) => {
    try {
      const value = await readImageAsDataUrl(e.target.files[0]);
      if (value) {
        editorCoverChanged = true;
        editorCoverValue = value;
        document.getElementById('editor-cover-url').value = '';
        updateEditorCoverPreview();
      }
    } catch (error) {
      showToast(error.message, 'error');
    }
    e.target.value = '';
  });

  document.getElementById('close-editor-btn').addEventListener('click', () => {
    document.getElementById('track-editor').close();
  });

  setupLibraryEditor();
}

// ==================== Gain level meter ====================

function startLevelMeter() {
  stopLevelMeter();
  const audio = document.getElementById('player');
  if (!audio || !audio.captureStream) return;
  try {
    levelAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const stream = audio.captureStream();
    const src = levelAudioCtx.createMediaStreamSource(stream);
    levelAnalyser = levelAudioCtx.createAnalyser();
    levelAnalyser.fftSize = 256;
    src.connect(levelAnalyser);
    levelDataArray = new Uint8Array(levelAnalyser.frequencyBinCount);
    tickLevelMeter();
  } catch {
    levelAnalyser = null;
    levelAudioCtx = null;
  }
}

function tickLevelMeter() {
  const bar = document.getElementById('lib-editor-level-bar');
  if (!bar) return;
  if (levelAnalyser && levelDataArray) {
    levelAnalyser.getByteTimeDomainData(levelDataArray);
    let max = 0;
    for (let i = 0; i < levelDataArray.length; i++) {
      const v = Math.abs(levelDataArray[i] - 128);
      if (v > max) max = v;
    }
    bar.style.width = Math.min(100, (max / 128) * 100) + '%';
  } else {
    bar.style.width = '0%';
  }
  levelMeterRAF = requestAnimationFrame(tickLevelMeter);
}

function stopLevelMeter() {
  if (levelMeterRAF) {
    cancelAnimationFrame(levelMeterRAF);
    levelMeterRAF = null;
  }
  if (levelAnalyser) {
    try {
      levelAnalyser.disconnect();
    } catch {}
    levelAnalyser = null;
  }
  if (levelAudioCtx) {
    try {
      levelAudioCtx.close();
    } catch {}
    levelAudioCtx = null;
  }
  levelDataArray = null;
}

// ==================== Library editor ====================
function setupLibraryEditor() {
  const section = document.getElementById('library-editor');
  if (!section) return;

  document.getElementById('lib-editor-cancel')?.addEventListener('click', closeEditor);
  document.getElementById('close-library-editor-btn')?.addEventListener('click', closeEditor);

  if (!escapeHandler) {
    escapeHandler = (e) => {
      if (e.key === 'Escape' && !section.classList.contains('hidden')) {
        closeEditor();
      }
    };
    document.addEventListener('keydown', escapeHandler);
  }

  document.getElementById('library-editor-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (!editingSongId) {
      showToast('No track is being edited.', 'error');
      return;
    }
    const song = getSongById(editingSongId);
    if (!song) {
      showToast('The track no longer exists.', 'error');
      return;
    }
    const title = document.getElementById('lib-editor-title').value.trim();
    const artist = document.getElementById('lib-editor-artist').value.trim();
    const coverUrl = document.getElementById('lib-editor-cover-url').value.trim();
    const lyrics = document.getElementById('lib-editor-lyrics').value.trim();
    if (!title || !artist) return;
    const cover = editorCoverChanged ? editorCoverValue : coverUrl || song.cover || '';
    const trimStart = parseFloat(document.getElementById('lib-editor-trim-start').value) || 0;
    const trimEnd = parseFloat(document.getElementById('lib-editor-trim-end').value) || 0;
    const fadeIn = parseFloat(document.getElementById('lib-editor-fade-in').value) || 0;
    const fadeOut = parseFloat(document.getElementById('lib-editor-fade-out').value) || 0;
    const gain = parseFloat(document.getElementById('lib-editor-gain').value) || 0;
    const speed = parseFloat(document.getElementById('lib-editor-speed').value) || 1;
    if (song.source === 'uploaded') {
      song.title = title;
      song.artist = artist;
      song.cover = cover;
      song.lyrics = lyrics;
      await saveUploadedRecord(uploadedRecordFromSong(song));
    }
    state.trackOverrides[song.id] = {
      title,
      artist,
      cover,
      lyrics,
      trimStart,
      trimEnd,
      fadeIn,
      fadeOut,
      gain,
      speed,
    };
    saveOverrides();
    section.classList.add('hidden');
    stopLevelMeter();
    const currentId = getCurrentSong()?.id;
    rebuildSongLibrary(currentId, false);
    showToast(`Updated "${title}"`, 'success');
  });

  // --- Undo / Redo ---
  document.getElementById('lib-editor-undo')?.addEventListener('click', () => {
    if (historyIndex > 0) {
      historyIndex--;
      restoreSnapshot(editHistory[historyIndex]);
      updateUndoRedoButtons();
    }
  });

  document.getElementById('lib-editor-redo')?.addEventListener('click', () => {
    if (historyIndex < editHistory.length - 1) {
      historyIndex++;
      restoreSnapshot(editHistory[historyIndex]);
      updateUndoRedoButtons();
    }
  });

  // --- Reset buttons ---
  document.getElementById('lib-editor-trim-reset')?.addEventListener('click', () => {
    document.getElementById('lib-editor-trim-start').value = 0;
    document.getElementById('lib-editor-trim-end').value = 0;
    editChanged(true);
  });

  document.getElementById('lib-editor-fade-reset')?.addEventListener('click', () => {
    document.getElementById('lib-editor-fade-in').value = 0;
    document.getElementById('lib-editor-fade-out').value = 0;
    editChanged(true);
  });

  document.getElementById('lib-editor-speed-reset')?.addEventListener('click', () => {
    document.getElementById('lib-editor-gain').value = 0;
    document.getElementById('lib-editor-gain-label').textContent = '0 dB';
    document.getElementById('lib-editor-speed').value = 1;
    editChanged(true);
  });

  // --- Track input changes for history (debounced input, immediate change) ---
  const textInputs = [
    'lib-editor-title',
    'lib-editor-artist',
    'lib-editor-cover-url',
    'lib-editor-lyrics',
  ];
  const instantInputs = [
    'lib-editor-trim-start',
    'lib-editor-trim-end',
    'lib-editor-fade-in',
    'lib-editor-fade-out',
    'lib-editor-gain',
    'lib-editor-speed',
  ];

  textInputs.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => editChanged(false));
    el.addEventListener('change', () => editChanged(true));
  });

  instantInputs.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      if (id === 'lib-editor-trim-start' || id === 'lib-editor-trim-end') {
        updateWaveformOverlay();
      }
      if (id === 'lib-editor-gain') return;
      editChanged(false);
    });
    el.addEventListener('change', () => {
      if (id === 'lib-editor-trim-start' || id === 'lib-editor-trim-end') {
        updateWaveformOverlay();
      }
      editChanged(true);
    });
  });

  // --- Trim preview ---
  document.getElementById('lib-editor-trim-preview')?.addEventListener('click', () => {
    const player = document.getElementById('player');
    if (!player) return;
    const start = parseFloat(document.getElementById('lib-editor-trim-start').value) || 0;
    if (player.paused) {
      player.play().catch(() => {});
    }
    player.currentTime = start;
  });

  // --- Waveform drag handles ---
  const waveformCanvas = document.getElementById('lib-editor-waveform');
  if (waveformCanvas) {
    let dragging = null;

    const endDrag = () => {
      if (dragging) {
        dragging = null;
        waveformCanvas.setAttribute('data-trimming', 'false');
        pushHistory();
        updateDirtyIndicator();
      }
    };

    waveformCanvas.addEventListener('mousedown', (e) => {
      const player = document.getElementById('player');
      const dur = player && player.duration && isFinite(player.duration) ? player.duration : 1;
      const rect = waveformCanvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const time = x * dur;
      const start = parseFloat(document.getElementById('lib-editor-trim-start').value) || 0;
      const end = parseFloat(document.getElementById('lib-editor-trim-end').value) || 0;
      const endCut = dur - end;
      const distToStart = Math.abs(time - start);
      const distToEnd = Math.abs(time - endCut);
      if (distToStart < distToEnd && distToStart < dur * 0.05) {
        dragging = 'start';
      } else if (distToEnd < dur * 0.05) {
        dragging = 'end';
      }
      if (dragging) {
        waveformCanvas.setAttribute('data-trimming', 'true');
      }
    });

    waveformCanvas.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const player = document.getElementById('player');
      const dur = player && player.duration && isFinite(player.duration) ? player.duration : 1;
      const rect = waveformCanvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const time = x * dur;
      if (dragging === 'start') {
        document.getElementById('lib-editor-trim-start').value = time.toFixed(1);
      } else {
        document.getElementById('lib-editor-trim-end').value = (dur - time).toFixed(1);
      }
      updateWaveformOverlay();
      validateTrim();
    });

    waveformCanvas.addEventListener('mouseup', endDrag);
    waveformCanvas.addEventListener('mouseleave', endDrag);
  }

  // --- Cover ---
  document.getElementById('lib-editor-remove-cover')?.addEventListener('click', () => {
    editorCoverChanged = true;
    editorCoverValue = '';
    document.getElementById('lib-editor-cover-url').value = '';
    const preview = document.getElementById('lib-editor-cover-preview');
    preview.src = DEFAULT_COVER;
    editChanged(true);
  });

  document.getElementById('lib-editor-cover-url')?.addEventListener('input', (e) => {
    const value = e.target.value.trim();
    if (value) {
      editorCoverChanged = true;
      editorCoverValue = value;
      document.getElementById('lib-editor-cover-preview').src = value;
    } else {
      const song = getSongById(editingSongId);
      if (song) {
        editorCoverValue = song.cover || '';
        editorCoverChanged = false;
        document.getElementById('lib-editor-cover-preview').src = editorCoverValue || DEFAULT_COVER;
      }
    }
    editChanged(false);
  });

  document
    .getElementById('lib-editor-cover-url')
    ?.addEventListener('change', () => editChanged(true));

  document.getElementById('lib-editor-gain')?.addEventListener('input', (e) => {
    document.getElementById('lib-editor-gain-label').textContent = `${e.target.value} dB`;
  });

  document.getElementById('lib-editor-cover-file')?.addEventListener('change', async (e) => {
    try {
      const value = await readImageAsDataUrl(e.target.files[0]);
      if (value) {
        editorCoverChanged = true;
        editorCoverValue = value;
        document.getElementById('lib-editor-cover-url').value = '';
        document.getElementById('lib-editor-cover-preview').src = value;
      }
    } catch (error) {
      showToast(error.message, 'error');
    }
    e.target.value = '';
    editChanged(true);
  });
}

export { stopLevelMeter as cleanupEditorLevelMeter };
