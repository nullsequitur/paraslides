/**
 * @file menu.js
 * @description Unified Modular Command & Settings Menu Adapter for paraslides.
 *
 * Provides an accessible, theme-aware modal command/settings menu (`#paraslides-menu`)
 * with a pluggable panel registry and three built-in panels:
 * - **Themes Panel (`themes`)**: Visual Albedo/Custom/Remote theme selector with Auto (System)
 *   mode, 4-dot palette swatches, light/dark & source badges, Reset to Default, and optional
 *   inline remote GitHub/HTTPS theme loader.
 * - **Actions & Navigation Panel (`actions`)**: Quick command triggers (Map, Fullscreen, HUD,
 *   Orb, Laser, Telestrator, Clear) and Print Mode / Print Theme controls.
 * - **Help Panel (`help`, `?`)**: Categorized keyboard shortcut cheat sheet and live deck options.
 *
 * Coordinates exclusively with other overlays (e.g. Overview Map) via the UI Coordinator Port,
 * uses zero hardcoded colors, and wraps all injected styles inside `@layer paraslides-base`.
 *
 * Pure ES module with zero external runtime dependencies.
 */

import { THEME_AUTO } from '../../core/theme.js';
import {
  COMMAND_TOGGLE_MAP,
  COMMAND_TOGGLE_FULLSCREEN,
  COMMAND_TOGGLE_HUD,
  COMMAND_TOGGLE_ORB,
  COMMAND_TOGGLE_LASER,
  COMMAND_TOGGLE_TELESTRATOR,
  COMMAND_CLEAR_TELESTRATOR
} from '../../ports/input.js';

/**
 * Base stylesheet for the Unified Modular Command/Settings Menu.
 * Zero hardcoded colors — uses semantic theme tokens exclusively inside `@layer paraslides-base`.
 *
 * @constant {string}
 */
export const MENU_BASE_STYLES = `
@layer paraslides-base {
  #paraslides-menu,
  .paraslides-menu-overlay {
    position: fixed;
    inset: 0;
    z-index: var(--z-menu, 2500);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1.5rem;
    box-sizing: border-box;
    background-color: color-mix(in srgb, var(--surface-chrome, var(--bg-main)) 78%, transparent);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    color: var(--fg-main);
    font-family: var(--font-sans, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
    opacity: 0;
    pointer-events: none;
    visibility: hidden;
    transition: opacity 0.2s ease, visibility 0.2s ease;
  }

  #paraslides-menu.is-open,
  .paraslides-menu-overlay.is-open,
  #paraslides-menu[data-open="true"],
  .paraslides-menu-overlay[data-open="true"] {
    opacity: 1;
    pointer-events: auto;
    visibility: visible;
  }

  .paraslides-menu-dialog {
    width: min(760px, 100%);
    max-height: min(85vh, 720px);
    display: flex;
    flex-direction: column;
    background-color: var(--surface-panel);
    color: var(--fg-main);
    border: 1px solid var(--border-subtle);
    border-radius: 14px;
    box-shadow: 0 20px 60px color-mix(in srgb, var(--surface-chrome, var(--bg-main)) 65%, transparent);
    overflow: hidden;
    transform: translateY(8px) scale(0.98);
    transition: transform 0.2s cubic-bezier(0.25, 1, 0.5, 1);
  }

  #paraslides-menu.is-open .paraslides-menu-dialog,
  .paraslides-menu-overlay.is-open .paraslides-menu-dialog {
    transform: translateY(0) scale(1);
  }

  .paraslides-menu-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 1rem 1.25rem;
    border-bottom: 1px solid var(--border-subtle);
    background-color: var(--surface-card);
  }

  .paraslides-menu-title {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--fg-main);
  }

  .paraslides-menu-tabs {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .paraslides-menu-tab {
    appearance: none;
    border: none;
    background: transparent;
    color: var(--fg-muted);
    font-family: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    padding: 0.4rem 0.85rem;
    border-radius: 6px;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .paraslides-menu-tab:hover,
  .paraslides-menu-tab:focus-visible {
    color: var(--fg-main);
    background-color: var(--surface-hover);
    outline: none;
  }

  .paraslides-menu-tab.is-active,
  .paraslides-menu-tab[aria-selected="true"],
  .paraslides-menu-tab.is-active:hover,
  .paraslides-menu-tab.is-active:focus-visible {
    background-color: var(--accent-main);
    color: var(--accent-fg, var(--bg-main));
    outline: none;
  }

  .paraslides-menu-close-btn {
    appearance: none;
    width: 2rem;
    height: 2rem;
    border-radius: 6px;
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-panel);
    color: var(--fg-main);
    font-size: 1rem;
    line-height: 1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  .paraslides-menu-close-btn:hover,
  .paraslides-menu-close-btn:focus-visible {
    background-color: var(--surface-hover);
    border-color: var(--accent-main);
    outline: none;
  }

  .paraslides-menu-body {
    flex: 1;
    overflow-y: auto;
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .paraslides-menu-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.65rem 1.25rem;
    border-top: 1px solid var(--border-subtle);
    background-color: var(--surface-card);
    color: var(--fg-muted);
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.75rem;
  }

  /* Themes Panel */
  .paraslides-theme-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .paraslides-theme-auto-btn,
  .paraslides-theme-reset-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0.85rem;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-card);
    color: var(--fg-main);
    font-family: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  .paraslides-theme-auto-btn:hover,
  .paraslides-theme-auto-btn:focus-visible,
  .paraslides-theme-reset-btn:hover,
  .paraslides-theme-reset-btn:focus-visible {
    background-color: var(--surface-hover);
    border-color: var(--accent-main);
    outline: none;
  }

  .paraslides-theme-auto-btn.is-active,
  .paraslides-theme-auto-btn[aria-pressed="true"] {
    border-color: var(--accent-main);
    background-color: color-mix(in srgb, var(--accent-main) 16%, var(--surface-card));
    color: var(--fg-main);
  }

  .paraslides-theme-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    gap: 0.85rem;
  }

  .paraslides-theme-card {
    appearance: none;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 0.9rem;
    border-radius: 10px;
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-card);
    color: var(--fg-main);
    text-align: left;
    font-family: inherit;
    cursor: pointer;
    transition: transform 0.15s ease, border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
  }

  .paraslides-theme-card:hover,
  .paraslides-theme-card:focus-visible {
    transform: translateY(-2px);
    background-color: var(--surface-hover);
    border-color: var(--border-muted, var(--accent-main));
    outline: none;
  }

  .paraslides-theme-card.is-active,
  .paraslides-theme-card[aria-pressed="true"] {
    border-color: var(--accent-main);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent-main) 40%, transparent);
    background-color: color-mix(in srgb, var(--accent-main) 12%, var(--surface-card));
  }

  .paraslides-theme-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .paraslides-theme-swatches {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }

  .paraslides-theme-swatch {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 1px solid var(--border-subtle);
    display: inline-block;
    box-sizing: border-box;
  }

  .paraslides-theme-check {
    font-size: 0.9rem;
    font-weight: 700;
    color: var(--accent-main);
    min-width: 1rem;
    text-align: right;
  }

  .paraslides-theme-label {
    font-size: 0.92rem;
    font-weight: 600;
    color: var(--fg-main);
  }

  .paraslides-theme-badges {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .paraslides-theme-mode-badge,
  .paraslides-theme-source-badge {
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.7rem;
    font-weight: 600;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-panel);
    color: var(--fg-muted);
    text-transform: lowercase;
  }

  .paraslides-theme-remote {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border-subtle);
  }

  .paraslides-theme-remote-row {
    display: flex;
    gap: 0.5rem;
  }

  .paraslides-theme-remote-input {
    flex: 1;
    padding: 0.5rem 0.75rem;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-card);
    color: var(--fg-main);
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.82rem;
  }

  .paraslides-theme-remote-input:focus {
    border-color: var(--accent-main);
    outline: none;
  }

  .paraslides-theme-remote-btn {
    appearance: none;
    padding: 0.5rem 0.9rem;
    border-radius: 8px;
    border: 1px solid var(--accent-main);
    background-color: var(--accent-main);
    color: var(--accent-fg, var(--bg-main));
    font-family: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
  }

  .paraslides-theme-remote-status {
    font-size: 0.78rem;
    color: var(--fg-muted);
    min-height: 1.1em;
  }

  .paraslides-theme-remote-status[data-state="error"] {
    color: var(--color-danger, var(--accent-detour));
  }

  .paraslides-theme-remote-status[data-state="success"] {
    color: var(--color-success, var(--accent-main));
  }

  /* Actions Panel */
  .paraslides-actions-section-title {
    margin: 0 0 0.65rem 0;
    font-size: 0.8rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--fg-muted);
  }

  .paraslides-actions-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
    gap: 0.65rem;
  }

  .paraslides-action-btn {
    appearance: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.65rem 0.85rem;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-card);
    color: var(--fg-main);
    font-family: inherit;
    font-size: 0.86rem;
    font-weight: 500;
    cursor: pointer;
    text-align: left;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  .paraslides-action-btn:hover,
  .paraslides-action-btn:focus-visible {
    background-color: var(--surface-hover);
    border-color: var(--accent-main);
    outline: none;
  }

  .paraslides-action-key {
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.75rem;
    font-weight: 700;
    padding: 0.1rem 0.4rem;
    border-radius: 4px;
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-panel);
    color: var(--accent-main);
  }

  .paraslides-print-section {
    padding-top: 0.75rem;
    border-top: 1px solid var(--border-subtle);
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .paraslides-print-controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .paraslides-print-modes {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .paraslides-print-trigger-btn {
    appearance: none;
    padding: 0.48rem 0.95rem;
    border-radius: 8px;
    border: 1px solid var(--accent-main);
    background-color: var(--accent-main);
    color: var(--accent-fg, var(--bg-main));
    font-family: inherit;
    font-size: 0.84rem;
    font-weight: 700;
    cursor: pointer;
  }

  .paraslides-menu-empty {
    margin: 0;
    padding: 1.25rem 0;
    text-align: center;
    color: var(--fg-muted);
  }

  .paraslides-print-mode-btn {
    appearance: none;
    padding: 0.45rem 0.8rem;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-card);
    color: var(--fg-main);
    font-family: inherit;
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  .paraslides-print-mode-btn.is-active,
  .paraslides-print-mode-btn[aria-pressed="true"] {
    border-color: var(--accent-main);
    background-color: color-mix(in srgb, var(--accent-main) 18%, var(--surface-card));
  }

  /* Help / Cheat Sheet Panel */
  .paraslides-help-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 0.9rem;
  }

  .paraslides-help-group {
    padding: 0.85rem 1rem;
    border-radius: 10px;
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-card);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .paraslides-help-group-title {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--accent-main);
  }

  .paraslides-help-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .paraslides-help-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
    font-size: 0.83rem;
  }

  .paraslides-help-key {
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.76rem;
    font-weight: 700;
    color: var(--fg-main);
    background-color: var(--surface-panel);
    border: 1px solid var(--border-subtle);
    border-radius: 4px;
    padding: 0.08rem 0.4rem;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .paraslides-help-desc {
    color: var(--fg-secondary, var(--fg-muted));
    text-align: right;
  }

  .paraslides-help-options {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.6rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--border-subtle);
  }

  .paraslides-help-status-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .paraslides-help-option-pill {
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 0.74rem;
    padding: 0.22rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-card);
    color: var(--fg-muted);
  }

  .paraslides-help-quick-links {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
  }

  .paraslides-help-jump-btn {
    appearance: none;
    padding: 0.35rem 0.7rem;
    border-radius: 6px;
    border: 1px solid var(--border-subtle);
    background-color: var(--surface-card);
    color: var(--fg-main);
    font-family: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }

  .paraslides-help-jump-btn:hover,
  .paraslides-help-jump-btn:focus-visible {
    background-color: var(--surface-hover);
    border-color: var(--accent-main);
    outline: none;
  }

  @media (prefers-reduced-motion: reduce) {
    #paraslides-menu,
    .paraslides-menu-overlay,
    .paraslides-menu-dialog,
    .paraslides-menu-tab,
    .paraslides-menu-close-btn,
    .paraslides-theme-card,
    .paraslides-action-btn,
    .paraslides-print-mode-btn {
      transition: none;
    }

    .paraslides-theme-card:hover,
    .paraslides-theme-card:focus-visible {
      transform: none;
    }
  }
}
`.trim();

