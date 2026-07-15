import { state } from '../src/modules/state.js';
import { store } from '../src/modules/store.js';
import { getCurrentSong, getPlaybackSequence, getActivePlaylist, getSongById } from '../src/modules/songs.js';
import { formatTime, durationToSeconds, normaliseSongs } from '../src/modules/utils.js';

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

function assertThrows(fn, msg) {
  let threw = false;
  try { fn(); } catch { threw = true; }
  if (!threw) throw new Error(msg);
}

console.log('Running player utility tests...');

// Test formatTime
resetState();
assertEqual(formatTime(0), '00:00', 'formatTime(0)');
assertEqual(formatTime(59), '00:59', 'formatTime(59)');
assertEqual(formatTime(60), '01:00', 'formatTime(60)');
assertEqual(formatTime(90), '01:30', 'formatTime(90)');
assertEqual(formatTime(3661), '61:01', 'formatTime(3661)');
assertEqual(formatTime(-5), '00:00', 'formatTime(-5)');
assertEqual(formatTime(NaN), '00:00', 'formatTime(NaN)');
assertEqual(formatTime('120'), '02:00', 'formatTime("120")');

// Test durationToSeconds
assertEqual(durationToSeconds('00:00'), 0, 'durationToSeconds("00:00")');
assertEqual(durationToSeconds('01:30'), 90, 'durationToSeconds("01:30")');
assertEqual(durationToSeconds('10:05'), 605, 'durationToSeconds("10:05")');
assertEqual(durationToSeconds('invalid'), 0, 'durationToSeconds("invalid")');
assertEqual(durationToSeconds(''), 0, 'durationToSeconds("")');
assertEqual(durationToSeconds(null), 0, 'durationToSeconds(null)');

// Test getCurrentSong with empty songs
resetState();
assertEqual(getCurrentSong(), undefined, 'getCurrentSong returns undefined for empty songs');

// Test getPlaybackSequence with empty songs
resetState();
assertEqual(getPlaybackSequence().length, 0, 'getPlaybackSequence returns empty array for empty songs');

// Test getPlaybackSequence with tempQueue
resetState();
const testSongs = normaliseSongs([
  { id: '1', title: 'Song 1', artist: 'Artist 1', file: 's1.mp3', duration: '3:00', cover: '', lyrics: '' },
  { id: '2', title: 'Song 2', artist: 'Artist 2', file: 's2.mp3', duration: '4:00', cover: '', lyrics: '' },
  { id: '3', title: 'Song 3', artist: 'Artist 3', file: 's3.mp3', duration: '5:00', cover: '', lyrics: '' },
]);
store.setState({ songs: testSongs, tempQueue: ['2'] });
const seq = getPlaybackSequence();
assertEqual(seq.length, 2, 'getPlaybackSequence includes current + tempQueue');
assertEqual(seq[0].id, '1', 'current song is first');
assertEqual(seq[1].id, '2', 'tempQueue song is second');

// Test getPlaybackSequence with active playlist
resetState();
store.setState({
  songs: testSongs,
  playlists: [{ id: 'pl1', name: 'Test Playlist', songIds: ['1', '3'] }],
  activePlaylistId: 'pl1'
});
const playlistSeq = getPlaybackSequence();
assertEqual(playlistSeq.length, 2, 'getPlaybackSequence uses active playlist');
assertEqual(playlistSeq[0].id, '1', 'playlist first song');
assertEqual(playlistSeq[1].id, '3', 'playlist second song');

// Test getActivePlaylist
resetState();
assertEqual(getActivePlaylist(), null, 'getActivePlaylist returns null when no playlists');
store.setState({ playlists: [{ id: 'pl1', name: 'Test', songIds: [] }], activePlaylistId: 'pl1' });
const pl = getActivePlaylist();
assertEqual(pl.id, 'pl1', 'getActivePlaylist returns playlist by id');

// Test getActivePlaylist clears invalid id
resetState();
store.setState({ playlists: [], activePlaylistId: 'invalid' });
assertEqual(getActivePlaylist(), null, 'getActivePlaylist clears invalid activePlaylistId');
const s2 = store.getState();
assertEqual(s2.activePlaylistId, null, 'activePlaylistId is cleared');

console.log('All player utility tests passed!');