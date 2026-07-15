let activeDialog = null;
let previousFocus = null;

function getFocusableElements(dialog) {
  return dialog.querySelectorAll(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  );
}

function trapFocus(e) {
  if (!activeDialog) return;
  const focusable = getFocusableElements(activeDialog);
  if (!focusable.length) return;

  const first = focusable[0];
  const last = focusable[focusable.length - 1];

  if (e.key === 'Tab') {
    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }
}

export function trapDialogFocus(dialog) {
  if (!dialog) return;
  activeDialog = dialog;
  previousFocus = document.activeElement;

  const focusable = getFocusableElements(dialog);
  if (focusable.length) {
    setTimeout(() => focusable[0].focus(), 10);
  }

  document.addEventListener('keydown', trapFocus);
  dialog.addEventListener('close', releaseDialogFocus, { once: true });
}

export function releaseDialogFocus() {
  document.removeEventListener('keydown', trapFocus);
  if (previousFocus && previousFocus.focus) {
    const elementToFocus = previousFocus; // Capture the reference securely
    setTimeout(() => {
      try {
        if (elementToFocus && typeof elementToFocus.focus === 'function') {
          elementToFocus.focus();
        }
      } catch (e) {
        console.warn('Failed to restore focus:', e);
      }
    }, 10);
  }
  activeDialog = null;
  previousFocus = null;
}