/**
 * Injects the Menu stylesheet into the document head if not already present.
 *
 * @param {Document|object|null} [target] - Target document.
 * @returns {Element|null} Created or existing style element.
 */
export function injectMenuStyles(target = (typeof document !== 'undefined' ? document : null)) {
  if (!target || typeof target.createElement !== 'function') {
    return null;
  }
  const existing = target.getElementById ? target.getElementById('paraslides-menu-styles') : null;
  if (existing) {
    return existing;
  }
  const styleEl = target.createElement('style');
  styleEl.id = 'paraslides-menu-styles';
  styleEl.textContent = MENU_BASE_STYLES;
  const head = target.head || (target.querySelector ? target.querySelector('head') : null) || target.body || target;
  if (head && typeof head.appendChild === 'function') {
    head.appendChild(styleEl);
  }
  return styleEl;
}

/**
 * Creates a lightweight fallback DOM element for headless/unit test environments.
 *
 * @private
 * @param {string} tagName
 * @returns {object}
 */
function createFallbackElement(tagName) {
  const classSet = new Set();
  const attrs = new Map();
  const children = [];
  const listeners = new Map();

  function syncClasses() {
    if (classSet.size === 0) attrs.delete('class');
    else attrs.set('class', Array.from(classSet).join(' '));
  }

  const el = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    textContent: '',
    value: '',
    children,
    parentNode: null,
    parentElement: null,
    dataset: {},
    style: {
      _map: new Map(),
      setProperty(prop, val) {
        this._map.set(prop, String(val));
      },
      getPropertyValue(prop) {
        return this._map.get(prop) || '';
      }
    },

    classList: {
      add(...tokens) {
        tokens.forEach((t) => {
          if (t) classSet.add(String(t));
        });
        syncClasses();
      },
      remove(...tokens) {
        tokens.forEach((t) => classSet.delete(String(t)));
        syncClasses();
      },
      contains(token) {
        return classSet.has(String(token));
      },
      toggle(token, force) {
        const str = String(token);
        const add = force !== undefined ? Boolean(force) : !classSet.has(str);
        if (add) classSet.add(str);
        else classSet.delete(str);
        syncClasses();
        return add;
      }
    },

    setAttribute(name, value) {
      const val = String(value);
      attrs.set(name, val);
      if (name === 'class') {
        classSet.clear();
        val.split(/\s+/).filter(Boolean).forEach((t) => classSet.add(t));
      }
      if (name.startsWith('data-')) {
        const camel = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        el.dataset[camel] = val;
      }
    },

    getAttribute(name) {
      return attrs.has(name) ? attrs.get(name) : null;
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

    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },

    removeEventListener(type, handler) {
      listeners.get(type)?.delete(handler);
    },

    dispatchEvent(event) {
      const ev = typeof event === 'string'
        ? { type: event, target: el }
        : { ...event, target: event?.target || el };
      const set = listeners.get(ev.type);
      if (set) {
        for (const handler of [...set]) {
          handler(ev);
        }
      }
      return true;
    },

    click() {
      el.dispatchEvent({ type: 'click', target: el });
    },

    focus() {
      el._focused = true;
    },

    querySelector(selector) {
      const all = el.querySelectorAll(selector);
      return all.length > 0 ? all[0] : null;
    },

    querySelectorAll(selector) {
      const results = [];
      const trimmed = selector.trim();
      const match = (node) => {
        if (trimmed.startsWith('.')) {
          return Boolean(node.classList?.contains?.(trimmed.slice(1)));
        }
        if (trimmed.startsWith('#')) {
          return node.id === trimmed.slice(1) || node.getAttribute?.('id') === trimmed.slice(1);
        }
        if (trimmed.startsWith('[')) {
          const m = trimmed.match(/^\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]$/);
          if (!m) return false;
          if (!node.hasAttribute?.(m[1])) return false;
          return m[2] === undefined || node.getAttribute?.(m[1]) === m[2];
        }
        return node.tagName === trimmed.toUpperCase();
      };

      const walk = (node) => {
        for (const child of node.children || []) {
          if (match(child)) results.push(child);
          walk(child);
        }
      };
      walk(el);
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
 * Helper to create a DOM element using the provided document or a headless fallback.
 *
 * @private
 */
function makeElement(doc, tagName, className = '') {
  const el = (doc && typeof doc.createElement === 'function')
    ? doc.createElement(tagName)
    : createFallbackElement(tagName);
  if (className) {
    for (const token of className.split(/\s+/).filter(Boolean)) {
      el.classList?.add?.(token);
    }
  }
  return el;
}

/**
 * Clears all child nodes of an element.
 *
 * @private
 */
function clearChildren(el) {
  if (!el) return;
  while (el.children && el.children.length > 0) {
    el.removeChild(el.children[0]);
  }
}

/**
 * Formats a theme's source badge (`albedo` / `github` / `custom`).
 *
 * @private
 * @param {object} theme
 * @returns {string}
 */
function formatSourceBadge(theme) {
  const source = String(theme?.source || '').toLowerCase();
  const family = String(theme?.family || '').toLowerCase();
  if (source.startsWith('github')) return 'github';
  if (family === 'albedo' || source === 'builtin') return 'albedo';
  return 'custom';
}

/**
 * Applies background-color to a swatch element safely on both real and mock DOMs.
 *
 * @private
 */
function setSwatchColor(el, color) {
  if (!el || !color) return;
  if (el.style && typeof el.style.setProperty === 'function') {
    el.style.setProperty('background-color', color);
  } else {
    el.setAttribute?.('style', `background-color: ${color};`);
  }
}

/**
 * Creates the built-in Themes Panel descriptor for the modular Menu.
 *
 * @param {object} [options={}]
 * @param {object} [options.themeManager] - Theme Manager Port instance.
 * @param {boolean} [options.allowRemoteThemes=false] - Enables remote GitHub/HTTPS theme loader UI.
 * @returns {{ id: string, label: string, order: number, render: (panelContainer: Element, ctx: object) => void }}
 */
export function createThemesPanel(options = {}) {
  return {
    id: 'themes',
    label: 'Themes',
    order: 10,
    render(panelContainer, ctx) {
      const doc = ctx.document;
      const themeManager = options.themeManager || ctx.themeManager;
      const allowRemote = Boolean(
        options.allowRemoteThemes
        || ctx.allowRemoteThemes
        || ctx.config?.theme?.allowRemote
      );

      clearChildren(panelContainer);

      if (!themeManager) {
        const empty = makeElement(doc, 'p', 'paraslides-menu-empty');
        empty.textContent = 'No theme manager configured.';
        panelContainer.appendChild(empty);
        return;
      }

      const snapshot = typeof themeManager.getSnapshot === 'function'
        ? themeManager.getSnapshot()
        : {
            requestedId: themeManager.getRequestedThemeId?.() || '',
            activeId: themeManager.getActiveThemeId?.() || '',
            isAuto: themeManager.getRequestedThemeId?.() === THEME_AUTO,
            themes: themeManager.listThemes?.() || []
          };

      const themes = typeof themeManager.listThemes === 'function'
        ? themeManager.listThemes()
        : (snapshot.themes || []);
      const isAuto = Boolean(snapshot.isAuto || snapshot.requestedId === THEME_AUTO);
      const activeId = snapshot.activeId;

      // Top toolbar: Auto (System) + Reset to Default
      const toolbar = makeElement(doc, 'div', 'paraslides-theme-toolbar');

      const autoBtn = makeElement(doc, 'button', 'paraslides-theme-auto-btn');
      autoBtn.setAttribute?.('type', 'button');
      autoBtn.setAttribute?.('data-theme-id', THEME_AUTO);
      autoBtn.setAttribute?.('aria-pressed', String(isAuto));
      if (isAuto) autoBtn.classList?.add('is-active');
      autoBtn.textContent = isAuto ? '✓ Auto (System)' : 'Auto (System)';

      const selectAuto = () => {
        themeManager.setTheme(THEME_AUTO);
      };
      autoBtn.addEventListener?.('click', selectAuto);
      autoBtn.addEventListener?.('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault?.();
          e.stopPropagation?.();
          selectAuto();
        }
      });
      toolbar.appendChild(autoBtn);

      const resetBtn = makeElement(doc, 'button', 'paraslides-theme-reset-btn');
      resetBtn.setAttribute?.('type', 'button');
      resetBtn.textContent = 'Reset to Default';
      resetBtn.addEventListener?.('click', () => {
        themeManager.resetTheme?.();
      });
      toolbar.appendChild(resetBtn);

      panelContainer.appendChild(toolbar);

      // Theme grid
      const grid = makeElement(doc, 'div', 'paraslides-theme-grid');

      for (const theme of themes) {
        const isSelected = !isAuto && activeId === theme.id;
        const isEffective = activeId === theme.id;

        const card = makeElement(doc, 'button', 'paraslides-theme-card');
        card.setAttribute?.('type', 'button');
        card.setAttribute?.('data-theme-id', theme.id);
        card.setAttribute?.('data-theme-mode', theme.mode);
        card.setAttribute?.('aria-pressed', String(isSelected));
        if (isSelected || (isAuto && isEffective)) {
          card.classList?.add('is-active');
        }

        const topRow = makeElement(doc, 'div', 'paraslides-theme-card-top');
        const swatches = makeElement(doc, 'span', 'paraslides-theme-swatches');
        const swatchColors = [
          theme.swatch?.base || theme.tokens?.['--bg-main'],
          theme.swatch?.surface || theme.tokens?.['--surface-card'],
          theme.swatch?.accent || theme.tokens?.['--accent-main'],
          theme.swatch?.detour || theme.tokens?.['--accent-detour']
        ];
        const swatchNames = ['base', 'surface', 'accent', 'detour'];
        swatchColors.forEach((color, idx) => {
          const dot = makeElement(doc, 'span', 'paraslides-theme-swatch');
          dot.setAttribute?.('data-swatch', swatchNames[idx]);
          setSwatchColor(dot, color);
          swatches.appendChild(dot);
        });
        topRow.appendChild(swatches);

        const check = makeElement(doc, 'span', 'paraslides-theme-check');
        check.textContent = isEffective ? '✓' : '';
        topRow.appendChild(check);
        card.appendChild(topRow);

        const label = makeElement(doc, 'div', 'paraslides-theme-label');
        label.textContent = theme.label || theme.id;
        card.appendChild(label);

        const badges = makeElement(doc, 'div', 'paraslides-theme-badges');
        const modeBadge = makeElement(doc, 'span', 'paraslides-theme-mode-badge');
        modeBadge.textContent = theme.mode || 'dark';
        badges.appendChild(modeBadge);

        const sourceBadge = makeElement(doc, 'span', 'paraslides-theme-source-badge');
        sourceBadge.textContent = formatSourceBadge(theme);
        badges.appendChild(sourceBadge);
        card.appendChild(badges);

        const selectTheme = () => {
          themeManager.setTheme(theme.id);
        };
        card.addEventListener?.('click', selectTheme);
        card.addEventListener?.('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault?.();
            e.stopPropagation?.();
            selectTheme();
          }
        });

        grid.appendChild(card);
      }

      panelContainer.appendChild(grid);

      // Optional remote GitHub / HTTPS theme loader
      if (allowRemote && typeof themeManager.loadSource === 'function') {
        const remoteBox = makeElement(doc, 'div', 'paraslides-theme-remote');
        const row = makeElement(doc, 'div', 'paraslides-theme-remote-row');

        const input = makeElement(doc, 'input', 'paraslides-theme-remote-input');
        input.setAttribute?.('type', 'text');
        input.setAttribute?.('placeholder', 'github:owner/repo or https://.../theme.json');
        input.setAttribute?.('aria-label', 'Remote theme source');
        if (ctx.remoteState?.inputValue) {
          input.value = ctx.remoteState.inputValue;
        }

        const loadBtn = makeElement(doc, 'button', 'paraslides-theme-remote-btn');
        loadBtn.setAttribute?.('type', 'button');
        loadBtn.textContent = 'Load Theme';

        const statusEl = makeElement(doc, 'div', 'paraslides-theme-remote-status');
        statusEl.setAttribute?.('role', 'status');
        statusEl.setAttribute?.('aria-live', 'polite');
        if (ctx.remoteState?.statusText) {
          statusEl.textContent = ctx.remoteState.statusText;
          if (ctx.remoteState.statusState) {
            statusEl.setAttribute?.('data-state', ctx.remoteState.statusState);
          }
        }

        const setStatus = (text, state) => {
          if (ctx.remoteState) {
            ctx.remoteState.statusText = text;
            ctx.remoteState.statusState = state;
          }
          const liveStatus = panelContainer.querySelector?.('.paraslides-theme-remote-status') || statusEl;
          liveStatus.textContent = text;
          liveStatus.setAttribute?.('data-state', state);
        };

        const triggerLoad = async () => {
          const spec = String(input.value || '').trim();
          if (ctx.remoteState) ctx.remoteState.inputValue = spec;
          if (!spec) {
            setStatus('Enter a github:owner/repo slug or HTTPS URL.', 'error');
            return;
          }
          setStatus('Loading theme...', 'loading');
          try {
            const loaded = await themeManager.loadSource(spec);
            const count = Array.isArray(loaded) ? loaded.length : (loaded ? 1 : 0);
            setStatus(
              count > 0 ? `Loaded ${count} theme${count === 1 ? '' : 's'}.` : 'Theme source loaded.',
              'success'
            );
          } catch (err) {
            setStatus(err?.message || 'Failed to load remote theme.', 'error');
          }
        };

        loadBtn.addEventListener?.('click', triggerLoad);
        input.addEventListener?.('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault?.();
            e.stopPropagation?.();
            triggerLoad();
          }
        });

        row.appendChild(input);
        row.appendChild(loadBtn);
        remoteBox.appendChild(row);
        remoteBox.appendChild(statusEl);
        panelContainer.appendChild(remoteBox);
      }
    }
  };
}

