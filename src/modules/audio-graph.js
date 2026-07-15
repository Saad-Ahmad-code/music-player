import { getAudioContext, getOrCreateAudioNodes } from './eq.js';
import { initEQ } from './eq.js';
import { initReverb } from './reverb.js';
import { initReplayGainNode } from './player.js';

let _compressorNode = null;
let _stereoPanner = null;
let _audioGraphInitialized = false;
let _initPromise = null;

export function getCompressorNode() {
  return _compressorNode;
}
export function getStereoPanner() {
  return _stereoPanner;
}

export function setStereoPan(val) {
  const v = Math.max(-1, Math.min(1, parseFloat(val) || 0));
  if (_stereoPanner) _stereoPanner.pan.value = v;
  try {
    localStorage.setItem('musicPlayer.stereoPan', String(v));
  } catch {}
  return v;
}

export function getStereoPan() {
  const saved = parseFloat(localStorage.getItem('musicPlayer.stereoPan'));
  if (Number.isFinite(saved) && saved >= -1 && saved <= 1) {
    if (_stereoPanner) _stereoPanner.pan.value = saved;
    return saved;
  }
  return 0;
}

async function doInitAudioGraph(audioElement) {
  const audioCtx = getAudioContext();
  if (!audioCtx) {
    console.warn('Web Audio API not supported');
    return null;
  }

  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => console.warn('Audio graph: context resume failed'));
  }

  const eqResult = initEQ(audioElement);
  if (!eqResult || !eqResult.outputNode || !eqResult.audioCtx) {
    const nodes = getOrCreateAudioNodes(audioElement);
    if (nodes.source) {
      nodes.source.connect(audioCtx.destination);
    } else {
      const source = audioCtx.createMediaElementSource(audioElement);
      source.connect(audioCtx.destination);
    }
    return { audioCtx, outputNode: audioCtx.destination };
  }

  const gainNode = initReplayGainNode();
  const reverbResult = initReverb(audioElement);

  let currentNode = eqResult.outputNode;

  if (gainNode) {
    safeDisconnect(currentNode);
    currentNode.connect(gainNode);
    currentNode = gainNode;
  }

  _compressorNode = audioCtx.createDynamicsCompressor();
  _compressorNode.threshold.value = -24;
  _compressorNode.knee.value = 30;
  _compressorNode.ratio.value = 12;
  _compressorNode.attack.value = 0.003;
  _compressorNode.release.value = 0.25;
  safeDisconnect(currentNode);
  currentNode.connect(_compressorNode);
  currentNode = _compressorNode;

  _stereoPanner = audioCtx.createStereoPanner();
  _stereoPanner.pan.value = getStereoPan();
  safeDisconnect(currentNode);
  currentNode.connect(_stereoPanner);
  currentNode = _stereoPanner;

  if (reverbResult && reverbResult.inputNode && reverbResult.outputNode) {
    safeDisconnect(currentNode);
    currentNode.connect(reverbResult.inputNode);
    reverbResult.outputNode.connect(audioCtx.destination);
  } else {
    safeDisconnect(currentNode);
    currentNode.connect(audioCtx.destination);
  }

  return { audioCtx: eqResult.audioCtx, outputNode: currentNode, eqResult, gainNode, reverbResult };
}

export async function initAudioGraph(audioElement) {
  if (_audioGraphInitialized) return _initPromise;

  _initPromise = doInitAudioGraph(audioElement);
  try {
    const result = await _initPromise;
    _audioGraphInitialized = true;
    return result;
  } catch (e) {
    _initPromise = null;
    throw e;
  }
}

export function isAudioGraphInitialized() {
  return _audioGraphInitialized;
}

export function resetAudioGraph() {
  _audioGraphInitialized = false;
  _initPromise = null;
}

function safeDisconnect(node) {
  if (node && typeof node.disconnect === 'function') {
    try {
      node.disconnect();
    } catch (e) {
      console.warn('Could not disconnect node:', e);
    }
  }
}

export function reconnectOutput(destination) {
  const audioCtx = getAudioContext();
  if (audioCtx && audioCtx.destination) {
    safeDisconnect(audioCtx.destination);
    audioCtx.destination.connect(destination);
  }
}
