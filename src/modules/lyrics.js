let lyrics = [];
let hasTimedLyrics = false;
let currentLyricIndex = null;
let lastLyricsUpdate = 0;
import { LYRICS_UPDATE_INTERVAL } from './constants.js';

const lyricsCache = new Map();

let lyricsLinesContainer = null;
let lyricsStatus = null;
let player = null;

function getElements() {
  if (!lyricsLinesContainer) {
    lyricsLinesContainer = document.getElementById('lyrics-lines');
    lyricsStatus = document.getElementById('lyrics-status');
    player = document.getElementById('player');
  }
}

function parseTimestamp(minutes, seconds, fraction = '') {
  const wholeMinutes = Number(minutes);
  const wholeSeconds = Number(seconds);
  if (!Number.isFinite(wholeMinutes) || !Number.isFinite(wholeSeconds) || wholeSeconds >= 60)
    return null;
  return wholeMinutes * 60 + wholeSeconds + (fraction ? Number(`0.${fraction}`) : 0);
}

function parseWordTimings(text, baseTime) {
  const wordPat = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>([^<]*)/g;
  let match;
  const words = [];
  let lastEnd = 0;
  while ((match = wordPat.exec(text)) !== null) {
    const before = text.slice(lastEnd, match.index);
    if (before.trim()) {
      words.push({ word: before, start: baseTime });
    }
    const wt = parseTimestamp(match[1], match[2], match[3]);
    if (wt !== null) {
      words.push({ word: match[4] || '', start: wt });
      baseTime = wt;
    }
    lastEnd = wordPat.lastIndex;
  }
  const after = text.slice(lastEnd);
  if (after.trim()) words.push({ word: after, start: baseTime });
  return words.length > 0 ? words : null;
}

export function parseTimedLyrics(lyricsText) {
  if (typeof lyricsText !== 'string' || !lyricsText.trim()) return [];
  const timed = [];
  const plain = [];
  let order = 0;

  lyricsText
    .replace(/\r/g, '')
    .split('\n')
    .forEach((rawLine) => {
      const trimmed = rawLine.trim();
      if (!trimmed) return;

      if (/^\[(ti|ar|al|by|offset|re|ve):/i.test(trimmed)) return;

      const text = trimmed.replace(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g, '').trim();
      const tags = [...trimmed.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];

      if (!tags.length) {
        if (text) plain.push({ time: null, text });
        return;
      }

      if (!text) return;
      tags.forEach((tag) => {
        const time = parseTimestamp(tag[1], tag[2], tag[3]);
        if (time !== null) {
          const words = parseWordTimings(text, time);
          timed.push({ time, text, order: order++, words });
        }
      });
    });

  if (!timed.length) return plain;
  const sorted = timed.sort((a, b) => a.time - b.time || a.order - b.order);
  return sorted.map(({ time, text, words }) => ({ time, text, words }));
}

function createLine(text, className) {
  const line = document.createElement('p');
  line.className = `lyric-line ${className}`;
  line.textContent = text || '\u00A0';
  return line;
}

function setStatus(text) {
  getElements();
  lyricsStatus.textContent = text;
}

function renderTimedLyrics(index) {
  getElements();
  lyricsLinesContainer.replaceChildren();
  if (!lyrics.length) return;
  if (index < 0) {
    lyricsLinesContainer.append(
      createLine('', 'previous'),
      createLine('Instrumental', 'current is-waiting'),
      createLine(lyrics[0].text, 'next')
    );
  } else {
    lyricsLinesContainer.append(
      createLine(lyrics[index - 1]?.text, 'previous'),
      createLine(lyrics[index]?.text, 'current'),
      createLine(lyrics[index + 1]?.text, 'next')
    );
  }
  setStatus('Synced');
}

function renderStaticLyrics() {
  getElements();
  lyricsLinesContainer.replaceChildren();
  lyrics.forEach((line) => lyricsLinesContainer.appendChild(createLine(line.text, 'static')));
  setStatus('Text');
}

function findLyricIndex(time) {
  let low = 0;
  let high = lyrics.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (lyrics[middle].time <= time) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}

export function updateLyricsSync(force = false, currentTime) {
  if (!hasTimedLyrics || !lyrics.length) return;
  const now = performance.now();
  if (!force && now - lastLyricsUpdate < LYRICS_UPDATE_INTERVAL) return;
  lastLyricsUpdate = now;
  getElements();
  const time = currentTime !== undefined ? currentTime : player.currentTime || 0;
  const index = findLyricIndex(time);
  if (force || index !== currentLyricIndex) {
    currentLyricIndex = index;
    renderTimedLyrics(index);
  }
}

export function resetLyrics() {
  lyrics = [];
  hasTimedLyrics = false;
  currentLyricIndex = null;
  lastLyricsUpdate = 0;
  getElements();
  lyricsLinesContainer.replaceChildren();
  setStatus('');
}

export function hasLyrics() {
  return lyrics.length > 0 && lyrics.some((line) => line.text && line.text.trim());
}

export function hasTimedLyricsData() {
  return hasTimedLyrics;
}

export function getTimedLyrics() {
  return lyrics;
}

export function getCurrentLyricIndex() {
  return currentLyricIndex;
}

export function initLyrics() {
  getElements();
}

export function setTimedLyrics(songIdOrParsed, rawLyrics = null) {
  if (typeof songIdOrParsed === 'string' && rawLyrics !== null) {
    const songId = songIdOrParsed;
    if (lyricsCache.has(songId)) {
      lyrics = lyricsCache.get(songId);
    } else {
      lyrics = parseTimedLyrics(rawLyrics);
      lyricsCache.set(songId, lyrics);
    }
  } else {
    lyrics = Array.isArray(songIdOrParsed) ? songIdOrParsed : [];
  }
  hasTimedLyrics = lyrics.some((line) => Number.isFinite(line.time));
  currentLyricIndex = null;
  lastLyricsUpdate = 0;
  if (hasTimedLyrics) updateLyricsSync(true);
  else renderStaticLyrics();
}
