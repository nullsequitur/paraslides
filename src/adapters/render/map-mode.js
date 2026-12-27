/**
 * @file map-mode.js
 * @description Overview / Map Mode 2D Grid Overlay Adapter for paraslides.
 *
 * Implements a zoomed-out 2D matrix view of all sections and pages:
 * - Visually flags pages that have attached detour sequences.
 * - Highlights active slide coordinate (y, x).
 * - Uses delegated click handling on `.paraslides-map-grid` for O(1) listener overhead.
 * - Integrates with optional UI Coordinator Port (`openOverlay('map')` / `closeOverlay('map')`).
 * - Manages `aria-hidden`, dialog focus, and previous `activeElement` focus restoration.
 * - Zero hardcoded colors; themed via semantic tokens inside `@layer paraslides-base`.
 *
 * Pure ES module with zero external runtime dependencies.
 */

import { COMMAND_NAVIGATE_TO } from '../../ports/input.js';
import { getSectionCount, getPageCount, getZMax, getSection, getPage } from '../../core/model.js';

/**
 * Base stylesheet for the 2D Overview Map Mode overlay.
 * Uses semantic theme tokens exclusively inside `@layer paraslides-base`.
 *
 * @constant {string}
 */
export const MAP_BASE_STYLES = `
@layer paraslides-base {
  #paraslides-map,
  .paraslides-map-overlay {
    position: fixed;
    inset: 0;
    z-index: var(--z-map, 2000);
    display: flex;
    flex-direction: column;
    background-color: color-mix(in srgb, var(--surface-panel, var(--bg-main)) 94%, transparent);
    color: var(--fg-main);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
    font-family: var(--font-sans, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
    padding: 2.5rem;
    box-sizing: border-box;
    opacity: 0;
    pointer-events: none;
    visibility: hidden;
    transition: opacity 0.25s ease, visibility 0.25s ease;
    overflow-y: auto;
  }

  #paraslides-map.is-open,
  .paraslides-map-overlay.is-open,
  #paraslides-map[data-open="true"],
  .paraslides-map-overlay[data-open="true"] {
    opacity: 1;
    pointer-events: auto;
    visibility: visible;
  }

  .paraslides-map-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 2rem;
    border-bottom: 1px solid var(--border-subtle);
    padding-bottom: 1rem;
  }

  .paraslides-map-title {
    font-size: 1.5rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    margin: 0;
    color: var(--fg-main);
  }

  .paraslides-map-help {
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
    font-size: 0.85rem;
    color: var(--fg-muted);
  }

  .paraslides-map-close-btn {
    background: var(--surface-card);
    border: 1px solid var(--border-subtle);
    color: var(--fg-main);
    font-size: 1.25rem;
    line-height: 1;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: 6px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  .paraslides-map-close-btn:hover,
  .paraslides-map-close-btn:focus-visible {
    background: var(--surface-hover, color-mix(in srgb, var(--surface-card) 80%, var(--fg-main)));
    border-color: var(--accent-main);
    outline: none;
  }

  .paraslides-map-grid {
    display: flex;
    flex-direction: column;
    gap: 2rem;
  }

  .paraslides-map-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .paraslides-map-section-title {
    font-size: 1.1rem;
    font-weight: 600;
    color: var(--accent-main);
    margin: 0;
  }

  .paraslides-map-pages {
    display: flex;
    flex-wrap: wrap;
    gap: 1.25rem;
  }

  .paraslides-map-card {
    position: relative;
    width: 13rem;
    height: 8rem;
    background: var(--surface-card);
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    padding: 1rem;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    cursor: pointer;
    text-align: left;
    color: inherit;
    font-family: inherit;
    transition: transform 0.2s cubic-bezier(0.25, 1, 0.5, 1),
                border-color 0.2s ease,
                box-shadow 0.2s ease,
                background-color 0.2s ease;
    user-select: none;
  }

  .paraslides-map-card:hover,
  .paraslides-map-card:focus-visible {
    transform: translateY(-3px);
    background: var(--surface-hover, color-mix(in srgb, var(--surface-card) 85%, var(--accent-main)));
    border-color: var(--border-muted, var(--accent-main));
    box-shadow: 0 8px 24px color-mix(in srgb, var(--surface-panel) 60%, transparent);
    outline: none;
  }

  .paraslides-map-card.is-active-card,
  .paraslides-map-card.is-selected-card,
  .paraslides-map-card[data-active="true"],
  .paraslides-map-card[data-selected="true"] {
    border-color: var(--accent-main);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent-main) 45%, transparent),
                0 8px 20px color-mix(in srgb, var(--surface-panel) 50%, transparent);
    background: color-mix(in srgb, var(--accent-main) 14%, var(--surface-card));
  }

  .paraslides-map-card-number {
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.75rem;
    color: var(--fg-muted);
    font-weight: 600;
  }

  .paraslides-map-card-title {
    font-size: 0.9rem;
    font-weight: 600;
    line-height: 1.3;
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .paraslides-map-card.has-detour-stack::before {
    content: "";
    position: absolute;
    top: -4px;
    right: -4px;
    width: 100%;
    height: 100%;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--accent-detour) 45%, transparent);
    background: color-mix(in srgb, var(--accent-detour) 8%, transparent);
    z-index: -1;
    pointer-events: none;
  }

  .paraslides-map-detour-badge {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.15rem 0.45rem;
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent-detour) 20%, transparent);
    color: var(--accent-detour);
    font-size: 0.75rem;
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-weight: 600;
  }

  @media (prefers-reduced-motion: reduce) {
    #paraslides-map,
    .paraslides-map-overlay,
    .paraslides-map-close-btn,
    .paraslides-map-card {
      transition: none;
    }

    .paraslides-map-card:hover,
    .paraslides-map-card:focus-visible {
      transform: none;
    }
  }
}
`.trim();

