/**
 * @file touch.js
 * @description Inbound Touch & Swipe Navigation Adapter for paraslides.
 *
 * Translates single-finger touch swipe gestures on the presentation viewport
 * into canonical Inbound Port navigation commands:
 * - Swipe left  -> COMMAND_MOVE_RIGHT (next page / next detour / section wrap)
 * - Swipe right -> COMMAND_MOVE_LEFT  (prev page / prev detour / section wrap)
 * - Swipe up    -> COMMAND_MOVE_DOWN  (next section, only at bottom scroll edge)
 * - Swipe down  -> COMMAND_MOVE_UP    (prev section, only at top scroll edge)
 *
 * Respects scroll boundaries inside tall slides, horizontally scrollable code/
 * math/table blocks, multi-touch pinch-zoom, interactive controls, open modal
 * overlays (via UI Coordinator), and active drawing tools (Telestrator).
 *
 * Pure browser-native ES module with zero external runtime dependencies.
 */

import {
  COMMAND_MOVE_LEFT,
  COMMAND_MOVE_RIGHT,
  COMMAND_MOVE_UP,
  COMMAND_MOVE_DOWN
} from '../../ports/input.js';

const DEFAULT_SWIPE_THRESHOLD_PX = 48;
const DEFAULT_MAX_SWIPE_DURATION_MS = 800;
const HORIZONTAL_DOMINANCE_RATIO = 1.2;
const VERTICAL_DOMINANCE_RATIO = 1.4;
const SCROLL_EDGE_TOLERANCE_PX = 4;

const INTERACTIVE_TAGS = new Set(['A', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'LABEL']);

/**
 * Checks whether a touch started on or inside an interactive UI control or HUD chrome.
 *
 * @private
 * @param {Element|object|null} node
 * @param {Element|object|null} boundary
 * @returns {boolean}
 */
function isInteractiveTarget(node, boundary) {
  let current = node;
  while (current && current !== boundary) {
    const tag = typeof current.tagName === 'string' ? current.tagName.toUpperCase() : '';
    if (INTERACTIVE_TAGS.has(tag)) return true;
    const role = typeof current.getAttribute === 'function' ? current.getAttribute('role') : null;
    if (role === 'button' || role === 'link' || role === 'tab' || role === 'slider') return true;
    if (typeof current.getAttribute === 'function' && current.getAttribute('data-paraslides-ui') === 'true') {
      return true;
    }
    if (current.isContentEditable || (typeof current.getAttribute === 'function' && current.getAttribute('contenteditable') === 'true')) {
      return true;
    }
    current = current.parentElement || current.parentNode || null;
  }
  return false;
}

/**
 * Checks whether an element is a structural deck container that must never be
 * treated as an inner scrollable widget (siblings sit offscreen via transforms,
 * inflating `scrollWidth`/`scrollHeight` even though the container isn't scrolled).
 *
 * @private
 * @param {Element|object|null} el
 * @returns {boolean}
 */
function isDeckStructureContainer(el) {
  if (!el) return false;
  if (el.id === 'deck') return true;
  if (el.classList && typeof el.classList.contains === 'function') {
    return el.classList.contains('deck-section') || el.classList.contains('deck-page');
  }
  const cls = typeof el.className === 'string' ? el.className : '';
  return /\b(deck-section|deck-page)\b/.test(cls);
}

/**
 * Checks whether an element is a `.slide` container.
 *
 * @private
 * @param {Element|object|null} el
 * @returns {boolean}
 */
function isSlideElement(el) {
  if (!el) return false;
  if (el.classList && typeof el.classList.contains === 'function') {
    return el.classList.contains('slide');
  }
  const cls = typeof el.className === 'string' ? el.className : '';
  return /\bslide\b/.test(cls);
}

/**
 * Reads computed overflow property when running in a real browser DOM.
 * Returns `null` in headless mock DOMs without `getComputedStyle`.
 *
 * @private
 * @param {Element|object|null} el
 * @param {'overflowX'|'overflowY'} prop
 * @returns {string|null}
 */
