/**
 * @typedef {Object} Song
 * @property {string} id
 * @property {string} title
 * @property {string} artist
 * @property {string} file
 * @property {string} duration
 * @property {string} cover
 * @property {string} lyrics
 * @property {string} [source]
 * @property {File} [audioFile]
 * @property {string} [replayGain]
 */

/**
 * @typedef {Object} Playlist
 * @property {string} id
 * @property {string} name
 * @property {string[]} songIds
 */

/**
 * @typedef {Object} PlaybackState
 * @property {string|null} songId
 * @property {number} position
 * @property {boolean} shuffle
 * @property {boolean} repeat
 * @property {number} rate
 * @property {number} volume
 */

/**
 * @typedef {Object} AppState
 * @property {Song[]} songs
 * @property {Song[]} uploadedSongs
 * @property {Song[]} starterSongs
 * @property {string[]} favoriteIds
 * @property {{id: string, playedAt: string}[]} recentlyPlayed
 * @property {Playlist[]} playlists
 * @property {Object.<string, {title:string, artist:string, cover:string, lyrics:string}>} trackOverrides
 * @property {number} currentIndex
 * @property {string|null} activePlaylistId
 * @property {boolean} isRepeat
 * @property {boolean} isShuffle
 * @property {boolean} isPlaying
 * @property {number} previousVolume
 * @property {boolean} isDraggingProgress
 * @property {number} sleepEndsAt
 * @property {number|null} sleepTimeout
 * @property {number|null} sleepInterval
 * @property {number} pendingResumePosition
 * @property {number} lastPlaybackSave
 * @property {string[]} tempQueue
 * @property {boolean} _pendingSkip
 */

const listeners = new Map();

/** @type {AppState} */
let state = {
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
  _pendingSkip: false,
  activeView: 'now-playing',
};

function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;

  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((val, i) => deepEqual(val, b[i]));
  }

  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => deepEqual(a[key], b[key]));
}

export function notify(key, data) {
  const keyListeners = listeners.get(key);
  if (keyListeners) {
    keyListeners.forEach((cb) => {
      try {
        cb(data);
      } catch (e) {
        console.error(`Store listener error for ${key}:`, e);
      }
    });
  }
}

export const store = {
  /**
   * Get current state snapshot
   * @returns {AppState}
   */
  getState() {
    return state;
  },

  /**
   * Update state partially
   * @param {Partial<AppState>} partial
   */
  setState(partial) {
    const prevState = { ...state };
    const nextState = { ...state, ...partial };

    Object.keys(partial).forEach((key) => {
      if (!deepEqual(prevState[key], nextState[key])) {
        state[key] = nextState[key];
        notify(key, state[key]);
      }
    });
  },

  /**
   * Subscribe to state changes
   * @template T
   * @param {keyof AppState} key
   * @param {(value: T) => void} callback
   * @returns {() => void}
   */
  subscribe(key, callback) {
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key).add(callback);
    return () => {
      const set = listeners.get(key);
      if (set) set.delete(callback);
    };
  },

  /**
   * Get derived state
   * @param {(state: AppState) => T} selector
   * @returns {T}
   */
  select(selector) {
    return selector(state);
  },

  /**
   * Replace entire state (for initialization)
   * @param {AppState} newState
   */
  replaceState(newState) {
    Object.assign(state, newState);
    listeners.forEach((callbacks, key) => {
      if (state[key] !== undefined) {
        callbacks.forEach((cb) => cb(state[key]));
      }
    });
  },
};

export default store;
