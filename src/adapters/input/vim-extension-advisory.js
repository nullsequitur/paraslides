/**
 * @file vim-extension-advisory.js
 * @description Vim Browser Extension Detector & Advisory Notification Adapter.
 *
 * Detects common browser extensions that intercept Vim keybindings (e.g. Vimium,
 * Vimium C, Surfingkeys, cVim, Tridactyl) and provides non-intrusive advisory notifications
 * instructing users how to bypass or set exclusion rules for uninterrupted presentation flow.
 *
 * Pure ES module with zero external runtime dependencies.
 */

/**
 * Known signatures and heuristics for popular Vim browser extensions.
 *
 * @constant {ReadonlyArray<Readonly<{ name: string, test: (doc: Document|object|null, win: Window|object|null) => boolean }>>}
 */
export const EXTENSION_SIGNATURES = Object.freeze([
  Object.freeze({
    name: 'Vimium / Vimium C',
    test: (doc, win) => {
      if (win && (win.vimium || win.VimiumInjector)) return true;
      if (doc && typeof doc.getElementById === 'function') {
        if (doc.getElementById('vimiumHUDFrame') || doc.getElementById('vimiumFlashHost')) return true;
      }
      if (doc && typeof doc.querySelector === 'function') {
        if (doc.querySelector('.vimiumReset, [data-vimium-installed]')) return true;
      }
      return false;
    }
  }),
  Object.freeze({
    name: 'Surfingkeys',
    test: (doc, win) => {
      if (win && (win.surfingkeys || win.Normal?.surfingkeys)) return true;
      if (doc && typeof doc.querySelector === 'function') {
        if (doc.querySelector('#sk_hud, #sk_status, .sk_theme')) return true;
      }
      return false;
    }
  }),
  Object.freeze({
    name: 'cVim',
    test: (doc) => {
      if (!doc || typeof doc.querySelector !== 'function') return false;
      return Boolean(doc.querySelector('#cvim_hud, #cvim_status, #cvim_link_holder'));
    }
  }),
  Object.freeze({
    name: 'Tridactyl',
    test: (doc, win) => {
      if (win && win.tri) return true;
      if (doc && typeof doc.querySelector === 'function') {
        return Boolean(doc.querySelector('.tridactyl_hint, #tridactyl-input'));
      }
      return false;
    }
  })
]);

/**
 * Inspects the document and window environment for installed Vim browser extensions.
 *
 * @param {Document|object|null} [doc=document] - Target document.
 * @param {Window|object|null} [win=window] - Target window.
 * @returns {{ detected: boolean, name: string|null }}
 */
export function detectVimExtension(
  doc = (typeof document !== 'undefined' ? document : null),
  win = (typeof window !== 'undefined' ? window : null)
) {
  if (!doc && !win) {
    return { detected: false, name: null };
  }

  for (const entry of EXTENSION_SIGNATURES) {
    try {
      if (entry.test(doc, win)) {
        return { detected: true, name: entry.name };
      }
    } catch {
      // Continue inspecting signatures on probe error
    }
  }

  return { detected: false, name: null };
}

/**
 * Base stylesheet for extension advisory banner, conforming to modular CSS variables
 * and scoped inside `@layer paraslides-base`.
 * @constant {string}
 */
export const ADVISORY_BASE_STYLES = `
@layer paraslides-base {
  .paraslides-extension-advisory {
    position: fixed;
    top: 1rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: var(--z-advisory, 3000);
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 1rem;
    max-width: 90vw;
    background-color: var(--hud-bg, rgba(18, 20, 26, 0.9));
    color: var(--hud-fg, #eef0f6);
    border: 1px solid var(--hud-border, rgba(255, 255, 255, 0.15));
    border-left: 3px solid var(--hud-accent, var(--accent-detour, #ff8c5c));
    border-radius: 8px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.8rem;
    line-height: 1.4;
    user-select: none;
    transition: opacity 0.25s ease, transform 0.25s ease;
  }

  .paraslides-extension-advisory strong {
    color: var(--hud-accent, var(--accent-detour, #ff8c5c));
  }

  .paraslides-extension-advisory kbd {
    display: inline-block;
    padding: 0.1rem 0.35rem;
    font-family: inherit;
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--hud-fg, var(--fg-main, #eef0f6));
    background: var(--surface-hover, rgba(128, 128, 148, 0.2));
    border: 1px solid var(--hud-border, var(--border-subtle, rgba(128, 128, 148, 0.35)));
    border-radius: 4px;
  }

  .paraslides-extension-advisory .advisory-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: none;
    border: none;
    color: var(--hud-fg-dim, rgba(128, 128, 148, 0.8));
    font-size: 1rem;
    font-weight: 700;
    cursor: pointer;
    padding: 0 0.25rem;
    border-radius: 4px;
  }

  .paraslides-extension-advisory .advisory-close:hover {
    color: var(--hud-fg, var(--fg-main, #eef0f6));
    background: var(--surface-hover, rgba(128, 128, 148, 0.2));
  }
}
`.trim();

/**
 * Injects advisory styles into the document head.
 *
 * @param {Document|object|null} [doc=document] - Target document.
 * @returns {Element|null}
 */
