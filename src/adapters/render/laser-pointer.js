/**
 * @file laser-pointer.js
 * @description Outbound Glowing Laser Spotlight Adapter for paraslides.
 *
 * Renders a hardware-accelerated glowing laser spotlight dot that follows the presenter's
 * cursor with zero external runtime dependencies and smooth GPU transforms.
 * Toggled via COMMAND_TOGGLE_LASER (<kbd>p</kbd>) or programmatic API.
 */

import { MODE_MAIN, MODE_DETOUR } from '../../core/state.js';

/**
 * Base stylesheet for the Glowing Laser Spotlight.
 * Scoped inside `@layer paraslides-base` so theme tokens on `:root` / `[data-theme]`
 * are never clobbered.
 *
 * @constant {string}
 */
export const LASER_POINTER_BASE_STYLES = `
@layer paraslides-base {
  #laser-spotlight,
  .paraslides-laser-spotlight {
    --laser-size: 9px;
    --laser-glow: 5px;
    position: fixed;
    top: 0;
    left: 0;
    width: var(--laser-size, 9px);
    height: var(--laser-size, 9px);
    border-radius: 50%;
    background-color: var(--laser-current-color, var(--laser-color, var(--accent-main, #A68CD6)));
    box-shadow: 0 0 var(--laser-glow, 5px) color-mix(in srgb, var(--laser-current-color, var(--laser-color, var(--accent-main, #A68CD6))) 85%, transparent),
                0 0 calc(var(--laser-glow, 5px) * 2) color-mix(in srgb, var(--laser-current-color, var(--laser-color, var(--accent-main, #A68CD6))) 45%, transparent);
    pointer-events: none;
    z-index: var(--z-pointer, 4000);
    transform: translate3d(-100px, -100px, 0);
    opacity: 0;
    transition: opacity 0.15s ease, transform 0.04s ease-out;
    will-change: transform, opacity;
  }

  #laser-spotlight.is-active,
  .paraslides-laser-spotlight.is-active {
    opacity: 1;
  }

  #laser-spotlight[data-mode="DETOUR"],
  .paraslides-laser-spotlight[data-mode="DETOUR"] {
    --laser-current-color: var(--accent-detour, #EB9772);
  }

  body.is-cursor-hidden #laser-spotlight,
  body[data-cursor-hidden="true"] #laser-spotlight {
    opacity: 0 !important;
  }

  body.has-laser-active,
  body.has-laser-active * {
    cursor: none !important;
  }

  @media (prefers-reduced-motion: reduce) {
    #laser-spotlight,
    .paraslides-laser-spotlight {
      transition: none;
    }
  }
}
`.trim();

/**
 * Safely sets a CSS property or transform on a real DOM element or mock DOM element
 * without ever concatenating inline style declarations without `;` separators.
 *
 * @private
 * @param {Element|object|null} el - Target element.
 * @param {string} prop - CSS property name.
 * @param {string} value - CSS value.
 */
function setElementStyleProperty(el, prop, value) {
  if (!el) return;
  const strValue = String(value);

  if (el.style && typeof el.style.setProperty === 'function') {
    if (prop === 'transform' && 'transform' in el.style) {
      el.style.transform = strValue;
    } else {
      el.style.setProperty(prop, strValue);
    }
    return;
  }

  // Semicolon-safe fallback for mock DOM elements exposing only getAttribute/setAttribute('style')
  const existing = el.getAttribute?.('style') || '';
  const entries = new Map();
  for (const part of existing.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    const val = trimmed.slice(colonIdx + 1).trim();
    if (key) {
      entries.set(key.toLowerCase(), { key, value: val });
    }
  }

  entries.set(prop.toLowerCase(), { key: prop, value: strValue });
  const serialized = Array.from(entries.values())
    .map(({ key, value: val }) => `${key}: ${val}`)
    .join('; ');

  el.setAttribute?.('style', serialized ? `${serialized};` : '');
}

/**
 * Injects laser spotlight CSS styles into the document head if not already present.
 *
 * @param {Document|object} [doc=document] - Target document.
 * @returns {Element|null} Injected or existing style element.
 */
