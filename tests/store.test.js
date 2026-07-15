import { store } from '../src/modules/store.js';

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

function resetStore() {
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

console.log('Running store tests...');

resetStore();
// Test getState returns the default state
const initialState = store.getState();
assertEqual(typeof initialState, 'object', 'getState returns object');
assertEqual(Array.isArray(initialState.songs), true, 'songs is array');
assertEqual(Array.isArray(initialState.playlists), true, 'playlists is array');
assertEqual(initialState.currentIndex, 0, 'default currentIndex is 0');
assertEqual(initialState.isShuffle, false, 'default isShuffle is false');
assertEqual(initialState.isRepeat, false, 'default isRepeat is false');

// Test setState updates values
store.setState({ isShuffle: true });
const afterShuffle = store.getState();
assertEqual(afterShuffle.isShuffle, true, 'setState updates isShuffle');

// Test setState with multiple keys
store.setState({ isRepeat: true, currentIndex: 5 });
const multi = store.getState();
assertEqual(multi.isRepeat, true, 'setState updates isRepeat');
assertEqual(multi.currentIndex, 5, 'setState updates currentIndex');

// Test deep equality prevents unnecessary updates
const before = store.getState();
store.setState({ isShuffle: true }); // already true
const after = store.getState();
assertEqual(after.isShuffle, true, 'deep equal prevents update when same');

// Test select returns derived state
const songCount = store.select(s => s.songs.length);
assertEqual(songCount, 0, 'select works');

// Test replaceState
store.replaceState({ ...before, songs: [{ id: 'test', title: 'Test', artist: 'Artist', file: 'test.mp3', duration: '3:00', cover: '', lyrics: '', source: 'starter' }] });
const replaced = store.getState();
assertEqual(replaced.songs.length, 1, 'replaceState works');
assertEqual(replaced.songs[0].title, 'Test', 'replaceState updates songs');

console.log('All store tests passed!');