function getComputedOverflow(el, prop) {
  const view = el?.ownerDocument?.defaultView || (typeof globalThis.getComputedStyle === 'function' ? globalThis : null);
  if (!view || typeof view.getComputedStyle !== 'function') {
    return null;
  }
  try {
    const style = view.getComputedStyle(el);
    return style && typeof style[prop] === 'string' ? style[prop] : null;
  } catch {
    return null;
  }
}

/**
 * Finds the nearest genuinely horizontally scrollable ancestor INSIDE a slide
 * (e.g. `<pre>`, `.axis-diagram`, `.math-formula`) between `node` and `boundary`.
 * Stops at `.slide` / `.deck-page` / `.deck-section` so offscreen transformed
 * sibling slides never falsely inflate `scrollWidth` and block left swipes.
 *
 * @private
 * @param {Element|object|null} node
 * @param {Element|object|null} boundary
 * @returns {Element|object|null}
 */
function findHorizontalScrollAncestor(node, boundary) {
  let current = node;
  while (current && current !== boundary) {
    if (isSlideElement(current) || isDeckStructureContainer(current)) {
      return null;
    }
    const sw = typeof current.scrollWidth === 'number' ? current.scrollWidth : 0;
    const cw = typeof current.clientWidth === 'number' ? current.clientWidth : 0;
    if (cw > 0 && sw > cw + 2) {
      const ovX = getComputedOverflow(current, 'overflowX');
      if (ovX === null || ovX === 'auto' || ovX === 'scroll') {
        return current;
      }
    }
    current = current.parentElement || current.parentNode || null;
  }
  return null;
}

/**
 * Finds the nearest genuinely vertically scrollable slide/container ancestor
 * between `node` and `boundary`, stopping before `.deck-page` / `.deck-section`.
 *
 * @private
 * @param {Element|object|null} node
 * @param {Element|object|null} boundary
 * @returns {Element|object|null}
 */
function findVerticalScrollAncestor(node, boundary) {
  let current = node;
  while (current && current !== boundary) {
    if (isDeckStructureContainer(current)) {
      return null;
    }
    const sh = typeof current.scrollHeight === 'number' ? current.scrollHeight : 0;
    const ch = typeof current.clientHeight === 'number' ? current.clientHeight : 0;
    if (ch > 0 && sh > ch + SCROLL_EDGE_TOLERANCE_PX) {
      const ovY = getComputedOverflow(current, 'overflowY');
      if (ovY === null || ovY === 'auto' || ovY === 'scroll') {
        return current;
      }
    }
    if (isSlideElement(current)) {
      return null;
    }
    current = current.parentElement || current.parentNode || null;
  }
  return null;
}

/**
 * Determines whether a horizontally scrollable container can scroll in the gesture direction.
 *
 * @private
 * @param {Element|object|null} el
 * @param {number} dx - Horizontal delta (`endX - startX`). Negative = swipe left (scroll right).
 * @param {number} startScrollLeft
 * @returns {boolean}
 */
function shouldYieldToHorizontalScroll(el, dx, startScrollLeft) {
  if (!el) return false;
  const scrollLeft = typeof el.scrollLeft === 'number' ? el.scrollLeft : 0;
  const scrollWidth = typeof el.scrollWidth === 'number' ? el.scrollWidth : 0;
  const clientWidth = typeof el.clientWidth === 'number' ? el.clientWidth : 0;

  if (Math.abs(scrollLeft - startScrollLeft) > SCROLL_EDGE_TOLERANCE_PX) {
    return true;
  }

  // Swiping left scrolls content right (scrollLeft increases toward maxScroll)
  if (dx < 0) {
    return startScrollLeft + clientWidth < scrollWidth - SCROLL_EDGE_TOLERANCE_PX;
  }
  // Swiping right scrolls content left (scrollLeft decreases toward 0)
  return startScrollLeft > SCROLL_EDGE_TOLERANCE_PX;
}

