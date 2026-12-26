/**
 * @file hud.js
 * @description Outbound HUD & Radar Indicator Adapter for paraslides.
 *
 * Subscribes to the NavigationCommandPort dispatcher and renders minimal,
 * non-intrusive status indicators into the `#hud` container:
 * - Real-time coordinate readout (.hud-coordinates, with aria-live="polite"):
 *   - MAIN_MODE: `Col ${x + 1}/${totalX} · Row ${y + 1}/${totalY}`
 *   - DETOUR_MODE: `Col ${x + 1}/${totalX} · Dep ${z}/${detourCount}`
 * - Fixed Detour Key Button Slot (.hud-detour-cue, keyboard + pointer accessible):
 *   - MAIN_MODE: `i` (dimmed when no detours, illuminated/active when detours exist)
 *   - DETOUR_MODE: `o` (illuminated/active indicating exit/return)
 * - Directional Radar hints (.hud-radar):
 *   - Reflects navigation capabilities (canMoveUp, canMoveLeft, canMoveDown, canMoveRight)
 *   - Reflects section wrap hints: `↳` for next row wrap, `↰` for prev row wrap
 * - Optional Menu button (.hud-menu-btn) dispatching COMMAND_TOGGLE_MENU
 * - Locked-axis transient pulse (.is-locked-pulse and data-locked-attempt="true")
 * - Shared `.paraslides-dock` flex container support alongside standalone fixed positioning
 *
 * Pure ES module with zero external runtime dependencies.
 */

import { MODE_MAIN, MODE_DETOUR } from '../../core/state.js';
import { getSectionCount, getPageCount } from '../../core/model.js';
import {
  COMMAND_ENTER_DETOUR,
  COMMAND_EXIT_DETOUR,
  COMMAND_TOGGLE_MENU
} from '../../ports/input.js';

/**
 * Minimal sleek floating CSS styles conforming to HTML_SCHEMA.md Section 4.
 * Uses semantic theme tokens exclusively inside `@layer paraslides-base`.
 *
 * @constant {string}
 */
