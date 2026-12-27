/**
 * @file cursor-auto-hide.js
 * @description Outbound Fullscreen Cursor Auto-Hide Adapter for paraslides.
 *
 * Automatically suppresses the mouse cursor after an inactivity threshold during presentations,
 * instantly restoring visibility on any user interaction.
 * Pure ES module with zero external runtime dependencies.
 */

import { isFullscreen } from './fullscreen.js';

/**
 * Base stylesheet for hiding cursor on presentation containers.
 *
 * @constant {string}
 */
export const CURSOR_AUTO_HIDE_STYLES = `
@layer paraslides-base {
  .is-cursor-hidden,
  [data-cursor-hidden="true"],
  .is-cursor-hidden *,
  [data-cursor-hidden="true"] * {
    cursor: none !important;
  }
}
`.trim();

const FULLSCREEN_CHANGE_EVENTS = [
  'fullscreenchange',
  'webkitfullscreenchange',
  'mozfullscreenchange',
  'MSFullscreenChange'
];

/**
 * Injects cursor auto-hide CSS styles into the document head if not already present.
 *
 * @param {Document|object} [doc=document] - Target document.
 * @returns {Element|null} Injected or existing style element.
 */
export function injectCursorAutoHideStyles(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc || typeof doc.createElement !== 'function') return null;
  if (doc.getElementById && doc.getElementById('paraslides-cursor-auto-hide-styles')) {
    return doc.getElementById('paraslides-cursor-auto-hide-styles');
  }
  const style = doc.createElement('style');
  style.id = 'paraslides-cursor-auto-hide-styles';
  style.textContent = CURSOR_AUTO_HIDE_STYLES;
  const head = doc.head || doc.body;
  if (head && typeof head.appendChild === 'function') {
    head.appendChild(style);
  }
  return style;
}

/**
 * Attaches the Cursor Auto-Hide Adapter to a presentation element.
 *
 * @param {Element|object} targetElement - Root or presentation container element (e.g. document.body).
 * @param {object} [options={}] - Options.
 * @param {number} [options.delayMs=2500] - Inactivity duration before cursor hides (in ms).
 * @param {boolean} [options.fullscreenOnly=false] - Only hide cursor when presentation is in fullscreen mode.
 * @param {Document|object} [options.document] - Target document override.
 * @param {boolean} [options.injectStyles=false] - Whether to inject CSS styles into document head.
 * @param {(hidden: boolean) => void} [options.onVisibilityChange] - Callback invoked when cursor hides/unhides.
 * @returns {{
 *   show: () => void,
 *   hide: () => void,
 *   reset: () => void,
 *   isHidden: () => boolean,
 *   destroy: () => void
 * } & (() => void)}
 */