/**
 * Determines whether a vertical swipe should yield to native vertical slide scrolling.
 *
 * @private
 * @param {Element|object|null} el
 * @param {number} dy - Vertical delta (`endY - startY`). Negative = swipe up (scroll down).
 * @param {number} startScrollTop
 * @returns {boolean}
 */
function shouldYieldToVerticalScroll(el, dy, startScrollTop) {
  if (!el) return false;
  const scrollTop = typeof el.scrollTop === 'number' ? el.scrollTop : 0;
  const scrollHeight = typeof el.scrollHeight === 'number' ? el.scrollHeight : 0;
  const clientHeight = typeof el.clientHeight === 'number' ? el.clientHeight : 0;

  if (Math.abs(scrollTop - startScrollTop) > SCROLL_EDGE_TOLERANCE_PX) {
    return true;
  }

  // Swiping up advances downward only if already at bottom edge
  if (dy < 0) {
    return startScrollTop + clientHeight < scrollHeight - SCROLL_EDGE_TOLERANCE_PX;
  }
  // Swiping down moves upward only if already at top edge
  return startScrollTop > SCROLL_EDGE_TOLERANCE_PX;
}

/**
 * Attaches the Touch/Swipe Inbound Adapter to a presentation deck or viewport target.
 *
 * @param {object} dispatcher - Inbound command dispatcher implementing `dispatch(command, payload?)`.
 * @param {EventTarget|Element|object} target - Element receiving touch events (typically `#deck`).
 * @param {object} [options={}] - Configuration options.
 * @param {number} [options.swipeThresholdPx=48] - Minimum distance in px to recognize a swipe.
 * @param {boolean} [options.verticalSwipe=true] - Enable vertical swipe for section switching at scroll edges.
 * @param {number} [options.maxSwipeDurationMs=800] - Maximum swipe duration in ms (0 disables duration cap).
 * @param {object|null} [options.uiCoordinator=null] - UI Coordinator for overlay & tool suspension checks.
 * @param {() => number} [options.now] - Optional clock function (for deterministic testing).
 * @returns {(() => void) & { destroy: () => void, detach: () => void }} Detach handle.
 */