export const HUD_BASE_STYLES = `
@layer paraslides-base {
  .paraslides-dock {
    position: fixed;
    bottom: var(--dock-bottom, 1.5rem);
    right: var(--dock-right, 1.5rem);
    z-index: var(--z-dock, 1000);
    display: flex;
    align-items: center;
    gap: var(--dock-gap, 0.75rem);
    pointer-events: none;
  }

  .paraslides-dock > * {
    pointer-events: auto;
  }

  #hud,
  .paraslides-hud {
    position: fixed;
    bottom: var(--dock-bottom, 1.5rem);
    right: var(--dock-right, 1.5rem);
    z-index: var(--z-dock, 1000);
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-width: 270px;
    box-sizing: border-box;
    gap: 0.75rem;
    padding: 0.5rem 1rem;
    border-radius: 9999px;
    background-color: color-mix(in srgb, var(--hud-bg, var(--surface-card, #1E1E2C)) 88%, transparent);
    color: var(--hud-fg, var(--fg-main, #EBEBF5));
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace);
    font-size: 0.85rem;
    line-height: 1.2;
    border: 1px solid var(--hud-border, var(--border-subtle, #33334B));
    box-shadow: 0 4px 16px color-mix(in srgb, var(--surface-chrome, #0B0B14) 45%, transparent);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    user-select: none;
    pointer-events: auto;
    transition: border-color 0.25s ease, box-shadow 0.25s ease, background-color 0.25s ease, opacity 0.2s ease, visibility 0.2s ease;
  }

  .paraslides-dock #hud,
  .paraslides-dock .paraslides-hud {
    position: static;
    bottom: auto;
    right: auto;
    z-index: auto;
  }

  #hud.is-hidden,
  .paraslides-hud.is-hidden,
  #hud[data-hidden="true"],
  .paraslides-hud[data-hidden="true"] {
    opacity: 0 !important;
    pointer-events: none !important;
    visibility: hidden !important;
  }

  #hud[data-mode="MAIN"],
  .paraslides-hud[data-mode="MAIN"] {
    --hud-current-accent: var(--hud-accent, var(--accent-main, #A68CD6));
  }

  #hud[data-mode="DETOUR"],
  .paraslides-hud[data-mode="DETOUR"] {
    --hud-current-accent: var(--hud-accent-detour, var(--accent-detour, #EB9772));
    border-color: color-mix(in srgb, var(--hud-accent-detour, var(--accent-detour, #EB9772)) 55%, transparent);
  }

  .hud-coordinates {
    font-weight: 600;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }

  .hud-detour-cue,
  .hud-menu-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.5rem;
    padding: 0.15rem 0.45rem;
    border-radius: 4px;
    border: 1px solid transparent;
    background: color-mix(in srgb, var(--hud-fg, var(--fg-main, #EBEBF5)) 7%, transparent);
    color: var(--hud-fg-dim, var(--fg-dim, #8284A6));
    font-family: inherit;
    font-size: 0.82rem;
    font-weight: 700;
    cursor: default;
    transition: opacity 0.2s ease, color 0.2s ease, background-color 0.2s ease, border-color 0.2s ease;
  }

  .hud-menu-btn {
    color: var(--hud-fg, var(--fg-main, #EBEBF5));
    cursor: pointer;
  }

  .hud-menu-btn:hover,
  .hud-menu-btn:focus-visible {
    color: var(--hud-accent, var(--accent-main, #A68CD6));
    background: color-mix(in srgb, var(--hud-accent, var(--accent-main, #A68CD6)) 16%, transparent);
    border-color: color-mix(in srgb, var(--hud-accent, var(--accent-main, #A68CD6)) 45%, transparent);
    outline: none;
  }

  .hud-detour-cue.is-active {
    color: var(--hud-accent-detour, var(--accent-detour, #EB9772));
    background: color-mix(in srgb, var(--hud-accent-detour, var(--accent-detour, #EB9772)) 16%, transparent);
    cursor: pointer;
  }

  .hud-detour-cue.is-active:focus-visible {
    outline: 2px solid var(--hud-accent-detour, var(--accent-detour, #EB9772));
    outline-offset: 2px;
  }

  .hud-detour-cue.is-disabled {
    color: var(--hud-fg-dim, var(--fg-dim, #8284A6));
    opacity: 0.35;
    pointer-events: none;
  }

  .hud-radar {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    margin-left: 0.25rem;
  }

  .hud-hint {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.15rem;
    height: 1.15rem;
    font-size: 0.75rem;
    border-radius: 3px;
    background: color-mix(in srgb, var(--hud-fg, var(--fg-main, #EBEBF5)) 7%, transparent);
    color: var(--hud-fg-dim, var(--fg-dim, #8284A6));
    transition: color 0.15s ease, background-color 0.15s ease;
  }

  .hud-hint.is-wrap-hint {
    font-weight: 700;
    color: var(--hud-accent, var(--accent-main, #A68CD6));
  }

  .hud-hint.is-active {
    color: var(--hud-fg, var(--fg-main, #EBEBF5));
    background: color-mix(in srgb, var(--hud-fg, var(--fg-main, #EBEBF5)) 18%, transparent);
    font-weight: 600;
  }

  .hud-hint.is-disabled {
    opacity: 0.25;
    pointer-events: none;
  }

  #hud.is-locked-pulse,
  .paraslides-hud.is-locked-pulse {
    animation: hud-locked-shake 0.45s cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
    border-color: var(--hud-lock-color, var(--color-danger, #ED91A2)) !important;
    box-shadow: 0 0 14px color-mix(in srgb, var(--hud-lock-color, var(--color-danger, #ED91A2)) 60%, transparent) !important;
  }

  .hud-locked-warning {
    color: var(--hud-lock-color, var(--color-danger, #ED91A2));
    font-weight: 600;
    font-size: 0.78rem;
  }

  @keyframes hud-locked-shake {
    10%, 90% { transform: translate3d(-1px, 0, 0); }
    20%, 80% { transform: translate3d(2px, 0, 0); }
    30%, 50%, 70% { transform: translate3d(-3px, 0, 0); }
    40%, 60% { transform: translate3d(3px, 0, 0); }
  }

  @media (prefers-reduced-motion: reduce) {
    #hud,
    .paraslides-hud,
    .hud-detour-cue,
    .hud-menu-btn,
    .hud-hint {
      transition: none;
    }

    #hud.is-locked-pulse,
    .paraslides-hud.is-locked-pulse {
      animation: none;
    }
  }
}
`.trim();

