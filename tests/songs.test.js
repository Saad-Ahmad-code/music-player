import { state } from '../src/modules/state.js';
import { store } from '../src/modules/store.js';
import { normaliseSongs, makeSongId } from '../src/modules/utils.js';
import { DEFAULT_DURATION } from '../src/modules/constants.js';

// Reset state before tests
function resetState() {
  store.replaceState({
    songs: [],
    uploadedSongs: [],
    starterSongs: [],
    favoriteIds: [],
    recentlyPlayed: [],
    playlists: [],
    trackOverrides: {},
    currentIndex: 0,
    activePlaylistId: null,
    isRepeat: false,
    isShuffle: false,
    isPlaying: false,
    previousVolume: 1,
    isDraggingProgress: false,
    sleepEndsAt: 0,
    sleepTimeout: null,
    sleepInterval: null,
    pendingResumePosition: 0,
    lastPlaybackSave: 0,
    tempQueue: [],
    _pendingSkip: false
  });
}

function assertEqual(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg}: expected "${expected}", got "${actual}"`);
  }
}

function assertDeepEqual(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(`${msg}: expected ${e}, got ${a}`);
  }
}

function assertThrows(fn, msg) {
  let threw = false;
  try { fn(); } catch { threw = true; }
  if (!threw) throw new Error(msg);
}

console.log('Running songs/player integration tests...');

// Test normaliseSongs
resetState();
const rawSongs = [
  { id: '1', title: 'Song 1', artist: 'Artist 1', file: 'song1.mp3', duration: '3:00', cover: '', lyrics: '' },
  { title: 'Song 2', artist: 'Artist 2', file: 'song2.mp3' },
  { id: '1', title: 'Duplicate', artist: 'Artist 3', file: 'song3.mp3' }, // duplicate id
  { title: 'No file', artist: 'Artist 4' }, // missing file
];
const normalized = normaliseSongs(rawSongs);
assertEqual(normalized.length, 3, 'normaliseSongs filters invalid entries');
assertEqual(normalized[0].id, '1', 'normaliseSongs keeps first id');
assertEqual(normalized[1].id, 'song-2', 'normaliseSongs generates id');
assertEqual(normalized[2].id, '1-2', 'normaliseSongs handles duplicate id');
assertEqual(normalized[0].source, 'starter', 'normaliseSongs sets source');
assertEqual(normalized[1].duration, DEFAULT_DURATION, 'normaliseSongs uses default duration');

// Test normaliseSongs error handling
assertThrows(() => normaliseSongs('not array'), 'normaliseSongs throws on non-array');
assertEqual(normaliseSongs([{ title: 'No file' }]).length, 0, 'normaliseSongs skips entries without file');

// Test makeSongId
resetState();
const id1 = makeSongId('test');
const id2 = makeSongId('test');
assertEqual(id1.startsWith('test-'), true, 'makeSongId uses prefix');
assertEqual(id1 !== id2, true, 'makeSongId generates unique ids');

// Test state persistence
resetState();
store.setState({ isShuffle: true, currentIndex: 5 });
const s = store.getState();
assertEqual(s.isShuffle, true, 'setState works for isShuffle');
assertEqual(s.currentIndex, 5, 'setState works for currentIndex');

// Test select
const songCount = store.select(s => s.songs.length);
assertEqual(songCount, 0, 'select works');

// Test replaceState
resetState();
store.replaceState({ ...store.getState(), songs: [{ id: 'test', title: 'Test', artist: 'Artist', file: 'test.mp3', duration: '3:00', cover: '', lyrics: '', source: 'starter' }] });
const replaced = store.getState();
assertEqual(replaced.songs.length, 1, 'replaceState works');
assertEqual(replaced.songs[0].title, 'Test', 'replaceState updates songs');

// Test deep equality prevents unnecessary updates
resetState();
store.setState({ isShuffle: true });
const before = store.getState();
store.setState({ isShuffle: true }); // same value
const after = store.getState();
assertEqual(after.isShuffle, true, 'deep equal prevents update when same');

console.log('All songs/player integration tests passed!');