export function injectAdvisoryStyles(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc || typeof doc.createElement !== 'function') return null;
  if (doc.getElementById && doc.getElementById('paraslides-advisory-styles')) {
    return doc.getElementById('paraslides-advisory-styles');
  }
  const style = doc.createElement('style');
  style.id = 'paraslides-advisory-styles';
  style.textContent = ADVISORY_BASE_STYLES;
  const head = doc.head || doc.body;
  if (head && typeof head.appendChild === 'function') {
    head.appendChild(style);
  }
  return style;
}

/**
 * Appends plain text safely to an element without using innerHTML.
 *
 * @param {Document|object} doc
 * @param {Element|object} parentNode
 * @param {string} text
 */
function appendSafeText(doc, parentNode, text) {
  if (typeof doc.createTextNode === 'function') {
    parentNode.appendChild(doc.createTextNode(text));
  } else {
    const span = doc.createElement('span');
    span.textContent = text;
    parentNode.appendChild(span);
  }
}

/**
 * Attaches the Vim Extension Advisory Adapter to notify users if an extension is active.
 *
 * @param {Element|object} [container] - Container element to append advisory banner (defaults to document.body).
 * @param {object} [options={}] - Options.
 * @param {Document|object|null} [options.document] - Document override.
 * @param {Window|object|null} [options.window] - Window override.
 * @param {number} [options.autoDismissMs=10000] - Auto dismiss duration in ms (0 to disable).
 * @returns {{ check: () => boolean, dismiss: () => void, destroy: () => void }}
 */
export function attachVimExtensionAdvisory(container, options = {}) {
  const doc = 'document' in options
    ? options.document
    : ('documentRef' in options
      ? options.documentRef
      : (typeof document !== 'undefined' ? document : null));
  const win = 'window' in options
    ? options.window
    : ('windowRef' in options
      ? options.windowRef
      : (typeof window !== 'undefined' ? window : null));
  const parent = container || (doc && doc.body) || null;
  const shouldInjectStyles = options.injectStyles !== false;

  let advisoryEl = null;
  let closeBtnEl = null;
  let dismissTimer = null;
  let loadListenerAttached = false;
  let isDestroyed = false;

  function dismiss() {
    if (dismissTimer !== null) {
      clearTimeout(dismissTimer);
      dismissTimer = null;
    }
    if (closeBtnEl) {
      closeBtnEl.removeEventListener?.('click', dismiss);
      closeBtnEl = null;
    }
    if (advisoryEl) {
      if (advisoryEl.parentNode && typeof advisoryEl.parentNode.removeChild === 'function') {
        advisoryEl.parentNode.removeChild(advisoryEl);
      }
      advisoryEl = null;
    }
  }

  function showAdvisory(extensionName) {
    if (isDestroyed || advisoryEl || !doc || !parent || typeof doc.createElement !== 'function') return;

    if (shouldInjectStyles) {
      injectAdvisoryStyles(doc);
    }

    advisoryEl = doc.createElement('aside');
    if (advisoryEl.classList && typeof advisoryEl.classList.add === 'function') {
      advisoryEl.classList.add('paraslides-extension-advisory');
    }
    advisoryEl.setAttribute?.('role', 'status');
    advisoryEl.setAttribute?.('aria-live', 'polite');
    advisoryEl.setAttribute?.('data-paraslides-ui', 'true');

    const message = doc.createElement('span');
    const strong = doc.createElement('strong');
    strong.textContent = `${extensionName || 'Vim extension'} detected:`;
    message.appendChild(strong);

    appendSafeText(doc, message, ' If keys are intercepted, press ');

    const kbd = doc.createElement('kbd');
    kbd.textContent = 'i';
    message.appendChild(kbd);

    appendSafeText(doc, message, ' (Insert mode) or add an exclusion rule.');
    advisoryEl.appendChild(message);

    closeBtnEl = doc.createElement('button');
    if (closeBtnEl.classList && typeof closeBtnEl.classList.add === 'function') {
      closeBtnEl.classList.add('advisory-close');
    }
    closeBtnEl.textContent = '×';
    closeBtnEl.setAttribute?.('type', 'button');
    closeBtnEl.setAttribute?.('aria-label', 'Dismiss notification');
    closeBtnEl.addEventListener?.('click', dismiss);
    advisoryEl.appendChild(closeBtnEl);

    parent.appendChild(advisoryEl);

    const duration = typeof options.autoDismissMs === 'number' ? options.autoDismissMs : 10000;
    if (Number.isFinite(duration) && duration > 0) {
      dismissTimer = setTimeout(dismiss, duration);
      if (dismissTimer && typeof dismissTimer.unref === 'function') {
        dismissTimer.unref();
      }
    }
  }

  function check() {
    if (isDestroyed) return false;
    const status = detectVimExtension(doc, win);
    if (status.detected) {
      showAdvisory(status.name);
      return true;
    }
    return false;
  }

  // Initial check
  const initiallyDetected = check();

  // Only attach window load listener if extension was not already detected and doc isn't already complete
  if (!initiallyDetected && doc?.readyState !== 'complete' && win && typeof win.addEventListener === 'function') {
    loadListenerAttached = true;
    win.addEventListener('load', check, { once: true });
  }

  return {
    check,
    dismiss,
    destroy() {
      isDestroyed = true;
      dismiss();
      if (loadListenerAttached && win && typeof win.removeEventListener === 'function') {
        win.removeEventListener('load', check);
        loadListenerAttached = false;
      }
    }
  };
}

export default attachVimExtensionAdvisory;
