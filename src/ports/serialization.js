/**
 * @file serialization.js
 * @description Outbound Serialization Port driven by the Core Domain.
 *
 * Defines the contract, validation, and registry for exporting the internal
 * Deck Topology into external document formats (LaTeX Beamer, Markdown, JSON, HTML).
 * Pure JavaScript ES module with zero dependencies on window, document, DOM, or CSS.
 */

import { isValidTopology, assertValidTopology } from '../core/model.js';

export { isValidTopology, assertValidTopology };

/**
 * Validates a serializer object or function.
 *
 * A serializer may be:
 * 1. An object: `{ format: string, serialize: (topology, options) => string }`
 * 2. A standalone function `(topology, options) => string` (when format is supplied separately)
 *
 * @param {*} serializer - Candidate serializer.
 * @returns {boolean} True if conformant.
 */
export function isValidSerializer(serializer) {
  if (typeof serializer === 'function') {
    return true;
  }
  if (serializer === null || typeof serializer !== 'object') {
    return false;
  }
  if (typeof serializer.format !== 'string' || serializer.format.trim().length === 0) {
    return false;
  }
  if (typeof serializer.serialize !== 'function') {
    return false;
  }
  return true;
}

/**
 * Creates an outbound serializer registry.
 */
export function createSerializerRegistry() {
  const serializers = new Map();

  function register(formatOrObj, serializeFn) {
    let format;
    let fn;

    if (typeof formatOrObj === 'object' && formatOrObj !== null) {
      if (!isValidSerializer(formatOrObj)) {
        throw new TypeError('Serializer object must provide non-empty string "format" and function "serialize".');
      }
      format = formatOrObj.format.toLowerCase().trim();
      fn = formatOrObj.serialize;
    } else if (typeof formatOrObj === 'string') {
      if (formatOrObj.trim().length === 0) {
        throw new TypeError('Format name must be a non-empty string.');
      }
      if (typeof serializeFn !== 'function') {
        throw new TypeError(`Serializer for format "${formatOrObj}" must be a function.`);
      }
      format = formatOrObj.toLowerCase().trim();
      fn = serializeFn;
    } else {
      throw new TypeError('Invalid arguments to register serializer.');
    }

    serializers.set(format, fn);
  }

  function unregister(format) {
    if (typeof format !== 'string') return false;
    return serializers.delete(format.toLowerCase().trim());
  }

  function has(format) {
    if (typeof format !== 'string') return false;
    return serializers.has(format.toLowerCase().trim());
  }

  function get(format) {
    if (typeof format !== 'string') return null;
    return serializers.get(format.toLowerCase().trim()) || null;
  }

  function getFormats() {
    return Array.from(serializers.keys());
  }

  function serialize(topology, format, options = {}) {
    assertValidTopology(topology);

    if (typeof format !== 'string' || format.trim().length === 0) {
      throw new TypeError('Format must be a non-empty string.');
    }

    const normalizedFormat = format.toLowerCase().trim();
    const serializerFn = serializers.get(normalizedFormat);

    if (!serializerFn) {
      throw new TypeError(`No serializer registered for format: "${format}". Available formats: [${getFormats().join(', ')}]`);
    }

    return serializerFn(topology, options ?? {});
  }

  function clear() {
    serializers.clear();
  }

  return Object.freeze({
    register,
    unregister,
    has,
    get,
    getFormats,
    serialize,
    clear
  });
}

/**
 * Built-in JSON Serializer.
 *
 * @param {object} topology - Valid deck topology.
 * @param {object|null} [options={}] - Formatting options (`indent`).
 * @returns {string}
 */
export function serializeToJSON(topology, options = {}) {
  assertValidTopology(topology);
  const indent = options?.indent ?? 2;
  return JSON.stringify(topology, null, indent);
}

// Global default registry
const defaultRegistry = createSerializerRegistry();
defaultRegistry.register('json', serializeToJSON);

export function getDefaultSerializerRegistry() {
  return defaultRegistry;
}

export function serializeDeck(topology, format, options = {}) {
  return defaultRegistry.serialize(topology, format, options);
}