/**
 * Creates the built-in Actions & Navigation Panel descriptor for the modular Menu.
 *
 * @param {object} [options={}]
 * @param {object} [options.printAdapter] - Optional Print Adapter instance.
 * @returns {{ id: string, label: string, order: number, render: (panelContainer: Element, ctx: object) => void }}
 */
export function createActionsPanel(options = {}) {
  const QUICK_ACTIONS = [
    { label: 'Overview Map', key: 'm', command: COMMAND_TOGGLE_MAP, closeMenuFirst: true },
    { label: 'Fullscreen', key: 'f', command: COMMAND_TOGGLE_FULLSCREEN, closeMenuFirst: true },
    { label: 'Laser Spotlight', key: 'p', command: COMMAND_TOGGLE_LASER, closeMenuFirst: true },
    { label: 'Telestrator', key: 't', command: COMMAND_TOGGLE_TELESTRATOR, closeMenuFirst: true },
    { label: 'Toggle HUD', key: 'b', command: COMMAND_TOGGLE_HUD },
    { label: 'Toggle Orb', key: 'B', command: COMMAND_TOGGLE_ORB },
    { label: 'Clear Drawing', key: 'c', command: COMMAND_CLEAR_TELESTRATOR }
  ];

  const PRINT_MODE_OPTIONS = [
    { id: 'main', adapterMode: 'main-only', label: 'Main Only' },
    { id: 'interleaved', adapterMode: 'interleaved', label: 'Interleaved' },
    { id: 'appendix', adapterMode: 'appendix', label: 'Appendix' }
  ];

  return {
    id: 'actions',
    label: 'Actions',
    order: 20,
    render(panelContainer, ctx) {
      const doc = ctx.document;
      const dispatcher = ctx.dispatcher;
      const printAdapter = options.printAdapter
        || (typeof options.getPrintAdapter === 'function' ? options.getPrintAdapter() : null)
        || (typeof ctx.getPrintAdapter === 'function' ? ctx.getPrintAdapter() : null)
        || ctx.printAdapter;

      clearChildren(panelContainer);

      const heading = makeElement(doc, 'h3', 'paraslides-actions-section-title');
      heading.textContent = 'Presentation Controls';
      panelContainer.appendChild(heading);

      const grid = makeElement(doc, 'div', 'paraslides-actions-grid');

      for (const action of QUICK_ACTIONS) {
        const btn = makeElement(doc, 'button', 'paraslides-action-btn');
        btn.setAttribute?.('type', 'button');
        btn.setAttribute?.('data-command', action.command);

        const labelSpan = makeElement(doc, 'span', 'paraslides-action-label');
        labelSpan.textContent = action.label;
        btn.appendChild(labelSpan);

        const keySpan = makeElement(doc, 'span', 'paraslides-action-key');
        keySpan.textContent = action.key;
        btn.appendChild(keySpan);

        btn.addEventListener?.('click', () => {
          if (action.closeMenuFirst) {
            ctx.close?.();
          }
          dispatcher.dispatch?.(action.command);
        });

        grid.appendChild(btn);
      }

      panelContainer.appendChild(grid);

      // Optional Print Mode Segmented Control + Separate Print Action Button
      if (printAdapter && typeof printAdapter.setPrintMode === 'function') {
        const printSection = makeElement(doc, 'div', 'paraslides-print-section');
        const printHeading = makeElement(doc, 'h3', 'paraslides-actions-section-title');
        printHeading.textContent = 'Print / PDF Export Mode';
        printSection.appendChild(printHeading);

        const controlsRow = makeElement(doc, 'div', 'paraslides-print-controls');
        const modesRow = makeElement(doc, 'div', 'paraslides-print-modes');
        modesRow.setAttribute?.('role', 'group');
        modesRow.setAttribute?.('aria-label', 'Print layout mode');

        const currentMode = typeof printAdapter.getPrintMode === 'function'
          ? printAdapter.getPrintMode()
          : 'interleaved';

        for (const modeOpt of PRINT_MODE_OPTIONS) {
          const isCurrent = currentMode === modeOpt.adapterMode || currentMode === modeOpt.id;
          const modeBtn = makeElement(doc, 'button', 'paraslides-print-mode-btn');
          modeBtn.setAttribute?.('type', 'button');
          modeBtn.setAttribute?.('data-print-mode', modeOpt.id);
          modeBtn.setAttribute?.('aria-pressed', String(isCurrent));
          if (isCurrent) modeBtn.classList?.add('is-active');
          modeBtn.textContent = modeOpt.label;

          modeBtn.addEventListener?.('click', () => {
            try {
              printAdapter.setPrintMode(modeOpt.adapterMode);
            } catch {
              printAdapter.setPrintMode(modeOpt.id);
            }
            ctx.rerender?.();
          });

          modesRow.appendChild(modeBtn);
        }

        controlsRow.appendChild(modesRow);

        if (typeof printAdapter.setPrintTheme === 'function') {
          const themeRow = makeElement(doc, 'div', 'paraslides-print-modes');
          themeRow.setAttribute?.('role', 'group');
          themeRow.setAttribute?.('aria-label', 'Print color scheme');

          const currentPrintTheme = typeof printAdapter.getPrintTheme === 'function'
            ? printAdapter.getPrintTheme()
            : 'theme';

          const PRINT_THEME_OPTIONS = [
            { id: 'theme', label: 'Match Theme' },
            { id: 'light', label: 'Light Paper' }
          ];

          for (const opt of PRINT_THEME_OPTIONS) {
            const isCurrent = currentPrintTheme === opt.id;
            const themeBtn = makeElement(doc, 'button', 'paraslides-print-mode-btn');
            themeBtn.setAttribute?.('type', 'button');
            themeBtn.setAttribute?.('data-print-theme', opt.id);
            themeBtn.setAttribute?.('aria-pressed', String(isCurrent));
            if (isCurrent) themeBtn.classList?.add('is-active');
            themeBtn.textContent = opt.label;
            themeBtn.addEventListener?.('click', () => {
              printAdapter.setPrintTheme(opt.id);
              ctx.rerender?.();
            });
            themeRow.appendChild(themeBtn);
          }

          controlsRow.appendChild(themeRow);
        }

        if (typeof printAdapter.print === 'function') {
          const printBtn = makeElement(doc, 'button', 'paraslides-print-trigger-btn');
          printBtn.setAttribute?.('type', 'button');
          printBtn.textContent = 'Print / Save PDF';
          printBtn.addEventListener?.('click', () => {
            ctx.close?.();
            printAdapter.print();
          });
          controlsRow.appendChild(printBtn);
        }

        printSection.appendChild(controlsRow);
        panelContainer.appendChild(printSection);
      }
    }
  };
}

