import { state } from './state.js';
import { getStored, setStored } from './storage.js';
import { STORAGE, VOLUME_STEP } from './constants.js';
import { savePlaybackState, getActivePlayer } from './player.js';
import { showToast } from './toast.js';

const player = document.getElementById('player');

export function applyTheme() {
  const savedTheme = getStored(STORAGE.theme);
  let isDark;

  if (savedTheme) {
    isDark = savedTheme !== 'light';
  } else {
    isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    setStored(STORAGE.theme, isDark ? 'dark' : 'light');
  }

  document.body.classList.toggle('light-theme', !isDark);
  document.getElementById('theme-toggle').textContent = isDark ? 'Light theme' : 'Dark theme';
  document.querySelector('meta[name="theme-color"]').content = isDark ? '#0f0f23' : '#eef2ff';
}

// Listen for system theme changes
const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
mediaQuery.addEventListener('change', (e) => {
  const savedTheme = getStored(STORAGE.theme);
  if (!savedTheme) {
    const isDark = e.matches;
    setStored(STORAGE.theme, isDark ? 'dark' : 'light');
    applyTheme();
  }
});

export function toggleTheme() {
  const current = getStored(STORAGE.theme, 'dark');
  const newTheme = current === 'dark' ? 'light' : 'dark';
  setStored(STORAGE.theme, newTheme);
  applyTheme();
}

export function applyAccent() {
  const accent = getStored(STORAGE.accent, 'purple');
  document.body.dataset.accent = ['purple', 'teal', 'rose', 'orange'].includes(accent)
    ? accent
    : 'purple';
  document.getElementById('accent-picker').value = document.body.dataset.accent;
}

export function updateVolumeUI() {
  const btn = document.getElementById('mute-toggle-btn');
  btn.textContent =
    player.volume === 0
      ? 'Volume: muted'
      : player.volume < 0.4
        ? 'Volume: low'
        : player.volume < 0.7
          ? 'Volume: medium'
          : 'Volume: high';
  const miniVol = document.getElementById('mini-volume-btn');
  if (miniVol) {
    miniVol.textContent = player.volume === 0 ? '🔇' : '🔊';
  }
  const miniSlider = document.getElementById('mini-volume');
  if (miniSlider) miniSlider.value = String(player.volume);
}

export function toggleMute() {
  if (player.volume > 0) {
    state.previousVolume = player.volume;
    player.volume = 0;
  } else {
    player.volume = state.previousVolume || 0.5;
  }
  document.getElementById('volume').value = String(player.volume);
  updateVolumeUI();
  savePlaybackState(getActivePlayer());
}

export function setSleepTimer(minutes) {
  clearTimeout(state.sleepTimeout);
  clearInterval(state.sleepInterval);
  state.sleepEndsAt = minutes > 0 ? Date.now() + minutes * 60000 : 0;
  setStored(STORAGE.sleep, state.sleepEndsAt);
  if (state.sleepEndsAt) {
    state.sleepTimeout = setTimeout(() => {
      player.pause();
      state.sleepEndsAt = 0;
      clearInterval(state.sleepInterval);
      setStored(STORAGE.sleep, 0);
      document.getElementById('sleep-timer').value = '0';
      updateSleepStatus('Sleep timer finished — playback paused.');
    }, minutes * 60000);
    state.sleepInterval = setInterval(() => updateSleepStatus(), 1000);
  }
  updateSleepStatus();
}

export function updateSleepStatus(completedMessage = '') {
  const status = document.getElementById('sleep-status');
  if (completedMessage) {
    status.textContent = completedMessage;
    return;
  }
  const seconds = Math.ceil((state.sleepEndsAt - Date.now()) / 1000);
  if (seconds <= 0) {
    status.textContent = '';
    return;
  }
  status.textContent = `Sleep timer: ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} remaining`;
}

export function restoreSleepTimer() {
  const end = Number(getStored(STORAGE.sleep, 0));
  if (!Number.isFinite(end) || end <= Date.now()) {
    if (end > 0 && end <= Date.now()) {
      updateSleepStatus('Sleep timer finished while you were away.');
    }
    return;
  }
  state.sleepEndsAt = end;
  const minutes = Math.ceil((end - Date.now()) / 60000);
  document.getElementById('sleep-timer').value =
    ['5', '15', '30', '45', '60'].find((v) => Number(v) >= minutes) || '60';
  state.sleepTimeout = setTimeout(() => {
    player.pause();
    state.sleepEndsAt = 0;
    clearInterval(state.sleepInterval);
    setStored(STORAGE.sleep, 0);
    document.getElementById('sleep-timer').value = '0';
    updateSleepStatus('Sleep timer finished — playback paused.');
  }, end - Date.now());
  state.sleepInterval = setInterval(() => updateSleepStatus(), 1000);
  updateSleepStatus();
}

export function changeVolume(delta) {
  const step = delta > 0 ? VOLUME_STEP : -VOLUME_STEP;
  let vol = Math.min(1, Math.max(0, player.volume + step));
  player.volume = vol;
  document.getElementById('volume').value = vol;
  if (vol > 0) state.previousVolume = vol;
  updateVolumeUI();
  savePlaybackState(getActivePlayer());
  showToast(`Volume: ${Math.round(vol * 100)}%`, 'info', 1000);
}
