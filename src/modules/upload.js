import { state } from './state.js';
import { getCurrentSong, createRuntimeUploadedSong, rebuildSongLibrary } from './songs.js';
import {
  saveUploadedRecord,
  deleteUploadedRecord,
  clearUploadedRecords,
  getStored,
  setStored,
  saveFavorites,
  saveRecents,
  savePlaylists,
  saveOverrides,
} from './storage.js';
import { makeSongId, readAudioDuration, readFileAsDataUrl, dataUrlToFile } from './utils.js';
import { STORAGE, UPLOAD_ANALYSIS_CONCURRENCY } from './constants.js';
import { showToast } from './toast.js';
import { analyseTrack, canAnalyse } from './replaygain.js';
import { cleanupObjectUrl } from './player-state.js';

// ==================== Add Selected Files ====================
export async function addSelectedFiles(fileList) {
  const files = Array.from(fileList).filter(
    (file) => file.type.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(file.name)
  );
  if (!files.length) {
    showToast('No supported audio files selected.', 'error');
    return;
  }
  showToast(`Adding ${files.length} track${files.length > 1 ? 's' : ''}…`, 'info', 2000);

  const results = await Promise.all(
    files.map(async (file) => {
      const title = file.name.replace(/\.[^.]+$/, '') || 'Untitled track';
      const artist = 'Local file';

      // Check for duplicates (case-insensitive, trim whitespace)
      const normalizedTitle = title.trim().toLowerCase();
      const normalizedArtist = artist.trim().toLowerCase();
      const exists = state.songs.some(
        (song) =>
          song.title.trim().toLowerCase() === normalizedTitle &&
          song.artist.trim().toLowerCase() === normalizedArtist
      );
      if (exists) {
        return { song: null, saved: false, skipped: true, title };
      }

      const duration = await readAudioDuration(file);
      const record = {
        id: makeSongId(),
        title,
        artist,
        duration,
        cover: '',
        lyrics: '',
        audioFile: file,
      };
      const runtimeSong = createRuntimeUploadedSong(record);
      if (runtimeSong) {
        runtimeSong.replayGain = null;
      }
      return { song: runtimeSong, saved: await saveUploadedRecord(record), title, file };
    })
  );

  const addedSongs = results.filter((r) => r.song);
  const skippedSongs = results.filter((r) => r.skipped);

  state.uploadedSongs.push(...addedSongs.map((r) => r.song).filter(Boolean));

  // Analyse added songs for ReplayGain in the background
  const analysableSongs = addedSongs.map((r) => r.song).filter((s) => s && canAnalyse(s));

  if (analysableSongs.length > 0) {
    showToast(
      `Analysing ${analysableSongs.length} track${analysableSongs.length > 1 ? 's' : ''} for volume normalization…`,
      'info',
      2500
    );
    const concurrency = UPLOAD_ANALYSIS_CONCURRENCY;
    let analysed = 0;
    const chunks = [];
    for (let i = 0; i < analysableSongs.length; i += concurrency) {
      chunks.push(analysableSongs.slice(i, i + concurrency));
    }
    for (const chunk of chunks) {
      await Promise.all(
        chunk.map(async (song) => {
          try {
            await analyseTrack(song);
            analysed++;
            if (analysed % 3 === 0 || analysed === analysableSongs.length) {
              showToast(`Analysed ${analysed}/${analysableSongs.length} tracks`, 'info', 1500);
            }
          } catch (e) {
            console.warn(`Failed to analyse "${song.title}":`, e);
          }
        })
      );
    }
    // Single rebuild after all analysis is complete
    rebuildSongLibrary(getCurrentSong()?.id, false);
  }

  if (skippedSongs.length > 0) {
    const names = skippedSongs.map((r) => `“${r.title}”`).join(', ');
    showToast(
      `Skipped ${skippedSongs.length} duplicate${skippedSongs.length > 1 ? 's' : ''}: ${names}`,
      'warning',
      3000
    );
  }

  const added = addedSongs.length;
  if (added > 0) {
    showToast(`Added ${added} track${added > 1 ? 's' : ''}.`, 'success');
  }
}