/**
 * Injects the Overview Map stylesheet into a target document head.
 *
 * @param {Document|object|null} [target] - Target document.
 * @returns {Element|null} Created or existing style element.
 */
export function injectMapStyles(target = (typeof document !== 'undefined' ? document : null)) {
  if (!target || typeof target.createElement !== 'function') {
    return null;
  }
  const existing = target.getElementById ? target.getElementById('paraslides-map-styles') : null;
  if (existing) {
    return existing;
  }
  const styleEl = target.createElement('style');
  styleEl.id = 'paraslides-map-styles';
  styleEl.textContent = MAP_BASE_STYLES;
  const head = target.head || (target.querySelector ? target.querySelector('head') : null) || target.body || target;
  if (head && typeof head.appendChild === 'function') {
    head.appendChild(styleEl);
  }
  return styleEl;
}

/**
 * Creates a lightweight fallback DOM element with event bubbling and `closest()`
 * for headless or mock test environments.
 *
 * @private
 * @param {string} tagName - Tag name.
 * @returns {object} Mock DOM element.
 */
function createFallbackElement(tagName) {
  const classSet = new Set();
  const attrs = new Map();
  const children = [];
  const eventListeners = new Map();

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

    addEventListener(eventName, handler) {
      if (!eventListeners.has(eventName)) {
        eventListeners.set(eventName, new Set());
      }
      eventListeners.get(eventName).add(handler);
    },

    removeEventListener(eventName, handler) {
      if (eventListeners.has(eventName)) {
        eventListeners.get(eventName).delete(handler);
      }
    },

    dispatchEvent(event) {
      const ev = typeof event === 'string'
        ? { type: event, target: el }
        : { ...event, target: event?.target || el };
      let stopped = false;
      const origStop = ev.stopPropagation;
      ev.stopPropagation = () => {
        stopped = true;
        if (typeof origStop === 'function') origStop.call(ev);
      };

      let node = el;
      while (node && !stopped) {
        const set = node === el ? eventListeners.get(ev.type) : null;
        if (set) {
          for (const handler of [...set]) {
            handler(ev);
          }
        } else if (node !== el && typeof node._invokeLocalListeners === 'function') {
          node._invokeLocalListeners(ev);
        }
        node = node.parentNode || node.parentElement;
      }
      return true;
    },

    _invokeLocalListeners(ev) {
      const set = eventListeners.get(ev.type);
      if (set) {
        for (const handler of [...set]) {
          handler(ev);
        }
      }
    },

    click() {
      el.dispatchEvent({ type: 'click', target: el });
    },

    focus() {
      el._focused = true;
    },

    closest(selector) {
      const trimmed = selector.trim();
      const cls = trimmed.startsWith('.') ? trimmed.slice(1) : null;
      const id = trimmed.startsWith('#') ? trimmed.slice(1) : null;
      let current = el;
      while (current) {
        if (cls && current.classList?.contains?.(cls)) return current;
        if (id && (current.id === id || current.getAttribute?.('id') === id)) return current;
        current = current.parentElement || current.parentNode;
      }
      return null;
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
      if (trimmed.startsWith('#')) {
        const id = trimmed.slice(1);
        for (const child of children) {
          if (child.id === id || child.getAttribute?.('id') === id) return child;
          const nested = child.querySelector?.(selector);
          if (nested) return nested;
        }
      }
      return null;
    },

    querySelectorAll(selector) {
      const results = [];
      const trimmed = selector.trim();
      const matchCls = trimmed.startsWith('.') ? trimmed.slice(1) : null;

      function traverse(node) {
        for (const child of node.children || []) {
          if (matchCls && child.classList?.contains?.(matchCls)) {
            results.push(child);
          }
          traverse(child);
        }
      }
      traverse(el);
      return results;
    }
  };

  Object.defineProperty(el, 'id', {
    get() {
      return attrs.get('id') || '';
    },
    set(val) {
      if (val) attrs.set('id', String(val));
      else attrs.delete('id');
    },
    enumerable: true
  });

  return el;
}