export function attachCursorAutoHide(targetElement, options = {}) {
  const doc = options.document
    || options.documentRef
    || (targetElement && targetElement.ownerDocument)
    || (typeof document !== 'undefined' ? document : null);
  const win = options.window || options.windowRef || (doc && doc.defaultView) || (typeof window !== 'undefined' ? window : null);

  const element = targetElement || (doc && doc.body) || null;
  const delayMs = typeof options.delayMs === 'number' && Number.isFinite(options.delayMs)
    ? Math.max(0, options.delayMs)
    : 2500;
  const fullscreenOnly = Boolean(options.fullscreenOnly);
  const uiCoordinator = options.uiCoordinator || null;

  if (options.injectStyles) {
    injectCursorAutoHideStyles(doc);
  }

  let isHidden = false;
  let timerId = null;

  function setCursorHidden(hidden) {
    if (isHidden === hidden) return;
    isHidden = hidden;

    if (element) {
      if (hidden) {
        element.classList?.add?.('is-cursor-hidden');
        element.setAttribute?.('data-cursor-hidden', 'true');
      } else {
        element.classList?.remove?.('is-cursor-hidden');
        element.removeAttribute?.('data-cursor-hidden');
      }
    }

    if (typeof options.onVisibilityChange === 'function') {
      options.onVisibilityChange(hidden);
    }
  }

  function isOverlayBlocking() {
    return Boolean(uiCoordinator && typeof uiCoordinator.isOverlayOpen === 'function' && uiCoordinator.isOverlayOpen());
  }

  function shouldHide() {
    if (isOverlayBlocking()) return false;
    if (!fullscreenOnly) return true;
    return isFullscreen(doc);
  }

  function clearTimer() {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function onInactivityTimeout() {
    timerId = null;
    if (shouldHide()) {
      setCursorHidden(true);
    }
  }

  function resetTimer() {
    if (!shouldHide()) {
      clearTimer();
      return;
    }
    clearTimer();
    timerId = setTimeout(onInactivityTimeout, delayMs);
    if (timerId && typeof timerId.unref === 'function') {
      timerId.unref();
    }
  }

  function handleActivity(event) {
    // Ignore touch-only pointer events so touch taps don't disturb pointer auto-hide state
    if (event && event.pointerType === 'touch') {
      return;
    }
    if (fullscreenOnly && !isFullscreen(doc)) {
      if (isHidden) setCursorHidden(false);
      return;
    }
    if (isHidden) {
      setCursorHidden(false);
    }
    resetTimer();
  }

  function handleFullscreenChange() {
    if (fullscreenOnly) {
      if (!isFullscreen(doc)) {
        clearTimer();
        setCursorHidden(false);
      } else {
        resetTimer();
      }
    }
  }

  // Bind single pointer movement event (prefer pointermove, fallback to mousemove) + pointerdown + keydown
  const preferPointerMove = !win
    || 'PointerEvent' in win
    || 'onpointermove' in win
    || !('onmousemove' in win);
  const eventTypes = [preferPointerMove ? 'pointermove' : 'mousemove', 'pointerdown', 'keydown'];
  const listenerTarget = (doc && typeof doc.addEventListener === 'function') ? doc : element;

  if (listenerTarget && typeof listenerTarget.addEventListener === 'function') {
    for (const evt of eventTypes) {
      listenerTarget.addEventListener(evt, handleActivity, { passive: true });
    }
  }

  if (doc && typeof doc.addEventListener === 'function') {
    for (const fsEvt of FULLSCREEN_CHANGE_EVENTS) {
      doc.addEventListener(fsEvt, handleFullscreenChange);
    }
  }

  // Never hide cursor while a modal overlay (Menu / Map) is open
  let unsubscribeUI = null;
  if (uiCoordinator && typeof uiCoordinator.subscribe === 'function') {
    unsubscribeUI = uiCoordinator.subscribe((snapshot) => {
      if (!snapshot) return;
      if (snapshot.activeOverlay) {
        clearTimer();
        setCursorHidden(false);
      } else if (shouldHide()) {
        resetTimer();
      }
    });
  }

  // Initial schedule
  if (shouldHide()) {
    resetTimer();
  }

  const destroy = function destroy() {
    clearTimer();
    setCursorHidden(false);

    if (listenerTarget && typeof listenerTarget.removeEventListener === 'function') {
      for (const evt of eventTypes) {
        listenerTarget.removeEventListener(evt, handleActivity);
      }
    }

    if (doc && typeof doc.removeEventListener === 'function') {
      for (const fsEvt of FULLSCREEN_CHANGE_EVENTS) {
        doc.removeEventListener(fsEvt, handleFullscreenChange);
      }
    }

    if (unsubscribeUI) {
      unsubscribeUI();
      unsubscribeUI = null;
    }
  };

  destroy.show = () => {
    setCursorHidden(false);
    resetTimer();
  };

  destroy.hide = () => {
    clearTimer();
    setCursorHidden(true);
  };

  destroy.reset = resetTimer;
  destroy.isHidden = () => isHidden;
  destroy.destroy = destroy;

  return destroy;
}

export default attachCursorAutoHide;