/**
 * Injects the base HUD stylesheet into a target document or head container.
 *
 * @param {Document|ShadowRoot|object|null} [target] - Target document or container.
 * @returns {Element|null} The created or existing style element.
 */
export function injectHudStyles(target = (typeof document !== 'undefined' ? document : null)) {
  if (!target || typeof target.createElement !== 'function') {
    return null;
  }
  const existing = target.getElementById ? target.getElementById('paraslides-hud-styles') : null;
  if (existing) {
    return existing;
  }
  const styleEl = target.createElement('style');
  styleEl.id = 'paraslides-hud-styles';
  styleEl.textContent = HUD_BASE_STYLES;
  const head = target.head || (target.querySelector ? target.querySelector('head') : null) || target.body || target;
  if (head && typeof head.appendChild === 'function') {
    head.appendChild(styleEl);
  }
  return styleEl;
}

/**
 * Creates a lightweight fallback DOM element for headless or mock test environments.
 *
 * @private
 * @param {string} tagName - Tag name.
 * @returns {object} Mock DOM element.
 */
function createFallbackElement(tagName) {
  const classSet = new Set();
  const attrs = new Map();
  const children = [];
  const listeners = {};

  function syncAttrFromClasses() {
    if (classSet.size === 0) {
      attrs.delete('class');
    } else {
      attrs.set('class', Array.from(classSet).join(' '));
    }
  }

  function syncClassesFromAttr(val) {
    classSet.clear();
    String(val || '')
      .split(/\s+/)
      .filter(Boolean)
      .forEach((token) => classSet.add(token));
  }

  const el = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    textContent: '',
    children,
    parentNode: null,
    parentElement: null,
    dataset: {},

    addEventListener(type, listener) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(listener);
    },

    removeEventListener(type, listener) {
      if (!listeners[type]) return;
      listeners[type] = listeners[type].filter((l) => l !== listener);
    },

    dispatchEvent(event) {
      const type = typeof event === 'string' ? event : event?.type;
      const list = listeners[type] ? [...listeners[type]] : [];
      list.forEach((l) => l(event));
      return true;
    },

    click() {
      this.dispatchEvent({ type: 'click' });
    },

    classList: {
      add(...tokens) {
        tokens.forEach((t) => {
          if (t) classSet.add(String(t));
        });
        syncAttrFromClasses();
      },
      remove(...tokens) {
        tokens.forEach((t) => classSet.delete(String(t)));
        syncAttrFromClasses();
      },
      contains(token) {
        return classSet.has(String(token));
      },
      toggle(token, force) {
        const str = String(token);
        const has = classSet.has(str);
        const add = force !== undefined ? Boolean(force) : !has;
        if (add) classSet.add(str);
        else classSet.delete(str);
        syncAttrFromClasses();
        return add;
      }
    },

    getAttribute(name) {
      return attrs.has(name) ? attrs.get(name) : null;
    },

    setAttribute(name, value) {
      const val = String(value);
      attrs.set(name, val);
      if (name === 'class') syncClassesFromAttr(val);
      if (name.startsWith('data-')) {
        const camel = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        el.dataset[camel] = val;
      }
    },

    hasAttribute(name) {
      return attrs.has(name);
    },

    removeAttribute(name) {
      attrs.delete(name);
      if (name === 'class') classSet.clear();
      if (name.startsWith('data-')) {
        const camel = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        delete el.dataset[camel];
      }
    },

    appendChild(child) {
      if (!child || typeof child !== 'object') {
        throw new TypeError('Child must be an object.');
      }
      if (child.parentNode && typeof child.parentNode.removeChild === 'function') {
        child.parentNode.removeChild(child);
      }
      child.parentNode = el;
      child.parentElement = el;
      children.push(child);
      return child;
    },

    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx !== -1) {
        children.splice(idx, 1);
        child.parentNode = null;
        child.parentElement = null;
      }
      return child;
    },

    querySelector(selector) {
      const trimmed = selector.trim();
      if (trimmed.startsWith('.')) {
        const cls = trimmed.slice(1);
        for (const child of children) {
          if (child.classList?.contains?.(cls)) return child;
          const nested = child.querySelector?.(selector);
          if (nested) return nested;
        }
      }
      return null;
    }
  };

  return el;
}

