/**
 * @file key-sequence.js
 * @description Pure Vim-style numeric count prefix and multi-key sequence buffer.
 *
 * Manages bounded numeric count prefixes (e.g. `3l`, `10h`, `5gg`) and pending
 * sequence lead keys (e.g. `g` awaiting `g` for `gg`) with automatic inactivity
 * timeout and clean teardown. Zero DOM or browser global dependencies.
 */

const DEFAULT_TIMEOUT_MS = 1500;
const DEFAULT_MAX_COUNT = 100;

/**
 * Creates a pure key sequence & count prefix buffer.
 *
 * @param {object} [options={}] - Configuration options.
 * @param {number} [options.timeoutMs=1500] - Inactivity timeout in ms before auto-reset (0 disables timeout).
 * @param {number} [options.maxCount=100] - Upper clamp for accumulated numeric counts.
 * @param {(fn: () => void, ms: number) => any} [options.setTimeoutFn] - Custom timer scheduler.
 * @param {(id: any) => void} [options.clearTimeoutFn] - Custom timer canceller.
 * @param {() => void} [options.onTimeout] - Optional callback invoked when the buffer times out.
 * @returns {Readonly<{
 *   pushDigit: (digit: string|number) => boolean,
 *   setPendingKey: (key: string|null) => boolean,
 *   getCount: () => number,
 *   getPendingKey: () => string|null,
 *   hasCount: () => boolean,
 *   isActive: () => boolean,
 *   reset: () => void,
 *   destroy: () => void
 * }>}
 */
export function createKeySequenceBuffer(options = {}) {
  const timeoutMs = (typeof options.timeoutMs === 'number' && Number.isFinite(options.timeoutMs) && options.timeoutMs >= 0)
    ? options.timeoutMs
    : DEFAULT_TIMEOUT_MS;

  const maxCount = (typeof options.maxCount === 'number' && Number.isFinite(options.maxCount) && options.maxCount >= 1)
    ? Math.floor(options.maxCount)
    : DEFAULT_MAX_COUNT;

  const setTimeoutFn = typeof options.setTimeoutFn === 'function'
    ? options.setTimeoutFn
    : (fn, ms) => setTimeout(fn, ms);

  const clearTimeoutFn = typeof options.clearTimeoutFn === 'function'
    ? options.clearTimeoutFn
    : (id) => clearTimeout(id);

  const onTimeout = typeof options.onTimeout === 'function' ? options.onTimeout : null;

  let countDigits = '';
  let countValue = 0;
  let pendingKey = null;
  let timerId = null;
  let destroyed = false;

  function clearTimer() {
    if (timerId !== null) {
      clearTimeoutFn(timerId);
      timerId = null;
    }
  }

  function reset() {
    countDigits = '';
    countValue = 0;
    pendingKey = null;
    clearTimer();
  }

  function scheduleTimer() {
    clearTimer();
    if (destroyed || timeoutMs <= 0) {
      return;
    }
    timerId = setTimeoutFn(() => {
      timerId = null;
      reset();
      if (onTimeout) {
        onTimeout();
      }
    }, timeoutMs);
    if (timerId && typeof timerId.unref === 'function') {
      timerId.unref();
    }
  }

  /**
   * Appends a digit (`1-9`, or `0-9` when a count is already active).
   * Leading `'0'` is rejected so standalone `0` can be handled as `JUMP_START`.
   * Accumulated counts are clamped to `maxCount`.
   *
   * @param {string|number} digit - Single digit character or integer 0..9.
   * @returns {boolean} True if accepted into the count buffer.
   */
  function pushDigit(digit) {
    if (destroyed) {
      return false;
    }

    const ch = (typeof digit === 'number' && Number.isInteger(digit) && digit >= 0 && digit <= 9)
      ? String(digit)
      : (typeof digit === 'string' ? digit : '');

    if (!/^[0-9]$/.test(ch)) {
      return false;
    }

    if (ch === '0' && countDigits.length === 0) {
      return false;
    }

    pendingKey = null;

    const rawNext = Number.parseInt(countDigits + ch, 10);
    const clamped = Number.isFinite(rawNext) ? Math.min(rawNext, maxCount) : maxCount;
    countValue = clamped;
    countDigits = String(clamped);

    scheduleTimer();
    return true;
  }

  /**
   * Sets or clears the pending multi-key sequence lead (e.g. `'g'` for `'gg'`).
   * Preserves any active numeric count prefix (e.g. `5gg`).
   *
   * @param {string|null} key - Lead key string, or null/empty to clear.
   * @returns {boolean} True if updated.
   */
  function setPendingKey(key) {
    if (destroyed) {
      return false;
    }

    if (key === null || key === undefined || key === '') {
      pendingKey = null;
      if (countDigits.length === 0) {
        clearTimer();
      }
      return true;
    }

    pendingKey = String(key);
    scheduleTimer();
    return true;
  }

  function getCount() {
    return countValue;
  }

  function getPendingKey() {
    return pendingKey;
  }

  function hasCount() {
    return countDigits.length > 0;
  }

  function isActive() {
    return countDigits.length > 0 || pendingKey !== null;
  }

  function destroy() {
    destroyed = true;
    reset();
  }

  return Object.freeze({
    pushDigit,
    setPendingKey,
    getCount,
    getPendingKey,
    hasCount,
    isActive,
    reset,
    destroy
  });
}

export default createKeySequenceBuffer;
