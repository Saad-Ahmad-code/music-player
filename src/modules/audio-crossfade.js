import { getAudioContext, getOrCreateAudioNodes, initEQ, connectToEQ } from './eq.js';
import { getCrossfadeDuration } from './constants.js';
import { logger } from './logger.js';
let gainNode = null;
let nextGainNode = null;
let isCrossfading = false;
let crossfadeTimeout = null;

export function prepareCrossfade(currentPlayer, nextPlayer) {
  if (isCrossfading) return;
  isCrossfading = true;

  const ctx = getAudioContext();
  if (ctx.state === 'suspended')
    ctx.resume().catch(() => logger.warn('Crossfade: audio context resume failed'));

  try {
    initEQ(currentPlayer);
    initEQ(nextPlayer);

    const currentNodes = getOrCreateAudioNodes(currentPlayer);
    const nextNodes = getOrCreateAudioNodes(nextPlayer);

    gainNode = currentNodes.gain;
    nextGainNode = nextNodes.gain;

    if (!gainNode || !nextGainNode) {
      throw new Error('Failed to retrieve processing routing channels.');
    }

    connectToEQ(gainNode);
    connectToEQ(nextGainNode);

    const startTime = ctx.currentTime;
    const dur = getCrossfadeDuration();

    // Explicit starting state snapshots to resolve ramp glitches
    gainNode.gain.setValueAtTime(gainNode.gain.value, startTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

    nextGainNode.gain.setValueAtTime(0.001, startTime);
    nextGainNode.gain.exponentialRampToValueAtTime(1.0, startTime + dur);

    nextPlayer.currentTime = 0;
    nextPlayer.play().catch(() => logger.warn('Crossfade: next player play failed'));

    crossfadeTimeout = setTimeout(
      () => {
        try {
          currentPlayer.pause();
          currentPlayer.currentTime = 0;

          if (gainNode) gainNode.gain.setValueAtTime(0.001, ctx.currentTime);
          if (nextGainNode) nextGainNode.gain.setValueAtTime(1.0, ctx.currentTime);

          isCrossfading = false;
          document.dispatchEvent(new CustomEvent('crossfadeComplete'));
        } catch (e) {
          isCrossfading = false;
        }
      },
      getCrossfadeDuration() * 1000 + 100
    );
  } catch (e) {
    console.warn('Crossfade execution failed:', e);
    isCrossfading = false;
    nextPlayer.play().catch(() => logger.warn('Crossfade fallback: next player play failed'));
  }
}

export function abortCrossfade() {
  if (crossfadeTimeout) {
    clearTimeout(crossfadeTimeout);
    crossfadeTimeout = null;
  }
  isCrossfading = false;
}

export function isCrossfadeActive() {
  return isCrossfading;
}
