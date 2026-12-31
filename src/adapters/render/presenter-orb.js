/**
 * @file presenter-orb.js
 * @description Outbound Presenter Status Orb Adapter for paraslides.
 *
 * Renders an ambient, non-intrusive glowing status orb:
 * - Normal State: Subtle ambient glow in primary accent (`var(--orb-color-main)` / `var(--accent-main)`).
 * - Detour Available State: Gentle pulsating glow in detour accent (`var(--orb-color-detour)`).
 * - In Detour State: Glowing in detour accent (`var(--orb-color-detour)`).
 * - End of Section State: Gentle pulsating glow in section-end accent (`var(--orb-color-section-end)`).
 * - Combined State (`detour-and-section-end`): Dual-ring glow preserved through breathing animation.
 * - Shared `.paraslides-dock` flex support alongside standalone fixed positioning fallback.
 * - Keyboard accessible (`role="button"`, `tabindex="0"`, `Enter`/`Space`).
 * - Toggled via `COMMAND_TOGGLE_ORB` (<kbd>B</kbd>).
 *
 * Pure ES module with zero external runtime dependencies.
 */

import { MODE_MAIN, MODE_DETOUR } from '../../core/state.js';
import { COMMAND_ENTER_DETOUR, COMMAND_EXIT_DETOUR } from '../../ports/input.js';

/**
 * Base stylesheet for the Presenter Status Orb.
 * Scoped inside `@layer paraslides-base` using semantic theme tokens exclusively.
 *
 * @constant {string}
 */
