/**
 * @file vim-keys.js
 * @description Inbound Keyboard Input Adapter (Vim & Arrow Key Navigation).
 *
 * Listens for keyboard events on a target (e.g. window or container) and maps
 * composable Vim, Arrow, Chrome, and Presenter keybinding presets to abstract
 * commands accepted by the NavigationCommandPort dispatcher.
 * Pure ES module with zero external runtime dependencies.
 */

import {
  COMMAND_MOVE_LEFT,
  COMMAND_MOVE_RIGHT,
  COMMAND_MOVE_UP,
  COMMAND_MOVE_DOWN,
  COMMAND_ENTER_DETOUR,
  COMMAND_EXIT_DETOUR,
  COMMAND_RESET_DETOUR_MEMORY,
  COMMAND_JUMP_START,
  COMMAND_JUMP_END,
  COMMAND_TOGGLE_MAP,
  COMMAND_TOGGLE_MENU,
  COMMAND_TOGGLE_HELP,
  COMMAND_NEXT_SLIDE,
  COMMAND_JUMP_TOP_ROW,
  COMMAND_JUMP_BOTTOM_ROW,
  COMMAND_JUMP_ROW,
  COMMAND_TOGGLE_FULLSCREEN,
  COMMAND_TOGGLE_HUD,
  COMMAND_TOGGLE_ORB,
  COMMAND_TOGGLE_LASER,
  COMMAND_TOGGLE_TELESTRATOR,
  COMMAND_CLEAR_TELESTRATOR
} from '../../ports/input.js';

import { createKeySequenceBuffer } from './key-sequence.js';

/**
 * Core Vim spatial navigation keybindings.
 * @constant {Readonly<Record<string, string>>}
 */
export const NAV_VIM_BINDINGS = Object.freeze({
  h: COMMAND_MOVE_LEFT,
  j: COMMAND_MOVE_DOWN,
  k: COMMAND_MOVE_UP,
  l: COMMAND_MOVE_RIGHT,
  i: COMMAND_ENTER_DETOUR,
  I: COMMAND_RESET_DETOUR_MEMORY,
  o: COMMAND_EXIT_DETOUR,
  '0': COMMAND_JUMP_START,
  $: COMMAND_JUMP_END,
  G: COMMAND_JUMP_BOTTOM_ROW,
  Escape: COMMAND_EXIT_DETOUR,
  ' ': COMMAND_NEXT_SLIDE,
  Enter: COMMAND_NEXT_SLIDE
});

/**
 * Standard directional arrow keybindings.
 * @constant {Readonly<Record<string, string>>}
 */
export const NAV_ARROW_BINDINGS = Object.freeze({
  ArrowLeft: COMMAND_MOVE_LEFT,
  ArrowRight: COMMAND_MOVE_RIGHT,
  ArrowUp: COMMAND_MOVE_UP,
  ArrowDown: COMMAND_MOVE_DOWN
});

/**
 * Presentation chrome, overlay, and HUD toggle keybindings.
 * @constant {Readonly<Record<string, string>>}
 */
export const CHROME_BINDINGS = Object.freeze({
  m: COMMAND_TOGGLE_MAP,
  M: COMMAND_TOGGLE_MENU,
  ':': COMMAND_TOGGLE_MENU,
  '?': COMMAND_TOGGLE_HELP,
  f: COMMAND_TOGGLE_FULLSCREEN,
  b: COMMAND_TOGGLE_HUD,
  B: COMMAND_TOGGLE_ORB
});

/**
 * Live presenter tool keybindings (laser spotlight and telestrator).
 * @constant {Readonly<Record<string, string>>}
 */
export const PRESENTER_BINDINGS = Object.freeze({
  p: COMMAND_TOGGLE_LASER,
  t: COMMAND_TOGGLE_TELESTRATOR,
  c: COMMAND_CLEAR_TELESTRATOR
});

/**
 * Registry of named composable keybinding presets.
 * @constant {Readonly<Record<string, Readonly<Record<string, string>>>>}
 */
export const KEY_BINDING_PRESETS = Object.freeze({
  vim: NAV_VIM_BINDINGS,
  arrows: NAV_ARROW_BINDINGS,
  chrome: CHROME_BINDINGS,
  presenter: PRESENTER_BINDINGS
});

const DEFAULT_PRESET_NAMES = Object.freeze(['vim', 'arrows', 'chrome', 'presenter']);

