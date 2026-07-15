/* eslint-env worker */

const BLOCK_SIZE = 4096;
const GATE_ABSOLUTE = -70;
const GATE_RELATIVE = 10;
const TARGET_LOUDNESS = -23;

self.addEventListener('message', async (e) => {
  const { audioData, sampleRate, numberOfChannels, trackId } = e.data;

  try {
    const gain = await analyzeAudio(audioData, sampleRate, numberOfChannels || 2);
    self.postMessage({ trackId, gain, success: true });
  } catch (error) {
    self.postMessage({ trackId, error: error.message, success: false });
  }
});

function analyzeAudio(audioData, sampleRate, channels) {
  let pcm;
  if (audioData instanceof Float32Array) {
    pcm = audioData;
  } else if (audioData instanceof ArrayBuffer) {
    pcm = new Float32Array(audioData);
  } else {
    throw new Error('Unsupported audio data format');
  }

  const samplesPerChannel = Math.floor(pcm.length / channels);
  const mono = new Float32Array(samplesPerChannel);

  for (let i = 0; i < samplesPerChannel; i++) {
    let sum = 0;
    for (let ch = 0; ch < channels; ch++) {
      const idx = i * channels + ch;
      if (idx < pcm.length) sum += pcm[idx];
    }
    mono[i] = sum / channels;
  }

  const blockRMS = [];
  const blockCount = Math.floor(mono.length / BLOCK_SIZE);

  for (let b = 0; b < blockCount; b++) {
    const start = b * BLOCK_SIZE;
    const end = Math.min(start + BLOCK_SIZE, mono.length);
    let sumSquares = 0;
    for (let i = start; i < end; i++) {
      sumSquares += mono[i] * mono[i];
    }
    const rms = Math.sqrt(sumSquares / (end - start));
    const loudness = 20 * Math.log10(rms + 1e-10);
    if (loudness > GATE_ABSOLUTE) {
      blockRMS.push(loudness);
    }
  }

  if (blockRMS.length === 0) return 0;

  let integratedLoudness = calculateIntegrated(blockRMS);
  const gateThreshold = integratedLoudness - GATE_RELATIVE;
  const gatedBlocks = blockRMS.filter((l) => l > gateThreshold);

  if (gatedBlocks.length === 0) return 0;

  integratedLoudness = calculateIntegrated(gatedBlocks);
  const gainAdjustment = TARGET_LOUDNESS - integratedLoudness;
  return Math.max(-20, Math.min(20, gainAdjustment));
}

function calculateIntegrated(blocks) {
  let sumPower = 0;
  for (const l of blocks) {
    sumPower += Math.pow(10, l / 10);
  }
  const avgPower = sumPower / blocks.length;
  return 10 * Math.log10(avgPower);
}