/**
 * Creates the built-in Help / Keyboard Cheat Sheet & Active Options Panel (`?`).
 *
 * @param {object} [options={}]
 * @returns {{ id: string, label: string, order: number, render: (panelContainer: Element, ctx: object) => void }}
 */
export function createHelpPanel(options = {}) {
  const SHORTCUT_GROUPS = [
    {
      title: 'Navigation',
      items: [
        { key: 'h / l', desc: 'Prev / next column (or ← / →)' },
        { key: 'j / k', desc: 'Next / prev section (or ↓ / ↑)' },
        { key: 'Space / Enter', desc: 'Step forward linearly' },
        { key: '0 / $', desc: 'Start / end of row or detour' },
        { key: 'gg / G', desc: 'First / last section' },
        { key: '[N]key', desc: 'Repeat or jump (3l, 2j, 3gg)' }
      ]
    },
    {
      title: 'Detours',
      items: [
        { key: 'i', desc: 'Enter detour (resumes depth)' },
        { key: 'I', desc: 'Reset detour memory to 1' },
        { key: 'o', desc: 'Exit detour to parent slide' },
        { key: 'Esc', desc: 'Peel overlay → tool → detour → FS' }
      ]
    },
    {
      title: 'Overlays & Chrome',
      items: [
        { key: '?', desc: 'Toggle this cheat sheet' },
        { key: 'M / :', desc: 'Open menu & themes' },
        { key: 'm', desc: '2D overview map' },
        { key: 'f', desc: 'Toggle fullscreen' },
        { key: 'b / B', desc: 'Toggle HUD / status orb' }
      ]
    },
    {
      title: 'Presenter Tools & Export',
      items: [
        { key: 'p', desc: 'Laser spotlight' },
        { key: 't', desc: 'Fading telestrator pen' },
        { key: 'c', desc: 'Clear telestrator strokes' },
        { key: 'Ctrl+P', desc: 'Print / Save PDF' }
      ]
    }
  ];

  return {
    id: 'help',
    label: 'Help',
    order: 30,
    render(panelContainer, ctx) {
      const doc = ctx.document;
      const themeManager = options.themeManager || ctx.themeManager;
      const printAdapter = options.printAdapter
        || (typeof options.getPrintAdapter === 'function' ? options.getPrintAdapter() : null)
        || (typeof ctx.getPrintAdapter === 'function' ? ctx.getPrintAdapter() : null)
        || ctx.printAdapter;

      clearChildren(panelContainer);

      const grid = makeElement(doc, 'div', 'paraslides-help-grid');

      for (const group of SHORTCUT_GROUPS) {
        const groupEl = makeElement(doc, 'section', 'paraslides-help-group');
        const heading = makeElement(doc, 'h3', 'paraslides-help-group-title');
        heading.textContent = group.title;
        groupEl.appendChild(heading);

        const list = makeElement(doc, 'ul', 'paraslides-help-list');
        for (const item of group.items) {
          const row = makeElement(doc, 'li', 'paraslides-help-row');

          const keyEl = makeElement(doc, 'span', 'paraslides-help-key');
          keyEl.textContent = item.key;
          row.appendChild(keyEl);

          const descEl = makeElement(doc, 'span', 'paraslides-help-desc');
          descEl.textContent = item.desc;
          row.appendChild(descEl);

          list.appendChild(row);
        }

        groupEl.appendChild(list);
        grid.appendChild(groupEl);
      }

      panelContainer.appendChild(grid);

      // Active deck options summary + quick jumps to Themes / Actions
      const optionsBar = makeElement(doc, 'div', 'paraslides-help-options');
      const statusRow = makeElement(doc, 'div', 'paraslides-help-status-row');

      const activeTheme = themeManager?.getActiveThemeId?.() || ctx.config?.theme?.active || 'albedo-umbra';
      const wrapEnabled = ctx.config?.navigation?.continuousWrap !== false;
      const vertMemory = ctx.config?.navigation?.verticalMemory || 'stickyColumn';
      const currentPrintMode = printAdapter?.getPrintMode?.() || ctx.config?.print?.mode || 'main';

      const pills = [
        `Theme: ${activeTheme}`,
        `Wrap: ${wrapEnabled ? 'on' : 'off'}`,
        `Column: ${vertMemory}`,
        `Print: ${currentPrintMode}`
      ];

      for (const label of pills) {
        const pill = makeElement(doc, 'span', 'paraslides-help-option-pill');
        pill.textContent = label;
        statusRow.appendChild(pill);
      }

      optionsBar.appendChild(statusRow);

      if (typeof ctx.setActivePanel === 'function') {
        const quickLinks = makeElement(doc, 'div', 'paraslides-help-quick-links');

        const themesJump = makeElement(doc, 'button', 'paraslides-help-jump-btn');
        themesJump.setAttribute?.('type', 'button');
        themesJump.setAttribute?.('data-jump-panel', 'themes');
        themesJump.textContent = 'Themes';
        themesJump.addEventListener?.('click', () => ctx.setActivePanel('themes'));
        quickLinks.appendChild(themesJump);

        const actionsJump = makeElement(doc, 'button', 'paraslides-help-jump-btn');
        actionsJump.setAttribute?.('type', 'button');
        actionsJump.setAttribute?.('data-jump-panel', 'actions');
        actionsJump.textContent = 'Actions & Print';
        actionsJump.addEventListener?.('click', () => ctx.setActivePanel('actions'));
        quickLinks.appendChild(actionsJump);

        optionsBar.appendChild(quickLinks);
      }

      panelContainer.appendChild(optionsBar);
    }
  };
}

