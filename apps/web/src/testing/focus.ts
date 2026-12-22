import { userEvent } from 'vitest/browser';

/**
 * Presses the mouse on a temporary focusable spot, then removes it, so the
 * browser's focus modality returns to pointer mode and programmatic `focus()`
 * does not paint a keyboard `:focus-visible` ring.
 */
export async function resetFocusModality(): Promise<void> {
  const spot = document.createElement('div');
  spot.tabIndex = -1;
  spot.style.cssText = 'position: fixed; top: 0; left: 0; width: 8px; height: 8px';
  document.body.append(spot);
  try {
    await userEvent.click(spot);
  } finally {
    spot.remove();
  }
}

/**
 * Moves focus between two temporary buttons with Tab, then removes them, so
 * the browser's focus modality is keyboard mode (matching a fresh page where
 * programmatic `focus()` paints `:focus-visible`).
 */
export async function useKeyboardFocusModality(): Promise<void> {
  const first = document.createElement('button');
  const second = document.createElement('button');
  for (const button of [first, second]) {
    button.type = 'button';
    button.style.cssText = 'position: fixed; top: 0; left: 0; width: 1px; height: 1px; opacity: 0';
    document.body.append(button);
  }
  try {
    first.focus();
    await userEvent.keyboard('{Tab}');
  } finally {
    first.remove();
    second.remove();
  }
}
