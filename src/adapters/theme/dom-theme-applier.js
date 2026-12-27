/**
 * @file dom-theme-applier.js
 * @description Outbound DOM Theme Applier Adapter for paraslides.
 *
 * Subscribes to the Theme Management Port (`src/ports/theme.js`) and applies
 * the active theme to the DOM:
 * - Sets `data-theme="<activeId>"` and `data-theme-mode="dark|light"` on `targetElement`.
 * - Injects/updates `<style id="paraslides-active-theme">` wrapped in `@layer paraslides-theme`.
 * - Safely injects/updates `<link rel="stylesheet" data-paraslides-theme-link>` for CSS-backed external themes.
 * - Syncs `prefers-color-scheme: dark` media query changes into `themeManager.setPrefersDark()`.
 * - Restores and persists user theme choice via `localStorage` when `persist: true`.
 *
 * Zero external runtime dependencies.
 */

import {
  THEME_AUTO,
  buildThemeCSS,
  isSafeThemeUrl,
  isRemoteThemeUrl
} from '../../core/theme.js';

export const ACTIVE_THEME_STYLE_ID = 'paraslides-active-theme';
export const THEME_LINK_ATTR = 'data-paraslides-theme-link';
export const DEFAULT_THEME_STORAGE_KEY = 'paraslides:theme';

/**
 * Safely reads a string value from a Storage-like object.
 * @private
 */
function safeStorageGet(storage, key) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const val = storage.getItem(key);
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Safely writes a string value to a Storage-like object.
 * @private
 */
function safeStorageSet(storage, key, value) {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(key, String(value));
  } catch {
    // Ignore storage quota or private-browsing exceptions
  }
}

/**
 * Resolves a default Storage instance from windowRef if available.
 * @private
 */
function resolveDefaultStorage(windowRef) {
  if (!windowRef) return null;
  try {
    return windowRef.localStorage || null;
  } catch {
    return null;
  }
}

/**
 * Attaches the DOM Theme Applier adapter to a Theme Manager Port instance.
 *
 * @param {object} themeManager - Theme Manager instance from `createThemeManager()`.
 * @param {object} [options={}]
 * @param {Document|object|null} [options.documentRef] - Document reference (defaults to global `document`).
 * @param {Window|object|null} [options.windowRef] - Window reference (defaults to global `window`).
 * @param {Element|object|null} [options.targetElement] - Element receiving `data-theme` (defaults to `document.documentElement`).
 * @param {string} [options.storageKey='paraslides:theme'] - LocalStorage key for persistence.
 * @param {boolean} [options.persist=true] - Whether to restore & persist user theme selection.
 * @param {Storage|object|null} [options.storage] - Optional Storage override for testing.
 * @returns {{
 *   destroy: () => void,
 *   getCurrentThemeId: () => string,
 *   applyTheme: (id: string) => object
 * }}
 */