export function injectLaserPointerStyles(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc || typeof doc.createElement !== 'function') return null;
  if (doc.getElementById && doc.getElementById('paraslides-laser-spotlight-styles')) {
    return doc.getElementById('paraslides-laser-spotlight-styles');
  }
  const style = doc.createElement('style');
  style.id = 'paraslides-laser-spotlight-styles';
  style.textContent = LASER_POINTER_BASE_STYLES;
  const head = doc.head || doc.body;
  if (head && typeof head.appendChild === 'function') {
    head.appendChild(style);
  }
  return style;
}

/**
 * Attaches the Glowing Laser Spotlight Adapter to a presentation.
 *
 * @param {object} dispatcher - Navigation command dispatcher.
 * @param {Element|object} [container] - Container element to mount spotlight (defaults to doc.body).
 * @param {object} [options={}] - Options.
 * @param {number} [options.size=16] - Laser dot diameter in px.
 * @param {number} [options.glowSpread=14] - Halo glow spread in px.
 * @param {string|null} [options.color=null] - Fixed color override (e.g. '#ff3344'). If null, syncs with active theme hue.
 * @param {object} [options.uiCoordinator] - Optional UI Coordinator Port for pointer tool mutual exclusion.
 * @param {Document|object} [options.document] - Target document override.
 * @param {Window|object} [options.window] - Target window override.
 * @param {boolean} [options.injectStyles=false] - Whether to inject stylesheet into head.
 * @param {(enabled: boolean) => void} [options.onToggle] - Callback on laser enable/disable.
 * @returns {{
 *   toggle: (force?: boolean) => boolean,
 *   enable: () => void,
 *   disable: () => void,
 *   isEnabled: () => boolean,
 *   destroy: () => void
 * } & (() => void)}
 */
