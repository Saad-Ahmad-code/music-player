import { state } from './state.js';
import { showToast } from './toast.js';
import { durationToSeconds } from './utils.js';

const STORAGE_KEY = 'musicPlayer.smartPlaylists';
const TAGS_KEY = 'musicPlayer.songTags';

export const AVAILABLE_MOODS = [
  'chill',
  'relaxing',
  'calm',
  'peaceful',
  'upbeat',
  'energetic',
  'intense',
  'powerful',
  'happy',
  'joyful',
  'cheerful',
  'sad',
  'melancholic',
  'emotional',
  'dark',
  'romantic',
  'dreamy',
  'atmospheric',
];

export const AVAILABLE_GENRES = [
  'rock',
  'pop',
  'jazz',
  'classical',
  'acoustic',
  'electronic',
  'hip-hop',
  'rnb',
  'indie',
  'folk',
  'metal',
  'punk',
  'reggae',
  'blues',
  'country',
  'lofi',
  'ambient',
  'house',
  'techno',
];

export const AVAILABLE_DECADES = ['60s', '70s', '80s', '90s', '00s', '10s', '20s'];
export const AVAILABLE_TEMPOS = ['slow', 'medium', 'fast'];

export function getSongTags(songId) {
  try {
    const tags = JSON.parse(localStorage.getItem(TAGS_KEY) || '{}');
    return tags[songId] || { moods: [], genres: [], decades: [], tempos: [] };
  } catch {
    return { moods: [], genres: [], decades: [], tempos: [] };
  }
}

export function setSongTags(songId, tags) {
  try {
    const allTags = JSON.parse(localStorage.getItem(TAGS_KEY) || '{}');
    allTags[songId] = tags;
    localStorage.setItem(TAGS_KEY, JSON.stringify(allTags));
  } catch {}
}

export function addTag(songId, tagType, value) {
  const tags = getSongTags(songId);
  if (!tags[tagType]) tags[tagType] = [];
  if (!tags[tagType].includes(value)) {
    tags[tagType].push(value);
    setSongTags(songId, tags);
    return true;
  }
  return false;
}

export function removeTag(songId, tagType, value) {
  const tags = getSongTags(songId);
  if (tags[tagType]) {
    tags[tagType] = tags[tagType].filter((t) => t !== value);
    setSongTags(songId, tags);
    return true;
  }
  return false;
}

export function clearTags(songId) {
  setSongTags(songId, { moods: [], genres: [], decades: [], tempos: [] });
}

export function getTagsForDisplay(songId) {
  const tags = getSongTags(songId);
  return {
    moods: tags.moods || [],
    genres: tags.genres || [],
    decades: tags.decades || [],
    tempos: tags.tempos || [],
  };
}