/**
 * Retrieves an existing child element matching a CSS class, or creates and appends one.
 *
 * @private
 * @param {Element|object} parent - Parent element.
 * @param {string} className - Class name to match and assign.
 * @param {string} [tagName='div'] - Element tag name.
 * @param {object} [options={}] - Options containing optional custom createElement.
 * @returns {Element|object} Retrieved or created child element.
 */
function getOrCreateChild(parent, className, tagName = 'div', options = {}) {
  let child = parent.querySelector ? parent.querySelector(`.${className}`) : null;
  if (!child) {
    if (typeof options.createElement === 'function') {
      child = options.createElement(tagName);
    } else {
      const doc = options.document || parent.ownerDocument || (typeof document !== 'undefined' ? document : null);
      if (doc && typeof doc.createElement === 'function') {
        child = doc.createElement(tagName);
      } else {
        child = createFallbackElement(tagName);
      }
    }

    if (child.classList && typeof child.classList.add === 'function') {
      child.classList.add(className);
    } else {
      child.className = className;
    }

    parent.appendChild(child);
  }
  return child;
}

/**
 * Resolves the HUD container element from an Element, document, or CSS selector string.
 *
 * @private
 * @param {Element|string|null|undefined} input - Element or selector.
 * @returns {Element|object} Resolved HUD element.
 * @throws {TypeError} If HUD element cannot be resolved.
 */
function resolveHudElement(input) {
  let target = input;
  if (typeof target === 'string') {
    if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
      const found = document.querySelector(target);
      if (!found) {
        throw new TypeError(`No DOM element found matching selector "${target}".`);
      }
      target = found;
    } else {
      throw new TypeError(`Cannot resolve selector "${target}" without a global document.`);
    }
  }

  if (target === null || target === undefined) {
    if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
      target = document.querySelector('#hud');
    }
  }

  if (!target || typeof target !== 'object') {
    throw new TypeError('HUD container element must be a valid DOM element or selector.');
  }

  return target;
}

/**
 * Updates a non-widget directional radar hint indicator element's visual state.
 * Intentionally avoids `aria-disabled` on non-interactive `<span>` elements.
 *
 * @private
 * @param {Element|object|null} hintEl - Hint indicator element.
 * @param {boolean} isEnabled - Whether navigation in this direction is currently possible.
 */
function updateHintElement(hintEl, isEnabled) {
  if (!hintEl) return;
  if (isEnabled) {
    hintEl.classList?.add('is-active');
    hintEl.classList?.remove('is-disabled');
    hintEl.setAttribute?.('data-enabled', 'true');
  } else {
    hintEl.classList?.remove('is-active');
    hintEl.classList?.add('is-disabled');
    hintEl.setAttribute?.('data-enabled', 'false');
  }
}