/**
 * Composes keybinding presets and optional overrides into a frozen binding map.
 * Setting an override value to `null`, `undefined`, or `false` unbinds that key.
 *
 * @param {Array<string|Record<string, string>>} [presets] - Preset names or binding maps (defaults to all 4 presets).
 * @param {Record<string, string|null|false>} [overrides] - Custom bindings to merge or unbind.
 * @param {boolean} [replaceBindings=false] - If true, skips presets and uses only `overrides`.
 * @returns {Readonly<Record<string, string>>} Frozen composed keybinding dictionary.
 */
const DANGEROUS_BINDING_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function composeKeyBindings(presets = DEFAULT_PRESET_NAMES, overrides = null, replaceBindings = false) {
  const result = {};

  if (!replaceBindings) {
    const presetList = Array.isArray(presets) ? presets : DEFAULT_PRESET_NAMES;
    for (const entry of presetList) {
      if (typeof entry === 'string') {
        if (Object.prototype.hasOwnProperty.call(KEY_BINDING_PRESETS, entry)) {
          Object.assign(result, KEY_BINDING_PRESETS[entry]);
        }
      } else if (entry && typeof entry === 'object') {
        for (const [k, v] of Object.entries(entry)) {
          if (!DANGEROUS_BINDING_KEYS.has(k)) {
            result[k] = v;
          }
        }
      }
    }
  }

  if (overrides && typeof overrides === 'object') {
    for (const [key, value] of Object.entries(overrides)) {
      if (DANGEROUS_BINDING_KEYS.has(key)) continue;
      if (value === null || value === undefined || value === false) {
        delete result[key];
      } else {
        result[key] = value;
      }
    }
  }

  return Object.freeze(result);
}

/**
 * Standard combined key-to-command mappings specified in DOMAIN_SPEC.md and ROADMAP.md.
 *
 * @constant {Readonly<Record<string, string>>}
 */
export const KEY_BINDINGS = composeKeyBindings();

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * Determines whether a single-character key can naturally be produced while Shift is held
 * (uppercase ASCII letters and non-alphanumeric symbols excluding Space).
 * Prevents accidental Shift chords on named keys (`Shift+ArrowLeft`) or lowercase letters (`Shift+h`).
 *
 * @param {string} key
 * @returns {boolean}
 */
function isShiftedPrintableKey(key) {
  if (typeof key !== 'string' || key.length !== 1) {
    return false;
  }
  return !/^[a-z0-9 ]$/.test(key);
}

/**
 * Checks whether a command is a toggle or clear command that should ignore auto-repeat keydown events.
 *
 * @param {string|{type: string}} command
 * @returns {boolean}
 */
function isToggleOrClearCommand(command) {
  const cmdType = typeof command === 'string'
    ? command
    : (command && typeof command === 'object' ? command.type : '');
  return typeof cmdType === 'string' && (cmdType.startsWith('TOGGLE_') || cmdType.startsWith('CLEAR_'));
}

function isMapOverlayOpen(target) {
  const doc = (target && target.document)
    || (target && target.ownerDocument)
    || (typeof document !== 'undefined' ? document : null);
  if (doc && typeof doc.querySelector === 'function') {
    const overlay = doc.querySelector('#paraslides-map, .paraslides-map-overlay, #paraslides-menu');
    if (overlay && (overlay.classList?.contains?.('is-open') || overlay.getAttribute?.('data-open') === 'true')) {
      return true;
    }
    const menu = doc.querySelector('#paraslides-menu');
    if (menu && (menu.classList?.contains?.('is-open') || menu.getAttribute?.('data-open') === 'true')) {
      return true;
    }
  }
  return false;
}

const INTERACTIVE_CONTROL_SELECTOR = 'button, a[href], summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"]';

function isInteractiveControl(element) {
  if (!element || typeof element !== 'object') return false;
  const tagName = element.tagName ? String(element.tagName).toUpperCase() : '';
  if (tagName === 'BUTTON' || tagName === 'SUMMARY') return true;
  if (tagName === 'A' && typeof element.getAttribute === 'function' && element.getAttribute('href') !== null) {
    return true;
  }
  if (typeof element.getAttribute === 'function') {
    const role = (element.getAttribute('role') || '').toLowerCase();
    if (role === 'button' || role === 'link' || role === 'tab' || role === 'menuitem') {
      return true;
    }
  }
  if (typeof element.closest === 'function') {
    return Boolean(element.closest(INTERACTIVE_CONTROL_SELECTOR));
  }
  return false;
}

