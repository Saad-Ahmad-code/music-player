import { EQUALIZER_BANDS } from './constants.js';

let audioCtx = null;
let eqInputNode = null;
let preAmpGain = null;
let filters = [];
let gainValues = new Array(10).fill(0);
let analyser = null;
let outputNode = null;

const frequencies = EQUALIZER_BANDS;
const STORAGE_KEY = 'musicPlayer.eqGains';

const sourceMap = new WeakMap();
const gainMap = new WeakMap();

export function getAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

export function getOrCreateAudioNodes(audioElement) {
  const ctx = getAudioContext();
  if (!sourceMap.has(audioElement)) {
    try {
      const source = ctx.createMediaElementSource(audioElement);
      const gain = ctx.createGain();
      source.connect(gain);
      sourceMap.set(audioElement, source);
      gainMap.set(audioElement, gain);
    } catch (e) {
      console.warn('Could not create MediaElementSource for audio element:', e);
    }
  }
  return {
    source: sourceMap.get(audioElement) || null,
    gain: gainMap.get(audioElement) || null,
  };
}

export function connectToEQ(node) {
  if (node && eqInputNode) {
    try {
      node.connect(eqInputNode);
    } catch (e) {
      console.warn('Failed connecting node to EQ input:', e);
    }
  }
}

export function initEQ(audioElement) {
  const ctx = getAudioContext();

  if (!eqInputNode) {
    eqInputNode = ctx.createGain();
    preAmpGain = ctx.createGain();
    preAmpGain.gain.value = 1;

    filters = frequencies.map(() => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'peaking';
      filter.Q.value = 1.0;
      filter.gain.value = 0;
      return filter;
    });

    filters.forEach((filter, index) => {
      filter.frequency.value = frequencies[index];
    });

    eqInputNode.connect(preAmpGain);
    preAmpGain.connect(filters[0]);

    let currentNode = filters[0];
    for (let i = 1; i < filters.length; i++) {
      currentNode.connect(filters[i]);
      currentNode = filters[i];
    }

    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    outputNode = ctx.createGain();
    currentNode.connect(analyser);
    analyser.connect(outputNode);

    getPreAmpGain();
    const saved = loadSavedGains();
    applyGains(saved || gainValues);
  }

  const nodes = getOrCreateAudioNodes(audioElement);
  if (nodes.gain) {
    try {
      nodes.gain.connect(eqInputNode);
    } catch (e) {
      // Already connected or transient graph state
    }
  }

  return { analyser, audioCtx: ctx, outputNode };
}

export function applyGains(gains) {
  if (!filters.length) return;
  gains.forEach((gain, index) => {
    if (index < filters.length) {
      filters[index].gain.value = gain;
    }
  });
  gainValues = gains.slice();
  saveGains(gainValues);
  document.dispatchEvent(new CustomEvent('eqChanged', { detail: { gains: gainValues } }));
}

export function getGains() {
  return gainValues.slice();
}

export function resetEQ() {
  const flat = new Array(10).fill(0);
  applyGains(flat);
}

export function loadEQPreset(name) {
  const presets = {
    flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    pop: [4, 3, 2, 0, -1, -2, 0, 2, 3, 4],
    rock: [5, 4, 2, 0, -1, -2, 0, 2, 4, 5],
    jazz: [3, 3, 2, 1, 0, -1, -2, 0, 2, 3],
    classical: [4, 4, 3, 2, 0, -1, -2, 1, 3, 4],
    'bass-boost': [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
    vocal: [0, 0, 1, 2, 3, 3, 2, 1, 0, 0],
  };
  const gains = presets[name];
  if (gains) {
    applyGains(gains);
    return gains;
  }
  return null;
}

function saveGains(gains) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(gains));
  } catch {}
}

function loadSavedGains() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length === 10) {
        return parsed;
      }
    }
  } catch {}
  return null;
}

export function getAnalyser() {
  return analyser;
}

export function getOutputNode() {
  return outputNode;
}

export function reconnectOutput(destination) {
  if (outputNode) {
    try {
      outputNode.disconnect();
      outputNode.connect(destination);
      return true;
    } catch (e) {
      console.warn('Could not reconnect output:', e);
    }
  }
  return false;
}

export function bypassOutput(destination) {
  if (outputNode) {
    try {
      outputNode.disconnect();
      outputNode.connect(destination);
    } catch (e) {}
  }
}

export function setPreAmpGain(val) {
  const v = Math.max(0, Math.min(3, parseFloat(val) || 1));
  if (preAmpGain) preAmpGain.gain.value = v;
  try {
    localStorage.setItem('musicPlayer.preAmpGain', String(v));
  } catch {}
  return v;
}

export function getPreAmpGain() {
  const saved = parseFloat(localStorage.getItem('musicPlayer.preAmpGain'));
  if (Number.isFinite(saved) && saved >= 0 && saved <= 3) {
    if (preAmpGain) preAmpGain.gain.value = saved;
    return saved;
  }
  return 1;
}

export function disconnectEQ() {
  filters = [];
}
