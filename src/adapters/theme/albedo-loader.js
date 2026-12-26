/**
 * @file albedo-loader.js
 * @description Outbound/Inbound Theme Adapter for loading Albedo manifest snapshots
 * and registering inline custom themes from presentation config.
 *
 * Zero external runtime dependencies.
 */

import {
  parseAlbedoManifest,
  normalizeThemeDescriptor,
  isSafeThemeUrl
} from '../../core/theme.js';

export const DEFAULT_ALBEDO_MANIFEST_URL = './src/themes/albedo/manifest.json';

/**
 * Creates an Albedo manifest loader function compatible with `themeManager.registerLoader()`.
 *
 * @param {object} [options={}]
 * @param {Function} [options.fetchImpl] - Custom fetch implementation (defaults to global `fetch`).
 * @param {string} [options.defaultUrl='./src/themes/albedo/manifest.json'] - Default manifest URL.
 * @returns {(spec?: string|object, loadOptions?: object) => Promise<ReadonlyArray<Readonly<object>>>}
 */
export function createAlbedoManifestLoader(options = {}) {
  const defaultFetch = typeof options.fetchImpl === 'function'
    ? options.fetchImpl
    : (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const defaultUrl = typeof options.defaultUrl === 'string' && options.defaultUrl.trim()
    ? options.defaultUrl.trim()
    : DEFAULT_ALBEDO_MANIFEST_URL;

  return async function loadAlbedoManifest(spec = null, loadOptions = {}) {
    let url = defaultUrl;
    let source = null;

    if (typeof spec === 'string' && spec.trim()) {
      url = spec.trim();
      source = url;
    } else if (spec && typeof spec === 'object') {
      if (typeof spec.url === 'string' && spec.url.trim()) {
        url = spec.url.trim();
      } else if (typeof spec.manifestUrl === 'string' && spec.manifestUrl.trim()) {
        url = spec.manifestUrl.trim();
      }
      if (typeof spec.source === 'string' && spec.source.trim()) {
        source = spec.source.trim();
      }
    }

    if (!isSafeThemeUrl(url)) {
      throw new TypeError(`Unsafe Albedo manifest URL rejected: ${JSON.stringify(url)}`);
    }

    const fetchFn = typeof loadOptions.fetchImpl === 'function' ? loadOptions.fetchImpl : defaultFetch;
    if (typeof fetchFn !== 'function') {
      throw new Error('No fetch implementation available for Albedo manifest loader.');
    }

    const response = await fetchFn(url);
    if (!response || !response.ok) {
      const status = response && typeof response.status === 'number' ? response.status : 'unknown';
      throw new Error(`Failed to fetch Albedo manifest from "${url}" (HTTP ${status}).`);
    }

    const manifestJson = await response.json();
    return parseAlbedoManifest(manifestJson, source || url);
  };
}

/**
 * Registers inline custom theme(s) declared in `themeConfig.custom` into a Theme Manager.
 * Accepts either a single theme descriptor object or an array of theme descriptor objects.
 *
 * @param {object} themeManager - Theme Manager Port instance.
 * @param {object|null|undefined} themeConfig - Theme config section (`{ custom?: object|object[] }`).
 * @returns {Array<Readonly<object>>} Array of registered canonical ThemeDescriptors.
 */
export function registerCustomThemesFromConfig(themeManager, themeConfig) {
  if (!themeManager || typeof themeManager.registerThemes !== 'function') {
    throw new TypeError('themeManager must provide a registerThemes() method.');
  }

  if (!themeConfig || typeof themeConfig !== 'object' || themeConfig.custom == null) {
    return [];
  }

  const rawItems = Array.isArray(themeConfig.custom)
    ? themeConfig.custom
    : [themeConfig.custom];

  if (rawItems.length === 0) {
    return [];
  }

  const normalized = rawItems.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new TypeError('Each custom theme entry in theme.custom must be a plain object.');
    }
    return normalizeThemeDescriptor({
      ...item,
      source: typeof item.source === 'string' && item.source.trim() ? item.source.trim() : 'config'
    });
  });

  return themeManager.registerThemes(normalized);
}

export default {
  DEFAULT_ALBEDO_MANIFEST_URL,
  createAlbedoManifestLoader,
  registerCustomThemesFromConfig
};