// ==================== Remove Single Uploaded Song ====================
export async function removeUploadedSong(id) {
  const song = state.uploadedSongs.find((s) => s.id === id);
  if (!song) return;
  const currentId = getCurrentSong()?.id;
  if (currentId === id) document.getElementById('player').pause();
  await deleteUploadedRecord(id);
  if (song.file) cleanupObjectUrl(song.file);
  state.uploadedSongs = state.uploadedSongs.filter((s) => s.id !== id);
  state.favoriteIds = state.favoriteIds.filter((fid) => fid !== id);
  state.recentlyPlayed = state.recentlyPlayed.filter((item) => item.id !== id);
  state.playlists.forEach((pl) => {
    pl.songIds = pl.songIds.filter((sid) => sid !== id);
  });
  saveFavorites();
  saveRecents();
  savePlaylists();
  rebuildSongLibrary(currentId === id ? undefined : currentId, currentId === id);
  showToast(`Removed “${song.title}”`, 'info');
}

// ==================== Remove All Uploaded Songs ====================
export async function removeAllUploadedSongs() {
  if (!state.uploadedSongs.length) {
    showToast('No added songs to remove.', 'info');
    return;
  }
  if (!window.confirm('Remove all added songs?')) return;
  const ids = new Set(state.uploadedSongs.map((s) => s.id));
  const currentId = getCurrentSong()?.id;
  if (ids.has(currentId)) document.getElementById('player').pause();
  await clearUploadedRecords();
  state.uploadedSongs.forEach((s) => {
    if (s.file) cleanupObjectUrl(s.file);
  });
  state.uploadedSongs = [];
  state.favoriteIds = state.favoriteIds.filter((id) => !ids.has(id));
  state.recentlyPlayed = state.recentlyPlayed.filter((item) => !ids.has(item.id));
  state.playlists.forEach((pl) => {
    pl.songIds = pl.songIds.filter((id) => !ids.has(id));
  });
  saveFavorites();
  saveRecents();
  savePlaylists();
  rebuildSongLibrary(ids.has(currentId) ? undefined : currentId, ids.has(currentId));
  showToast('All added songs removed.', 'info');
}

// ==================== Export Library Backup ====================
export async function exportLibraryBackup() {
  try {
    const uploads = await Promise.all(
      state.uploadedSongs.map(async (song) => {
        if (!song.audioFile) return null;
        return {
          id: song.id,
          title: song.title,
          artist: song.artist,
          duration: song.duration,
          cover: song.cover || '',
          lyrics: song.lyrics || '',
          fileName: song.audioFile.name || `${song.title}.mp3`,
          fileType: song.audioFile.type || 'audio/mpeg',
          audioData: await readFileAsDataUrl(song.audioFile),
        };
      })
    );
    const validUploads = uploads.filter(Boolean);
    const backup = {
      format: 'music-player-backup',
      version: 1,
      createdAt: new Date().toISOString(),
      uploads: validUploads,
      trackOverrides: state.trackOverrides,
      playlists: state.playlists,
      favoriteIds: state.favoriteIds,
      recentlyPlayed: state.recentlyPlayed,
      preferences: {
        theme: getStored(STORAGE.theme, 'dark'),
        accent: getStored(STORAGE.accent, 'purple'),
        playback: getStored(STORAGE.playback, {}),
      },
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(backup)], { type: 'application/json' })
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `music-player-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Backup exported with ${validUploads.length} tracks.`, 'success');
  } catch (error) {
    console.error('Backup export error:', error);
    showToast('Backup could not be created. Try exporting fewer files.', 'error');
  }
}