function isFocusedOnInteractiveControl(event, target) {
  if (isInteractiveControl(event.target)) return true;
  const activeElement = (target && target.document && target.document.activeElement)
    || (target && target.ownerDocument && target.ownerDocument.activeElement)
    || (event.target && event.target.ownerDocument && event.target.ownerDocument.activeElement)
    || (typeof document !== 'undefined' && document.activeElement)
    || null;
  return isInteractiveControl(activeElement);
}

/**
 * Checks if a DOM node or mock element is an interactive text input/form control.
 *
 * @param {object|null} element - DOM element to inspect.
 * @returns {boolean} True if the element accepts text input.
 */
function isEditableElement(element) {
  if (!element || typeof element !== 'object') {
    return false;
  }

  const tagName = element.tagName ? String(element.tagName).toUpperCase() : '';
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true;
  }

  if (element.isContentEditable === true) {
    return true;
  }

  if (typeof element.getAttribute === 'function') {
    const ce = element.getAttribute('contenteditable');
    if (ce === '' || ce === 'true' || ce === 'plaintext-only') {
      return true;
    }
  }

  if (typeof element.closest === 'function') {
    if (element.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]')) {
      return true;
    }
  }

  return false;
}

/**
 * Determines whether a keyboard event originated inside an editable element
 * or when the active focused document element is editable.
 *
 * @param {KeyboardEvent|object} event - Keyboard event.
 * @param {object} [target] - Event listener target (e.g. window, document, or element).
 * @returns {boolean}
 */
function shouldIgnoreDueToFocus(event, target) {
  if (isEditableElement(event.target)) {
    return true;
  }

  if (typeof event.composedPath === 'function') {
    const path = event.composedPath();
    if (Array.isArray(path)) {
      for (const node of path) {
        if (isEditableElement(node)) {
          return true;
        }
      }
    }
  }

  const activeElement = (target && target.document && target.document.activeElement)
    || (target && target.ownerDocument && target.ownerDocument.activeElement)
    || (event.target && event.target.ownerDocument && event.target.ownerDocument.activeElement)
    || (typeof document !== 'undefined' && document.activeElement)
    || null;

  if (isEditableElement(activeElement)) {
    return true;
  }

  return false;
}

/**
 * Attaches keyboard navigation listeners to an EventTarget and dispatches commands.
 *
 * @param {object} dispatcher - Navigation command dispatcher with `dispatch(command)` method.
 * @param {EventTarget|object} [target] - Target receiving key events (defaults to window in browser).
 * @param {object} [options={}] - Optional configuration.
 * @param {Array<string|Record<string, string>>} [options.presets] - Presets to compose (defaults to all 4).
 * @param {Record<string, string|null|false>} [options.bindings] - Custom key bindings overriding or extending presets.
 * @param {boolean} [options.replaceBindings=false] - If true, replaces presets entirely with `options.bindings`.
 * @param {number} [options.countTimeoutMs=1500] - Inactivity timeout for count/sequence buffer (ms).
 * @param {number} [options.bufferTimeout] - Legacy alias for `countTimeoutMs`.
 * @param {number} [options.maxCount=100] - Maximum numeric count multiplier clamp.
 * @param {boolean} [options.enableCounts=true] - Enable numeric count prefixes (e.g. `3l`).
 * @param {boolean} [options.enableSequences=true] - Enable multi-key sequences (e.g. `gg`).
 * @param {boolean} [options.capture=false] - Use capture phase on event listener.
 * @param {object} [options.uiCoordinator] - Optional UI Coordinator port (`isInputSuspended()`).
 * @param {(event: object, target: object) => boolean} [options.isSuspended] - Custom input suspension predicate.
 * @param {(key: string, command: string, result: object) => void} [options.onKeyHandled] - Callback invoked when a command is dispatched.
 * @returns {(() => void) & { detach: () => void, destroy: () => void, getBindings: () => Readonly<Record<string, string>>, resetBuffer: () => void }}
 * @throws {TypeError} If dispatcher or target is invalid.
 */
