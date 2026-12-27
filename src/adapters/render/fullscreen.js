/**
 * @file fullscreen.js
 * @description Outbound Fullscreen Adapter for paraslides.
 *
 * Subscribes to the NavigationCommandPort dispatcher and toggles presentation fullscreen
 * via the browser Fullscreen API with cross-vendor prefix fallbacks and safe rejection handling.
 * Pure ES module with zero external runtime dependencies.
 */

const FULLSCREEN_CHANGE_EVENTS = [
  'fullscreenchange',
  'webkitfullscreenchange',
  'mozfullscreenchange',
  'MSFullscreenChange'
];

/**
 * Checks whether the document is currently in fullscreen mode.
 *
 * @param {Document|object} [doc=document] - Target document.
 * @returns {boolean} True if fullscreen is active.
 */
export function isFullscreen(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc) return false;
  return Boolean(
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement
  );
}

/**
 * Requests fullscreen for the specified root target element.
 *
 * @param {Element|object} [element] - Target element (defaults to document.documentElement).
 * @param {Document|object} [doc] - Target document.
 * @returns {Promise<void>|void}
 */
export function requestFullscreen(
  element = (typeof document !== 'undefined' ? document.documentElement : null),
  doc = (typeof document !== 'undefined' ? document : null)
) {
  if (!element) return;

  const req = element.requestFullscreen
    || element.webkitRequestFullscreen
    || element.mozRequestFullScreen
    || element.msRequestFullscreen;

  if (typeof req === 'function') {
    try {
      const res = req.call(element);
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
      return res;
    } catch {
      // Ignore unsupported or user-rejected errors
    }
  }
}

/**
 * Exits fullscreen mode on the specified document.
 *
 * @param {Document|object} [doc=document] - Target document.
 * @returns {Promise<void>|void}
 */
export function exitFullscreen(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc) return;

  const exit = doc.exitFullscreen
    || doc.webkitExitFullscreen
    || doc.mozCancelFullScreen
    || doc.msExitFullscreen;

  if (typeof exit === 'function') {
    try {
      const res = exit.call(doc);
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
      return res;
    } catch {
      // Ignore unsupported or user-rejected errors
    }
  }
}

/**
 * Toggles fullscreen mode for the presentation.
 *
 * @param {Element|object} [element] - Target element.
 * @param {Document|object} [doc] - Target document.
 * @returns {Promise<void>|void}
 */
export function toggleFullscreen(
  element = (typeof document !== 'undefined' ? document.documentElement : null),
  doc = (typeof document !== 'undefined' ? document : null)
) {
  const targetDoc = doc || (element && element.ownerDocument) || (typeof document !== 'undefined' ? document : null);
  if (isFullscreen(targetDoc)) {
    return exitFullscreen(targetDoc);
  }
  return requestFullscreen(element, targetDoc);
}

/**
 * Attaches the Fullscreen Outbound Adapter to a Navigation Command Dispatcher.
 *
 * @param {object} dispatcher - Navigation command dispatcher.
 * @param {Element|object} [targetElement] - Target element for fullscreen (defaults to document.documentElement).
 * @param {object} [options={}] - Options.
 * @param {Document|object} [options.document] - Target document override.
 * @param {(isFullscreen: boolean) => void} [options.onChange] - Callback invoked on fullscreen change.
 * @returns {{
 *   toggle: () => void,
 *   request: () => void,
 *   exit: () => void,
 *   isFullscreen: () => boolean,
 *   destroy: () => void
 * } & (() => void)}
 */
function lockEscapeKey(win) {
  const nav = (win && win.navigator) || (typeof navigator !== 'undefined' ? navigator : null);
  if (nav && nav.keyboard && typeof nav.keyboard.lock === 'function') {
    try {
      const res = nav.keyboard.lock(['Escape']);
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    } catch {
      // Ignore unsupported Keyboard Lock API errors (Firefox/Safari)
    }
  }
}

