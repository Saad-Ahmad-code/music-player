import { getAudioContext } from './eq.js';
import { state } from './state.js';
import { showToast } from './toast.js';

const STORAGE_KEY = 'musicPlayer.replayGain';
const GAIN_NODE_KEY = 'musicPlayer.replayGainEnabled';

let gainNode = null;
let isEnabled = true;
let workerPool = [];
const MAX_WORKERS = 2;

try {
  const saved = localStorage.getItem(GAIN_NODE_KEY);
  if (saved !== null) {
    isEnabled = saved === 'true';
  }
} catch {}

export function initReplayGain() {
  const audioCtx = getAudioContext();
  if (!audioCtx) return null;

  try {
    gainNode = audioCtx.createGain();
    gainNode.gain.value = 1;
    return gainNode;
  } catch (e) {
    console.warn('ReplayGain node initialization failed:', e);
    return null;
  }
}

export function setReplayGainEnabled(enabled) {
  isEnabled = enabled;
  try {
    localStorage.setItem(GAIN_NODE_KEY, String(enabled));
  } catch {}
  showToast(`ReplayGain: ${enabled ? 'On' : 'Off'}`, 'info', 1200);
  const currentSong = state.songs[state.currentIndex];
  if (currentSong) {
    applyGain(currentSong);
  }
}

export function isReplayGainEnabled() {
  return isEnabled;
}

export function applyGain(song) {
  if (!gainNode) return;

  if (!isEnabled || !song) {
    gainNode.gain.value = 1;
    return;
  }

  const gain = song.replayGain || 0;
  const linearGain = Math.pow(10, gain / 20);
  gainNode.gain.value = Math.min(linearGain, 2.0);
}

export function getGainNode() {
  return gainNode;
}

// Background thread audio pipeline decoder
async function decodeAudioFileToPCM(audioFile) {
  const fileReader = new FileReader();

  const arrayBuffer = await new Promise((resolve, reject) => {
    fileReader.onload = () => resolve(fileReader.result);
    fileReader.onerror = () => reject(new Error('Audio file stream reading failed.'));
    fileReader.readAsArrayBuffer(audioFile);
  });

  const offlineCtx = new OfflineAudioContext(1, 1, 44100);
  const decodedBuffer = await offlineCtx.decodeAudioData(arrayBuffer);
  return {
    channelData: decodedBuffer.getChannelData(0),
    sampleRate: decodedBuffer.sampleRate,
    numberOfChannels: decodedBuffer.numberOfChannels,
  };
}

export async function analyseTrack(song) {
  if (!song || !song.audioFile) return null;

  if (song.replayGain !== undefined && song.replayGain !== null) {
    return song.replayGain;
  }

  const cached = getCachedGain(song.id);
  if (cached !== null) {
    song.replayGain = cached;
    return cached;
  }

  try {
    const { channelData, sampleRate, numberOfChannels } = await decodeAudioFileToPCM(
      song.audioFile
    );
    const gain = await analyseInWorker(channelData, sampleRate, numberOfChannels, song.id);
    song.replayGain = gain;
    cacheGain(song.id, gain);
    if (state.songs[state.currentIndex]?.id === song.id) {
      applyGain(song);
    }
    return gain;
  } catch (e) {
    console.warn(`Analysis failed for "${song.title}":`, e);
    song.replayGain = null;
    cacheGain(song.id, null);
    return null;
  }
}

function analyseInWorker(pcmData, sampleRate, numberOfChannels, trackId) {
  return new Promise((resolve, reject) => {
    const worker = getWorker();
    const handler = (e) => {
      const { trackId: id, gain, error, success } = e.data;
      if (id === trackId) {
        worker.removeEventListener('message', handler);
        releaseWorker(worker);
        if (success) resolve(gain);
        else reject(new Error(error || 'Analysis execution error.'));
      }
    };
    worker.addEventListener('message', handler);
    worker.postMessage({ audioData: pcmData, sampleRate, numberOfChannels, trackId }, [
      pcmData.buffer,
    ]);
  });
}

function getWorker() {
  if (workerPool.length > 0) return workerPool.pop();
  try {
    return new Worker(new URL('./replaygain-worker.js', import.meta.url));
  } catch (e) {
    console.error('Failed to create replaygain worker:', e);
    // Return a mock worker that properly rejects
    return {
      addEventListener: (event, handler) => {
        if (event === 'message') {
          setTimeout(
            () => handler({ data: { trackId: '', success: false, error: 'Worker unavailable' } }),
            0
          );
        }
      },
      postMessage: () => {},
      terminate: () => {},
    };
  }
}

function releaseWorker(worker) {
  if (workerPool.length < MAX_WORKERS) {
    workerPool.push(worker);
  } else {
    worker.terminate();
  }
}

function getCachedGain(trackId) {
  try {
    const cache = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return cache[trackId] !== undefined ? cache[trackId] : null;
  } catch {
    return null;
  }
}

function cacheGain(trackId, gain) {
  try {
    const cache = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    cache[trackId] = gain;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {}
}

export function canAnalyse(song) {
  return song && song.audioFile && song.source === 'uploaded';
}

export function getGainDisplay(song) {
  if (!song || song.replayGain === undefined || song.replayGain === null) return '—';
  const gain = song.replayGain;
  return `${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB`;
}