export function parseSmartQuery(query) {
  const lower = query.toLowerCase().trim();
  if (!lower) return { filters: [], sort: 'relevance' };

  const filters = [];
  let sort = 'relevance';

  const moodMatches = AVAILABLE_MOODS.filter((mood) => lower.includes(mood));
  if (moodMatches.length) {
    filters.push({ type: 'mood', values: moodMatches });
  }

  const genreMatches = AVAILABLE_GENRES.filter((genre) => lower.includes(genre));
  if (genreMatches.length) {
    filters.push({ type: 'genre', values: genreMatches });
  }

  const decadeMatches = AVAILABLE_DECADES.filter((decade) => lower.includes(decade));
  if (decadeMatches.length) {
    filters.push({ type: 'decade', values: decadeMatches });
  }

  const tempoMatches = AVAILABLE_TEMPOS.filter((tempo) => lower.includes(tempo));
  if (tempoMatches.length) {
    filters.push({ type: 'tempo', values: tempoMatches });
  }

  const artistMatch = lower.match(/(?:artist|by)\s*[:\s]+([a-z0-9\s&]+)/i);
  if (artistMatch) {
    filters.push({ type: 'artist', values: [artistMatch[1].trim()] });
  }

  const titleMatch = lower.match(/(?:title|called)\s*[:\s]+([a-z0-9\s]+)/i);
  if (titleMatch) {
    filters.push({ type: 'title', values: [titleMatch[1].trim()] });
  }

  const durationUnder = lower.match(/under\s*(\d+)\s*(?:min|minute)/i);
  if (durationUnder) {
    const mins = parseInt(durationUnder[1]);
    filters.push({ type: 'duration', operator: 'lt', value: mins * 60 });
  }

  const durationOver = lower.match(/(?:over|more than)\s*(\d+)\s*(?:min|minute)/i);
  if (durationOver) {
    const mins = parseInt(durationOver[1]);
    filters.push({ type: 'duration', operator: 'gt', value: mins * 60 });
  }

  const durationBetween = lower.match(/between\s*(\d+)\s*and\s*(\d+)\s*(?:min|minute)/i);
  if (durationBetween) {
    const min = parseInt(durationBetween[1]) * 60;
    const max = parseInt(durationBetween[2]) * 60;
    filters.push({ type: 'duration', operator: 'between', value: [min, max] });
  }

  if (lower.includes('shortest')) {
    sort = 'duration-asc';
  } else if (lower.includes('longest')) {
    sort = 'duration-desc';
  } else if (lower.includes('by title') || lower.includes('alphabetical')) {
    sort = 'title-asc';
  } else if (lower.includes('by artist')) {
    sort = 'artist-asc';
  } else if (lower.includes('by duration')) {
    sort = 'duration-asc';
  }

  if (lower.includes('random') || lower.includes('shuffle') || lower.includes('surprise')) {
    sort = 'random';
  }

  return { filters, sort };
}

export function filterSongs(query, songs = state.songs) {
  if (!query || !query.trim()) return songs;

  const parsed = parseSmartQuery(query);
  if (!parsed.filters.length) {
    const lower = query.toLowerCase().trim();
    return songs.filter(
      (song) =>
        song.title.toLowerCase().includes(lower) || song.artist.toLowerCase().includes(lower)
    );
  }

  let results = [...songs];

  for (const filter of parsed.filters) {
    switch (filter.type) {
      case 'mood':
        results = results.filter((song) => {
          const tags = getSongTags(song.id);
          return filter.values.some((v) => (tags.moods || []).includes(v));
        });
        break;
      case 'genre':
        results = results.filter((song) => {
          const tags = getSongTags(song.id);
          return filter.values.some((v) => (tags.genres || []).includes(v));
        });
        break;
      case 'decade':
        results = results.filter((song) => {
          const tags = getSongTags(song.id);
          return filter.values.some((v) => (tags.decades || []).includes(v));
        });
        break;
      case 'tempo':
        results = results.filter((song) => {
          const tags = getSongTags(song.id);
          return filter.values.some((v) => (tags.tempos || []).includes(v));
        });
        break;
      case 'artist':
        results = results.filter((song) =>
          filter.values.some((v) => song.artist.toLowerCase().includes(v))
        );
        break;
      case 'title':
        results = results.filter((song) =>
          filter.values.some((v) => song.title.toLowerCase().includes(v))
        );
        break;
      case 'duration':
        results = results.filter((song) => {
          const duration = durationToSeconds(song.duration);
          if (duration === 0 && song.duration !== '0:00') return false;
          if (filter.operator === 'lt') return duration > 0 && duration < filter.value;
          if (filter.operator === 'gt') return duration > filter.value;
          if (filter.operator === 'between') {
            return duration > filter.value[0] && duration < filter.value[1];
          }
          return true;
        });
        break;
    }
  }

  switch (parsed.sort) {
    case 'title-asc':
      results.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case 'title-desc':
      results.sort((a, b) => b.title.localeCompare(a.title));
      break;
    case 'artist-asc':
      results.sort((a, b) => a.artist.localeCompare(b.artist));
      break;
    case 'duration-asc':
      results.sort((a, b) => durationToSeconds(a.duration) - durationToSeconds(b.duration));
      break;
    case 'duration-desc':
      results.sort((a, b) => durationToSeconds(b.duration) - durationToSeconds(a.duration));
      break;
    case 'random':
      for (let i = results.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [results[i], results[j]] = [results[j], results[i]];
      }
      break;
    default:
      break;
  }

  return results;
}

