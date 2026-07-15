import { getAudioContext } from './eq.js';

let convolver = null;
let dryGain = null;
let wetGain = null;
let inputNode = null;
let outputNode = null;
let isConnected = false;
let currentPreset = 'off';
let mixLevel = 0.3;

const STORAGE_KEY_REVERB = 'musicPlayer.reverb';

function generateImpulseResponse(audioContext, type) {
  const sampleRate = audioContext.sampleRate;
  let duration = 2.0;
  let decay = 0.5;
  let density = 0.8;
  let earlyReflections = 0.3;

  switch (type) {
    case 'hall':
      duration = 3.0;
      decay = 0.7;
      density = 0.9;
      earlyReflections = 0.25;
      break;
    case 'cathedral':
      duration = 5.0;
      decay = 0.85;
      density = 0.95;
      earlyReflections = 0.2;
      break;
    case 'room':
      duration = 1.2;
      decay = 0.3;
      density = 0.6;
      earlyReflections = 0.5;
      break;
    default:
      duration = 0.5;
      decay = 0.1;
      density = 0.3;
      earlyReflections = 0.6;
  }

  const length = Math.floor(duration * sampleRate);
  const impulse = audioContext.createBuffer(2, length, sampleRate);

  const earlyTapDelays = [0.003, 0.007, 0.012, 0.018, 0.025, 0.033, 0.042];
  const earlyTapGains = [0.6, 0.5, 0.35, 0.25, 0.18, 0.12, 0.08];

  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    const channelSpread = channel === 0 ? -1 : 1;

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const normT = t / duration;

      // Early reflections
      let early = 0;
      for (let j = 0; j < earlyTapDelays.length; j++) {
        const tapSample = Math.round(earlyTapDelays[j] * sampleRate + j * channelSpread * 2);
        if (i === tapSample) {
          early += earlyTapGains[j] * earlyReflections * (1 - normT * 0.5);
        }
        // Smooth interpolation between taps
        const dist = Math.abs(i - tapSample);
        if (dist > 0 && dist < 4) {
          early +=
            earlyTapGains[j] * earlyReflections * (1 - normT * 0.5) * Math.max(0, 1 - dist / 4);
        }
      }

      // Scattering noise with density control
      let noise = 0;
      if (density > 0) {
        const grainSize = Math.max(1, Math.floor(sampleRate * 0.001 * (1 - density * 0.8)));
        const grainIndex = Math.floor(i / grainSize) * grainSize;
        const grainSeed = (grainIndex * 9301 + 49297) % 233280;
        const grainAmp = (grainSeed / 233280) * 2 - 1;
        const localT = (i - grainIndex) / grainSize;
        const grainEnv = 0.5 + 0.5 * Math.cos(localT * Math.PI);
        noise = grainAmp * grainEnv * density;
      }

      // Exponential decay envelope with gentle attack
      const envelope =
        Math.exp(-t * decay * 3) * (1 - Math.exp(-t * 60)) * (1 + 0.05 * Math.sin(t * 4));

      data[i] = (early + noise) * envelope * 0.6;
    }
  }

  return impulse;
}

function getImpulseResponse(audioContext, preset) {
  if (preset === 'off') return null;

  const cacheKey = `reverb-impulse-${preset}`;
  const cached = sessionStorage.getItem(cacheKey);
  if (cached) {
    try {
      const data = JSON.parse(cached);
      const buffer = audioContext.createBuffer(2, data.length, audioContext.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        buffer.getChannelData(ch).set(data[ch]);
      }
      return buffer;
    } catch (e) {}
  }

  const buffer = generateImpulseResponse(audioContext, preset);

  try {
    const data = [];
    for (let ch = 0; ch < 2; ch++) {
      data.push(Array.from(buffer.getChannelData(ch)));
    }
    sessionStorage.setItem(cacheKey, JSON.stringify(data));
  } catch (e) {}

  return buffer;
}

export function initReverb(_audioElement) {
  const audioCtx = getAudioContext();
  disconnectReverb();

  if (!audioCtx) {
    console.warn('No audio context available for reverb');
    return null;
  }

  try {
    convolver = audioCtx.createConvolver();
    dryGain = audioCtx.createGain();
    wetGain = audioCtx.createGain();
    inputNode = audioCtx.createGain();
    outputNode = audioCtx.createGain();

    inputNode.connect(dryGain);
    inputNode.connect(convolver);
    convolver.connect(wetGain);
    dryGain.connect(outputNode);
    wetGain.connect(outputNode);

    const saved = loadSavedReverbState();
    if (saved) {
      currentPreset = saved.preset || 'off';
      mixLevel = saved.mix || 0.3;
    }

    applyReverb(currentPreset, mixLevel);
    isConnected = true;
    return { convolver, dryGain, wetGain, inputNode, outputNode };
  } catch (e) {
    console.warn('Reverb initialisation failed:', e);
    return null;
  }
}

export function applyReverb(preset, mix = mixLevel) {
  const audioCtx = getAudioContext();
  if (!audioCtx || !convolver) return;

  currentPreset = preset;
  mixLevel = Math.max(0, Math.min(1, mix));

  if (preset === 'off') {
    if (dryGain) dryGain.gain.value = 1;
    if (wetGain) wetGain.gain.value = 0;
    saveReverbState('off', mixLevel);
    document.dispatchEvent(
      new CustomEvent('reverbChanged', {
        detail: { preset: 'off', mix: mixLevel },
      })
    );
    return;
  }

  const impulse = getImpulseResponse(audioCtx, preset);
  if (impulse) {
    convolver.buffer = impulse;
  }

  const dry = 1 - mixLevel;
  const wet = mixLevel * 0.8;

  if (dryGain) dryGain.gain.value = dry;
  if (wetGain) wetGain.gain.value = wet;

  saveReverbState(preset, mixLevel);
  document.dispatchEvent(
    new CustomEvent('reverbChanged', {
      detail: { preset, mix: mixLevel },
    })
  );
}

export function setReverbMix(mix) {
  mixLevel = Math.max(0, Math.min(1, mix));
  if (currentPreset !== 'off') {
    applyReverb(currentPreset, mixLevel);
  } else {
    saveReverbState('off', mixLevel);
  }
}

export function getReverbState() {
  return { preset: currentPreset, mix: mixLevel };
}

export function toggleReverb() {
  if (currentPreset === 'off') {
    applyReverb('hall', mixLevel);
  } else {
    applyReverb('off', mixLevel);
  }
  return currentPreset;
}

export function disconnectReverb() {
  try {
    if (convolver) {
      convolver.disconnect();
      convolver = null;
    }
    if (dryGain) {
      dryGain.disconnect();
      dryGain = null;
    }
    if (wetGain) {
      wetGain.disconnect();
      wetGain = null;
    }
    if (inputNode) {
      inputNode.disconnect();
      inputNode = null;
    }
    if (outputNode) {
      outputNode.disconnect();
      outputNode = null;
    }
  } catch (e) {}
  isConnected = false;
}

function saveReverbState(preset, mix) {
  try {
    localStorage.setItem(STORAGE_KEY_REVERB, JSON.stringify({ preset, mix }));
  } catch (e) {}
}

function loadSavedReverbState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_REVERB);
    if (saved) return JSON.parse(saved);
  } catch (e) {}
  return null;
}

export function isReverbConnected() {
  return isConnected;
}