/**
 * Attaches the HUD & Radar Outbound Adapter to a Navigation Command Dispatcher.
 * Renders real-time coordinate readouts, detour cues, directional radar indicators,
 * optional menu trigger, and locked-axis pulse feedback into the `#hud` container.
 *
 * @param {object} dispatcher - Navigation command dispatcher implementing `subscribe(listener)`.
 * @param {Element|string|object} [hudElement] - Container element or CSS selector (defaults to `#hud`).
 * @param {object} [options={}] - Configuration options.
 * @param {object} [options.topology] - Deck topology. If omitted, derived from `dispatcher.getTopology()`.
 * @param {Document|object} [options.document] - Document override.
 * @param {boolean} [options.injectStyles=false] - Whether to automatically inject default CSS styles.
 * @param {boolean} [options.showMenuButton=true] - Whether to show the clickable `M` menu trigger button.
 * @param {number} [options.pulseDuration=600] - Duration in ms for locked-axis transient pulse.
 * @param {boolean} [options.compactDetour=false] - If true, detour mode formats coordinates as `Dep z/Z_max`.
 * @param {(visible: boolean) => void} [options.onVisibilityChange] - Callback when HUD visibility toggles.
 * @param {(event: object) => void} [options.onRender] - Optional callback invoked on each render pass.
 * @returns {{
 *   toggle: (force?: boolean) => void,
 *   show: () => void,
 *   hide: () => void,
 *   isVisible: () => boolean,
 *   destroy: () => void
 * } & (() => void)} Handle with callable `destroy()` method.
 * @throws {TypeError} If dispatcher or hudElement is invalid.
 */