/**
 * Attaches the Unified Modular Command/Settings Menu Adapter.
 *
 * @param {object} dispatcher - Navigation Command Port dispatcher (`subscribe`, `dispatch`).
 * @param {object} [options={}] - Menu configuration.
 * @param {Element|object} [options.container] - Mount container (defaults to `doc.body`).
 * @param {Document|object} [options.documentRef] - Document reference override.
 * @param {Window|object} [options.windowRef] - Window reference override.
 * @param {object} [options.themeManager] - Theme Manager Port instance.
 * @param {object} [options.uiCoordinator] - UI Coordinator Port instance.
 * @param {object} [options.printAdapter] - Print Adapter instance.
 * @param {object} [options.config] - Normalized presentation configuration.
 * @param {string} [options.defaultPanel='themes'] - Default active panel ID.
 * @param {boolean} [options.injectStyles=true] - Whether to inject MENU_BASE_STYLES.
 * @param {boolean} [options.allowRemoteThemes=false] - Whether to show remote theme input in Themes panel.
 * @param {(open: boolean) => void} [options.onToggle] - Callback on open/close.
 * @returns {{
 *   open: (panelId?: string) => void,
 *   close: () => void,
 *   toggle: () => void,
 *   isOpen: () => boolean,
 *   setActivePanel: (id: string) => void,
 *   registerPanel: (panel: object) => (() => void),
 *   unregisterPanel: (id: string) => boolean,
 *   getPanels: () => Array<object>,
 *   getElement: () => Element|object,
 *   destroy: () => void
 * }}
 */
