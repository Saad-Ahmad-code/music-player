import { state } from './state.js';

const STORAGE_KEY = 'musicPlayer.activeView';

export function initViewSwitcher() {
  const tabs = document.querySelectorAll('.view-tab');
  const views = document.querySelectorAll('.view');

  if (!tabs.length || !views.length) return;

  const saved = localStorage.getItem(STORAGE_KEY);
  const initial = saved && [...tabs].some((t) => t.dataset.view === saved) ? saved : 'now-playing';

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => switchTo(tab.dataset.view));
  });

  switchTo(initial, true);
}

function cleanupExitedViews() {
  document.querySelectorAll('.view.exit').forEach((v) => {
    v.classList.remove('exit', 'slide-left');
    v.style.display = 'none';
  });
}

export function switchTo(name, instant = false) {
  const tabs = document.querySelectorAll('.view-tab');
  const views = document.querySelectorAll('.view');

  let targetView = null;

  tabs.forEach((t) => {
    const match = t.dataset.view === name;
    t.classList.toggle('active', match);
    t.setAttribute('aria-selected', String(match));
  });

  views.forEach((v) => {
    const match = v.dataset.view === name;
    if (match) targetView = v;

    if (!match && v.classList.contains('active')) {
      v.classList.remove('active');
      v.classList.add('exit');
      if (!instant) {
        v.classList.add('slide-left');
        v.addEventListener('animationend', function handler() {
          v.removeEventListener('animationend', handler);
          if (v.classList.contains('exit')) {
            v.classList.remove('exit', 'slide-left');
            v.style.display = 'none';
          }
        });
      } else {
        v.style.display = 'none';
        v.classList.remove('exit', 'slide-left', 'slide-right');
      }
    }

    if (match) {
      v.style.display = '';
      v.classList.remove('exit', 'slide-left', 'slide-right');
      if (!instant) {
        v.classList.add('enter', 'slide-right');
        requestAnimationFrame(() => {
          v.classList.remove('enter', 'slide-right');
          v.classList.add('active');
        });
      } else {
        v.classList.add('active');
      }
    }
  });

  if (!instant) setTimeout(cleanupExitedViews, 400);

  if (targetView) {
    localStorage.setItem(STORAGE_KEY, name);
    state.activeView = name;
  }

  if (name === 'library') {
    requestAnimationFrame(() => {
      const active = document.querySelector('.song.active');
      if (active) active.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }
}
