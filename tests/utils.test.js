import { formatTime, durationToSeconds, formatTotalDuration, formatPlayedTime, makeSongId, normaliseSongs, readAudioDuration } from '../src/modules/utils.js';
import { DEFAULT_DURATION } from '../src/modules/constants.js';

function assertEqual(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg}: expected "${expected}", got "${actual}"`);
  }
}

function assertTrue(condition, msg) {
  if (!condition) throw new Error(msg);
}

function assertThrows(fn, msg) {
  let threw = false;
  try { fn(); } catch { threw = true; }
  if (!threw) throw new Error(msg);
}

console.log('Running utils tests...');

// formatTime
assertEqual(formatTime(0), '00:00', 'formatTime(0)');
assertEqual(formatTime(59), '00:59', 'formatTime(59)');
assertEqual(formatTime(60), '01:00', 'formatTime(60)');
assertEqual(formatTime(90), '01:30', 'formatTime(90)');
assertEqual(formatTime(3661), '61:01', 'formatTime(3661)');
assertEqual(formatTime(-5), '00:00', 'formatTime(-5)');
assertEqual(formatTime(NaN), '00:00', 'formatTime(NaN)');
assertEqual(formatTime('120'), '02:00', 'formatTime("120")');

// durationToSeconds
assertEqual(durationToSeconds('00:00'), 0, 'durationToSeconds("00:00")');
assertEqual(durationToSeconds('01:30'), 90, 'durationToSeconds("01:30")');
assertEqual(durationToSeconds('10:05'), 605, 'durationToSeconds("10:05")');
assertEqual(durationToSeconds('invalid'), 0, 'durationToSeconds("invalid")');
assertEqual(durationToSeconds(''), 0, 'durationToSeconds("")');
assertEqual(durationToSeconds(null), 0, 'durationToSeconds(null)');

// formatTotalDuration
assertEqual(formatTotalDuration(0), 'duration unavailable', 'formatTotalDuration(0)');
assertEqual(formatTotalDuration(-1), 'duration unavailable', 'formatTotalDuration(-1)');
assertEqual(formatTotalDuration(30), '1 min', 'formatTotalDuration(30)');
assertEqual(formatTotalDuration(90), '2 min', 'formatTotalDuration(90)');
assertEqual(formatTotalDuration(1800), '30 min', 'formatTotalDuration(1800)');
assertEqual(formatTotalDuration(5400), '1h 30m', 'formatTotalDuration(5400)');
assertEqual(formatTotalDuration(3600), '1h 0m', 'formatTotalDuration(3600)');
assertEqual(formatTotalDuration(7260), '2h 1m', 'formatTotalDuration(7260)');
assertEqual(formatTotalDuration(NaN), 'duration unavailable', 'formatTotalDuration(NaN)');

// formatPlayedTime
const now = Date.now();
assertEqual(formatPlayedTime(now), 'Just now', 'formatPlayedTime(now)');
assertEqual(formatPlayedTime(now - 30000), 'Just now', 'formatPlayedTime(30s ago)');
assertEqual(formatPlayedTime(now - 60000), '1m ago', 'formatPlayedTime(1m ago)');
assertEqual(formatPlayedTime(now - 3600000), '1h ago', 'formatPlayedTime(1h ago)');
assertEqual(formatPlayedTime(now - 86400000), '1d ago', 'formatPlayedTime(1d ago)');
assertEqual(formatPlayedTime(now - 604800000), new Date(now - 604800000).toLocaleDateString(), 'formatPlayedTime(1w ago)');

// makeSongId
const id1 = makeSongId('test');
const id2 = makeSongId('test');
assertTrue(id1.startsWith('test-'), 'makeSongId prefix');
assertTrue(id1 !== id2, 'makeSongId uniqueness');

// normaliseSongs
const rawSongs = [
  { id: '1', title: 'Song 1', artist: 'Artist 1', file: 'song1.mp3', duration: '3:00', cover: '', lyrics: '' },
  { title: 'Song 2', artist: 'Artist 2', file: 'song2.mp3' },
  { id: '1', title: 'Duplicate', artist: 'Artist 3', file: 'song3.mp3' }, // duplicate id
  { title: 'No file', artist: 'Artist 4' }, // missing file
];
const normalized = normaliseSongs(rawSongs);
assertEqual(normalized.length, 3, 'normaliseSongs length');
assertEqual(normalized[0].id, '1', 'normaliseSongs first id');
assertEqual(normalized[1].id, 'song-2', 'normaliseSongs second id');
assertEqual(normalized[2].id, '1-2', 'normaliseSongs duplicate id handled');
assertEqual(normalized[0].source, 'starter', 'normaliseSongs source');
assertEqual(normalized[0].duration, '3:00', 'normaliseSongs duration');
assertEqual(normalized[1].duration, '—', 'normaliseSongs default duration');

// normaliseSongs error handling
assertThrows(() => normaliseSongs('not array'), 'normaliseSongs throws on non-array');
assertEqual(normaliseSongs([{ title: 'No file' }]).length, 0, 'normaliseSongs skips entries without file');

console.log('All utils tests passed!');