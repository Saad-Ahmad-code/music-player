import { state } from './state.js';
import {
  togglePlayPause,
  nextSong,
  prevSong,
  toggleShuffle,
  toggleRepeat,
  playSong,
} from './player.js';
import { toggleMute, changeVolume } from './settings.js';
import { toggleFavoriteForCurrentSong, toggleLyricsDisplay } from './ui.js';
import { toggleVisualizer } from './visualizer.js';
import { showToast } from './toast.js';
import { filterSongs } from './smart-playlist.js';

const STORAGE_KEY = 'musicPlayer.voiceEnabled';

let recognition = null;
let isListening = false;
let isEnabled = true;
let filterSongsFn = null;

async function initFilterSongs() {
  try {
    filterSongsFn = filterSongs;
  } catch (e) {
    console.warn('Smart playlist module not available for voice control');
  }
}

const COMMANDS = {
  play: { action: togglePlayPause, description: 'Play or pause' },
  pause: { action: togglePlayPause, description: 'Play or pause' },
  resume: { action: togglePlayPause, description: 'Play or pause' },
  stop: {
    action: () => {
      document.getElementById('player').pause();
    },
    description: 'Stop playback',
  },
  next: { action: nextSong, description: 'Next track' },
  skip: { action: nextSong, description: 'Next track' },
  forward: { action: nextSong, description: 'Next track' },
  previous: { action: prevSong, description: 'Previous track' },
  back: { action: prevSong, description: 'Previous track' },
  prev: { action: prevSong, description: 'Previous track' },
  'volume up': { action: () => changeVolume(0.1), description: 'Volume up' },
  louder: { action: () => changeVolume(0.1), description: 'Volume up' },
  'volume down': { action: () => changeVolume(-0.1), description: 'Volume down' },
  softer: { action: () => changeVolume(-0.1), description: 'Volume down' },
  mute: { action: toggleMute, description: 'Mute / unmute' },
  unmute: { action: toggleMute, description: 'Mute / unmute' },
  shuffle: { action: toggleShuffle, description: 'Toggle shuffle' },
  'shuffle on': {
    action: () => {
      if (!state.isShuffle) toggleShuffle();
    },
    description: 'Turn shuffle on',
  },
  'shuffle off': {
    action: () => {
      if (state.isShuffle) toggleShuffle();
    },
    description: 'Turn shuffle off',
  },
  repeat: { action: toggleRepeat, description: 'Toggle repeat' },
  'repeat on': {
    action: () => {
      if (!state.isRepeat) toggleRepeat();
    },
    description: 'Turn repeat on',
  },
  'repeat off': {
    action: () => {
      if (state.isRepeat) toggleRepeat();
    },
    description: 'Turn repeat off',
  },
  favorite: { action: toggleFavoriteForCurrentSong, description: 'Toggle favorite' },
  like: { action: toggleFavoriteForCurrentSong, description: 'Toggle favorite' },
  lyrics: { action: toggleLyricsDisplay, description: 'Toggle lyrics' },
  visualizer: { action: toggleVisualizer, description: 'Toggle visualizer' },
  visuals: { action: toggleVisualizer, description: 'Toggle visualizer' },
};

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

export function isVoiceSupported() {
  return !!SpeechRecognition;
}

export function getVoiceStatus() {
  return { isListening, isSupported: isVoiceSupported(), isEnabled };
}

export function initVoiceControl() {
  if (!isVoiceSupported()) {
    console.warn('Voice control not supported in this browser.');
    return false;
  }

  initFilterSongs();

  recognition = new SpeechRecognition();
  recognition.lang = 'en-US';
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 3;

  recognition.onstart = () => {
    isListening = true;
    updateVoiceUI();
    showToast('🎤 Listening...', 'info', 2000);
    document.dispatchEvent(new CustomEvent('voiceStarted'));
  };

  recognition.onend = () => {
    isListening = false;
    updateVoiceUI();
    if (isEnabled && !document.hidden) {
      setTimeout(() => {
        if (isEnabled && !isListening && !document.hidden) {
          try {
            recognition.start();
          } catch {}
        }
      }, 500);
    }
    document.dispatchEvent(new CustomEvent('voiceEnded'));
  };

  recognition.onerror = (event) => {
    console.warn('Voice recognition error:', event.error);
    if (event.error === 'not-allowed') {
      showToast('Voice access denied. Please allow microphone access.', 'error');
      isEnabled = false;
      setVoiceEnabled(false);
      updateVoiceUI();
    } else if (event.error === 'no-speech') {
      // Silently continue
    } else if (event.error === 'audio-capture') {
      showToast('No microphone found.', 'error');
      isEnabled = false;
      setVoiceEnabled(false);
      updateVoiceUI();
    }
  };

  recognition.onresult = (event) => {
    const results = event.results;
    const lastResult = results[results.length - 1];
    const transcript = lastResult[0].transcript.toLowerCase().trim();

    if (lastResult.isFinal) {
      processCommand(transcript);
    } else {
      document.dispatchEvent(new CustomEvent('voiceInterim', { detail: { transcript } }));
    }
  };

  return true;
}