function unlockEscapeKey(win) {
  const nav = (win && win.navigator) || (typeof navigator !== 'undefined' ? navigator : null);
  if (nav && nav.keyboard && typeof nav.keyboard.unlock === 'function') {
    try {
      nav.keyboard.unlock();
    } catch {
      // Ignore unsupported errors
    }
  }
}

export function attachFullscreenAdapter(dispatcher, targetElement, options = {}) {
  if (!dispatcher || typeof dispatcher.subscribe !== 'function') {
    throw new TypeError('Dispatcher must provide a subscribe() function.');
  }

  const doc = options.document
    || options.documentRef
    || (targetElement && targetElement.ownerDocument)
    || (typeof document !== 'undefined' ? document : null);
  const win = options.window
    || options.windowRef
    || (doc && doc.defaultView)
    || (typeof window !== 'undefined' ? window : null);
  const uiCoordinator = options.uiCoordinator || null;

  const getElement = () => targetElement
    || (doc ? doc.documentElement : null)
    || (typeof document !== 'undefined' ? document.documentElement : null);

  let currentZ = 0;

  const unsubscribe = dispatcher.subscribe((event) => {
    if (typeof event?.z === 'number') {
      currentZ = event.z;
    }
    if (event.feedback?.toggleFullscreen || event.toggleFullscreen) {
      toggleFullscreen(getElement(), doc);
    }
  });

  const handleFullscreenChange = () => {
    const active = isFullscreen(doc);
    if (active) {
      lockEscapeKey(win);
    } else {
      unlockEscapeKey(win);
    }
    if (typeof options.onChange === 'function') {
      options.onChange(active);
    }
  };

  // Layered Escape precedence when Chromium Keyboard Lock intercepts Escape in fullscreen:
  // 1. Open overlay (menu/map) -> overlay closes and consumes Escape.
  // 2. DETOUR mode (z > 0) -> vim-keys exits detour and consumes Escape.
  // 3. MAIN mode with no overlay -> explicitly exit fullscreen here.
  const handleEscapeKeyDown = (event) => {
    if (!event || event.key !== 'Escape' || event.defaultPrevented) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (!isFullscreen(doc)) return;
    if (uiCoordinator && typeof uiCoordinator.isOverlayOpen === 'function' && uiCoordinator.isOverlayOpen()) {
      return;
    }
    const state = typeof dispatcher.getState === 'function' ? dispatcher.getState() : null;
    const z = state && typeof state.z === 'number' ? state.z : currentZ;
    if (z > 0) return;

    event.preventDefault?.();
    exitFullscreen(doc);
  };

  if (doc && typeof doc.addEventListener === 'function') {
    for (const fsEvt of FULLSCREEN_CHANGE_EVENTS) {
      doc.addEventListener(fsEvt, handleFullscreenChange);
    }
  }

  const keyTarget = win || doc;
  if (keyTarget && typeof keyTarget.addEventListener === 'function') {
    keyTarget.addEventListener('keydown', handleEscapeKeyDown, false);
  }

  const destroy = function destroy() {
    unlockEscapeKey(win);
    if (doc && typeof doc.removeEventListener === 'function') {
      for (const fsEvt of FULLSCREEN_CHANGE_EVENTS) {
        doc.removeEventListener(fsEvt, handleFullscreenChange);
      }
    }
    if (keyTarget && typeof keyTarget.removeEventListener === 'function') {
      keyTarget.removeEventListener('keydown', handleEscapeKeyDown, false);
    }
    unsubscribe();
  };

  destroy.toggle = () => toggleFullscreen(getElement(), doc);
  destroy.request = () => requestFullscreen(getElement(), doc);
  destroy.exit = () => exitFullscreen(doc);
  destroy.isFullscreen = () => isFullscreen(doc);
  destroy.destroy = destroy;

  return destroy;
}

export default attachFullscreenAdapter;
