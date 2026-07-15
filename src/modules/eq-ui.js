import { getGains, applyGains, loadEQPreset, bypassOutput, reconnectOutput } from './eq.js';
import { showToast } from './toast.js';
import { EQUALIZER_BANDS } from './constants.js';

const frequencies = EQUALIZER_BANDS;
let sliders = [];
let valueDisplays = [];

export function initEQUI() {
  const panel = document.getElementById('eq-panel');
  const toggleBtn = document.getElementById('eq-toggle-btn');
  const slidersContainer = document.getElementById('eq-sliders');
  if (!panel || !toggleBtn || !slidersContainer) {
    console.warn('EQ UI elements not found');
    return;
  }

  toggleBtn.addEventListener('click', () => {
    panel.classList.toggle('hidden');
    toggleBtn.textContent = panel.classList.contains('hidden') ? 'Show' : 'Hide';
  });

  slidersContainer.innerHTML = '';
  sliders = [];
  valueDisplays = [];

  frequencies.forEach((freq, index) => {
    const group = document.createElement('div');
    group.className = 'eq-slider-group';

    const label = document.createElement('label');
    label.textContent = `${freq}`;
    label.htmlFor = `eq-slider-${index}`;

    const input = document.createElement('input');
    input.type = 'range';
    input.id = `eq-slider-${index}`;
    input.min = '-12';
    input.max = '12';
    input.step = '0.5';
    input.value = '0';

    const valueDisplay = document.createElement('span');
    valueDisplay.className = 'eq-slider-value';
    valueDisplay.textContent = '0 dB';

    input.addEventListener('input', () => {
      const val = parseFloat(input.value);
      valueDisplay.textContent = `${val >= 0 ? '+' : ''}${val} dB`;
      const gains = sliders.map((s) => parseFloat(s.value));
      applyGains(gains);
      document.querySelectorAll('.eq-preset-btn').forEach((btn) => btn.classList.remove('active'));
    });

    group.appendChild(label);
    group.appendChild(input);
    group.appendChild(valueDisplay);
    slidersContainer.appendChild(group);

    sliders.push(input);
    valueDisplays.push(valueDisplay);
  });

  const saved = getGains();
  saved.forEach((val, i) => {
    if (sliders[i]) {
      sliders[i].value = String(val);
      valueDisplays[i].textContent = `${val >= 0 ? '+' : ''}${val} dB`;
    }
  });

  document.querySelectorAll('.eq-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      const gains = loadEQPreset(preset);
      if (gains) {
        gains.forEach((val, i) => {
          if (sliders[i]) {
            sliders[i].value = String(val);
            valueDisplays[i].textContent = `${val >= 0 ? '+' : ''}${val} dB`;
          }
        });
        document.querySelectorAll('.eq-preset-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        showToast(`EQ Preset: ${preset}`, 'info', 1200);
      }
    });
  });

  document.addEventListener('eqChanged', (e) => {
    const gains = e.detail.gains;
    gains.forEach((val, i) => {
      if (sliders[i]) {
        sliders[i].value = String(val);
        valueDisplays[i].textContent = `${val >= 0 ? '+' : ''}${val} dB`;
      }
    });
    document.querySelectorAll('.eq-preset-btn').forEach((b) => b.classList.remove('active'));
  });

  const bypassBtn = document.createElement('button');
  bypassBtn.className = 'text-btn';
  bypassBtn.type = 'button';
  bypassBtn.textContent = 'Bypass EQ';
  bypassBtn.style.marginTop = '8px';
  let eqBypassed = false;
  bypassBtn.addEventListener('click', () => {
    eqBypassed = !eqBypassed;
    if (eqBypassed) {
      bypassOutput(document.getElementById('player').parentNode);
      bypassBtn.textContent = 'Enable EQ';
    } else {
      reconnectOutput(document.getElementById('player').parentNode);
      bypassBtn.textContent = 'Bypass EQ';
    }
    showToast(eqBypassed ? 'EQ bypassed' : 'EQ enabled', 'info', 1000);
  });
  panel.querySelector('.eq-presets').after(bypassBtn);
}