function processCommand(transcript) {
  const cleaned = transcript.replace(/^[^\w\s]+|[^\w\s]+$/g, '').trim();
  if (!cleaned) return;

  for (const [phrase, command] of Object.entries(COMMANDS)) {
    if (cleaned === phrase || cleaned.startsWith(phrase + ' ') || cleaned.endsWith(' ' + phrase)) {
      let param = '';
      if (cleaned.startsWith(phrase + ' ')) {
        param = cleaned.substring(phrase.length + 1).trim();
      } else if (cleaned.endsWith(' ' + phrase)) {
        param = cleaned.substring(0, cleaned.length - phrase.length - 1).trim();
      }
      executeCommand(command, param);
      return;
    }
  }

  const playMatch = cleaned.match(/^(?:play|find|search for|show me)\s+(.+)/);
  if (playMatch) {
    const query = playMatch[1].trim();
    if (query && filterSongsFn) {
      const results = filterSongsFn(query);
      if (results.length) {
        const idx = state.songs.findIndex((s) => s.id === results[0].id);
        if (idx >= 0) {
          playSong(idx);
          showToast(`▶ Playing "${results[0].title}"`, 'success', 2000);
          return;
        }
      }
      const searchInput = document.getElementById('smart-query-input');
      const searchBtn = document.getElementById('smart-search-btn');
      if (searchInput && searchBtn) {
        searchInput.value = query;
        searchBtn.click();
        showToast(`🔍 Searching for "${query}"`, 'info', 2000);
      } else {
        showToast('Search not available.', 'error');
      }
      return;
    }
  }

  const volMatch = cleaned.match(/set volume to\s*(\d+)/);
  if (volMatch) {
    const val = parseInt(volMatch[1]);
    if (val >= 0 && val <= 100) {
      const vol = val / 100;
      document.getElementById('player').volume = vol;
      document.getElementById('volume').value = vol;
      if (vol > 0) state.previousVolume = vol;
      showToast(`Volume set to ${val}%`, 'info', 1500);
      return;
    }
  }

  const volNumMatch = cleaned.match(/volume\s*(\d+)/);
  if (volNumMatch) {
    const val = parseInt(volNumMatch[1]);
    if (val >= 0 && val <= 100) {
      const vol = val / 100;
      document.getElementById('player').volume = vol;
      document.getElementById('volume').value = vol;
      if (vol > 0) state.previousVolume = vol;
      showToast(`Volume set to ${val}%`, 'info', 1500);
      return;
    }
  }

  const searchMatch = cleaned.match(/^(?:search|find|look for)\s+(.+)/);
  if (searchMatch) {
    const query = searchMatch[1].trim();
    if (query) {
      const searchInput = document.getElementById('smart-query-input');
      const searchBtn = document.getElementById('smart-search-btn');
      if (searchInput && searchBtn) {
        searchInput.value = query;
        searchBtn.click();
        showToast(`🔍 Searching for "${query}"`, 'info', 2000);
      }
      return;
    }
  }

  const skipMatch = cleaned.match(/skip to\s*(\d+)/);
  if (skipMatch) {
    const num = parseInt(skipMatch[1]) - 1;
    if (num >= 0 && num < state.songs.length) {
      playSong(num);
      showToast(`▶ Skipping to track ${num + 1}`, 'success', 1500);
      return;
    }
  }

  if (
    cleaned.includes("what's playing") ||
    cleaned.includes('what is playing') ||
    cleaned.includes('current song')
  ) {
    const song = state.songs[state.currentIndex];
    if (song) {
      showToast(`🎵 Now playing: "${song.title}" by ${song.artist}`, 'info', 3000);
    } else {
      showToast('No song is currently playing.', 'info', 1500);
    }
    return;
  }

  if (
    cleaned.includes('help') ||
    cleaned.includes('commands') ||
    cleaned.includes('what can i say')
  ) {
    showVoiceHelp();
    return;
  }

  if (cleaned.length > 3) {
    showToast(`I didn't understand "${cleaned}". Try "help" for commands.`, 'warning', 3000);
  }
}

