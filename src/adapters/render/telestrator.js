/**
 * @file telestrator.js
 * @description Outbound Ephemeral Fading Telestrator Adapter for paraslides.
 *
 * Provides a zero-dependency, hardware-accelerated HTML5 Canvas overlay for live drawing and annotations.
 * Drawn strokes feature natural quadratic bezier smoothing and smoothly fade away over time
 * (ephemeral fading decay), or can be cleared immediately on command.
 * Toggled via COMMAND_TOGGLE_TELESTRATOR (<kbd>t</kbd>) and cleared via COMMAND_CLEAR_TELESTRATOR (<kbd>c</kbd>).
 */

import { MODE_MAIN, MODE_DETOUR } from '../../core/state.js';

/**
 * Base stylesheet for the Ephemeral Telestrator Canvas overlay.
 * Scoped inside `@layer paraslides-base` so theme tokens on `:root` / `[data-theme]`
 * are never clobbered.
 *
 * @constant {string}
 */
export const TELESTRATOR_BASE_STYLES = `
@layer paraslides-base {
  #telestrator-canvas,
  .paraslides-telestrator-canvas {
    --telestrator-color: var(--accent-main, #A68CD6);
    --telestrator-core: var(--fg-main, #ffffff);
    --telestrator-stroke-width: 3.5px;
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    pointer-events: none;
    z-index: var(--z-telestrator, 1500);
    display: block;
    user-select: none;
    touch-action: none;
  }

  #telestrator-canvas.is-active,
  .paraslides-telestrator-canvas.is-active {
    pointer-events: auto !important;
    cursor: none !important;
  }

  #telestrator-canvas[data-mode="DETOUR"],
  .paraslides-telestrator-canvas[data-mode="DETOUR"] {
    --telestrator-color: var(--accent-detour, #EB9772);
  }

  #telestrator-pointer,
  .paraslides-telestrator-pointer {
    --telestrator-color: var(--accent-main, #A68CD6);
    --telestrator-pointer-size: 14px;
    position: fixed;
    top: 0;
    left: 0;
    width: var(--telestrator-pointer-size, 14px);
    height: var(--telestrator-pointer-size, 14px);
    border-radius: 50%;
    background-color: var(--telestrator-current-color, var(--telestrator-color));
    box-shadow: 0 0 8px var(--telestrator-current-color, var(--telestrator-color)),
                0 0 18px var(--telestrator-current-color, var(--telestrator-color));
    pointer-events: none;
    z-index: var(--z-pointer, 4000);
    transform: translate3d(-100px, -100px, 0);
    opacity: 0;
    transition: opacity 0.15s ease, transform 0.03s ease-out;
    will-change: transform, opacity;
  }

  #telestrator-pointer.is-active,
  .paraslides-telestrator-pointer.is-active {
    opacity: 1;
  }

  #telestrator-pointer[data-mode="DETOUR"],
  .paraslides-telestrator-pointer[data-mode="DETOUR"] {
    --telestrator-current-color: var(--accent-detour, #EB9772);
  }

  body.is-cursor-hidden #telestrator-pointer,
  body[data-cursor-hidden="true"] #telestrator-pointer {
    opacity: 0 !important;
  }

  @media (prefers-reduced-motion: reduce) {
    #telestrator-pointer,
    .paraslides-telestrator-pointer {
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
 * @param {string} prop - CSS property name (e.g., `'transform'` or `'--telestrator-pointer-size'`).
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
 * Injects telestrator CSS styles into the document head if not already present.
 *
 * @param {Document|object} [doc=document] - Target document.
 * @returns {Element|null} Injected or existing style element.
 */
export function injectTelestratorStyles(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc || typeof doc.createElement !== 'function') return null;
  if (doc.getElementById && doc.getElementById('paraslides-telestrator-styles')) {
    return doc.getElementById('paraslides-telestrator-styles');
  }
  const style = doc.createElement('style');
  style.id = 'paraslides-telestrator-styles';
  style.textContent = TELESTRATOR_BASE_STYLES;
  const head = doc.head || doc.body;
  if (head && typeof head.appendChild === 'function') {
    head.appendChild(style);
  }
  return style;
}

/**
 * Attaches the Ephemeral Fading Telestrator Adapter to a presentation.
 *
 * @param {object} dispatcher - Navigation command dispatcher.
 * @param {Element|object} [container] - Container element to mount canvas (defaults to doc.body).
 * @param {object} [options={}] - Options.
 * @param {number} [options.fadeDurationMs=3000] - Duration in ms before strokes fully fade away (0 disables auto-fade).
 * @param {number} [options.strokeWidth=3.5] - Pen stroke thickness in px.
 * @param {number} [options.pointerSize=14] - Cursor tip glowing dot diameter in px.
 * @param {string|null} [options.color=null] - Fixed stroke color override. If null, adopts active presentation accent.
 * @param {() => number} [options.now] - Unified monotonic/epoch clock function (defaults to `() => Date.now()`).
 * @param {object} [options.uiCoordinator] - Optional UI Coordinator Port for pointer tool mutual exclusion.
 * @param {Document|object} [options.document] - Target document override.
 * @param {Window|object} [options.window] - Target window override.
 * @param {boolean} [options.injectStyles=false] - Whether to inject stylesheet into head.
 * @param {(active: boolean) => void} [options.onToggle] - Callback on telestrator mode toggle.
 * @returns {{
 *   toggle: (force?: boolean) => boolean,
 *   enable: () => void,
 *   disable: () => void,
 *   clear: () => void,
 *   isActive: () => boolean,
 *   getStrokeCount: () => number,
 *   destroy: () => void
 * } & (() => void)}
 */
export function attachTelestrator(dispatcher, container = null, options = {}) {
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
  const nowFn = typeof options.now === 'function' ? options.now : () => Date.now();

  const fadeDurationMs = typeof options.fadeDurationMs === 'number' ? Math.max(0, options.fadeDurationMs) : 3000;
  const strokeWidth = typeof options.strokeWidth === 'number' ? Math.max(1, options.strokeWidth) : 3;
  const pointerSize = typeof options.pointerSize === 'number' ? Math.max(4, options.pointerSize) : 14;
  const explicitColor = options.color || null;

  if (options.injectStyles) {
    injectTelestratorStyles(doc);
  }

  // Create or locate canvas element
  let canvas = (doc && typeof doc.getElementById === 'function') ? doc.getElementById('telestrator-canvas') : null;
  let created = false;

  if (!canvas && doc && typeof doc.createElement === 'function' && parent) {
    canvas = doc.createElement('canvas');
    canvas.id = 'telestrator-canvas';
    canvas.classList?.add?.('paraslides-telestrator-canvas');
    canvas.setAttribute?.('aria-hidden', 'true');
    canvas.setAttribute?.('data-mode', 'MAIN');
    canvas.setAttribute?.('data-paraslides-ui', 'true');
    parent.appendChild(canvas);
    created = true;
  } else if (canvas) {
    canvas.setAttribute?.('data-paraslides-ui', 'true');
  }

  // Create or locate pointer element (glowing pen tip dot)
  let pointerEl = (doc && typeof doc.getElementById === 'function') ? doc.getElementById('telestrator-pointer') : null;
  let pointerCreated = false;

  if (!pointerEl && doc && typeof doc.createElement === 'function' && parent) {
    pointerEl = doc.createElement('div');
    pointerEl.id = 'telestrator-pointer';
    pointerEl.classList?.add?.('paraslides-telestrator-pointer');
    pointerEl.setAttribute?.('aria-hidden', 'true');
    pointerEl.setAttribute?.('data-mode', 'MAIN');
    pointerEl.setAttribute?.('data-paraslides-ui', 'true');
    parent.appendChild(pointerEl);
    pointerCreated = true;
  } else if (pointerEl) {
    pointerEl.setAttribute?.('data-paraslides-ui', 'true');
  }

  if (pointerEl) {
    setElementStyleProperty(pointerEl, '--telestrator-pointer-size', `${pointerSize}px`);
    if (explicitColor) {
      setElementStyleProperty(pointerEl, '--telestrator-current-color', explicitColor);
    }
  }

  const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;

  let currentMode = MODE_MAIN;
  let isActive = false;
  let isSuspendedByOverlay = false;
  let isDrawing = false;
  let activePointerId = null;
  let currentStroke = null;
  const strokes = [];
  let animFrameId = null;
  let lastClientX = null;
  let lastClientY = null;
  let cachedCoreColor = null;

  function updatePointerPosition(e) {
    if (!e) return;
    const clientX = e.clientX ?? 0;
    const clientY = e.clientY ?? 0;
    lastClientX = clientX;
    lastClientY = clientY;
    if (!isActive || isSuspendedByOverlay || !pointerEl) return;
    const half = pointerSize / 2;
    setElementStyleProperty(
      pointerEl,
      'transform',
      `translate3d(${clientX - half}px, ${clientY - half}px, 0)`
    );
  }

  function handleDocumentPointerMove(e) {
    // Avoid double-updating pointer position when event bubbled from active canvas
    if (e && e.target === canvas && isActive) return;
    updatePointerPosition(e);
  }

  function getStrokeColor() {
    if (explicitColor) return explicitColor;
    const computedView = (doc && doc.defaultView) || win;
    if (computedView && typeof computedView.getComputedStyle === 'function' && canvas) {
      try {
        const style = computedView.getComputedStyle(canvas);
        const computed = style.getPropertyValue('--telestrator-color').trim();
        if (computed) return computed;
      } catch {
        // Fallback
      }
    }
    return currentMode === MODE_DETOUR ? '#EB9772' : '#A68CD6';
  }

  function refreshCoreColor() {
    const computedView = (doc && doc.defaultView) || win;
    if (computedView && typeof computedView.getComputedStyle === 'function' && canvas) {
      try {
        const style = computedView.getComputedStyle(canvas);
        const core = style.getPropertyValue('--telestrator-core').trim()
          || style.getPropertyValue('--fg-main').trim();
        if (core) {
          cachedCoreColor = core;
          return core;
        }
      } catch {
        // Fallback
      }
    }
    cachedCoreColor = '#ffffff';
    return cachedCoreColor;
  }

  function getCoreColor() {
    return cachedCoreColor || refreshCoreColor();
  }

  function onAnimationFrame() {
    animFrameId = null;
    renderStrokes(nowFn());
  }

  function renderStrokes(now = nowFn()) {
    if (!canvas || !ctx) return;
    const width = (win && win.innerWidth) || 1920;
    const height = (win && win.innerHeight) || 1080;

    if (typeof ctx.clearRect === 'function') {
      ctx.clearRect(0, 0, width, height);
    }

    let hasFadingStrokes = false;
    const coreColor = getCoreColor();

    for (let i = strokes.length - 1; i >= 0; i--) {
      const stroke = strokes[i];
      if (!stroke.points || stroke.points.length === 0) {
        strokes.splice(i, 1);
        continue;
      }

      // Calculate stroke alpha decay using unified clock epoch
      let alpha = 1;
      if (fadeDurationMs > 0 && stroke.endTime !== null) {
        const age = Math.max(0, now - stroke.endTime);
        const progress = Math.min(1, age / fadeDurationMs);
        // Ease-out curve for smooth, organic phosphor dissolve
        alpha = Math.max(0, Math.pow(1 - progress, 1.4));
      }

      if (alpha <= 0.005) {
        // Stroke has completely faded away; prune it to free memory
        strokes.splice(i, 1);
        continue;
      }

      if (fadeDurationMs > 0 && stroke.endTime !== null) {
        hasFadingStrokes = true;
      }

      const points = stroke.points;
      const buildPath = () => {
        ctx.beginPath?.();
        if (points.length === 1) {
          ctx.moveTo?.(points[0].x, points[0].y);
          ctx.lineTo?.(points[0].x + 0.1, points[0].y + 0.1);
        } else if (points.length === 2) {
          ctx.moveTo?.(points[0].x, points[0].y);
          ctx.lineTo?.(points[1].x, points[1].y);
        } else {
          ctx.moveTo?.(points[0].x, points[0].y);
          for (let j = 1; j < points.length - 1; j++) {
            const xc = (points[j].x + points[j + 1].x) / 2;
            const yc = (points[j].y + points[j + 1].y) / 2;
            ctx.quadraticCurveTo?.(points[j].x, points[j].y, xc, yc);
          }
          const last = points[points.length - 1];
          ctx.lineTo?.(last.x, last.y);
        }
      };

      ctx.save?.();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Pass 1: Glowing outer halo / aura
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      if (ctx.shadowBlur !== undefined) {
        ctx.shadowColor = stroke.color;
        ctx.shadowBlur = Math.round(14 * alpha);
      }
      buildPath();
      ctx.stroke?.();

      // Pass 2: Theme-legible core beam
      if (ctx.shadowBlur !== undefined) {
        ctx.shadowBlur = 0;
      }
      ctx.strokeStyle = stroke.coreColor || coreColor;
      ctx.lineWidth = Math.max(1, stroke.width * 0.35);
      ctx.globalAlpha = alpha * 0.85;
      buildPath();
      ctx.stroke?.();

      ctx.restore?.();
    }

    // Continue rAF loop strictly while fading strokes remain
    if (hasFadingStrokes && fadeDurationMs > 0) {
      if (animFrameId === null && win && typeof win.requestAnimationFrame === 'function') {
        animFrameId = win.requestAnimationFrame(onAnimationFrame);
      }
    } else if (animFrameId !== null && win && typeof win.cancelAnimationFrame === 'function') {
      win.cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
  }

  function startAnimationLoop() {
    if (fadeDurationMs <= 0) return;
    if (animFrameId === null && win && typeof win.requestAnimationFrame === 'function') {
      animFrameId = win.requestAnimationFrame(onAnimationFrame);
    }
  }

  function resizeCanvas() {
    if (!canvas) return;
    const width = (win && win.innerWidth) || 1920;
    const height = (win && win.innerHeight) || 1080;
    const dpr = (win && win.devicePixelRatio) || 1;

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    if (ctx) {
      if (typeof ctx.setTransform === 'function') {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      } else if (typeof ctx.scale === 'function') {
        ctx.scale(dpr, dpr);
      }
    }

    if (strokes.length > 0) {
      renderStrokes(nowFn());
    }
  }

  resizeCanvas();

  function handlePointerDown(e) {
    if (!isActive || isSuspendedByOverlay) return;
    // Ignore non-primary mouse buttons (e.g. right-click)
    if (e && typeof e.button === 'number' && e.button !== 0) return;
    updatePointerPosition(e);
    isDrawing = true;
    activePointerId = e && typeof e.pointerId === 'number' ? e.pointerId : null;
    if (activePointerId !== null && canvas && typeof canvas.setPointerCapture === 'function') {
      try {
        canvas.setPointerCapture(activePointerId);
      } catch {
        // Ignore synthetic/detached pointer capture errors
      }
    }
    const clientX = e.clientX ?? 0;
    const clientY = e.clientY ?? 0;
    const now = nowFn();

    currentStroke = {
      startTime: now,
      endTime: null,
      color: getStrokeColor(),
      coreColor: refreshCoreColor(),
      width: strokeWidth,
      points: [{ x: clientX, y: clientY, time: now }]
    };
    strokes.push(currentStroke);
    renderStrokes(now);
  }

  function handlePointerMove(e) {
    if (!isActive || isSuspendedByOverlay) return;
    updatePointerPosition(e);
    if (!isDrawing || !currentStroke) return;
    const clientX = e.clientX ?? 0;
    const clientY = e.clientY ?? 0;
    const now = nowFn();

    currentStroke.points.push({ x: clientX, y: clientY, time: now });
    renderStrokes(now);
  }

  function handlePointerUp(e) {
    if (!isDrawing) return;
    if (activePointerId !== null && canvas && typeof canvas.releasePointerCapture === 'function') {
      try {
        canvas.releasePointerCapture(activePointerId);
      } catch {
        // Ignore if not captured
      }
    }
    activePointerId = null;
    isDrawing = false;
    const now = nowFn();
    if (currentStroke) {
      currentStroke.endTime = now;
      currentStroke = null;
    }
    renderStrokes(now);
    startAnimationLoop();
  }

  function clearAllStrokes() {
    strokes.length = 0;
    currentStroke = null;
    isDrawing = false;
    if (animFrameId !== null && win && typeof win.cancelAnimationFrame === 'function') {
      win.cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    const width = (win && win.innerWidth) || 1920;
    const height = (win && win.innerHeight) || 1080;
    if (ctx && typeof ctx.clearRect === 'function') {
      ctx.clearRect(0, 0, width, height);
    }
  }

  function syncVisualState() {
    const interactive = isActive && !isSuspendedByOverlay;
    if (canvas) {
      if (interactive) {
        canvas.classList?.add?.('is-active');
        canvas.setAttribute?.('data-active', 'true');
      } else {
        canvas.classList?.remove?.('is-active');
        canvas.removeAttribute?.('data-active');
        if (activePointerId !== null && canvas && typeof canvas.releasePointerCapture === 'function') {
          try {
            canvas.releasePointerCapture(activePointerId);
          } catch {
            // Ignore if not captured
          }
        }
        isDrawing = false;
        activePointerId = null;
        if (currentStroke) {
          currentStroke.endTime = nowFn();
          currentStroke = null;
          startAnimationLoop();
        }
      }
    }

    if (pointerEl) {
      if (interactive) {
        if (lastClientX !== null && lastClientY !== null) {
          const half = pointerSize / 2;
          setElementStyleProperty(
            pointerEl,
            'transform',
            `translate3d(${lastClientX - half}px, ${lastClientY - half}px, 0)`
          );
        }
        pointerEl.classList?.add?.('is-active');
        pointerEl.setAttribute?.('data-active', 'true');
      } else {
        pointerEl.classList?.remove?.('is-active');
        pointerEl.removeAttribute?.('data-active');
      }
    }
  }

  function setTelestratorActive(active, { fromCoordinator = false } = {}) {
    const next = Boolean(active);
    if (isActive === next) return;
    isActive = next;
    cachedCoreColor = null;

    syncVisualState();

    if (!fromCoordinator && uiCoordinator && typeof uiCoordinator.setToolActive === 'function') {
      uiCoordinator.setToolActive('telestrator', isActive, { exclusiveGroup: 'pointer' });
    }

    if (typeof options.onToggle === 'function') {
      options.onToggle(isActive);
    }
  }

  function toggleTelestrator(force) {
    const next = force !== undefined ? Boolean(force) : !isActive;
    setTelestratorActive(next);
    return isActive;
  }

  // Pointer drawing event listeners on canvas
  if (canvas && typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('pointercancel', handlePointerUp);
  }

  // Attach single pointer movement listener on document only (prefer pointermove, fallback to mousemove)
  const moveTarget = (doc && typeof doc.addEventListener === 'function') ? doc : parent;
  const preferPointerMove = !win
    || 'PointerEvent' in win
    || 'onpointermove' in win
    || !('onmousemove' in win);
  const moveEventName = preferPointerMove ? 'pointermove' : 'mousemove';

  if (moveTarget && typeof moveTarget.addEventListener === 'function') {
    moveTarget.addEventListener(moveEventName, handleDocumentPointerMove, { passive: true });
  }

  // Window resize & pointerup fallback listeners (prevents stuck drawing if released outside viewport)
  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener('resize', resizeCanvas);
    win.addEventListener('pointerup', handlePointerUp);
    win.addEventListener('pointercancel', handlePointerUp);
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
      if (snapshot.activeTools && Object.prototype.hasOwnProperty.call(snapshot.activeTools, 'telestrator')) {
        const coordActive = Boolean(snapshot.activeTools.telestrator);
        if (coordActive !== isActive) {
          setTelestratorActive(coordActive, { fromCoordinator: true });
        }
      }
    });
  }

  // Subscribe to command dispatcher
  let unsubscribe = dispatcher.subscribe((event) => {
    if (!event || typeof event !== 'object') return;

    if (event.feedback?.toggleTelestrator || event.toggleTelestrator) {
      toggleTelestrator();
    }

    if (event.feedback?.clearTelestrator || event.clearTelestrator) {
      clearAllStrokes();
    }

    const z = typeof event.z === 'number' ? event.z : 0;
    currentMode = event.mode || (z === 0 ? MODE_MAIN : MODE_DETOUR);
    cachedCoreColor = null;

    if (canvas) {
      canvas.setAttribute?.('data-mode', currentMode);
    }
    if (pointerEl) {
      pointerEl.setAttribute?.('data-mode', currentMode);
    }
  });

  const destroy = function destroy() {
    setTelestratorActive(false);
    clearAllStrokes();

    if (canvas && typeof canvas.removeEventListener === 'function') {
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('pointercancel', handlePointerUp);
    }

    if (moveTarget && typeof moveTarget.removeEventListener === 'function') {
      moveTarget.removeEventListener(moveEventName, handleDocumentPointerMove);
    }

    if (win && typeof win.removeEventListener === 'function') {
      win.removeEventListener('resize', resizeCanvas);
      win.removeEventListener('pointerup', handlePointerUp);
      win.removeEventListener('pointercancel', handlePointerUp);
    }

    if (created && canvas && canvas.parentNode) {
      canvas.parentNode.removeChild(canvas);
    }

    if (pointerCreated && pointerEl && pointerEl.parentNode) {
      pointerEl.parentNode.removeChild(pointerEl);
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

  destroy.toggle = (force) => toggleTelestrator(force);
  destroy.enable = () => setTelestratorActive(true);
  destroy.disable = () => setTelestratorActive(false);
  destroy.clear = clearAllStrokes;
  destroy.isActive = () => isActive;
  destroy.getStrokeCount = () => strokes.length;
  destroy.destroy = destroy;

  return destroy;
}

export default attachTelestrator;