export function getSavedSmartPlaylists() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function saveSmartPlaylist(name, query) {
  const playlists = getSavedSmartPlaylists();
  if (playlists.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    showToast(`A smart playlist named "${name}" already exists.`, 'error');
    return false;
  }
  playlists.push({ id: Date.now().toString(36), name, query, createdAt: new Date().toISOString() });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(playlists));
  return true;
}

export function deleteSmartPlaylist(id) {
  const playlists = getSavedSmartPlaylists().filter((p) => p.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(playlists));
}

export function updateSmartPlaylist(id, name, query) {
  const playlists = getSavedSmartPlaylists();
  const index = playlists.findIndex((p) => p.id === id);
  if (index >= 0) {
    playlists[index].name = name;
    playlists[index].query = query;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(playlists));
    return true;
  }
  return false;
}

export function suggestTags(song) {
  const suggestions = { moods: [], genres: [], decades: [], tempos: [] };
  const title = song.title.toLowerCase();
  const artist = song.artist.toLowerCase();

  const genreMap = {
    rock: ['rock', 'hard rock', 'alternative', 'indie rock'],
    pop: ['pop', 'dance pop', 'synthpop'],
    jazz: ['jazz', 'smooth jazz', 'bebop'],
    classical: ['classical', 'symphony', 'concerto', 'sonata'],
    acoustic: ['acoustic', 'unplugged', 'folk', 'singer songwriter'],
    electronic: ['electronic', 'edm', 'techno', 'house', 'dubstep'],
    'hip-hop': ['hip hop', 'rap', 'r&b', 'trap'],
    metal: ['metal', 'heavy metal', 'death metal', 'thrash'],
    reggae: ['reggae', 'ska', 'dub'],
    blues: ['blues', 'delta blues', 'electric blues'],
    country: ['country', 'bluegrass'],
    lofi: ['lofi', 'lo-fi', 'chillhop'],
  };

  for (const [genre, keywords] of Object.entries(genreMap)) {
    if (keywords.some((k) => title.includes(k) || artist.includes(k))) {
      suggestions.genres.push(genre);
    }
  }

  const moodMap = {
    chill: ['chill', 'relax', 'calm', 'peaceful', 'lofi', 'ambient'],
    upbeat: ['upbeat', 'happy', 'cheerful', 'dance', 'party'],
    sad: ['sad', 'lonely', 'heartbreak', 'cry', 'emotional', 'melancholy'],
    energetic: ['energetic', 'intense', 'powerful', 'pump', 'workout'],
    romantic: ['romantic', 'love', 'heart', 'sweet'],
    dark: ['dark', 'gothic', 'mysterious', 'haunting'],
  };

  for (const [mood, keywords] of Object.entries(moodMap)) {
    if (keywords.some((k) => title.includes(k))) {
      suggestions.moods.push(mood);
    }
  }

  if (title.includes('fast') || title.includes('quick') || title.includes('speed')) {
    suggestions.tempos.push('fast');
  }
  if (title.includes('slow') || title.includes('lento')) {
    suggestions.tempos.push('slow');
  }

  const decades = ['60s', '70s', '80s', '90s', '00s', '10s', '20s'];
  for (const decade of decades) {
    if (title.includes(decade) || artist.includes(decade)) {
      suggestions.decades.push(decade);
    }
  }

  return {
    moods: [...new Set(suggestions.moods)],
    genres: [...new Set(suggestions.genres)],
    decades: [...new Set(suggestions.decades)],
    tempos: [...new Set(suggestions.tempos)],
  };
}