export function attachKeyboardAdapter(
  dispatcher,
  target = (typeof window !== 'undefined' ? window : null),
  options = {}
) {
  if (!dispatcher || typeof dispatcher.dispatch !== 'function') {
    throw new TypeError('Dispatcher must be provided with a dispatch() function.');
  }

  if (!target || typeof target.addEventListener !== 'function' || typeof target.removeEventListener !== 'function') {
    throw new TypeError('Target must implement addEventListener and removeEventListener.');
  }

  const bindings = (options.presets !== undefined || options.bindings !== undefined || options.replaceBindings)
    ? composeKeyBindings(options.presets, options.bindings, Boolean(options.replaceBindings))
    : KEY_BINDINGS;

  const onKeyHandled = typeof options.onKeyHandled === 'function' ? options.onKeyHandled : null;
  const countTimeoutMs = typeof options.countTimeoutMs === 'number'
    ? options.countTimeoutMs
    : (typeof options.bufferTimeout === 'number' ? options.bufferTimeout : 1500);
  const maxCount = typeof options.maxCount === 'number' ? options.maxCount : 100;
  const enableCounts = options.enableCounts !== false;
  const enableSequences = options.enableSequences !== false;

  const uiCoordinator = options.uiCoordinator && typeof options.uiCoordinator.isInputSuspended === 'function'
    ? options.uiCoordinator
    : null;
  const isSuspendedFn = typeof options.isSuspended === 'function' ? options.isSuspended : null;
  const hasExplicitSuspension = Boolean(uiCoordinator || isSuspendedFn);

  const seqBuffer = createKeySequenceBuffer({
    timeoutMs: countTimeoutMs,
    maxCount
  });

  function checkSuspended(event) {
    if (hasExplicitSuspension) {
      if (uiCoordinator && uiCoordinator.isInputSuspended()) {
        return true;
      }
      if (isSuspendedFn && isSuspendedFn(event, target)) {
        return true;
      }
      return false;
    }
    return isMapOverlayOpen(target);
  }

  function handleKeyDown(event) {
    if (!event || typeof event !== 'object') {
      return;
    }

    // Ignore active IME composition events
    if (event.isComposing || event.keyCode === 229) {
      return;
    }

    // Ignore events inside editable inputs or contenteditable regions
    if (shouldIgnoreDueToFocus(event, target)) {
      return;
    }

    // Ignore events when input is suspended (e.g. modal overlay / map / menu open)
    if (checkSuspended(event)) {
      seqBuffer.reset();
      return;
    }

    // Let Enter / Space activate focused buttons, links, HUD controls, and presenter orb natively
    if ((event.key === 'Enter' || event.key === ' ') && isFocusedOnInteractiveControl(event, target)) {
      return;
    }

    // Ignore chord combinations with Ctrl, Meta, or Alt
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    // Allow Shift for shifted printable keys in bindings AND for shifted ASCII digits (AZERTY keyboards)
    if (event.shiftKey) {
      const isDigit = typeof event.key === 'string' && event.key.length === 1 && event.key >= '0' && event.key <= '9';
      const allowShiftedDigit = isDigit && (enableCounts || hasOwn(bindings, event.key));
      if (!allowShiftedDigit && (!isShiftedPrintableKey(event.key) || !hasOwn(bindings, event.key))) {
        return;
      }
    }

    // Escape clears active count/sequence buffer without triggering tool/detour/fullscreen exit
    if (event.key === 'Escape' && seqBuffer.isActive()) {
      if (typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      if (typeof event.stopPropagation === 'function') {
        event.stopPropagation();
      }
      if (typeof event.stopImmediatePropagation === 'function') {
        event.stopImmediatePropagation();
      }
      seqBuffer.reset();
      return;
    }

    // Escape deactivates active presenter tools (Laser Spotlight / Telestrator)
    // before exiting Detour or Fullscreen.
    if (event.key === 'Escape' && uiCoordinator && typeof uiCoordinator.deactivateAllTools === 'function') {
      const deactivated = uiCoordinator.deactivateAllTools();
      if (Array.isArray(deactivated) && deactivated.length > 0) {
        if (typeof event.preventDefault === 'function') {
          event.preventDefault();
        }
        if (typeof event.stopPropagation === 'function') {
          event.stopPropagation();
        }
        if (typeof event.stopImmediatePropagation === 'function') {
          event.stopImmediatePropagation();
        }
        seqBuffer.reset();
        return;
      }
    }

    // Numeric count buffer: digits '1'-'9' start a count; '0' appends if count already active
    if (enableCounts) {
      if (event.key >= '1' && event.key <= '9') {
        if (typeof event.preventDefault === 'function') {
          event.preventDefault();
        }
        if (typeof event.stopPropagation === 'function') {
          event.stopPropagation();
        }
        seqBuffer.pushDigit(event.key);
        return;
      }

      if (event.key === '0' && seqBuffer.hasCount()) {
        if (typeof event.preventDefault === 'function') {
          event.preventDefault();
        }
        if (typeof event.stopPropagation === 'function') {
          event.stopPropagation();
        }
        seqBuffer.pushDigit('0');
        return;
      }
    }

    // Two-key sequence 'gg' for top-of-presentation or [count]gg for row jump
    if (enableSequences && !hasOwn(bindings, 'g')) {
      if (event.key === 'g') {
        if (typeof event.preventDefault === 'function') {
          event.preventDefault();
        }
        if (typeof event.stopPropagation === 'function') {
          event.stopPropagation();
        }
        // Ignore auto-repeat so holding 'g' does not trigger 'gg'
        if (event.repeat) {
          return;
        }
        if (seqBuffer.getPendingKey() === 'g') {
          const count = enableCounts ? seqBuffer.getCount() : 0;
          seqBuffer.reset();
          let result;
          if (count > 0) {
            result = dispatcher.dispatch({ type: COMMAND_JUMP_ROW, targetY: count - 1 });
            if (onKeyHandled) {
              onKeyHandled('gg', COMMAND_JUMP_ROW, result);
            }
          } else {
            result = dispatcher.dispatch(COMMAND_JUMP_TOP_ROW);
            if (onKeyHandled) {
              onKeyHandled('gg', COMMAND_JUMP_TOP_ROW, result);
            }
          }
          return;
        }
        seqBuffer.setPendingKey('g');
        return;
      }

      if (seqBuffer.getPendingKey() !== null) {
        seqBuffer.reset();
      }
    }

    // 'G' for bottom-of-presentation or [count]G for row jump (when mapped to JUMP_BOTTOM_ROW)
    if (event.key === 'G' && hasOwn(bindings, 'G') && bindings.G === COMMAND_JUMP_BOTTOM_ROW) {
      if (typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      if (typeof event.stopPropagation === 'function') {
        event.stopPropagation();
      }
      const count = enableCounts ? seqBuffer.getCount() : 0;
      seqBuffer.reset();
      let result;
      if (count > 0) {
        result = dispatcher.dispatch({ type: COMMAND_JUMP_ROW, targetY: count - 1 });
        if (onKeyHandled) {
          onKeyHandled('G', COMMAND_JUMP_ROW, result);
        }
      } else {
        result = dispatcher.dispatch(COMMAND_JUMP_BOTTOM_ROW);
        if (onKeyHandled) {
          onKeyHandled('G', COMMAND_JUMP_BOTTOM_ROW, result);
        }
      }
      return;
    }

    const command = hasOwn(bindings, event.key) ? bindings[event.key] : null;
    if (!command) {
      seqBuffer.reset();
      return;
    }

    // Ignore auto-repeated keydown events for toggle/clear commands
    if (event.repeat && isToggleOrClearCommand(command)) {
      if (typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      seqBuffer.reset();
      return;
    }

    // Layered Escape precedence: in MAIN mode (z === 0) with no active buffer,
    // leave Escape unconsumed so fullscreen adapter can exit fullscreen cleanly.
    if (event.key === 'Escape' && command === COMMAND_EXIT_DETOUR && typeof dispatcher.getState === 'function') {
      const currentState = dispatcher.getState();
      if (currentState && currentState.z === 0) {
        seqBuffer.reset();
        return;
      }
    }

    if (typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    if (typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
    if (event.key === 'Escape' && typeof event.stopImmediatePropagation === 'function') {
      event.stopImmediatePropagation();
    }

    const count = enableCounts ? (seqBuffer.getCount() || 1) : 1;
    seqBuffer.reset();

    const isRepeatable = command === COMMAND_MOVE_LEFT
      || command === COMMAND_MOVE_RIGHT
      || command === COMMAND_MOVE_UP
      || command === COMMAND_MOVE_DOWN
      || command === COMMAND_NEXT_SLIDE;

    let result;
    if (isRepeatable && count > 1) {
      for (let i = 0; i < count; i++) {
        result = dispatcher.dispatch(command);
      }
    } else {
      result = dispatcher.dispatch(command);
    }

    if (onKeyHandled) {
      onKeyHandled(event.key, command, result);
    }
  }

  const useCapture = Boolean(options.capture);
  target.addEventListener('keydown', handleKeyDown, useCapture);

  const detach = () => {
    seqBuffer.destroy();
    target.removeEventListener('keydown', handleKeyDown, useCapture);
  };

  detach.detach = detach;
  detach.destroy = detach;
  detach.getBindings = () => bindings;
  detach.resetBuffer = () => seqBuffer.reset();

  return detach;
}
