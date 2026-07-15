/**
 * @typedef {Object} Song
 * @property {string} id - Unique identifier
 * @property {string} title - Track title
 * @property {string} artist - Artist name
 * @property {string} file - Audio file URL or object URL
 * @property {string} duration - Formatted duration (MM:SS)
 * @property {string} cover - Cover image URL
 * @property {string} lyrics - Lyrics text with optional timestamps
 * @property {'starter'|'uploaded'} [source] - Source type
 * @property {File} [audioFile] - Original File object for uploaded songs
 * @property {number} [replayGain] - ReplayGain value in dB
 */

/**
 * @typedef {Object} Playlist
 * @property {string} id - Unique identifier
 * @property {string} name - Playlist name
 * @property {string[]} songIds - Array of song IDs in order
 */

/**
 * @typedef {Object} PlaybackState
 * @property {string|null} songId - Current song ID
 * @property {number} position - Playback position in seconds
 * @property {boolean} shuffle - Shuffle mode enabled
 * @property {boolean} repeat - Repeat mode enabled
 * @property {number} rate - Playback rate
 * @property {number} volume - Volume level (0-1)
 */

/**
 * @typedef {Object} AppState
 * @property {Song[]} songs - All songs (starter + uploaded)
 * @property {Song[]} uploadedSongs - User uploaded songs
 * @property {Song[]} starterSongs - Built-in starter songs
 * @property {string[]} favoriteIds - Array of favorite song IDs
 * @property {{id: string, playedAt: string}[]} recentlyPlayed - Recently played entries
 * @property {Playlist[]} playlists - User playlists
 * @property {Object.<string, {title:string, artist:string, cover:string, lyrics:string}>} trackOverrides - Track metadata overrides
 * @property {number} currentIndex - Current song index in songs array
 * @property {string|null} activePlaylistId - Currently active playlist ID
 * @property {boolean} isRepeat - Repeat mode
 * @property {boolean} isShuffle - Shuffle mode
 * @property {boolean} isPlaying - Currently playing
 * @property {number} previousVolume - Volume before mute
 * @property {boolean} isDraggingProgress - User dragging progress bar
 * @property {number} sleepEndsAt - Sleep timer end timestamp
 * @property {number|null} sleepTimeout - Sleep timer timeout handle
 * @property {number|null} sleepInterval - Sleep timer interval handle
 * @property {number} pendingResumePosition - Resume position for restored playback
 * @property {number} lastPlaybackSave - Last playback state save timestamp
 * @property {string[]} tempQueue - Temporary queue of song IDs
 * @property {boolean} _pendingSkip - Crossfade skip pending flag
 */

/**
 * @typedef {Object} StorageData
 * @property {string[]} favorites
 * @property {{id:string, playedAt:string}[]} recent
 * @property {Playlist[]} playlists
 * @property {Object.<string, {title:string, artist:string, cover:string, lyrics:string}>} overrides
 * @property {PlaybackState} playback
 * @property {number} sleepEndsAt
 * @property {string|null} activePlaylist
 * @property {string[]} queue
 */

/**
 * @typedef {Object} UploadRecord
 * @property {string} id
 * @property {string} title
 * @property {string} artist
 * @property {string} duration
 * @property {string} cover
 * @property {string} lyrics
 * @property {File} audioFile
 */

/**
 * @typedef {Object} BackupData
 * @property {string} format
 * @property {number} version
 * @property {string} createdAt
 * @property {Array<UploadRecord & {fileName:string, fileType:string, audioData:string}>} uploads
 * @property {Object.<string, {title:string, artist:string, cover:string, lyrics:string}>} trackOverrides
 * @property {Playlist[]} playlists
 * @property {string[]} favoriteIds
 * @property {{id:string, playedAt:string}[]} recentlyPlayed
 * @property {Object} preferences
 */

/**
 * @typedef {Object} TimedLyricLine
 * @property {number} time - Time in seconds
 * @property {string} text - Lyric text
 * @property {Array<{word:string, start:number}>} [words] - Word-level timing
 */

/**
 * @typedef {Object} EQPreset
 * @property {string} name
 * @property {number[]} gains - 10-band gains
 */

/**
 * @typedef {Object} ReverbPreset
 * @property {string} name
 * @property {number} duration
 * @property {number} decay
 * @property {number} density
 */