function executeCommand(command, param) {
  try {
    if (param) {
      command.action(param);
    } else {
      command.action();
    }
  } catch (e) {
    console.warn('Command execution failed:', e);
  }
}

function showVoiceHelp() {
  const commands = Object.entries(COMMANDS)
    .filter(([key]) => !key.includes(' '))
    .map(([key, cmd]) => `"${key}" — ${cmd.description}`)
    .slice(0, 12)
    .join('\n');

  const additional = `
"play [song name]" — Play a specific song
"search [query]" — Search for songs
"set volume to X" — Set volume to X%
"what's playing" — Current song info
"help" — Show this help
`;

  showToast(`🎤 Voice Commands:\n${commands}\n${additional}`, 'info', 5000);
}

export function toggleVoice() {
  if (!isVoiceSupported()) {
    showToast('Voice control is not supported in your browser.', 'error');
    return;
  }

  isEnabled = !isEnabled;
  setVoiceEnabled(isEnabled);

  if (isEnabled) {
    startListening();
    showToast('🎤 Voice control enabled', 'success', 1500);
  } else {
    stopListening();
    showToast('🔇 Voice control disabled', 'info', 1500);
  }

  updateVoiceUI();
}

export function setVoiceEnabled(enabled) {
  isEnabled = enabled;
  try {
    localStorage.setItem(STORAGE_KEY, String(enabled));
  } catch {}
}

export function startListening() {
  if (!isVoiceSupported() || !isEnabled) return;
  if (isListening) return;

  try {
    if (!recognition) initVoiceControl();
    recognition.start();
  } catch (e) {
    console.warn('Could not start voice recognition:', e);
  }
}

export function stopListening() {
  if (!isVoiceSupported() || !isListening) return;
  try {
    recognition.stop();
  } catch (e) {}
  isListening = false;
  updateVoiceUI();
}

function updateVoiceUI() {
  const btn = document.getElementById('voice-toggle-btn');
  const statusBar = document.getElementById('voice-status-bar');
  if (btn) {
    const isActive = isEnabled && isListening;
    btn.textContent = isActive ? '🎤' : '🎙️';
    btn.setAttribute('aria-pressed', String(isActive));
    btn.classList.toggle('active', isActive);
    btn.title = isActive ? 'Voice control active' : 'Toggle voice control';
  }
  if (statusBar) {
    if (isEnabled && isListening) {
      statusBar.textContent = '🎤 Listening...';
      statusBar.style.color = 'var(--primary)';
    } else if (isEnabled) {
      statusBar.textContent = '🎙️ Ready — say a command';
      statusBar.style.color = 'var(--muted)';
    } else {
      statusBar.textContent = '';
      statusBar.style.color = '';
    }
  }

  const miniIndicator = document.getElementById('voice-mini-indicator');
  if (miniIndicator) {
    miniIndicator.classList.toggle('active', isEnabled && isListening);
    miniIndicator.classList.toggle('hidden', !(isEnabled && isListening));
  }
}

export function initVoiceUI() {
  const toggleBtn = document.getElementById('voice-toggle-btn');
  if (!toggleBtn) return;

  if (!isVoiceSupported()) {
    toggleBtn.disabled = true;
    toggleBtn.title = 'Voice control not supported';
    toggleBtn.style.opacity = '0.3';
    toggleBtn.style.cursor = 'default';
    toggleBtn.hidden = false;
    return;
  }

  toggleBtn.hidden = false;
  toggleBtn.addEventListener('click', toggleVoice);

  document.addEventListener('voiceStarted', updateVoiceUI);
  document.addEventListener('voiceEnded', updateVoiceUI);
  document.addEventListener('voiceInterim', (e) => {
    const bar = document.getElementById('voice-status-bar');
    if (bar && e.detail.transcript) {
      bar.textContent = `🎤 ${e.detail.transcript}`;
      bar.style.color = 'var(--primary)';
    }
  });

  if (isEnabled) {
    initVoiceControl();
    setTimeout(startListening, 1000);
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && isEnabled && !isListening) {
      setTimeout(startListening, 500);
    }
  });

  updateVoiceUI();

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'V') {
      e.preventDefault();
      toggleVoice();
    }
  });
}