export function attachHudRenderer(dispatcher, hudElement, options = {}) {
  if (!dispatcher || typeof dispatcher.subscribe !== 'function') {
    throw new TypeError('Dispatcher must provide a subscribe() function.');
  }

  const container = resolveHudElement(hudElement || options.hudElement);

  if (options.injectStyles) {
    const targetDoc = options.document
      || container.ownerDocument
      || (typeof document !== 'undefined' ? document : null);
    injectHudStyles(targetDoc);
  }

  // Ensure container landmark attributes (live region belongs strictly on .hud-coordinates)
  if (typeof container.setAttribute === 'function') {
    if (!container.hasAttribute?.('role')) {
      container.setAttribute('role', 'region');
    }
    if (!container.hasAttribute?.('aria-label')) {
      container.setAttribute('aria-label', 'Presentation HUD');
    }
    container.setAttribute('data-paraslides-ui', 'true');
  }

  if (container.classList && typeof container.classList.add === 'function') {
    container.classList.add('paraslides-hud');
  }

  // Retrieve or create sub-elements
  const coordinatesEl = getOrCreateChild(container, 'hud-coordinates', 'div', options);
  if (coordinatesEl && typeof coordinatesEl.setAttribute === 'function') {
    coordinatesEl.setAttribute('role', 'status');
    coordinatesEl.setAttribute('aria-live', 'polite');
  }

  const detourCueEl = getOrCreateChild(container, 'hud-detour-cue', 'div', options);
  if (detourCueEl && typeof detourCueEl.setAttribute === 'function') {
    detourCueEl.setAttribute('role', 'button');
    detourCueEl.setAttribute('tabindex', '-1');
  }

  function handleDetourCueActivate() {
    const currentMode = container.getAttribute?.('data-mode') || MODE_MAIN;
    if (currentMode === MODE_MAIN) {
      if (detourCueEl.getAttribute?.('data-enabled') === 'true') {
        dispatcher.dispatch?.(COMMAND_ENTER_DETOUR);
      }
    } else {
      dispatcher.dispatch?.(COMMAND_EXIT_DETOUR);
    }
  }

  function handleDetourCueKeydown(event) {
    if (!event) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault?.();
      event.stopPropagation?.();
      handleDetourCueActivate();
    }
  }

  if (typeof detourCueEl.addEventListener === 'function') {
    detourCueEl.addEventListener('click', handleDetourCueActivate);
    detourCueEl.addEventListener('keydown', handleDetourCueKeydown);
  }

  const radarEl = getOrCreateChild(container, 'hud-radar', 'div', options);
  if (radarEl && typeof radarEl.setAttribute === 'function') {
    radarEl.setAttribute('aria-label', 'Directional Radar');
  }

  // Create directional radar hints inside .hud-radar (decorative visual indicators)
  const hintUp = getOrCreateChild(radarEl, 'hud-hint-up', 'span', options);
  const hintLeft = getOrCreateChild(radarEl, 'hud-hint-left', 'span', options);
  const hintDown = getOrCreateChild(radarEl, 'hud-hint-down', 'span', options);
  const hintRight = getOrCreateChild(radarEl, 'hud-hint-right', 'span', options);

  if (hintUp) {
    hintUp.classList?.add('hud-hint');
    if (!hintUp.textContent) hintUp.textContent = '↑';
    hintUp.setAttribute?.('title', 'Up (k)');
    hintUp.setAttribute?.('aria-hidden', 'true');
  }
  if (hintLeft) {
    hintLeft.classList?.add('hud-hint');
    if (!hintLeft.textContent) hintLeft.textContent = '←';
    hintLeft.setAttribute?.('title', 'Left (h)');
    hintLeft.setAttribute?.('aria-hidden', 'true');
  }
  if (hintDown) {
    hintDown.classList?.add('hud-hint');
    if (!hintDown.textContent) hintDown.textContent = '↓';
    hintDown.setAttribute?.('title', 'Down (j)');
    hintDown.setAttribute?.('aria-hidden', 'true');
  }
  if (hintRight) {
    hintRight.classList?.add('hud-hint');
    if (!hintRight.textContent) hintRight.textContent = '→';
    hintRight.setAttribute?.('title', 'Right (l)');
    hintRight.setAttribute?.('aria-hidden', 'true');
  }

  // Optional clickable Menu button (M)
  let menuBtnEl = null;
  function handleMenuButtonClick() {
    dispatcher.dispatch?.(COMMAND_TOGGLE_MENU);
  }

  if (options.showMenuButton !== false) {
    menuBtnEl = getOrCreateChild(container, 'hud-menu-btn', 'button', options);
    if (menuBtnEl) {
      menuBtnEl.setAttribute?.('type', 'button');
      if (!menuBtnEl.textContent) menuBtnEl.textContent = 'M';
      menuBtnEl.setAttribute?.('title', 'Menu (M)');
      menuBtnEl.setAttribute?.('aria-label', 'Open Presentation Menu');
      menuBtnEl.addEventListener?.('click', handleMenuButtonClick);
    }
  }

  let lockedTimer = null;
  const pulseDuration = typeof options.pulseDuration === 'number' ? options.pulseDuration : 600;

  let isBarHidden = false;

  /**
   * Toggles visibility of the HUD navigation bar container.
   *
   * @param {boolean} [force] - If provided, forces visible (false) or hidden (true).
   */
  function toggleBarVisibility(force) {
    isBarHidden = force !== undefined ? Boolean(force) : !isBarHidden;
    if (isBarHidden) {
      container.classList?.add('is-hidden');
      container.setAttribute?.('data-hidden', 'true');
    } else {
      container.classList?.remove('is-hidden');
      container.removeAttribute?.('data-hidden');
    }
    if (typeof options.onVisibilityChange === 'function') {
      options.onVisibilityChange(!isBarHidden);
    }
  }

  /**
   * Clears any active locked-axis transient pulse state.
   */
  function clearLockedPulse() {
    if (lockedTimer !== null) {
      clearTimeout(lockedTimer);
      lockedTimer = null;
    }
    container.classList?.remove('is-locked-pulse');
    container.removeAttribute?.('data-locked-attempt');
  }

  /**
   * Triggers the locked-axis visual pulse and accessibility cue.
   */
  function triggerLockedPulse() {
    clearLockedPulse();
    container.classList?.add('is-locked-pulse');
    container.setAttribute?.('data-locked-attempt', 'true');
    lockedTimer = setTimeout(() => {
      clearLockedPulse();
    }, pulseDuration);
  }

  /**
   * State subscriber callback triggered on every state emission and initial hydration.
   *
   * @param {object} event - State change event.
   */
  function handleStateChange(event) {
    if (!event || typeof event !== 'object') {
      return;
    }

    const y = typeof event.y === 'number' ? event.y : 0;
    const x = typeof event.x === 'number' ? event.x : 0;
    const z = typeof event.z === 'number' ? event.z : 0;
    const mode = event.mode || (z === 0 ? MODE_MAIN : MODE_DETOUR);
    const hasDetour = Boolean(event.hasDetour);
    const detourCount = typeof event.detourCount === 'number' ? event.detourCount : 0;

    // Resolve topology to determine total section and page counts
    const topology = options.topology || (typeof dispatcher.getTopology === 'function' ? dispatcher.getTopology() : null);
    const totalY = topology ? getSectionCount(topology) : (typeof options.totalSections === 'number' ? options.totalSections : y + 1);
    const totalX = topology ? getPageCount(topology, y) : (typeof options.totalPages === 'number' ? options.totalPages : x + 1);

    // 1. Synchronize container root attributes
    container.setAttribute?.('data-mode', mode);
    container.setAttribute?.('data-active-y', String(y));
    container.setAttribute?.('data-active-x', String(x));
    container.setAttribute?.('data-active-z', String(z));

    // 2. Format coordinate readout
    if (mode === MODE_MAIN || z === 0) {
      coordinatesEl.textContent = `Col ${x + 1}/${totalX} · Row ${y + 1}/${totalY}`;
    } else {
      if (options.compactDetour) {
        coordinatesEl.textContent = `Dep ${z}/${detourCount}`;
      } else {
        coordinatesEl.textContent = `Col ${x + 1}/${totalX} · Dep ${z}/${detourCount}`;
      }
    }

    // 3. Update Detour Availability & Mode Cues (Fixed slot with morphing i/o)
    detourCueEl.classList?.remove('is-hidden');
    detourCueEl.classList?.add('is-visible');
    detourCueEl.setAttribute?.('data-visible', 'true');

    if (mode === MODE_MAIN || z === 0) {
      detourCueEl.textContent = 'i';
      detourCueEl.setAttribute?.('data-mode', 'MAIN');
      if (hasDetour) {
        detourCueEl.classList?.add('is-active');
        detourCueEl.classList?.remove('is-disabled');
        detourCueEl.setAttribute?.('data-enabled', 'true');
        detourCueEl.setAttribute?.('aria-disabled', 'false');
        detourCueEl.setAttribute?.('tabindex', '0');
        detourCueEl.setAttribute?.('title', `Detour (${detourCount} slide${detourCount === 1 ? '' : 's'}) i`);
      } else {
        detourCueEl.classList?.remove('is-active');
        detourCueEl.classList?.add('is-disabled');
        detourCueEl.setAttribute?.('data-enabled', 'false');
        detourCueEl.setAttribute?.('aria-disabled', 'true');
        detourCueEl.setAttribute?.('tabindex', '-1');
        detourCueEl.setAttribute?.('title', 'No detours on this slide');
      }
    } else {
      // In DETOUR_MODE
      detourCueEl.textContent = 'o';
      detourCueEl.setAttribute?.('data-mode', 'DETOUR');
      detourCueEl.classList?.add('is-active');
      detourCueEl.classList?.remove('is-disabled');
      detourCueEl.setAttribute?.('data-enabled', 'true');
      detourCueEl.setAttribute?.('aria-disabled', 'false');
      detourCueEl.setAttribute?.('tabindex', '0');
      detourCueEl.setAttribute?.('title', 'Return from Detour o');
    }

    // 4. Directional Radar Hints & Wrapping Cues
    const canMoveLeft = Boolean(event.canMoveLeft);
    const canMoveRight = Boolean(event.canMoveRight);
    const canMoveUp = Boolean(event.canMoveUp);
    const canMoveDown = Boolean(event.canMoveDown);
    const willWrapNextSection = Boolean(event.willWrapNextSection);
    const willWrapPrevSection = Boolean(event.willWrapPrevSection);

    updateHintElement(hintUp, canMoveUp);
    updateHintElement(hintDown, canMoveDown);
    updateHintElement(hintLeft, canMoveLeft);
    updateHintElement(hintRight, canMoveRight);

    // Section wrapping cues on radar arrows
    if (hintLeft) {
      if (willWrapPrevSection) {
        hintLeft.textContent = '↰';
        hintLeft.setAttribute?.('title', 'Prev Row (h)');
        hintLeft.classList?.add('is-wrap-hint');
      } else {
        hintLeft.textContent = '←';
        hintLeft.setAttribute?.('title', 'Left (h)');
        hintLeft.classList?.remove('is-wrap-hint');
      }
    }

    if (hintRight) {
      if (willWrapNextSection) {
        hintRight.textContent = '↳';
        hintRight.setAttribute?.('title', 'Next Row (l)');
        hintRight.classList?.add('is-wrap-hint');
      } else {
        hintRight.textContent = '→';
        hintRight.setAttribute?.('title', 'Right (l)');
        hintRight.classList?.remove('is-wrap-hint');
      }
    }

    radarEl.setAttribute?.('data-can-move-left', String(canMoveLeft));
    radarEl.setAttribute?.('data-can-move-right', String(canMoveRight));
    radarEl.setAttribute?.('data-can-move-up', String(canMoveUp));
    radarEl.setAttribute?.('data-can-move-down', String(canMoveDown));
    radarEl.setAttribute?.('data-will-wrap-left', String(willWrapPrevSection));
    radarEl.setAttribute?.('data-will-wrap-right', String(willWrapNextSection));

    // 5. Locked-axis Warning / Pulse
    const isLockedAttempt = Boolean(event.feedback?.verticalLockedAttempt || event.verticalLockedAttempt);
    if (isLockedAttempt) {
      triggerLockedPulse();
    } else {
      clearLockedPulse();
    }

    // 6. HUD visibility toggle (via 'b' key / COMMAND_TOGGLE_HUD)
    if (event.feedback?.toggleHud || event.toggleHud) {
      toggleBarVisibility();
    }

    // 7. Optional onRender callback
    if (typeof options.onRender === 'function') {
      options.onRender(event);
    }
  }

  // Subscribe to command dispatcher (immediately invokes handleStateChange with current state)
  let unsubscribe = dispatcher.subscribe(handleStateChange);

  /**
   * Unsubscribes from dispatcher, cancels timers, and cleans up HUD references.
   */
  const destroy = function destroy() {
    clearLockedPulse();
    if (typeof detourCueEl?.removeEventListener === 'function') {
      detourCueEl.removeEventListener('click', handleDetourCueActivate);
      detourCueEl.removeEventListener('keydown', handleDetourCueKeydown);
    }
    if (menuBtnEl && typeof menuBtnEl.removeEventListener === 'function') {
      menuBtnEl.removeEventListener('click', handleMenuButtonClick);
    }
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };

  destroy.toggle = toggleBarVisibility;
  destroy.show = () => toggleBarVisibility(false);
  destroy.hide = () => toggleBarVisibility(true);
  destroy.isVisible = () => !isBarHidden;
  destroy.destroy = destroy;

  return destroy;
}

export default attachHudRenderer;