export function attachTouchAdapter(dispatcher, target, options = {}) {
  if (!dispatcher || typeof dispatcher.dispatch !== 'function') {
    throw new TypeError('Dispatcher must implement a dispatch() function.');
  }
  if (!target || typeof target.addEventListener !== 'function' || typeof target.removeEventListener !== 'function') {
    throw new TypeError('Target must implement addEventListener and removeEventListener.');
  }

  const swipeThresholdPx = typeof options.swipeThresholdPx === 'number'
    && Number.isFinite(options.swipeThresholdPx)
    && options.swipeThresholdPx >= 10
    ? options.swipeThresholdPx
    : DEFAULT_SWIPE_THRESHOLD_PX;

  const verticalSwipe = options.verticalSwipe !== false;

  const maxSwipeDurationMs = typeof options.maxSwipeDurationMs === 'number'
    && Number.isFinite(options.maxSwipeDurationMs)
    && options.maxSwipeDurationMs >= 0
    ? options.maxSwipeDurationMs
    : DEFAULT_MAX_SWIPE_DURATION_MS;

  const uiCoordinator = options.uiCoordinator || null;
  const nowFn = typeof options.now === 'function' ? options.now : () => Date.now();

  let tracking = null;
  let detached = false;

  function isInputBlocked() {
    if (uiCoordinator) {
      if (typeof uiCoordinator.isInputSuspended === 'function' && uiCoordinator.isInputSuspended()) {
        return true;
      }
      if (typeof uiCoordinator.isToolActive === 'function' && uiCoordinator.isToolActive('telestrator')) {
        return true;
      }
    }
    return false;
  }

  function handleTouchStart(event) {
    if (detached || !event) return;
    if (isInputBlocked()) {
      tracking = null;
      return;
    }

    const touches = event.touches;
    if (!touches || touches.length !== 1) {
      tracking = null;
      return;
    }

    if (isInteractiveTarget(event.target, target)) {
      tracking = null;
      return;
    }

    const touch = touches[0];
    if (!touch || typeof touch.clientX !== 'number' || typeof touch.clientY !== 'number') {
      tracking = null;
      return;
    }

    const hScrollEl = findHorizontalScrollAncestor(event.target, target);
    const vScrollEl = findVerticalScrollAncestor(event.target, target);

    tracking = {
      id: touch.identifier ?? 0,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: nowFn(),
      hScrollEl,
      startScrollLeft: hScrollEl && typeof hScrollEl.scrollLeft === 'number' ? hScrollEl.scrollLeft : 0,
      vScrollEl,
      startScrollTop: vScrollEl && typeof vScrollEl.scrollTop === 'number' ? vScrollEl.scrollTop : 0,
      multiTouch: false
    };
  }

  function handleTouchMove(event) {
    if (!tracking || !event) return;
    if (event.touches && event.touches.length > 1) {
      tracking.multiTouch = true;
    }
  }

  function handleTouchCancel() {
    tracking = null;
  }

  function handleTouchEnd(event) {
    if (detached || !tracking || !event) {
      tracking = null;
      return;
    }

    const current = tracking;
    tracking = null;

    if (current.multiTouch || isInputBlocked()) {
      return;
    }

    const changed = event.changedTouches;
    if (!changed || changed.length === 0) {
      return;
    }

    let touch = changed[0];
    for (let i = 0; i < changed.length; i++) {
      if ((changed[i]?.identifier ?? 0) === current.id) {
        touch = changed[i];
        break;
      }
    }

    if (!touch || typeof touch.clientX !== 'number' || typeof touch.clientY !== 'number') {
      return;
    }

    const elapsed = nowFn() - current.startTime;
    if (maxSwipeDurationMs > 0 && elapsed > maxSwipeDurationMs) {
      return;
    }

    const dx = touch.clientX - current.startX;
    const dy = touch.clientY - current.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    // Horizontal swipe -> next/previous column (or detour slide)
    if (absX >= swipeThresholdPx && absX >= absY * HORIZONTAL_DOMINANCE_RATIO) {
      if (shouldYieldToHorizontalScroll(current.hScrollEl, dx, current.startScrollLeft)) {
        return;
      }
      dispatcher.dispatch(dx < 0 ? COMMAND_MOVE_RIGHT : COMMAND_MOVE_LEFT);
      return;
    }

    // Vertical swipe -> next/previous row (only when slide is at scroll edge)
    if (verticalSwipe && absY >= swipeThresholdPx && absY >= absX * VERTICAL_DOMINANCE_RATIO) {
      if (shouldYieldToVerticalScroll(current.vScrollEl, dy, current.startScrollTop)) {
        return;
      }
      dispatcher.dispatch(dy < 0 ? COMMAND_MOVE_DOWN : COMMAND_MOVE_UP);
    }
  }

  const passiveOpts = { passive: true };
  target.addEventListener('touchstart', handleTouchStart, passiveOpts);
  target.addEventListener('touchmove', handleTouchMove, passiveOpts);
  target.addEventListener('touchend', handleTouchEnd, passiveOpts);
  target.addEventListener('touchcancel', handleTouchCancel, passiveOpts);

  const detach = function detach() {
    if (detached) return;
    detached = true;
    tracking = null;
    target.removeEventListener('touchstart', handleTouchStart, passiveOpts);
    target.removeEventListener('touchmove', handleTouchMove, passiveOpts);
    target.removeEventListener('touchend', handleTouchEnd, passiveOpts);
    target.removeEventListener('touchcancel', handleTouchCancel, passiveOpts);
  };

  detach.destroy = detach;
  detach.detach = detach;
  return detach;
}

export default attachTouchAdapter;