export function attachLaserPointer(dispatcher, container = null, options = {}) {
  if (!dispatcher || typeof dispatcher.subscribe !== 'function') {
    throw new TypeError('Dispatcher must provide a subscribe() function.');
  }

  const doc = options.document
    || options.documentRef
    || (container && container.ownerDocument)
    || (typeof document !== 'undefined' ? document : null);
  const win = options.window || options.windowRef || (doc && doc.defaultView) || (typeof window !== 'undefined' ? window : null);
  const parent = container || (doc && doc.body) || null;
  const uiCoordinator = options.uiCoordinator || null;

  const size = typeof options.size === 'number' ? Math.max(1, options.size) : 9;
  const glowSpread = typeof options.glowSpread === 'number' ? Math.max(0, options.glowSpread) : 5;
  const explicitColor = options.color || null;

  if (options.injectStyles) {
    injectLaserPointerStyles(doc);
  }

  // Create or locate laser spotlight element
  let laserEl = (doc && typeof doc.getElementById === 'function') ? doc.getElementById('laser-spotlight') : null;
  let created = false;

  if (!laserEl && doc && typeof doc.createElement === 'function' && parent) {
    laserEl = doc.createElement('aside');
    laserEl.id = 'laser-spotlight';
    laserEl.classList?.add?.('paraslides-laser-spotlight');
    laserEl.setAttribute?.('aria-hidden', 'true');
    laserEl.setAttribute?.('data-mode', 'MAIN');
    laserEl.setAttribute?.('data-paraslides-ui', 'true');
    parent.appendChild(laserEl);
    created = true;
  } else if (laserEl) {
    laserEl.setAttribute?.('data-paraslides-ui', 'true');
  }

  if (laserEl) {
    if (options.size !== undefined) setElementStyleProperty(laserEl, '--laser-size', `${size}px`);
    if (options.glowSpread !== undefined) setElementStyleProperty(laserEl, '--laser-glow', `${glowSpread}px`);
    if (explicitColor) setElementStyleProperty(laserEl, '--laser-current-color', explicitColor);
  }

  let isLaserActive = false;
  let isSuspendedByOverlay = false;
  let lastClientX = null;
  let lastClientY = null;

  function syncVisualState() {
    const visible = isLaserActive && !isSuspendedByOverlay;
    if (laserEl) {
      if (visible) {
        if (lastClientX !== null && lastClientY !== null) {
          const half = size / 2;
          setElementStyleProperty(
            laserEl,
            'transform',
            `translate3d(${lastClientX - half}px, ${lastClientY - half}px, 0)`
          );
        }
        laserEl.classList?.add?.('is-active');
        laserEl.setAttribute?.('data-active', 'true');
      } else {
        laserEl.classList?.remove?.('is-active');
        laserEl.removeAttribute?.('data-active');
      }
    }

    const bodyEl = (doc && doc.body) || (parent && parent.tagName === 'BODY' ? parent : null);
    if (bodyEl) {
      if (visible) {
        bodyEl.classList?.add?.('has-laser-active');
      } else {
        bodyEl.classList?.remove?.('has-laser-active');
      }
    }
  }

  function setLaserActive(active, { fromCoordinator = false } = {}) {
    const nextState = Boolean(active);
    if (isLaserActive === nextState) return;
    isLaserActive = nextState;

    syncVisualState();

    if (!fromCoordinator && uiCoordinator && typeof uiCoordinator.setToolActive === 'function') {
      uiCoordinator.setToolActive('laser', isLaserActive, { exclusiveGroup: 'pointer' });
    }

    if (typeof options.onToggle === 'function') {
      options.onToggle(isLaserActive);
    }
  }

  function toggleLaser(force) {
    const next = force !== undefined ? Boolean(force) : !isLaserActive;
    setLaserActive(next);
    return isLaserActive;
  }

  function handlePointerMove(e) {
    if (!e) return;
    const clientX = e.clientX ?? 0;
    const clientY = e.clientY ?? 0;
    lastClientX = clientX;
    lastClientY = clientY;
    if (!isLaserActive || isSuspendedByOverlay || !laserEl) return;
    const half = size / 2;
    setElementStyleProperty(
      laserEl,
      'transform',
      `translate3d(${clientX - half}px, ${clientY - half}px, 0)`
    );
  }

  // Attach single pointer movement listener on document only (prefer pointermove, fallback to mousemove)
  const moveTarget = (doc && typeof doc.addEventListener === 'function') ? doc : parent;
  const preferPointerMove = !win
    || 'PointerEvent' in win
    || 'onpointermove' in win
    || !('onmousemove' in win);
  const moveEventName = preferPointerMove ? 'pointermove' : 'mousemove';

  if (moveTarget && typeof moveTarget.addEventListener === 'function') {
    moveTarget.addEventListener(moveEventName, handlePointerMove, { passive: true });
  }

  // Subscribe to UI coordinator for mutual exclusion (Laser vs Telestrator) and overlay suspension
  let unsubscribeUI = null;
  if (uiCoordinator && typeof uiCoordinator.subscribe === 'function') {
    unsubscribeUI = uiCoordinator.subscribe((snapshot) => {
      if (!snapshot) return;
      const nextSuspended = Boolean(snapshot.activeOverlay);
      if (nextSuspended !== isSuspendedByOverlay) {
        isSuspendedByOverlay = nextSuspended;
        syncVisualState();
      }
      if (snapshot.activeTools && Object.prototype.hasOwnProperty.call(snapshot.activeTools, 'laser')) {
        const coordActive = Boolean(snapshot.activeTools.laser);
        if (coordActive !== isLaserActive) {
          setLaserActive(coordActive, { fromCoordinator: true });
        }
      }
    });
  }

  // Subscribe to command dispatcher
  let unsubscribe = dispatcher.subscribe((event) => {
    if (!event || typeof event !== 'object') return;

    if (event.feedback?.toggleLaser || event.toggleLaser) {
      toggleLaser();
    }

    const z = typeof event.z === 'number' ? event.z : 0;
    const mode = event.mode || (z === 0 ? MODE_MAIN : MODE_DETOUR);

    if (laserEl) {
      laserEl.setAttribute?.('data-mode', mode === MODE_DETOUR ? 'DETOUR' : 'MAIN');
    }
  });

  const destroy = function destroy() {
    setLaserActive(false);

    if (moveTarget && typeof moveTarget.removeEventListener === 'function') {
      moveTarget.removeEventListener(moveEventName, handlePointerMove);
    }

    if (created && laserEl && laserEl.parentNode) {
      laserEl.parentNode.removeChild(laserEl);
    }

    const bodyEl = (doc && doc.body) || (parent && parent.tagName === 'BODY' ? parent : null);
    if (bodyEl) {
      bodyEl.classList?.remove?.('has-laser-active');
    }

    if (unsubscribeUI) {
      unsubscribeUI();
      unsubscribeUI = null;
    }

    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };

  destroy.toggle = (force) => toggleLaser(force);
  destroy.enable = () => setLaserActive(true);
  destroy.disable = () => setLaserActive(false);
  destroy.isEnabled = () => isLaserActive;
  destroy.destroy = destroy;

  return destroy;
}

export default attachLaserPointer;