export function attachThemeApplier(themeManager, options = {}) {
  if (!themeManager || typeof themeManager.subscribe !== 'function') {
    throw new TypeError('themeManager must provide a subscribe() method.');
  }

  const documentRef = options.documentRef !== undefined
    ? options.documentRef
    : (typeof document !== 'undefined' ? document : null);
  const windowRef = options.windowRef !== undefined
    ? options.windowRef
    : (typeof window !== 'undefined' ? window : null);
  const targetElement = options.targetElement !== undefined
    ? options.targetElement
    : (documentRef?.documentElement || null);
  const storageKey = typeof options.storageKey === 'string' && options.storageKey.trim()
    ? options.storageKey.trim()
    : DEFAULT_THEME_STORAGE_KEY;
  const persist = options.persist !== false;
  const allowRemote = Boolean(options.allowRemote);
  const storage = options.storage !== undefined
    ? options.storage
    : resolveDefaultStorage(windowRef);

  // 1. Sync OS prefers-color-scheme media query
  let mediaQueryList = null;
  const handleMediaChange = (event) => {
    const matches = Boolean(event?.matches);
    themeManager.setPrefersDark?.(matches);
  };

  if (windowRef && typeof windowRef.matchMedia === 'function') {
    try {
      mediaQueryList = windowRef.matchMedia('(prefers-color-scheme: dark)');
      if (mediaQueryList) {
        if (typeof mediaQueryList.matches === 'boolean') {
          themeManager.setPrefersDark?.(mediaQueryList.matches);
        }
        if (typeof mediaQueryList.addEventListener === 'function') {
          mediaQueryList.addEventListener('change', handleMediaChange);
        } else if (typeof mediaQueryList.addListener === 'function') {
          mediaQueryList.addListener(handleMediaChange);
        }
      }
    } catch {
      mediaQueryList = null;
    }
  }

  // 2. Restore persisted theme before subscribing so hydration renders the restored theme.
  // Track the stored ID even if it belongs to an async external source not registered yet.
  let restoredPersistedTheme = false;
  let deferredPersistedId = null;
  if (persist && storage) {
    const storedId = safeStorageGet(storage, storageKey);
    if (storedId) {
      if (storedId === THEME_AUTO || themeManager.hasTheme?.(storedId)) {
        try {
          themeManager.setTheme(storedId);
          restoredPersistedTheme = true;
        } catch {
          // Ignore if theme was removed or invalid
        }
      } else {
        deferredPersistedId = storedId;
      }
    }
  }

  let injectedStyleEl = null;
  let injectedLinkEl = null;
  let isDestroyed = false;

  function getHeadContainer() {
    if (!documentRef) return null;
    return documentRef.head || documentRef.documentElement || documentRef.body || null;
  }

  function syncActiveStyle(theme) {
    if (!documentRef || typeof documentRef.createElement !== 'function') return;

    const head = getHeadContainer();
    if (!theme) {
      if (injectedStyleEl && injectedStyleEl.parentNode) {
        injectedStyleEl.parentNode.removeChild(injectedStyleEl);
      }
      injectedStyleEl = null;
      return;
    }

    let styleEl = injectedStyleEl
      || (typeof documentRef.getElementById === 'function' ? documentRef.getElementById(ACTIVE_THEME_STYLE_ID) : null);

    if (!styleEl) {
      styleEl = documentRef.createElement('style');
      styleEl.id = ACTIVE_THEME_STYLE_ID;
      styleEl.setAttribute?.('data-paraslides-active-theme', 'true');
      if (head && typeof head.appendChild === 'function') {
        head.appendChild(styleEl);
      }
    }

    injectedStyleEl = styleEl;
    const scopedRule = buildThemeCSS(theme);
    styleEl.textContent = `@layer paraslides-theme {\n${scopedRule}\n}`;
  }

  function syncExternalStylesheet(theme) {
    if (!documentRef) return;

    const cssUrl = theme && typeof theme.cssUrl === 'string' && theme.cssUrl.trim()
      ? theme.cssUrl.trim()
      : null;

    const existingLink = injectedLinkEl
      || (typeof documentRef.querySelector === 'function' ? documentRef.querySelector(`link[${THEME_LINK_ATTR}]`) : null);

    if (!cssUrl || !isSafeThemeUrl(cssUrl) || (isRemoteThemeUrl(cssUrl) && !allowRemote)) {
      if (existingLink && existingLink.parentNode) {
        existingLink.parentNode.removeChild(existingLink);
      }
      injectedLinkEl = null;
      return;
    }

    let linkEl = existingLink;

    if (!linkEl && typeof documentRef.createElement === 'function') {
      linkEl = documentRef.createElement('link');
      linkEl.setAttribute?.('rel', 'stylesheet');
      linkEl.setAttribute?.(THEME_LINK_ATTR, 'true');
      const head = getHeadContainer();
      if (head && typeof head.appendChild === 'function') {
        head.appendChild(linkEl);
      }
    }

    if (linkEl) {
      linkEl.setAttribute?.('href', cssUrl);
      linkEl.setAttribute?.('data-theme-id', theme.id);
      if ('href' in linkEl || typeof linkEl.setAttribute !== 'function') {
        try {
          linkEl.href = cssUrl;
        } catch {
          // Ignore read-only property in mock DOMs
        }
      }
      injectedLinkEl = linkEl;
    }
  }

  function handleThemeSnapshot(snapshot) {
    if (isDestroyed || !snapshot) return;

    const theme = snapshot.theme || null;
    const activeId = snapshot.activeId || (theme ? theme.id : '');

    if (targetElement && typeof targetElement.setAttribute === 'function') {
      if (theme && activeId) {
        targetElement.setAttribute('data-theme', activeId);
        if (theme.mode) {
          targetElement.setAttribute('data-theme-mode', theme.mode);
        }
      } else if (!theme) {
        targetElement.removeAttribute?.('data-theme');
        targetElement.removeAttribute?.('data-theme-mode');
      }
    }

    syncActiveStyle(theme);
    syncExternalStylesheet(theme);

    if (
      persist &&
      storage &&
      (snapshot.reason === 'select' || snapshot.reason === 'cycle' || snapshot.reason === 'reset')
    ) {
      safeStorageSet(storage, storageKey, snapshot.requestedId);
    }
  }

  function cleanupMediaListener() {
    if (mediaQueryList) {
      if (typeof mediaQueryList.removeEventListener === 'function') {
        mediaQueryList.removeEventListener('change', handleMediaChange);
      } else if (typeof mediaQueryList.removeListener === 'function') {
        mediaQueryList.removeListener(handleMediaChange);
      }
      mediaQueryList = null;
    }
  }

  let unsubscribe;
  try {
    unsubscribe = themeManager.subscribe(handleThemeSnapshot);
  } catch (err) {
    cleanupMediaListener();
    if (injectedStyleEl && injectedStyleEl.parentNode && typeof injectedStyleEl.parentNode.removeChild === 'function') {
      injectedStyleEl.parentNode.removeChild(injectedStyleEl);
    }
    injectedStyleEl = null;
    if (injectedLinkEl && injectedLinkEl.parentNode && typeof injectedLinkEl.parentNode.removeChild === 'function') {
      injectedLinkEl.parentNode.removeChild(injectedLinkEl);
    }
    injectedLinkEl = null;
    throw err;
  }

  function applyTheme(id) {
    return themeManager.setTheme(id);
  }

  function getCurrentThemeId() {
    return themeManager.getActiveThemeId();
  }

  function destroy() {
    if (isDestroyed) return;
    isDestroyed = true;

    if (typeof unsubscribe === 'function') {
      unsubscribe();
      unsubscribe = null;
    }

    cleanupMediaListener();

    if (injectedStyleEl && injectedStyleEl.parentNode && typeof injectedStyleEl.parentNode.removeChild === 'function') {
      injectedStyleEl.parentNode.removeChild(injectedStyleEl);
    }
    injectedStyleEl = null;

    if (injectedLinkEl && injectedLinkEl.parentNode && typeof injectedLinkEl.parentNode.removeChild === 'function') {
      injectedLinkEl.parentNode.removeChild(injectedLinkEl);
    }
    injectedLinkEl = null;
  }

  return Object.freeze({
    destroy,
    getCurrentThemeId,
    applyTheme,
    hasRestoredPersistedTheme: () => restoredPersistedTheme,
    getDeferredPersistedId: () => deferredPersistedId
  });
}

export default attachThemeApplier;