export function attachMenu(dispatcher, options = {}) {
  if (!dispatcher || typeof dispatcher.subscribe !== 'function') {
    throw new TypeError('Dispatcher must provide a subscribe() function.');
  }

  const doc = options.documentRef
    || options.document
    || (options.container && options.container.ownerDocument)
    || (typeof document !== 'undefined' ? document : null);
  const win = options.windowRef
    || options.window
    || (doc && doc.defaultView)
    || (typeof window !== 'undefined' ? window : null);
  const container = options.container || (doc && doc.body) || null;

  const themeManager = options.themeManager || null;
  const uiCoordinator = options.uiCoordinator || null;
  const printAdapter = options.printAdapter || null;
  const getPrintAdapter = typeof options.getPrintAdapter === 'function'
    ? options.getPrintAdapter
    : () => printAdapter;
  const config = options.config || null;
  const allowRemoteThemes = Boolean(options.allowRemoteThemes || config?.theme?.allowRemote);
  const remoteState = { inputValue: '', statusText: '', statusState: '' };

  if (options.injectStyles !== false) {
    injectMenuStyles(doc);
  }

  // Locate or create #paraslides-menu
  let menuEl = (container && typeof container.querySelector === 'function')
    ? container.querySelector('#paraslides-menu')
    : ((doc && typeof doc.getElementById === 'function') ? doc.getElementById('paraslides-menu') : null);
  let created = false;

  if (!menuEl) {
    menuEl = makeElement(doc, 'div', 'paraslides-menu-overlay');
    menuEl.id = 'paraslides-menu';
    if (container && typeof container.appendChild === 'function') {
      container.appendChild(menuEl);
    }
    created = true;
  }

  menuEl.setAttribute?.('role', 'dialog');
  menuEl.setAttribute?.('aria-modal', 'true');
  menuEl.setAttribute?.('aria-label', 'Presentation Menu');
  menuEl.setAttribute?.('aria-hidden', 'true');
  menuEl.setAttribute?.('data-open', 'false');
  menuEl.setAttribute?.('data-paraslides-ui', 'true');

  // Build dialog chrome
  clearChildren(menuEl);
  const dialogEl = makeElement(doc, 'div', 'paraslides-menu-dialog');

  const headerEl = makeElement(doc, 'div', 'paraslides-menu-header');
  const titleEl = makeElement(doc, 'h2', 'paraslides-menu-title');
  titleEl.textContent = 'Menu';
  headerEl.appendChild(titleEl);

  const tabsEl = makeElement(doc, 'div', 'paraslides-menu-tabs');
  tabsEl.setAttribute?.('role', 'tablist');
  tabsEl.setAttribute?.('aria-label', 'Menu panels');
  headerEl.appendChild(tabsEl);

  const closeBtnEl = makeElement(doc, 'button', 'paraslides-menu-close-btn');
  closeBtnEl.setAttribute?.('type', 'button');
  closeBtnEl.setAttribute?.('aria-label', 'Close Menu');
  closeBtnEl.textContent = '✕';
  headerEl.appendChild(closeBtnEl);

  const bodyEl = makeElement(doc, 'div', 'paraslides-menu-body');
  bodyEl.id = 'paraslides-menu-tabpanel';
  bodyEl.setAttribute?.('role', 'tabpanel');

  const footerEl = makeElement(doc, 'div', 'paraslides-menu-footer');
  footerEl.textContent = '[←/→] Tabs & Items · [h/j/k/l] Navigate · [Enter] Select · [M/:/?/Esc] Close';

  dialogEl.appendChild(headerEl);
  dialogEl.appendChild(bodyEl);
  dialogEl.appendChild(footerEl);
  menuEl.appendChild(dialogEl);

  // Panel registry state
  const panels = new Map();
  let isMenuOpen = false;
  let activePanelId = options.defaultPanel || config?.menu?.defaultPanel || 'themes';
  let previousFocusedElement = null;

  function getSortedPanels() {
    return Array.from(panels.values()).sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  }

  function createPanelContext() {
    return {
      document: doc,
      window: win,
      dispatcher,
      themeManager,
      uiCoordinator,
      printAdapter: getPrintAdapter(),
      getPrintAdapter,
      config,
      allowRemoteThemes,
      remoteState,
      setActivePanel: (id) => {
        if (panels.has(id)) {
          setActivePanel(id);
          tabsEl.querySelector?.('.paraslides-menu-tab.is-active')?.focus?.();
        }
      },
      close: () => close(),
      rerender: () => renderActivePanel({ preserveFocus: true })
    };
  }

  function isDescendantOf(node, ancestor) {
    if (!node || !ancestor) return false;
    if (typeof ancestor.contains === 'function') {
      return ancestor.contains(node);
    }
    let cur = node;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parentNode || cur.parentElement;
    }
    return false;
  }

  function captureFocusDescriptor() {
    const active = doc && doc.activeElement;
    if (!active || !isDescendantOf(active, dialogEl)) return null;
    const panelId = active.getAttribute?.('data-panel-id');
    if (panelId) return { selector: `[data-panel-id="${panelId}"]` };
    const themeId = active.getAttribute?.('data-theme-id');
    if (themeId) return { selector: `[data-theme-id="${themeId}"]` };
    const printMode = active.getAttribute?.('data-print-mode');
    if (printMode) return { selector: `[data-print-mode="${printMode}"]` };
    const printTheme = active.getAttribute?.('data-print-theme');
    if (printTheme) return { selector: `[data-print-theme="${printTheme}"]` };
    const cmd = active.getAttribute?.('data-command');
    if (cmd) return { selector: `[data-command="${cmd}"]` };
    if (active.classList?.contains?.('paraslides-theme-reset-btn')) return { selector: '.paraslides-theme-reset-btn' };
    if (active.classList?.contains?.('paraslides-theme-remote-input')) return { selector: '.paraslides-theme-remote-input' };
    if (active.classList?.contains?.('paraslides-theme-remote-btn')) return { selector: '.paraslides-theme-remote-btn' };
    if (active.classList?.contains?.('paraslides-print-trigger-btn')) return { selector: '.paraslides-print-trigger-btn' };
    const jumpPanel = active.getAttribute?.('data-jump-panel');
    if (jumpPanel) return { selector: `[data-jump-panel="${jumpPanel}"]` };
    return null;
  }

  function renderTabs() {
    const sorted = getSortedPanels();
    const existingTabs = Array.from(tabsEl.children || []);
    const sameOrder = existingTabs.length === sorted.length &&
      existingTabs.every((btn, idx) => btn.getAttribute?.('data-panel-id') === sorted[idx].id);

    if (sameOrder) {
      for (let i = 0; i < sorted.length; i++) {
        const isActive = sorted[i].id === activePanelId;
        const tabBtn = existingTabs[i];
        tabBtn.setAttribute?.('aria-selected', String(isActive));
        tabBtn.setAttribute?.('tabindex', isActive ? '0' : '-1');
        if (isActive) tabBtn.classList?.add('is-active');
        else tabBtn.classList?.remove('is-active');
      }
      return;
    }

    clearChildren(tabsEl);
    for (const panel of sorted) {
      const isActive = panel.id === activePanelId;
      const tabBtn = makeElement(doc, 'button', 'paraslides-menu-tab');
      tabBtn.id = `paraslides-menu-tab-${panel.id}`;
      tabBtn.setAttribute?.('type', 'button');
      tabBtn.setAttribute?.('role', 'tab');
      tabBtn.setAttribute?.('aria-controls', 'paraslides-menu-tabpanel');
      tabBtn.setAttribute?.('data-panel-id', panel.id);
      tabBtn.setAttribute?.('aria-selected', String(isActive));
      tabBtn.setAttribute?.('tabindex', isActive ? '0' : '-1');
      if (isActive) tabBtn.classList?.add('is-active');
      tabBtn.textContent = panel.label;

      tabBtn.addEventListener?.('click', () => {
        setActivePanel(panel.id);
      });

      tabsEl.appendChild(tabBtn);
    }
  }

  function renderActivePanel({ preserveFocus = false } = {}) {
    const savedFocus = preserveFocus ? captureFocusDescriptor() : null;
    const sorted = getSortedPanels();
    if (!panels.has(activePanelId)) {
      activePanelId = sorted.length > 0 ? sorted[0].id : null;
    }

    renderTabs();
    clearChildren(bodyEl);

    if (!activePanelId) return;
    const panel = panels.get(activePanelId);
    bodyEl.setAttribute?.('data-active-panel', activePanelId);
    bodyEl.setAttribute?.('aria-labelledby', `paraslides-menu-tab-${activePanelId}`);
    if (panel && typeof panel.render === 'function') {
      panel.render(bodyEl, createPanelContext());
    }

    if (savedFocus && typeof dialogEl.querySelector === 'function') {
      const restored = dialogEl.querySelector(savedFocus.selector);
      restored?.focus?.();
    }
  }

  function registerPanel(panelSpec) {
    if (!panelSpec || typeof panelSpec !== 'object') {
      throw new TypeError('Panel specification must be an object.');
    }
    if (typeof panelSpec.id !== 'string' || !panelSpec.id.trim()) {
      throw new TypeError('Panel id must be a non-empty string.');
    }
    if (typeof panelSpec.render !== 'function') {
      throw new TypeError('Panel must provide a render(panelContainer, ctx) function.');
    }
    const id = panelSpec.id.trim();
    const descriptor = {
      id,
      label: typeof panelSpec.label === 'string' && panelSpec.label.trim() ? panelSpec.label.trim() : id,
      order: typeof panelSpec.order === 'number' ? panelSpec.order : 100,
      render: panelSpec.render,
      onOpen: typeof panelSpec.onOpen === 'function' ? panelSpec.onOpen : null,
      onClose: typeof panelSpec.onClose === 'function' ? panelSpec.onClose : null
    };
    panels.set(id, descriptor);
    if (!activePanelId) {
      activePanelId = id;
    }
    if (isMenuOpen) {
      renderActivePanel();
    } else {
      renderTabs();
    }
    return () => unregisterPanel(id);
  }

  function unregisterPanel(id) {
    if (!panels.has(id)) return false;
    const existing = panels.get(id);
    if (isMenuOpen && activePanelId === id && existing.onClose) {
      existing.onClose(createPanelContext());
    }
    panels.delete(id);
    if (activePanelId === id) {
      const remaining = getSortedPanels();
      activePanelId = remaining.length > 0 ? remaining[0].id : null;
    }
    if (isMenuOpen) {
      renderActivePanel();
    } else {
      renderTabs();
    }
    return true;
  }

  function setActivePanel(id) {
    if (!panels.has(id)) {
      throw new RangeError(`Menu panel "${id}" is not registered.`);
    }
    const prevId = activePanelId;
    if (prevId === id && isMenuOpen) {
      renderActivePanel();
      return;
    }
    const ctx = createPanelContext();
    if (isMenuOpen && prevId && panels.has(prevId)) {
      panels.get(prevId).onClose?.(ctx);
    }
    activePanelId = id;
    renderActivePanel();
    if (isMenuOpen) {
      panels.get(activePanelId)?.onOpen?.(ctx);
    }
  }

  function open(panelId, { fromCoordinator = false } = {}) {
    if (typeof panelId === 'string' && panels.has(panelId)) {
      activePanelId = panelId;
    }
    if (isMenuOpen) {
      renderActivePanel();
      return;
    }

    isMenuOpen = true;
    previousFocusedElement = (doc && doc.activeElement) ? doc.activeElement : null;

    renderActivePanel();

    menuEl.classList?.add('is-open');
    menuEl.setAttribute?.('data-open', 'true');
    menuEl.setAttribute?.('aria-hidden', 'false');

    if (!fromCoordinator && uiCoordinator && typeof uiCoordinator.openOverlay === 'function') {
      uiCoordinator.openOverlay('menu', { exclusive: true, suspendDeckInput: true });
    }

    if (activePanelId && panels.has(activePanelId)) {
      panels.get(activePanelId).onOpen?.(createPanelContext());
    }

    // Focus active tab or close button
    const activeTab = tabsEl.querySelector?.('.paraslides-menu-tab.is-active');
    if (activeTab && typeof activeTab.focus === 'function') {
      activeTab.focus();
    } else if (typeof closeBtnEl.focus === 'function') {
      closeBtnEl.focus();
    }

    if (typeof options.onToggle === 'function') {
      options.onToggle(true);
    }
  }

  function close({ fromCoordinator = false } = {}) {
    if (!isMenuOpen) return;
    isMenuOpen = false;

    if (activePanelId && panels.has(activePanelId)) {
      panels.get(activePanelId).onClose?.(createPanelContext());
    }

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
        // Ignore detached element
      }
    } else if (activeEl && typeof activeEl.blur === 'function') {
      try {
        activeEl.blur();
      } catch {
        // Ignore blur failure
      }
    }
    previousFocusedElement = null;

    menuEl.classList?.remove('is-open');
    menuEl.setAttribute?.('data-open', 'false');
    menuEl.setAttribute?.('aria-hidden', 'true');

    if (!fromCoordinator && uiCoordinator && typeof uiCoordinator.closeOverlay === 'function') {
      uiCoordinator.closeOverlay('menu');
    }

    if (typeof options.onToggle === 'function') {
      options.onToggle(false);
    }
  }

  function toggle() {
    if (isMenuOpen) close();
    else open();
  }

  function handleBackdropClick(event) {
    if (event && event.target === menuEl) {
      close();
    }
  }

  function handleCloseClick() {
    close();
  }

  function isEditableTarget(target) {
    const tag = target && target.tagName ? String(target.tagName).toUpperCase() : '';
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function switchTab(delta) {
    const sorted = getSortedPanels();
    if (sorted.length <= 1) return;
    const currentIdx = sorted.findIndex((p) => p.id === activePanelId);
    const nextIdx = (currentIdx + delta + sorted.length) % sorted.length;
    setActivePanel(sorted[nextIdx].id);
    const nextTab = tabsEl.querySelector?.('.paraslides-menu-tab.is-active');
    nextTab?.focus?.();
  }

  function getPanelFocusables() {
    if (typeof bodyEl.querySelectorAll !== 'function') return [];
    return Array.from(bodyEl.querySelectorAll('button, input, select, textarea, a[href], [tabindex]'))
      .filter((el) => el.getAttribute?.('tabindex') !== '-1' && !el.disabled);
  }

  function getDialogFocusables() {
    if (typeof dialogEl.querySelectorAll !== 'function') return [];
    return Array.from(dialogEl.querySelectorAll('button, input, select, textarea, a[href], [tabindex]'))
      .filter((el) => el.getAttribute?.('tabindex') !== '-1' && !el.disabled);
  }

  function handleKeydown(event) {
    if (!isMenuOpen || !event) return;

    if (event.key === 'Escape') {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      close();
      return;
    }

    // Do not hijack typing keys inside inputs/textareas/selects
    const activeEl = (doc && doc.activeElement) || event.target;
    if (isEditableTarget(event.target) || isEditableTarget(activeEl)) {
      return;
    }

    // Toggle menu closed with 'M' or ':' (matching documented toggle shortcut)
    if ((event.key === 'M' || event.key === ':') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      if (!event.repeat) {
        close();
      }
      return;
    }

    // '?' toggles Help cheat sheet panel (or closes menu if already viewing Help)
    if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      if (!event.repeat) {
        if (activePanelId === 'help' || !panels.has('help')) {
          close();
        } else {
          setActivePanel('help');
          tabsEl.querySelector?.('.paraslides-menu-tab.is-active')?.focus?.();
        }
      }
      return;
    }

    // '[' and ']' always switch panel tabs from anywhere inside the menu
    if (event.key === '[' || event.key === ']') {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      switchTab(event.key === ']' ? 1 : -1);
      return;
    }

    const focusInBody = isDescendantOf(activeEl, bodyEl);
    const focusInTabs = isDescendantOf(activeEl, tabsEl);

    // Roving keyboard navigation inside active panel body (Arrows + Vim h/j/k/l)
    if (focusInBody) {
      const items = getPanelFocusables();
      const idx = items.indexOf(activeEl);

      // Find nearest vertical neighbor using actual rendered coordinates when available
      const findVerticalNeighbor = (direction) => {
        if (idx === -1 || items.length === 0) return -1;
        const curRect = typeof items[idx].getBoundingClientRect === 'function'
          ? items[idx].getBoundingClientRect()
          : null;
        if (!curRect || (curRect.width === 0 && curRect.height === 0)) {
          return direction > 0
            ? Math.min(items.length - 1, idx + 1)
            : (idx === 0 ? -1 : idx - 1);
        }
        const curCx = curRect.left + curRect.width / 2;
        const curCy = curRect.top + curRect.height / 2;
        let bestIdx = -1;
        let bestScore = Infinity;
        for (let i = 0; i < items.length; i++) {
          if (i === idx || typeof items[i].getBoundingClientRect !== 'function') continue;
          const r = items[i].getBoundingClientRect();
          const cy = r.top + r.height / 2;
          const dy = direction > 0 ? cy - curCy : curCy - cy;
          if (dy <= 8) continue;
          const dx = Math.abs((r.left + r.width / 2) - curCx);
          const score = dy * 2 + dx;
          if (score < bestScore) {
            bestScore = score;
            bestIdx = i;
          }
        }
        return bestIdx;
      };

      if (event.key === 'ArrowRight' || event.key === 'l') {
        if (items.length > 0) {
          event.preventDefault?.();
          event.stopImmediatePropagation?.();
          const nextIdx = idx === -1 ? 0 : Math.min(items.length - 1, idx + 1);
          items[nextIdx]?.focus?.();
        }
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'j') {
        if (items.length > 0) {
          event.preventDefault?.();
          event.stopImmediatePropagation?.();
          const nextIdx = findVerticalNeighbor(1);
          if (nextIdx !== -1) items[nextIdx]?.focus?.();
        }
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'h') {
        if (items.length > 0) {
          event.preventDefault?.();
          event.stopImmediatePropagation?.();
          const prevIdx = idx === -1 ? 0 : Math.max(0, idx - 1);
          items[prevIdx]?.focus?.();
        }
        return;
      }
      if (event.key === 'ArrowUp' || event.key === 'k') {
        if (items.length > 0) {
          event.preventDefault?.();
          event.stopImmediatePropagation?.();
          const prevIdx = findVerticalNeighbor(-1);
          if (prevIdx === -1) {
            tabsEl.querySelector?.('.paraslides-menu-tab.is-active')?.focus?.();
          } else {
            items[prevIdx]?.focus?.();
          }
        }
        return;
      }
    }

    // From tab bar (or header/unfocused dialog), ArrowLeft/ArrowRight switches tabs; ArrowDown enters panel body
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || (focusInTabs && (event.key === 'h' || event.key === 'l'))) {
      event.preventDefault?.();
      event.stopImmediatePropagation?.();
      switchTab((event.key === 'ArrowRight' || event.key === 'l') ? 1 : -1);
      return;
    }

    if ((event.key === 'ArrowDown' || event.key === 'j') && !focusInBody) {
      const items = getPanelFocusables();
      if (items.length > 0) {
        event.preventDefault?.();
        event.stopImmediatePropagation?.();
        items[0]?.focus?.();
      }
      return;
    }

    // DOM-order Tab / Shift+Tab focus trap inside modal dialog (catches stray body focus too)
    if (event.key === 'Tab') {
      const focusables = getDialogFocusables();
      if (focusables.length > 0) {
        const currentEl = doc && doc.activeElement;
        const idx = focusables.indexOf(currentEl);
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (idx === -1) {
          event.preventDefault?.();
          (event.shiftKey ? last : first)?.focus?.();
        } else if (event.shiftKey && currentEl === first) {
          event.preventDefault?.();
          last?.focus?.();
        } else if (!event.shiftKey && currentEl === last) {
          event.preventDefault?.();
          first?.focus?.();
        }
      }
    }
  }

  // Register built-in panels
  registerPanel(createThemesPanel({ themeManager, allowRemoteThemes }));
  registerPanel(createActionsPanel({ printAdapter, getPrintAdapter }));
  registerPanel(createHelpPanel({ themeManager, printAdapter, getPrintAdapter }));

  // Attach DOM listeners
  menuEl.addEventListener?.('click', handleBackdropClick);
  closeBtnEl.addEventListener?.('click', handleCloseClick);

  const keyTarget = options.keyTarget || win || doc;
  if (keyTarget && typeof keyTarget.addEventListener === 'function') {
    keyTarget.addEventListener('keydown', handleKeydown, true);
  }

  // Subscribe to themeManager to auto-rerender Themes panel on changes (preserving focus!)
  let unsubscribeTheme = null;
  if (themeManager && typeof themeManager.subscribe === 'function') {
    unsubscribeTheme = themeManager.subscribe(() => {
      if (isMenuOpen && activePanelId === 'themes') {
        renderActivePanel({ preserveFocus: true });
      }
    });
  }

  // Subscribe to UI Coordinator for exclusive overlay management
  let unsubscribeUI = null;
  if (uiCoordinator && typeof uiCoordinator.subscribe === 'function') {
    unsubscribeUI = uiCoordinator.subscribe((snapshot) => {
      if (!snapshot || !Array.isArray(snapshot.openOverlays)) return;
      if (isMenuOpen && !snapshot.openOverlays.includes('menu')) {
        close({ fromCoordinator: true });
      }
    });
  }

  // Subscribe to navigation command dispatcher for COMMAND_TOGGLE_MENU / COMMAND_TOGGLE_HELP
  let unsubscribeDispatcher = dispatcher.subscribe((event) => {
    if (!event || typeof event !== 'object') return;
    if (event.feedback?.toggleMenu || event.toggleMenu) {
      toggle();
    } else if (event.feedback?.toggleHelp || event.toggleHelp) {
      if (isMenuOpen && activePanelId === 'help') {
        close();
      } else if (panels.has('help')) {
        open('help');
      } else {
        toggle();
      }
    }
  });

  function destroy() {
    close();
    menuEl.removeEventListener?.('click', handleBackdropClick);
    closeBtnEl.removeEventListener?.('click', handleCloseClick);
    if (keyTarget && typeof keyTarget.removeEventListener === 'function') {
      keyTarget.removeEventListener('keydown', handleKeydown, true);
    }
    if (unsubscribeTheme) {
      unsubscribeTheme();
      unsubscribeTheme = null;
    }
    if (unsubscribeUI) {
      unsubscribeUI();
      unsubscribeUI = null;
    }
    if (unsubscribeDispatcher) {
      unsubscribeDispatcher();
      unsubscribeDispatcher = null;
    }
    if (created && menuEl && menuEl.parentNode && typeof menuEl.parentNode.removeChild === 'function') {
      menuEl.parentNode.removeChild(menuEl);
    }
  }

  return {
    open: (panelId) => open(panelId),
    close: () => close(),
    toggle,
    isOpen: () => isMenuOpen,
    setActivePanel,
    registerPanel,
    unregisterPanel,
    getPanels: () => getSortedPanels(),
    getElement: () => menuEl,
    destroy
  };
}

export default attachMenu;
