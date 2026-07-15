let karaokeModule = null;
let editorModule = null;
let sharedPlaylistModule = null;

export async function getKaraokeModule() {
  if (!karaokeModule) {
    karaokeModule = await import('./karaoke.js');
  }
  return karaokeModule;
}

export async function getEditorModule() {
  if (!editorModule) {
    editorModule = await import('./editor.js');
  }
  return editorModule;
}

export async function getSharedPlaylistModule() {
  if (!sharedPlaylistModule) {
    sharedPlaylistModule = await import('./shared-playlist-ui.js');
  }
  return sharedPlaylistModule;
}

export async function toggleKaraoke() {
  const mod = await getKaraokeModule();
  return mod.toggleKaraoke();
}

export async function openTrackEditor(id) {
  const mod = await getEditorModule();
  return mod.openTrackEditor(id);
}

export async function initSharedPlaylistUI() {
  const mod = await getSharedPlaylistModule();
  return mod.initSharedPlaylistUI();
}

export async function exitKaraoke() {
  const mod = await getKaraokeModule();
  return mod.exitKaraoke();
}
