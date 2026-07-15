import {
  getSharedPlaylists,
  createSharedPlaylist,
  getShareUrl,
  renderSharedPlaylistsUI,
  initSharedSync,
  checkForSharedPlaylistInURL,
  updateSharedPlaylist,
} from './shared-playlists.js';

import { state } from './state.js';
import { getActivePlaylist } from './songs.js';
import { showToast } from './toast.js';

export function initSharedPlaylistUI() {
  const container = document.getElementById('shared-playlists-container');
  if (!container) {
    console.warn('Shared playlists container not found');
    return;
  }

  initSharedSync();
  renderSharedPlaylistsUI();

  const shareBtn = document.getElementById('share-current-playlist-btn');
  if (shareBtn) {
    shareBtn.addEventListener('click', () => {
      const playlist = getActivePlaylist();
      if (!playlist) {
        showToast('No playlist is currently active. Open a playlist first.', 'error');
        return;
      }

      const songs = playlist.songIds
        .map((id) => state.songs.find((s) => s.id === id))
        .filter(Boolean);

      if (!songs.length) {
        showToast('Cannot share an empty playlist.', 'error');
        return;
      }

      const allShared = getSharedPlaylists();
      const existing = allShared.find((p) => p.playlistId === playlist.id);
      if (existing) {
        const url = getShareUrl(existing.id);
        navigator.clipboard
          .writeText(url)
          .then(() => {
            showToast(`Share link for "${playlist.name}" copied!`, 'success');
          })
          .catch(() => {
            promptCopyShareLink(existing.id, playlist.name);
          });
        return;
      }

      const shareId = createSharedPlaylist(playlist.id);
      if (shareId) {
        const url = getShareUrl(shareId);
        navigator.clipboard
          .writeText(url)
          .then(() => {
            showToast(`"${playlist.name}" shared! Link copied.`, 'success');
          })
          .catch(() => {
            promptCopyShareLink(shareId, playlist.name);
          });
        renderSharedPlaylistsUI();
      }
    });
  }

  const shareId = checkForSharedPlaylistInURL();
  if (shareId) {
    // The dialog will be shown by checkForSharedPlaylistInURL
  }

  document.addEventListener('playlistChanged', () => {
    const allShared = getSharedPlaylists();
    for (const shared of allShared) {
      const playlist = state.playlists.find((p) => p.id === shared.playlistId);
      if (playlist) {
        updateSharedPlaylist(shared.id);
      }
    }
  });
}

function promptCopyShareLink(shareId, name) {
  const url = getShareUrl(shareId);
  const dialog = document.createElement('dialog');
  dialog.className = 'app-dialog';

  const dHead = document.createElement('div');
  dHead.className = 'dialog-heading';
  const dH2 = document.createElement('h2');
  dH2.textContent = `Share "${name}"`;
  dHead.appendChild(dH2);
  const dClose = document.createElement('button');
  dClose.className = 'icon-btn close-share-dialog';
  dClose.type = 'button';
  dClose.textContent = '\u00D7';
  dHead.appendChild(dClose);
  dialog.appendChild(dHead);

  const dBody = document.createElement('div');
  dBody.style.cssText = 'margin: 12px 0;';
  const instr = document.createElement('p');
  instr.style.cssText = 'color: var(--muted); font-size: 0.85rem;';
  instr.textContent = 'Copy this link to share the playlist:';
  dBody.appendChild(instr);

  const inputRow = document.createElement('div');
  inputRow.style.cssText = 'display: flex; gap: 8px; margin-top: 8px; align-items: center;';
  const urlInput = document.createElement('input');
  urlInput.type = 'text';
  urlInput.value = url;
  urlInput.readOnly = true;
  urlInput.style.cssText =
    'flex: 1; background: var(--surface-soft); border: 1px solid var(--border); border-radius: 6px; padding: 8px 10px; color: var(--text); font-size: 0.8rem;';
  inputRow.appendChild(urlInput);
  const copyBtn = document.createElement('button');
  copyBtn.id = 'copy-link-btn';
  copyBtn.className = 'control-btn';
  copyBtn.type = 'button';
  copyBtn.style.cssText = 'padding: 8px 14px; font-size: 0.8rem;';
  copyBtn.textContent = 'Copy';
  inputRow.appendChild(copyBtn);
  dBody.appendChild(inputRow);
  dialog.appendChild(dBody);

  const dActions = document.createElement('div');
  dActions.className = 'dialog-actions';
  const doneBtn = document.createElement('button');
  doneBtn.id = 'share-done-btn';
  doneBtn.className = 'secondary-btn';
  doneBtn.type = 'button';
  doneBtn.textContent = 'Done';
  dActions.appendChild(doneBtn);
  dialog.appendChild(dActions);

  document.body.appendChild(dialog);

  const close = () => {
    dialog.close();
    dialog.remove();
  };

  dialog.querySelector('.close-share-dialog').addEventListener('click', close);
  dialog.querySelector('#share-done-btn').addEventListener('click', close);

  dialog.querySelector('#copy-link-btn').addEventListener('click', () => {
    const input = dialog.querySelector('input');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(input.value)
        .then(() => {
          showToast('Link copied!', 'success');
        })
        .catch(() => {
          input.select();
          document.execCommand('copy');
          showToast('Link copied!', 'success');
        });
    } else {
      input.select();
      document.execCommand('copy');
      showToast('Link copied!', 'success');
    }
  });

  dialog.addEventListener('close', () => {
    dialog.remove();
  });

  dialog.showModal();
}