/**
 * Creates an element using owner document or fallback mock.
 *
 * @private
 * @param {Element|object} container
 * @param {string} tagName
 * @param {Document|object|null} [docOverride]
 * @returns {Element|object}
 */
function createElement(container, tagName, docOverride = null) {
  const doc = docOverride || container.ownerDocument || (typeof document !== 'undefined' ? document : null);
  if (doc && typeof doc.createElement === 'function') {
    return doc.createElement(tagName);
  }
  return createFallbackElement(tagName);
}

/**
 * Attaches the Overview Map Mode Adapter to a Navigation Command Dispatcher.
 *
 * @param {object} dispatcher - Navigation command dispatcher implementing `dispatch` and `subscribe`.
 * @param {Element|string|object} [rootTarget] - Target container element or selector.
 * @param {object} [options={}] - Options.
 * @param {boolean} [options.injectStyles=false] - Whether to automatically inject MAP_BASE_STYLES.
 * @param {object} [options.topology] - Deck topology. If omitted, derived from `dispatcher.getTopology()`.
 * @param {object} [options.uiCoordinator] - Optional UI Coordinator Port for exclusive overlay coordination.
 * @param {Document|object} [options.document] - Document override.
 * @param {EventTarget|object} [options.keyTarget] - Keyboard event target override.
 * @param {(isOpen: boolean) => void} [options.onToggle] - Callback invoked when map open state changes.
 * @returns {{
 *   open: () => void,
 *   close: () => void,
 *   toggle: () => void,
 *   isOpen: () => boolean,
 *   getSelected: () => { y: number, x: number },
 *   destroy: () => void
 * } & (() => void)}
 */