export const ORB_BASE_STYLES = `
@layer paraslides-base {
  #presenter-orb,
  .paraslides-presenter-orb {
    --orb-size: 11px;
    --orb-glow-spread: 8px;
    --orb-color-normal: var(--orb-color-main, var(--accent-main, #A98AE1));
    --orb-base-opacity: 0.9;
    position: fixed;
    bottom: calc(var(--dock-bottom, 1.75rem) + 11.5px);
    right: var(--dock-right, 2rem);
    z-index: var(--z-dock, 1800);
    width: var(--orb-size);
    height: var(--orb-size);
    border-radius: 50%;
    background-color: var(--orb-current-color, var(--orb-color-normal));
    box-shadow: 0 0 var(--orb-glow-spread) var(--orb-current-color, var(--orb-color-normal));
    cursor: pointer;
    user-select: none;
    pointer-events: auto;
    box-sizing: border-box;
    animation: paraslides-orb-breathe 2.4s infinite ease-in-out;
    transition: transform 0.3s cubic-bezier(0.25, 1, 0.5, 1),
                background-color 0.3s ease,
                box-shadow 0.3s ease,
                opacity 0.25s ease;
  }

  #presenter-orb:focus-visible,
  .paraslides-presenter-orb:focus-visible {
    outline: 2px solid var(--orb-current-color, var(--orb-color-normal));
    outline-offset: 4px;
  }

  /* Inside shared .paraslides-dock flex container, participate cleanly in flow */
  .paraslides-dock #presenter-orb,
  .paraslides-dock .paraslides-presenter-orb {
    position: static;
    bottom: auto;
    right: auto;
    z-index: auto;
    flex-shrink: 0;
  }

  /* Backward-compatible standalone positioning when mounted outside .paraslides-dock */
  #hud.has-orb-adjacent,
  .paraslides-hud.has-orb-adjacent {
    right: calc(var(--dock-right, 2rem) + var(--orb-size, 11px) + var(--dock-gap, 0.85rem));
  }

  /* Hidden state when toggled off with B */
  #presenter-orb.is-hidden,
  .paraslides-presenter-orb.is-hidden,
  #presenter-orb[data-hidden="true"],
  .paraslides-presenter-orb[data-hidden="true"] {
    opacity: 0 !important;
    pointer-events: none !important;
    transform: scale(0.4) !important;
  }

  .paraslides-dock #presenter-orb.is-hidden,
  .paraslides-dock .paraslides-presenter-orb.is-hidden,
  .paraslides-dock #presenter-orb[data-hidden="true"],
  .paraslides-dock .paraslides-presenter-orb[data-hidden="true"] {
    display: none !important;
  }

  /* Status variants */
  #presenter-orb[data-status="normal"],
  .paraslides-presenter-orb[data-status="normal"] {
    --orb-current-color: var(--orb-color-normal);
    --orb-base-opacity: 0.7;
    cursor: default;
  }

  #presenter-orb[data-status="detour-available"],
  .paraslides-presenter-orb[data-status="detour-available"] {
    --orb-current-color: var(--orb-color-detour, var(--accent-detour, #DB885A));
    --orb-base-opacity: 0.9;
  }

  #presenter-orb[data-status="in-detour"],
  .paraslides-presenter-orb[data-status="in-detour"] {
    --orb-current-color: var(--orb-color-detour, var(--accent-detour, #DB885A));
    --orb-base-opacity: 0.95;
  }

  #presenter-orb[data-status="section-end"],
  .paraslides-presenter-orb[data-status="section-end"] {
    --orb-current-color: var(--orb-color-section-end, var(--albedo-rose, #C683C7));
    --orb-base-opacity: 0.88;
    cursor: default;
  }

  /* Dual-ring indicator when both detour is available and slide is at end of section */
  #presenter-orb[data-status="detour-and-section-end"],
  .paraslides-presenter-orb[data-status="detour-and-section-end"] {
    --orb-current-color: var(--orb-color-detour, var(--accent-detour, #DB885A));
    --orb-base-opacity: 0.92;
    box-shadow: 0 0 7px var(--orb-color-detour, var(--accent-detour, #DB885A)),
                0 0 14px var(--orb-color-section-end, var(--albedo-rose, #C683C7));
    outline: 1.5px solid var(--orb-color-section-end, var(--albedo-rose, #C683C7));
    outline-offset: 2px;
  }

  #presenter-orb[data-status="detour-and-section-end"]:focus-visible,
  .paraslides-presenter-orb[data-status="detour-and-section-end"]:focus-visible {
    outline: 2px solid var(--orb-current-color, var(--orb-color-detour, #DB885A));
    outline-offset: 4px;
  }

  /* Gentle breathing pulse animating transform & opacity ONLY (preserves dual-ring box-shadow) */
  @keyframes paraslides-orb-breathe {
    0%, 100% {
      transform: scale(1);
      opacity: var(--orb-base-opacity, 0.9);
    }
    50% {
      transform: scale(1.15);
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    #presenter-orb,
    .paraslides-presenter-orb {
      animation: none;
      transition: none;
    }
  }
}
`.trim();

/**
 * Injects the base presenter orb stylesheet into the document head.
 *
 * @param {Document|object} [doc=document] - Target document.
 * @returns {Element|null}
 */
export function injectPresenterOrbStyles(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc || typeof doc.createElement !== 'function') return null;
  if (doc.getElementById && doc.getElementById('paraslides-presenter-orb-styles')) {
    return doc.getElementById('paraslides-presenter-orb-styles');
  }
  const style = doc.createElement('style');
  style.id = 'paraslides-presenter-orb-styles';
  style.textContent = ORB_BASE_STYLES;
  const head = doc.head || doc.body;
  if (head && typeof head.appendChild === 'function') {
    head.appendChild(style);
  }
  return style;
}

/**
 * Checks whether an element is mounted inside a shared `.paraslides-dock` flex container.
 *
 * @private
 * @param {Element|object|null} el
 * @returns {boolean}
 */
function isInsideSharedDock(el) {
  const parent = el && (el.parentElement || el.parentNode);
  return Boolean(parent && parent.classList && parent.classList.contains('paraslides-dock'));
}