// ==================== Import Library Backup ====================
export async function importLibraryBackup(file) {
  try {
    const backup = JSON.parse(await file.text());
    if (backup.format !== 'music-player-backup' || backup.version !== 1)
      throw new Error('Incompatible backup.');
    if (!window.confirm('Restore backup? Tracks, playlists, settings will be merged.')) return;
    const knownIds = new Set(state.songs.map((s) => s.id));
    const idMap = new Map();
    const importedSongs = [];
    for (const source of Array.isArray(backup.uploads) ? backup.uploads : []) {
      if (!source.audioData) continue;
      let id = String(source.id || makeSongId());
      if (knownIds.has(id)) id = makeSongId('restored');
      knownIds.add(id);
      idMap.set(String(source.id), id);
      const record = {
        id,
        title: String(source.title || 'Untitled track'),
        artist: String(source.artist || 'Local file'),
        duration: String(source.duration || '—'),
        cover: String(source.cover || ''),
        lyrics: String(source.lyrics || ''),
        audioFile: await dataUrlToFile(
          source.audioData,
          source.fileName || 'restored-audio.mp3',
          source.fileType
        ),
      };
      await saveUploadedRecord(record);
      const runtimeSong = createRuntimeUploadedSong(record);
      if (runtimeSong) importedSongs.push(runtimeSong);
    }
    state.trackOverrides = { ...state.trackOverrides, ...(backup.trackOverrides || {}) };
    state.uploadedSongs.push(...importedSongs);
    const remap = (id) => idMap.get(String(id)) || String(id);
    const importedPlaylists = (Array.isArray(backup.playlists) ? backup.playlists : [])
      .filter((p) => p && p.name && Array.isArray(p.songIds))
      .map((p) => ({
        id: makeSongId('playlist'),
        name: String(p.name).slice(0, 50),
        songIds: [...new Set(p.songIds.map(remap))],
      }));
    state.playlists.push(...importedPlaylists);
    state.favoriteIds = [
      ...new Set([
        ...state.favoriteIds,
        ...(Array.isArray(backup.favoriteIds) ? backup.favoriteIds.map(remap) : []),
      ]),
    ];
    state.recentlyPlayed = [
      ...state.recentlyPlayed,
      ...(Array.isArray(backup.recentlyPlayed)
        ? backup.recentlyPlayed.map((item) => ({ id: remap(item.id), playedAt: item.playedAt }))
        : []),
    ]
      .filter((item) => item.id)
      .sort((a, b) => new Date(b.playedAt) - new Date(a.playedAt))
      .slice(0, 20);
    if (backup.preferences) {
      if (backup.preferences.theme) setStored(STORAGE.theme, backup.preferences.theme);
      if (backup.preferences.accent) setStored(STORAGE.accent, backup.preferences.accent);
      if (backup.preferences.playback) {
        const restored = { ...backup.preferences.playback };
        if (restored.songId) restored.songId = remap(restored.songId);
        setStored(STORAGE.playback, restored);
      }
    }
    saveOverrides();
    saveFavorites();
    saveRecents();
    savePlaylists();
    const currentId = getCurrentSong()?.id;
    rebuildSongLibrary(currentId, false);
    showToast(
      `Restored ${importedSongs.length} tracks and ${importedPlaylists.length} playlists.`,
      'success'
    );
  } catch (error) {
    console.error('Import error:', error);
    showToast(error.message || 'Backup restore failed.', 'error');
  }
}

// ==================== Drag & Drop Upload ====================
export function initDragDropUpload() {
  let dragCounter = 0;

  document.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragCounter++;
    if (dragCounter === 1) document.body.classList.add('drag-over');
  });

  document.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragCounter--;
    if (dragCounter === 0) document.body.classList.remove('drag-over');
  });

  document.addEventListener('dragover', (e) => {
    e.preventDefault();
  });

  document.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragCounter = 0;
    document.body.classList.remove('drag-over');
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      await addSelectedFiles(files);
    }
  });
}