export function attachMapMode(dispatcher, rootTarget = (typeof document !== 'undefined' ? document.body : null), options = {}) {
  if (!dispatcher || typeof dispatcher.dispatch !== 'function' || typeof dispatcher.subscribe !== 'function') {
    throw new TypeError('Dispatcher must provide dispatch() and subscribe() methods.');
  }

  let root = rootTarget;
  if (typeof root === 'string') {
    if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
      root = document.querySelector(root);
    }
  }

  if (!root || typeof root !== 'object') {
    root = (typeof document !== 'undefined' ? document.body : null);
  }

  if (!root || typeof root !== 'object') {
    throw new TypeError('A valid root DOM element or target is required.');
  }

  const doc = options.document || options.documentRef || root.ownerDocument || (typeof document !== 'undefined' ? document : null);
  const uiCoordinator = options.uiCoordinator || null;

  if (options.injectStyles) {
    injectMapStyles(doc);
  }

  // Resolve or create #paraslides-map container
  let mapContainer = root.querySelector ? root.querySelector('#paraslides-map') : null;
  let created = false;
  if (!mapContainer) {
    mapContainer = createElement(root, 'div', doc);
    mapContainer.id = 'paraslides-map';
    mapContainer.classList?.add('paraslides-map-overlay');
    root.appendChild(mapContainer);
    created = true;
  }

  mapContainer.setAttribute?.('role', 'dialog');
  mapContainer.setAttribute?.('aria-modal', 'true');
  mapContainer.setAttribute?.('aria-label', 'Presentation Overview Map');
  mapContainer.setAttribute?.('aria-hidden', 'true');
  mapContainer.setAttribute?.('data-paraslides-ui', 'true');

  let isMapOpen = false;
  let activeY = 0;
  let activeX = 0;
  let selectedY = 0;
  let selectedX = 0;
  let cardElements = [];
  let previousFocusedElement = null;
  let currentGridEl = null;

  let countBuffer = '';
  let pendingG = false;
  let bufferTimer = null;
  const bufferTimeout = typeof options.bufferTimeout === 'number' ? options.bufferTimeout : 2000;

  function clearBuffer() {
    countBuffer = '';
    pendingG = false;
    if (bufferTimer !== null) {
      clearTimeout(bufferTimer);
      bufferTimer = null;
    }
  }

  function resetBufferTimer() {
    if (bufferTimer !== null) {
      clearTimeout(bufferTimer);
    }
    bufferTimer = setTimeout(() => {
      clearBuffer();
    }, bufferTimeout);
  }

  const topology = options.topology || (typeof dispatcher.getTopology === 'function' ? dispatcher.getTopology() : null);

  function findCardFromTarget(target) {
    if (!target || typeof target !== 'object') return null;
    if (typeof target.closest === 'function') {
      return target.closest('.paraslides-map-card');
    }
    let current = target;
    while (current) {
      if (current.classList?.contains?.('paraslides-map-card')) return current;
      current = current.parentElement || current.parentNode;
    }
    return null;
  }

  function navigateToCard(y, x) {
    selectedY = y;
    selectedX = x;
    dispatcher.dispatch({
      type: COMMAND_NAVIGATE_TO,
      y,
      x,
      z: 0
    });
    close();
  }

  /**
   * Delegated click handler bound once on `.paraslides-map-grid`.
   */
  function handleGridClick(event) {
    const card = findCardFromTarget(event?.target);
    if (!card) return;
    const yAttr = card.getAttribute?.('data-y');
    const xAttr = card.getAttribute?.('data-x');
    if (yAttr === null || xAttr === null) return;
    const y = parseInt(yAttr, 10);
    const x = parseInt(xAttr, 10);
    if (Number.isInteger(y) && Number.isInteger(x)) {
      navigateToCard(y, x);
    }
  }

  /**
   * Keeps visual selection synchronized when a user tabs through cards.
   */
  function handleGridFocusIn(event) {
    const card = findCardFromTarget(event?.target);
    if (!card) return;
    const y = parseInt(card.getAttribute?.('data-y'), 10);
    const x = parseInt(card.getAttribute?.('data-x'), 10);
    if (Number.isInteger(y) && Number.isInteger(x)) {
      selectedY = y;
      selectedX = x;
      updateSelectionHighlight({ moveFocus: false });
    }
  }

  /**
   * Updates card active and selected highlighting when selection cursor moves.
   *
   * @param {{ moveFocus?: boolean }} [opts={}]
   */
  function updateSelectionHighlight({ moveFocus = true } = {}) {
    let selectedEl = null;
    for (const item of cardElements) {
      if (item.y === selectedY && item.x === selectedX) {
        item.element.classList?.add('is-active-card');
        item.element.classList?.add('is-selected-card');
        item.element.setAttribute?.('data-active', 'true');
        item.element.setAttribute?.('data-selected', 'true');
        selectedEl = item.element;
        if (typeof item.element.scrollIntoView === 'function') {
          item.element.scrollIntoView({ block: 'nearest' });
        }
      } else {
        item.element.classList?.remove('is-active-card');
        item.element.classList?.remove('is-selected-card');
        item.element.removeAttribute?.('data-active');
        item.element.removeAttribute?.('data-selected');
      }
    }
    if (moveFocus && selectedEl && typeof selectedEl.focus === 'function') {
      selectedEl.focus();
    }
  }

  /**
   * Renders the 2D grid matrix of sections, pages, and detour indicators.
   */
  function renderGrid() {
    if (currentGridEl && typeof currentGridEl.removeEventListener === 'function') {
      currentGridEl.removeEventListener('click', handleGridClick);
      currentGridEl.removeEventListener('focusin', handleGridFocusIn);
      currentGridEl = null;
    }

    cardElements = [];
    while (mapContainer.children && mapContainer.children.length > 0) {
      mapContainer.removeChild(mapContainer.children[0]);
    }

    // Header
    const header = createElement(mapContainer, 'div', doc);
    header.classList?.add('paraslides-map-header');

    const title = createElement(mapContainer, 'h2', doc);
    title.classList?.add('paraslides-map-title');
    title.textContent = 'Overview Map';
    header.appendChild(title);

    const help = createElement(mapContainer, 'span', doc);
    help.classList?.add('paraslides-map-help');
    help.textContent = '[h/j/k/l] Move · [Enter/Space] Select · [m/Esc] Cancel';
    header.appendChild(help);

    const closeBtn = createElement(mapContainer, 'button', doc);
    closeBtn.classList?.add('paraslides-map-close-btn');
    closeBtn.setAttribute?.('type', 'button');
    closeBtn.setAttribute?.('aria-label', 'Close Overview Map');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener?.('click', () => {
      close();
    });
    header.appendChild(closeBtn);

    mapContainer.appendChild(header);

    // Grid Container (single delegated event listener for all cards)
    const grid = createElement(mapContainer, 'div', doc);
    grid.classList?.add('paraslides-map-grid');
    grid.addEventListener?.('click', handleGridClick);
    grid.addEventListener?.('focusin', handleGridFocusIn);
    currentGridEl = grid;

    const sectionCount = topology ? getSectionCount(topology) : 0;

    for (let y = 0; y < sectionCount; y++) {
      const sectionObj = getSection(topology, y);
      const sectionEl = createElement(grid, 'div', doc);
      sectionEl.classList?.add('paraslides-map-section');
      sectionEl.setAttribute?.('data-y', String(y));

      const sectionTitle = createElement(sectionEl, 'h3', doc);
      sectionTitle.classList?.add('paraslides-map-section-title');
      sectionTitle.textContent = sectionObj?.title || `Section ${y + 1}`;
      sectionEl.appendChild(sectionTitle);

      const pagesRow = createElement(sectionEl, 'div', doc);
      pagesRow.classList?.add('paraslides-map-pages');

      const pageCount = getPageCount(topology, y);
      for (let x = 0; x < pageCount; x++) {
        const pageObj = getPage(topology, y, x);
        const detourCount = getZMax(topology, y, x);

        const card = createElement(pagesRow, 'div', doc);
        card.classList?.add('paraslides-map-card');
        card.setAttribute?.('data-y', String(y));
        card.setAttribute?.('data-x', String(x));
        card.setAttribute?.('role', 'button');
        card.setAttribute?.('tabindex', '0');

        const cardNumber = createElement(card, 'span', doc);
        cardNumber.classList?.add('paraslides-map-card-number');
        cardNumber.textContent = `${y + 1}.${x + 1}`;
        card.appendChild(cardNumber);

        const cardTitle = createElement(card, 'div', doc);
        cardTitle.classList?.add('paraslides-map-card-title');
        cardTitle.textContent = pageObj?.title || `Page ${x + 1}`;
        card.appendChild(cardTitle);

        if (detourCount > 0) {
          card.classList?.add('has-detour-stack');
          const badge = createElement(card, 'span', doc);
          badge.classList?.add('paraslides-map-detour-badge');
          badge.textContent = `Detour (+${detourCount})`;
          card.appendChild(badge);
        }

        if (y === selectedY && x === selectedX) {
          card.classList?.add('is-active-card');
          card.classList?.add('is-selected-card');
          card.setAttribute?.('data-active', 'true');
          card.setAttribute?.('data-selected', 'true');
        }

        pagesRow.appendChild(card);
        cardElements.push({ element: card, y, x });
      }

      sectionEl.appendChild(pagesRow);
      grid.appendChild(sectionEl);
    }

    mapContainer.appendChild(grid);
  }

  /**
   * Opens the Overview Map overlay.
   */
  function open({ fromCoordinator = false } = {}) {
    if (isMapOpen) return;
    isMapOpen = true;
    selectedY = activeY;
    selectedX = activeX;
    previousFocusedElement = (doc && doc.activeElement) ? doc.activeElement : null;

    clearBuffer();
    renderGrid();

    mapContainer.classList?.add('is-open');
    mapContainer.setAttribute?.('data-open', 'true');
    mapContainer.setAttribute?.('aria-hidden', 'false');

    if (!fromCoordinator && uiCoordinator && typeof uiCoordinator.openOverlay === 'function') {
      uiCoordinator.openOverlay('map', { exclusive: true, suspendDeckInput: true });
    }

    // Move focus to the selected card (or close button fallback)
    const selectedItem = cardElements.find((item) => item.y === selectedY && item.x === selectedX);
    if (selectedItem && typeof selectedItem.element.focus === 'function') {
      selectedItem.element.focus();
    } else {
      const closeBtn = mapContainer.querySelector?.('.paraslides-map-close-btn');
      closeBtn?.focus?.();
    }

    if (typeof options.onToggle === 'function') {
      options.onToggle(true);
    }
  }

  /**
   * Closes the Overview Map overlay and restores prior focus.
   */
  function close({ fromCoordinator = false } = {}) {
    if (!isMapOpen) return;
    isMapOpen = false;
    clearBuffer();

    // Restore or blur focus BEFORE hiding the dialog with aria-hidden="true"
    const activeEl = doc && doc.activeElement;
    if (
      previousFocusedElement &&
      previousFocusedElement !== doc?.body &&
      typeof previousFocusedElement.focus === 'function'
    ) {
      try {
        previousFocusedElement.focus();
      } catch {
        // Ignore detached focus target
      }
    } else if (activeEl && typeof activeEl.blur === 'function') {
      try {
        activeEl.blur();
      } catch {
        // Ignore blur failure
      }
    }
    previousFocusedElement = null;

    mapContainer.classList?.remove('is-open');
    mapContainer.setAttribute?.('data-open', 'false');
    mapContainer.setAttribute?.('aria-hidden', 'true');

    if (!fromCoordinator && uiCoordinator && typeof uiCoordinator.closeOverlay === 'function') {
      uiCoordinator.closeOverlay('map');
    }

    if (typeof options.onToggle === 'function') {
      options.onToggle(false);
    }
  }

  /**
   * Toggles the Overview Map overlay.
   */
  function toggle() {
    if (isMapOpen) close();
    else open();
  }

  /**
   * Checks whether the map overlay is currently open.
   * @returns {boolean}
   */
  function isOpen() {
    return isMapOpen;
  }

  // Subscribe to UI coordinator so opening another exclusive overlay (e.g., Menu) closes Map
  let unsubscribeUI = null;
  if (uiCoordinator && typeof uiCoordinator.subscribe === 'function') {
    unsubscribeUI = uiCoordinator.subscribe((snapshot) => {
      if (!snapshot || !Array.isArray(snapshot.openOverlays)) return;
      if (isMapOpen && !snapshot.openOverlays.includes('map')) {
        close({ fromCoordinator: true });
      }
    });
  }

  // Subscribe to dispatcher events
  const unsubscribe = dispatcher.subscribe((event) => {
    activeY = typeof event.y === 'number' ? event.y : 0;
    activeX = typeof event.x === 'number' ? event.x : 0;

    // React to COMMAND_TOGGLE_MAP feedback
    if (event.feedback?.toggleMap || event.toggleMap) {
      toggle();
    }
  });

  const handleKeydown = (event) => {
    if (!isMapOpen || !event) return;

    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    // Focus trap for Tab / Shift+Tab inside the modal overview map
    if (event.key === 'Tab') {
      const focusables = typeof mapContainer.querySelectorAll === 'function'
        ? Array.from(mapContainer.querySelectorAll('button, [tabindex="0"]')).filter((el) => !el.disabled)
        : [];
      if (focusables.length > 0) {
        const currentEl = doc && doc.activeElement;
        const idx = focusables.indexOf(currentEl);
        event.preventDefault?.();
        const nextIdx = event.shiftKey
          ? (idx <= 0 ? focusables.length - 1 : idx - 1)
          : (idx === -1 || idx >= focusables.length - 1 ? 0 : idx + 1);
        focusables[nextIdx]?.focus?.();
      }
      return;
    }

    if (event.shiftKey && event.key !== '$' && event.key !== 'G') {
      return;
    }

    // Cancel commands: 'm' (non-repeat) or 'Escape'
    if (event.key === 'Escape' || event.key === 'm') {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      if (event.key === 'm' && event.repeat) {
        return;
      }
      if (countBuffer.length > 0 || pendingG) {
        clearBuffer();
        return;
      }
      close();
      return;
    }

    // Confirm commands: 'Enter' or ' ' (Space)
    if (event.key === 'Enter' || event.key === ' ') {
      // Allow Enter/Space on the close button to simply close
      if (event.target?.classList?.contains?.('paraslides-map-close-btn')) {
        event.preventDefault?.();
        event.stopImmediatePropagation?.();
        close();
        return;
      }

      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      clearBuffer();

      // If focus is on a specific card, activate that focused card; else activate selectedY/selectedX
      const focusedCard = findCardFromTarget(event.target)
        || findCardFromTarget(doc && doc.activeElement);
      if (focusedCard) {
        const fy = parseInt(focusedCard.getAttribute?.('data-y'), 10);
        const fx = parseInt(focusedCard.getAttribute?.('data-x'), 10);
        if (Number.isInteger(fy) && Number.isInteger(fx)) {
          navigateToCard(fy, fx);
          return;
        }
      }

      navigateToCard(selectedY, selectedX);
      return;
    }

    const sectionCount = topology ? getSectionCount(topology) : 1;

    // Numeric count prefix: '1'-'9', or '0' if count buffer is active
    if (event.key >= '1' && event.key <= '9') {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      pendingG = false;
      countBuffer += event.key;
      resetBufferTimer();
      return;
    }

    if (event.key === '0') {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      if (countBuffer.length > 0) {
        countBuffer += '0';
        resetBufferTimer();
      } else {
        selectedX = 0;
        updateSelectionHighlight();
      }
      return;
    }

    // '$' jump to end of line/row
    if (event.key === '$') {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      clearBuffer();
      const pageCount = topology ? getPageCount(topology, selectedY) : 1;
      selectedX = Math.max(0, pageCount - 1);
      updateSelectionHighlight();
      return;
    }

    // 'gg' or [count]gg jump to row
    if (event.key === 'g') {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      if (pendingG) {
        const count = countBuffer ? parseInt(countBuffer, 10) : 0;
        clearBuffer();
        if (count > 0) {
          selectedY = Math.min(sectionCount - 1, Math.max(0, count - 1));
        } else {
          selectedY = 0;
        }
        const pageCount = topology ? getPageCount(topology, selectedY) : 1;
        selectedX = Math.min(selectedX, Math.max(0, pageCount - 1));
        updateSelectionHighlight();
        return;
      }
      pendingG = true;
      resetBufferTimer();
      return;
    }

    if (pendingG && event.key !== 'g') {
      clearBuffer();
    }

    // 'G' or [count]G jump to row
    if (event.key === 'G') {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      const count = countBuffer ? parseInt(countBuffer, 10) : 0;
      clearBuffer();
      if (count > 0) {
        selectedY = Math.min(sectionCount - 1, Math.max(0, count - 1));
      } else {
        selectedY = Math.max(0, sectionCount - 1);
      }
      const pageCount = topology ? getPageCount(topology, selectedY) : 1;
      selectedX = Math.min(selectedX, Math.max(0, pageCount - 1));
      updateSelectionHighlight();
      return;
    }

    // Directional keys: h, l, j, k, and arrows
    const isLeft = event.key === 'h' || event.key === 'ArrowLeft';
    const isRight = event.key === 'l' || event.key === 'ArrowRight';
    const isUp = event.key === 'k' || event.key === 'ArrowUp';
    const isDown = event.key === 'j' || event.key === 'ArrowDown';

    if (isLeft || isRight || isUp || isDown) {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();

      const count = countBuffer ? parseInt(countBuffer, 10) : 1;
      clearBuffer();

      const pageCount = topology ? getPageCount(topology, selectedY) : 1;

      if (isLeft) {
        selectedX = Math.max(0, selectedX - count);
      } else if (isRight) {
        selectedX = Math.min(Math.max(0, pageCount - 1), selectedX + count);
      } else if (isUp) {
        selectedY = Math.max(0, selectedY - count);
        const newPageCount = topology ? getPageCount(topology, selectedY) : 1;
        selectedX = Math.min(selectedX, Math.max(0, newPageCount - 1));
      } else if (isDown) {
        selectedY = Math.min(Math.max(0, sectionCount - 1), selectedY + count);
        const newPageCount = topology ? getPageCount(topology, selectedY) : 1;
        selectedX = Math.min(selectedX, Math.max(0, newPageCount - 1));
      }

      updateSelectionHighlight();
      return;
    }

    clearBuffer();
  };

  const keyTarget = options.keyTarget
    || (doc && doc.defaultView)
    || (typeof window !== 'undefined' ? window : null);

  if (keyTarget && typeof keyTarget.addEventListener === 'function') {
    keyTarget.addEventListener('keydown', handleKeydown, true);
  }

  /**
   * Cleans up event listeners and DOM elements (only removing mapContainer if created by this adapter).
   */
  const destroy = function destroy() {
    close();
    if (currentGridEl && typeof currentGridEl.removeEventListener === 'function') {
      currentGridEl.removeEventListener('click', handleGridClick);
      currentGridEl.removeEventListener('focusin', handleGridFocusIn);
      currentGridEl = null;
    }
    if (keyTarget && typeof keyTarget.removeEventListener === 'function') {
      keyTarget.removeEventListener('keydown', handleKeydown, true);
    }
    if (unsubscribeUI) {
      unsubscribeUI();
      unsubscribeUI = null;
    }
    unsubscribe();
    if (created && mapContainer && mapContainer.parentNode && typeof mapContainer.parentNode.removeChild === 'function') {
      mapContainer.parentNode.removeChild(mapContainer);
    }
  };

  destroy.open = () => open();
  destroy.close = () => close();
  destroy.toggle = toggle;
  destroy.isOpen = isOpen;
  destroy.getSelected = () => ({ y: selectedY, x: selectedX });
  destroy.destroy = destroy;

  return destroy;
}

export default attachMapMode;
