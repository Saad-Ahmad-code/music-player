import { isReplayGainEnabled, setReplayGainEnabled, getGainDisplay } from './replaygain.js';
import { state } from './state.js';

export function initReplayGainUI() {
  const toolsSection = document.querySelector('.player-tools .tool-grid');
  if (!toolsSection) {
    console.warn('Tools section not found, ReplayGain UI not added');
    return;
  }

  const container = document.getElementById('replaygain-control');
  if (!container) return;

  const toggleBtn = document.getElementById('replaygain-toggle-btn');
  if (toggleBtn) {
    const enabled = isReplayGainEnabled();
    toggleBtn.textContent = enabled ? 'Enabled' : 'Disabled';
    toggleBtn.addEventListener('click', () => {
      const enabled = !isReplayGainEnabled();
      setReplayGainEnabled(enabled);
      toggleBtn.textContent = enabled ? 'Enabled' : 'Disabled';
      const status = document.getElementById('replaygain-status');
      if (status) status.textContent = enabled ? '(on)' : '(off)';
      updateReplayGainDisplay();
    });
  }

  document.addEventListener('songChanged', updateReplayGainDisplay);
  updateReplayGainDisplay();
}

export function updateReplayGainDisplay() {
  const display = document.getElementById('replaygain-display');
  if (!display) return;

  const currentSong = state.songs[state.currentIndex];
  if (!currentSong) {
    display.textContent = '—';
    return;
  }

  const gainDisplay = getGainDisplay(currentSong);
  const enabled = isReplayGainEnabled();
  display.textContent = enabled ? `${gainDisplay}` : `${gainDisplay} (bypassed)`;

  const status = document.getElementById('replaygain-status');
  if (status) status.textContent = enabled ? '(on)' : '(off)';
}
