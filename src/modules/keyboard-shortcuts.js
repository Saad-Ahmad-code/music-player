import { state } from './state.js';
import { togglePlayPause, nextSong, prevSong, toggleShuffle, toggleRepeat } from './player.js';
import { toggleMute, changeVolume } from './settings.js';
import { toggleFavoriteForCurrentSong, toggleLyricsDisplay } from './ui.js';
import { showToast } from './toast.js';
import { toggleVisualizer } from './visualizer.js';
import { toggleKaraoke } from './lazy-modules.js';
import { focusSmartSearch } from './smart-playlist-ui.js';
import { toggleReverb } from './reverb.js';
import { setReplayGainEnabled, isReplayGainEnabled } from './replaygain.js';
import { updateReplayGainDisplay } from './replaygain-ui.js';

export async function handleKeyboardShortcuts(e) {
  const active = document.activeElement;
  if (active && ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(active.tagName)) return;

  const handledKeys = [
    'KeyM',
    'KeyF',
    'KeyL',
    'KeyV',
    'KeyR',
    'KeyS',
    'KeyN',
    'KeyP',
    'KeyE',
    'KeyB',
    'KeyK',
    'KeyZ',
    'Slash',
    'KeyJ',
    'KeyH',
    'Home',
    'End',
  ];
  if (handledKeys.includes(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
  }

  switch (e.code) {
    case 'KeyZ':
      e.preventDefault();
      toggleShuffle();
      break;
    case 'Slash':
      if (!e.shiftKey) {
        document.getElementById('search')?.focus();
      } else {
        document.getElementById('shortcuts-dialog').showModal();
      }
      break;
    case 'Space':
      e.preventDefault();
      togglePlayPause();
      break;
    case 'ArrowRight':
      e.preventDefault();
      nextSong();
      break;
    case 'ArrowLeft':
      e.preventDefault();
      prevSong();
      break;
    case 'KeyM':
      e.preventDefault();
      toggleMute();
      break;
    case 'ArrowUp':
      e.preventDefault();
      changeVolume(0.1);
      break;
    case 'ArrowDown':
      e.preventDefault();
      changeVolume(-0.1);
      break;
    case 'KeyF':
      e.preventDefault();
      toggleFavoriteForCurrentSong();
      break;
    case 'KeyR':
      e.preventDefault();
      toggleRepeat();
      break;
    case 'KeyS':
      e.preventDefault();
      document.getElementById('search')?.focus();
      break;
    case 'KeyL': {
      e.preventDefault();
      const visible = toggleLyricsDisplay();
      showToast(visible ? 'Lyrics shown' : 'Lyrics hidden', 'info', 1000);
      break;
    }
    case 'KeyV':
      e.preventDefault();
      toggleVisualizer();
      showToast('Visualizer toggled', 'info', 1000);
      break;
    case 'KeyN': {
      e.preventDefault();
      const newState = !isReplayGainEnabled();
      setReplayGainEnabled(newState);
      const toggleBtn = document.getElementById('replaygain-toggle-btn');
      if (toggleBtn) toggleBtn.textContent = newState ? 'Enabled' : 'Disabled';
      const status = document.getElementById('replaygain-status');
      if (status) status.textContent = newState ? '(on)' : '(off)';
      updateReplayGainDisplay();
      break;
    }
    case 'KeyK':
      if (e.shiftKey) {
        const player = document.getElementById('player');
        if (Number.isFinite(player.duration)) {
          player.currentTime = Math.max(0, player.currentTime - 10);
          showToast('Seeked back 10s', 'info', 800);
        }
      } else {
        toggleKaraoke();
      }
      break;
    case 'KeyJ': {
      const p = document.getElementById('player');
      if (Number.isFinite(p.duration)) {
        p.currentTime = Math.max(0, p.currentTime - 10);
        showToast('Seeked back 10s', 'info', 800);
      }
      break;
    }
    case 'KeyH': {
      const p2 = document.getElementById('player');
      if (Number.isFinite(p2.duration)) {
        p2.currentTime = Math.max(0, p2.currentTime - 5);
      }
      break;
    }
    case 'Home':
      if (state.songs.length) {
        const { playSong } = await import('./player.js');
        playSong(0);
        showToast('First track', 'info', 1000);
      }
      break;
    case 'End':
      if (state.songs.length) {
        const { playSong: ps } = await import('./player.js');
        ps(state.songs.length - 1);
        showToast('Last track', 'info', 1000);
      }
      break;
    case 'KeyP':
      e.preventDefault();
      focusSmartSearch();
      break;
    case 'KeyE': {
      e.preventDefault();
      const panel = document.getElementById('eq-panel');
      const eqToggleBtn = document.getElementById('eq-toggle-btn');
      if (panel && eqToggleBtn) {
        panel.classList.toggle('hidden');
        eqToggleBtn.textContent = panel.classList.contains('hidden') ? 'Show' : 'Hide';
        showToast(panel.classList.contains('hidden') ? 'EQ hidden' : 'EQ shown', 'info', 800);
      }
      break;
    }
    case 'KeyB': {
      e.preventDefault();
      const newPreset = toggleReverb();
      showToast(`Reverb: ${newPreset === 'off' ? 'Off' : newPreset}`, 'info', 1000);
      document.querySelectorAll('.reverb-preset-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.preset === newPreset);
      });
      break;
    }
  }
}
