/**
 * @file loader.js
 * @description Inbound DeckLoaderPort driving the Core Domain.
 *
 * Symmetric counterpart to SerializationPort: registers modular inbound format
 * parsers (DOM, Markdown, LaTeX, JSON) and guarantees every loaded deck is
 * normalized and frozen through `createDeckTopology()`.
 * Pure JavaScript ES module with zero DOM/CSS dependencies.
 */

import { createDeckTopology, isBrandedTopology } from '../core/model.js';

/**
 * Validates a loader object or function.
 *
 * @param {*} loader
 * @returns {boolean}
 */
export function isValidLoader(loader) {
  if (typeof loader === 'function') return true;
  if (loader === null || typeof loader !== 'object') return false;
  return typeof loader.format === 'string' && loader.format.trim().length > 0 && typeof loader.load === 'function';
}

/**
 * Creates a DeckLoaderPort registry for inbound deck parsers.
 */
export function createLoaderRegistry() {
  const loaders = new Map();

  function register(formatOrObj, loadFn) {
    let format;
    let fn;

    if (typeof formatOrObj === 'object' && formatOrObj !== null) {
      if (!isValidLoader(formatOrObj)) {
        throw new TypeError('Loader object must provide non-empty string "format" and function "load".');
      }
      format = formatOrObj.format.toLowerCase().trim();
      fn = formatOrObj.load;
    } else if (typeof formatOrObj === 'string') {
      if (formatOrObj.trim().length === 0) {
        throw new TypeError('Loader format name must be a non-empty string.');
      }
      if (typeof loadFn !== 'function') {
        throw new TypeError(`Loader for format "${formatOrObj}" must be a function.`);
      }
      format = formatOrObj.toLowerCase().trim();
      fn = loadFn;
    } else {
      throw new TypeError('Invalid arguments to register loader.');
    }

    loaders.set(format, fn);
  }

  function unregister(format) {
    if (typeof format !== 'string') return false;
    return loaders.delete(format.toLowerCase().trim());
  }

  function has(format) {
    if (typeof format !== 'string') return false;
    return loaders.has(format.toLowerCase().trim());
  }

  function get(format) {
    if (typeof format !== 'string') return null;
    return loaders.get(format.toLowerCase().trim()) || null;
  }

  function getFormats() {
    return Array.from(loaders.keys());
  }

  /**
   * Loads a raw deck source using a registered format adapter and returns
   * a validated, immutable Deck Topology.
   */
  function load(source, format, options = {}) {
    if (typeof format !== 'string' || format.trim().length === 0) {
      throw new TypeError('Format must be a non-empty string.');
    }
    const key = format.toLowerCase().trim();
    const loaderFn = loaders.get(key);
    if (!loaderFn) {
      throw new TypeError(`No deck loader registered for format: "${format}". Available formats: [${getFormats().join(', ')}]`);
    }
    const rawResult = loaderFn(source, options ?? {});
    const candidate = rawResult && typeof rawResult === 'object' && rawResult.topology
      ? rawResult.topology
      : rawResult;
    return isBrandedTopology(candidate) ? candidate : createDeckTopology(candidate);
  }

  function clear() {
    loaders.clear();
  }

  return Object.freeze({
    register,
    unregister,
    has,
    get,
    getFormats,
    load,
    clear
  });
}

/**
 * Built-in JSON loader.
 */
export function loadFromJSON(jsonInput) {
  const parsed = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput;
  return createDeckTopology(parsed);
}

const defaultLoaderRegistry = createLoaderRegistry();
defaultLoaderRegistry.register('json', loadFromJSON);

export function getDefaultLoaderRegistry() {
  return defaultLoaderRegistry;
}

export function loadDeck(source, format, options = {}) {
  return defaultLoaderRegistry.load(source, format, options);
}
