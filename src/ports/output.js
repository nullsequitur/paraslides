/**
 * @file output.js
 * @description Outbound State Broadcast Port driven by the Core Domain.
 *
 * Defines the contract, schema validation, and error-isolated subscriber registry
 * for state updates emitted from the Core Domain across the hexagonal boundary.
 * Pure JavaScript ES module with zero dependencies on window, document, DOM, or CSS.
 */

import { MODE_MAIN, MODE_DETOUR } from '../core/state.js';

/**
 * Internal single-source validator returning an error message string, or null when valid.
 * @private
 * @param {*} payload
 * @returns {string|null}
 */
function findStatePayloadError(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return 'State payload must be a non-null object.';
  }

  if (!Number.isInteger(payload.y) || payload.y < 0) {
    return `State payload property 'y' must be a non-negative integer, got: ${payload.y}`;
  }
  if (!Number.isInteger(payload.x) || payload.x < 0) {
    return `State payload property 'x' must be a non-negative integer, got: ${payload.x}`;
  }
  if (!Number.isInteger(payload.z) || payload.z < 0) {
    return `State payload property 'z' must be a non-negative integer, got: ${payload.z}`;
  }

  if (payload.mode !== MODE_MAIN && payload.mode !== MODE_DETOUR) {
    return `State payload property 'mode' must be '${MODE_MAIN}' or '${MODE_DETOUR}', got: ${payload.mode}`;
  }
  if (payload.z === 0 && payload.mode !== MODE_MAIN) {
    return `State payload mode must be '${MODE_MAIN}' when z is 0.`;
  }
  if (payload.z > 0 && payload.mode !== MODE_DETOUR) {
    return `State payload mode must be '${MODE_DETOUR}' when z > 0.`;
  }

  if (typeof payload.canMoveLeft !== 'boolean') {
    return "State payload property 'canMoveLeft' must be a boolean.";
  }
  if (typeof payload.canMoveRight !== 'boolean') {
    return "State payload property 'canMoveRight' must be a boolean.";
  }
  if (typeof payload.canMoveUp !== 'boolean') {
    return "State payload property 'canMoveUp' must be a boolean.";
  }
  if (typeof payload.canMoveDown !== 'boolean') {
    return "State payload property 'canMoveDown' must be a boolean.";
  }
  if (typeof payload.hasDetour !== 'boolean') {
    return "State payload property 'hasDetour' must be a boolean.";
  }
  if (typeof payload.isVerticalLocked !== 'boolean') {
    return "State payload property 'isVerticalLocked' must be a boolean.";
  }

  if (!Number.isInteger(payload.detourCount) || payload.detourCount < 0) {
    return `State payload property 'detourCount' must be a non-negative integer, got: ${payload.detourCount}`;
  }
  if (payload.hasDetour !== (payload.detourCount > 0)) {
    return `State payload 'hasDetour' (${payload.hasDetour}) conflicts with 'detourCount' (${payload.detourCount}).`;
  }
  if (payload.z > payload.detourCount) {
    return `State payload 'z' (${payload.z}) cannot exceed 'detourCount' (${payload.detourCount}).`;
  }
  if (payload.isVerticalLocked !== (payload.mode === MODE_DETOUR)) {
    return `State payload 'isVerticalLocked' must match mode === '${MODE_DETOUR}'.`;
  }
  if (payload.mode === MODE_DETOUR && (payload.canMoveUp || payload.canMoveDown)) {
    return "State payload cannot allow 'canMoveUp' or 'canMoveDown' while in DETOUR mode.";
  }

  // Optional extended fields (validate type when present)
  const optionalBooleans = ['willWrapNextSection', 'willWrapPrevSection', 'hasDetourLeft', 'hasDetourRight', 'isStickyEol'];
  for (const field of optionalBooleans) {
    if (payload[field] !== undefined && typeof payload[field] !== 'boolean') {
      return `State payload optional property '${field}' must be a boolean when provided.`;
    }
  }
  if (payload.desiredX !== undefined && (typeof payload.desiredX !== 'number' || !Number.isFinite(payload.desiredX) || payload.desiredX < 0)) {
    return `State payload optional property 'desiredX' must be a non-negative finite number when provided.`;
  }

  return null;
}

/**
 * Validates that an outbound state payload satisfies all schema and invariant
 * requirements defined in DOMAIN_SPEC.md Section 5.
 *
 * @param {*} payload - Object to validate.
 * @returns {boolean} True if payload is a conformant state payload.
 */
export function isValidStatePayload(payload) {
  return findStatePayloadError(payload) === null;
}

/**
 * Asserts that an outbound state payload satisfies the DOMAIN_SPEC.md Section 5 schema.
 * Throws a TypeError if validation fails.
 *
 * @param {*} payload - Object to validate.
 * @returns {boolean} Returns true if valid.
 * @throws {TypeError} If payload is invalid or malformed.
 */
export function assertValidStatePayload(payload) {
  const err = findStatePayloadError(payload);
  if (err !== null) {
    throw new TypeError(err);
  }
  return true;
}

/**
 * Validates state payload conformity with optional throwing behavior.
 *
 * @param {*} payload - State payload candidate.
 * @param {boolean|{throws?: boolean}} [optionsOrThrows=false]
 * @returns {boolean} True if payload is valid.
 */
export function validateStatePayload(payload, optionsOrThrows = false) {
  const shouldThrow = typeof optionsOrThrows === 'boolean'
    ? optionsOrThrows
    : Boolean(optionsOrThrows && optionsOrThrows.throws);

  if (shouldThrow) {
    return assertValidStatePayload(payload);
  }
  return isValidStatePayload(payload);
}

/**
 * Creates an outbound subscriber registry to manage listeners for state changes.
 * Isolates subscriber exceptions so a single failing adapter never blocks
 * remaining subscribers from receiving state updates.
 *
 * @param {{ onError?: (error: Error, listener: Function, event: object) => void }} [options={}]
 * @returns {Readonly<{
 *   subscribe: (listener: Function) => (() => void),
 *   notify: (event: object) => void,
 *   getSubscriberCount: () => number,
 *   has: (listener: Function) => boolean,
 *   clear: () => void
 * }>}
 */
export function createSubscriberRegistry(options = {}) {
  const subscribers = new Set();
  const onError = options && typeof options.onError === 'function' ? options.onError : null;

  function subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('Subscriber listener must be a function.');
    }
    subscribers.add(listener);

    return function unsubscribe() {
      subscribers.delete(listener);
    };
  }

  function notify(event) {
    const currentListeners = [...subscribers];
    for (const listener of currentListeners) {
      if (!subscribers.has(listener)) continue;
      try {
        listener(event);
      } catch (err) {
        if (onError) {
          try {
            onError(err, listener, event);
          } catch {
            // Prevent failing error handler from aborting remaining subscribers
          }
        }
      }
    }
  }

  function getSubscriberCount() {
    return subscribers.size;
  }

  function has(listener) {
    return subscribers.has(listener);
  }

  function clear() {
    subscribers.clear();
  }

  return Object.freeze({
    subscribe,
    notify,
    getSubscriberCount,
    has,
    clear
  });
}