/**
 * Attaches the Presenter Status Orb Outbound Adapter.
 *
 * @param {object} dispatcher - Navigation command dispatcher.
 * @param {Element|object} [container] - Container element to mount orb (defaults to document.body; supports `.paraslides-dock`).
 * @param {object} [options={}] - Options.
 * @param {Document|object} [options.document] - Document override.
 * @param {boolean} [options.injectStyles=false] - Whether to inject CSS styles.
 * @param {(status: string) => void} [options.onStatusChange] - Callback invoked on status update.
 * @returns {{
 *   toggle: () => boolean,
 *   show: () => void,
 *   hide: () => void,
 *   isVisible: () => boolean,
 *   getStatus: () => string,
 *   syncOverlap: () => void,
 *   destroy: () => void
 * } & (() => void)}
 */
export function attachPresenterOrb(dispatcher, container, options = {}) {
  if (!dispatcher || typeof dispatcher.subscribe !== 'function') {
    throw new TypeError('Dispatcher must provide a subscribe() function.');
  }

  const doc = options.document
    || options.documentRef
    || (container && container.ownerDocument)
    || (typeof document !== 'undefined' ? document : null);
  const parent = container || (doc && doc.body) || null;

  if (options.injectStyles) {
    injectPresenterOrbStyles(doc);
  }

  // Retrieve or create orb element
  let orbEl = (doc && typeof doc.getElementById === 'function') ? doc.getElementById('presenter-orb') : null;
  let created = false;

  if (!orbEl && doc && typeof doc.createElement === 'function' && parent) {
    orbEl = doc.createElement('aside');
    orbEl.id = 'presenter-orb';
    orbEl.classList?.add('paraslides-presenter-orb');
    parent.appendChild(orbEl);
    created = true;
  }

  if (orbEl && typeof orbEl.setAttribute === 'function') {
    orbEl.setAttribute('role', 'button');
    orbEl.setAttribute('tabindex', '-1');
    orbEl.setAttribute('aria-disabled', 'true');
    orbEl.setAttribute('aria-label', 'Presenter Status Beacon');
    orbEl.setAttribute('data-paraslides-ui', 'true');
  }

  let isOrbVisible = true;
  let currentStatus = 'normal';

  function isInteractiveStatus(status) {
    return status === 'detour-available' || status === 'in-detour' || status === 'detour-and-section-end';
  }

  function syncInteractivity() {
    if (!orbEl) return;
    const interactive = isOrbVisible && isInteractiveStatus(currentStatus);
    if (interactive) {
      orbEl.setAttribute?.('tabindex', '0');
      orbEl.setAttribute?.('aria-disabled', 'false');
    } else {
      if (doc && doc.activeElement === orbEl && typeof orbEl.blur === 'function') {
        orbEl.blur();
      }
      orbEl.setAttribute?.('tabindex', '-1');
      orbEl.setAttribute?.('aria-disabled', 'true');
    }
  }

  function setStatus(status) {
    currentStatus = status;
    if (orbEl) {
      orbEl.setAttribute?.('data-status', status);
      let title = 'Presenter Status: Normal';
      if (status === 'detour-available') title = 'Detour available [i]';
      else if (status === 'in-detour') title = 'Inside detour [o]';
      else if (status === 'section-end') title = 'End of section (wraps next)';
      else if (status === 'detour-and-section-end') title = 'Detour available [i] · End of section';
      orbEl.setAttribute?.('title', title);
    }
    syncInteractivity();
    if (typeof options.onStatusChange === 'function') {
      options.onStatusChange(status);
    }
  }

  function syncHudOverlap() {
    // When mounted inside shared .paraslides-dock, flexbox handles alignment natively
    if (!doc || isInsideSharedDock(orbEl)) return;
    const hud = (typeof doc.getElementById === 'function' && doc.getElementById('hud'))
      || (typeof doc.querySelector === 'function' && doc.querySelector('.paraslides-hud'));
    if (hud && !isInsideSharedDock(hud)) {
      if (isOrbVisible) {
        hud.classList?.add('has-orb-adjacent');
        hud.setAttribute?.('data-has-orb-adjacent', 'true');
      } else {
        hud.classList?.remove('has-orb-adjacent');
        hud.removeAttribute?.('data-has-orb-adjacent');
      }
    }
  }

  function toggleOrbVisibility(force) {
    isOrbVisible = force !== undefined ? Boolean(force) : !isOrbVisible;
    if (orbEl) {
      if (isOrbVisible) {
        orbEl.classList?.remove('is-hidden');
        orbEl.removeAttribute?.('data-hidden');
        orbEl.removeAttribute?.('aria-hidden');
      } else {
        orbEl.classList?.add('is-hidden');
        orbEl.setAttribute?.('data-hidden', 'true');
        orbEl.setAttribute?.('aria-hidden', 'true');
      }
      syncInteractivity();
    }
    syncHudOverlap();
    return isOrbVisible;
  }

  function handleActivate() {
    if (currentStatus === 'detour-available' || currentStatus === 'detour-and-section-end') {
      dispatcher.dispatch?.(COMMAND_ENTER_DETOUR);
    } else if (currentStatus === 'in-detour') {
      dispatcher.dispatch?.(COMMAND_EXIT_DETOUR);
    }
  }

  function handleKeydown(event) {
    if (!event) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault?.();
      event.stopPropagation?.();
      handleActivate();
    }
  }

  if (orbEl && typeof orbEl.addEventListener === 'function') {
    orbEl.addEventListener('click', handleActivate);
    orbEl.addEventListener('keydown', handleKeydown);
  }

  function handleStateChange(event) {
    if (!event || typeof event !== 'object') return;

    if (event.feedback?.toggleOrb || event.toggleOrb) {
      toggleOrbVisibility();
    }

    const z = typeof event.z === 'number' ? event.z : 0;
    const mode = event.mode || (z === 0 ? MODE_MAIN : MODE_DETOUR);
    const hasDetour = Boolean(event.hasDetour);
    const willWrapNextSection = Boolean(event.willWrapNextSection);

    let nextStatus = 'normal';
    if (mode === MODE_DETOUR || z > 0) {
      nextStatus = 'in-detour';
    } else if (hasDetour && willWrapNextSection) {
      nextStatus = 'detour-and-section-end';
    } else if (hasDetour) {
      nextStatus = 'detour-available';
    } else if (willWrapNextSection) {
      nextStatus = 'section-end';
    }

    setStatus(nextStatus);
    syncHudOverlap();
  }

  // Initial HUD layout sync
  syncHudOverlap();

  // Subscribe to command dispatcher
  let unsubscribe = dispatcher.subscribe(handleStateChange);

  const destroy = function destroy() {
    if (orbEl && typeof orbEl.removeEventListener === 'function') {
      orbEl.removeEventListener('click', handleActivate);
      orbEl.removeEventListener('keydown', handleKeydown);
    }
    if (created && orbEl && orbEl.parentNode) {
      orbEl.parentNode.removeChild(orbEl);
    }
    if (doc) {
      const hud = (typeof doc.getElementById === 'function' && doc.getElementById('hud'))
        || (typeof doc.querySelector === 'function' && doc.querySelector('.paraslides-hud'));
      if (hud) {
        hud.classList?.remove('has-orb-adjacent');
        hud.removeAttribute?.('data-has-orb-adjacent');
      }
    }
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };

  destroy.toggle = () => toggleOrbVisibility();
  destroy.show = () => toggleOrbVisibility(true);
  destroy.hide = () => toggleOrbVisibility(false);
  destroy.setVisible = (visible) => toggleOrbVisibility(Boolean(visible));
  destroy.isVisible = () => isOrbVisible;
  destroy.getStatus = () => currentStatus;
  destroy.syncOverlap = syncHudOverlap;
  destroy.destroy = destroy;

  return destroy;
}

export default attachPresenterOrb;
