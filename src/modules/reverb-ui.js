import { applyReverb, setReverbMix, getReverbState } from './reverb.js';
import { showToast } from './toast.js';

export function initReverbUI() {
  const panel = document.getElementById('reverb-panel');
  const toggleBtn = document.getElementById('reverb-toggle-btn');
  const presetBtns = document.querySelectorAll('.reverb-preset-btn');
  const mixSlider = document.getElementById('reverb-mix-slider');
  const mixLabel = document.getElementById('reverb-mix-label');
  if (!panel || !toggleBtn || !presetBtns.length || !mixSlider || !mixLabel) {
    console.warn('Reverb UI elements not found');
    return;
  }

  const state = getReverbState();

  presetBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === state.preset);
  });
  mixSlider.value = Math.round(state.mix * 100);
  mixLabel.textContent = `${Math.round(state.mix * 100)}%`;

  toggleBtn.addEventListener('click', () => {
    panel.classList.toggle('hidden');
    toggleBtn.textContent = panel.classList.contains('hidden') ? 'Show' : 'Hide';
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      const mix = parseInt(mixSlider.value) / 100;
      applyReverb(preset, mix);
      presetBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      showToast(`Reverb: ${preset === 'off' ? 'Off' : preset}`, 'info', 1200);
    });
  });

  mixSlider.addEventListener('input', () => {
    const mix = parseInt(mixSlider.value) / 100;
    mixLabel.textContent = `${Math.round(mix * 100)}%`;
    setReverbMix(mix);
  });

  document.addEventListener('reverbChanged', (e) => {
    const { preset, mix } = e.detail;
    presetBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === preset);
    });
    mixSlider.value = Math.round(mix * 100);
    mixLabel.textContent = `${Math.round(mix * 100)}%`;
  });
}
