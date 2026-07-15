import { getCurrentSong } from './songs.js';
import { togglePlayPause, nextSong, prevSong } from './player.js';
import { DEFAULT_COVER } from './constants.js';

export function setupMediaSession() {
  if (!('mediaSession' in navigator)) return;

  const player = document.getElementById('player');
  if (!player) return;

  const updateMetadata = () => {
    const song = getCurrentSong();
    if (!song) return;

    navigator.mediaSession.metadata = new MediaMetadata({
      title: song.title,
      artist: song.artist,
      album: 'Music Player',
      artwork: [{ src: song.cover || DEFAULT_COVER, sizes: '512x512', type: 'image/jpeg' }],
    });
  };

  navigator.mediaSession.setActionHandler('play', () => togglePlayPause());
  navigator.mediaSession.setActionHandler('pause', () => togglePlayPause());
  navigator.mediaSession.setActionHandler('previoustrack', () => prevSong());
  navigator.mediaSession.setActionHandler('nexttrack', () => nextSong());
  navigator.mediaSession.setActionHandler('seekbackward', (details) => {
    player.currentTime = Math.max(0, player.currentTime - (details.seekOffset || 10));
  });
  navigator.mediaSession.setActionHandler('seekforward', (details) => {
    player.currentTime = Math.min(player.duration, player.currentTime + (details.seekOffset || 10));
  });
  navigator.mediaSession.setActionHandler('seekto', (details) => {
    if (details.fastSeek && 'fastSeek' in player) {
      player.fastSeek(details.seekTime);
    } else {
      player.currentTime = details.seekTime;
    }
  });

  player.addEventListener('loadedmetadata', updateMetadata);
  document.addEventListener('songChanged', updateMetadata);
}
