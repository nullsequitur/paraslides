/**
 * @file github-loader.js
 * @description Opt-in External GitHub & URL Theme Loader Adapters for paraslides.
 *
 * Enforces explicit opt-in (`allowRemote: true`) before performing any remote
 * network requests, validates all URLs via `isSafeThemeUrl()`, and supports
 * Albedo manifest JSON, single theme descriptor JSON, and CSS-only stylesheets.
 *
 * Zero external runtime dependencies.
 */

import {
  THEME_MODE_DARK,
  THEME_MODE_LIGHT,
  resolveGitHubThemeSpec,
  parseAlbedoManifest,
  normalizeThemeDescriptor,
  isSafeThemeUrl,
  isRemoteThemeUrl
} from '../../core/theme.js';

const CSS_URL_RE = /\.css(?:[?#].*)?$/i;

/**
 * Derives a safe ThemeDescriptor id from a repository slug or asset URL.
 *
 * @private
 * @param {string} raw
 * @param {string} prefix
 * @returns {string}
 */
function deriveThemeId(raw, prefix = 'ext') {
  const cleaned = String(raw || '')
    .replace(/^https?:\/\/[^/]+\//i, '')
    .replace(/\.(css|json)(\?.*)?$/i, '')
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();

  const candidate = `${prefix}-${cleaned || 'theme'}`.slice(0, 64);
  return /^[a-z0-9]/.test(candidate) ? candidate : `theme-${candidate}`.slice(0, 64);
}

/**
 * Parses a JSON payload as either an Albedo manifest, an array of theme descriptors,
 * or a single theme descriptor.
 *
 * @private
 * @param {*} data
 * @param {string} source
 * @param {string|null} [fallbackCssUrl=null]
 * @returns {Array<Readonly<object>>}
 */
function parseThemeJsonPayload(data, source, fallbackCssUrl = null) {
  if (Array.isArray(data)) {
    if (data.length === 0) {
      throw new TypeError('Theme JSON array is empty.');
    }
    return data.map((item) => normalizeThemeDescriptor({
      ...item,
      source: item?.source || source,
      cssUrl: item?.cssUrl ?? fallbackCssUrl
    }));
  }

  if (data && typeof data === 'object' && data.flavors) {
    return Array.from(parseAlbedoManifest(data, source));
  }

  if (data && typeof data === 'object') {
    return [normalizeThemeDescriptor({
      ...data,
      source: data.source || source,
      cssUrl: data.cssUrl ?? fallbackCssUrl
    })];
  }

  throw new TypeError('Invalid theme JSON payload: expected an Albedo manifest, theme object, or array.');
}

/**
 * Creates a GitHub Theme Loader compatible with `themeManager.registerLoader('github', ...)`.
 *
 * Enforces `allowRemote === true` before performing any network fetch.
 * Supports `'github:owner/repo'`, `'github:owner/repo@ref'`, or object specs:
 * `{ type: 'github', repo, ref, strategy, css, manifest, id, label, mode }`.
 *
 * @param {object} [options={}]
 * @param {Function} [options.fetchImpl] - Custom fetch implementation (defaults to global `fetch`).
 * @param {boolean} [options.allowRemote=false] - Must be explicitly `true` to permit GitHub fetches.
 * @returns {(spec: string|object, loadOptions?: object) => Promise<Array<Readonly<object>>>}
 */
export function createGitHubThemeLoader(options = {}) {
  const defaultFetch = typeof options.fetchImpl === 'function'
    ? options.fetchImpl
    : (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const defaultAllowRemote = Boolean(options.allowRemote);

  return async function loadGitHubTheme(spec, loadOptions = {}) {
    const allowRemote = loadOptions.allowRemote !== undefined
      ? Boolean(loadOptions.allowRemote)
      : defaultAllowRemote;

    if (!allowRemote) {
      throw new Error(
        'Remote GitHub theme loading is disabled. Set `theme.allowRemote: true` to opt in to fetching themes from GitHub.'
      );
    }

    const resolved = resolveGitHubThemeSpec(spec);
    const fetchFn = typeof loadOptions.fetchImpl === 'function' ? loadOptions.fetchImpl : defaultFetch;
    const specObj = spec && typeof spec === 'object' ? spec : {};
    const sourceLabel = `github:${resolved.repo}${resolved.ref && resolved.ref !== 'latest' ? `@${resolved.ref}` : ''}`;

    let manifestError = null;
    let manifestNotFound = resolved.manifestUrl === null;

    // 1. Try fetching manifest JSON when configured
    if (resolved.manifestUrl) {
      if (!isSafeThemeUrl(resolved.manifestUrl)) {
        throw new TypeError(`Unsafe GitHub manifest URL rejected: ${JSON.stringify(resolved.manifestUrl)}`);
      }
      if (typeof fetchFn !== 'function') {
        throw new Error('No fetch implementation available for GitHub theme loader.');
      }

      try {
        const res = await fetchFn(resolved.manifestUrl);
        if (res && res.ok) {
          const data = await res.json();
          return parseThemeJsonPayload(data, sourceLabel, resolved.cssUrl);
        }
        const status = res && typeof res.status === 'number' ? res.status : 'unknown';
        if (status === 404) {
          manifestNotFound = true;
        }
        manifestError = new Error(
          `GitHub manifest request failed for "${resolved.manifestUrl}" (HTTP ${status}).`
        );
      } catch (err) {
        manifestError = err instanceof Error ? err : new Error(String(err));
      }
    }

    // 2. Fallback to CSS-backed theme descriptor ONLY when manifest is explicitly null or returned 404
    // (do not silently register ghost themes on network failures, 5xx, or malformed JSON).
    if (manifestNotFound && resolved.cssUrl) {
      if (!isSafeThemeUrl(resolved.cssUrl)) {
        throw new TypeError(`Unsafe GitHub CSS URL rejected: ${JSON.stringify(resolved.cssUrl)}`);
      }

      const id = typeof specObj.id === 'string' && specObj.id.trim()
        ? specObj.id.trim()
        : deriveThemeId(resolved.repo, 'gh');
      const label = typeof specObj.label === 'string' && specObj.label.trim()
        ? specObj.label.trim()
        : resolved.repo;
      const mode = specObj.mode === THEME_MODE_LIGHT ? THEME_MODE_LIGHT : THEME_MODE_DARK;

      const descriptor = normalizeThemeDescriptor({
        id,
        label,
        family: typeof specObj.family === 'string' && specObj.family.trim() ? specObj.family.trim() : 'github',
        slug: typeof specObj.slug === 'string' && specObj.slug.trim() ? specObj.slug.trim() : id,
        mode,
        summary: typeof specObj.summary === 'string' && specObj.summary.trim()
          ? specObj.summary.trim()
          : `CSS stylesheet theme from ${sourceLabel}.`,
        source: sourceLabel,
        cssUrl: resolved.cssUrl,
        tokens: specObj.tokens && typeof specObj.tokens === 'object' ? specObj.tokens : {},
        swatch: specObj.swatch && typeof specObj.swatch === 'object' ? specObj.swatch : undefined
      });

      return [descriptor];
    }

    throw manifestError || new Error(`Could not resolve manifest or CSS asset for "${sourceLabel}".`);
  };
}

/**
 * Creates a generic URL Theme Loader compatible with `themeManager.registerLoader('url', ...)`,
 * `registerLoader('json', ...)`, and `registerLoader('css', ...)`.
 *
 * Enforces `isSafeThemeUrl(url)` on all URLs and requires `allowRemote === true`
 * for remote `https://` / `http://` URLs (relative local `./` and `/` URLs are permitted).
 *
 * @param {object} [options={}]
 * @param {Function} [options.fetchImpl] - Custom fetch implementation (defaults to global `fetch`).
 * @param {boolean} [options.allowRemote=false] - Whether remote HTTPS fetches are allowed.
 * @returns {(spec: string|object, loadOptions?: object) => Promise<Array<Readonly<object>>>}
 */
export function createUrlThemeLoader(options = {}) {
  const defaultFetch = typeof options.fetchImpl === 'function'
    ? options.fetchImpl
    : (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const defaultAllowRemote = Boolean(options.allowRemote);

  return async function loadUrlTheme(spec, loadOptions = {}) {
    let url = '';
    let kind = null;
    let specObj = {};

    if (typeof spec === 'string') {
      url = spec.trim();
      kind = CSS_URL_RE.test(url) ? 'css' : 'json';
    } else if (spec && typeof spec === 'object') {
      specObj = spec;
      url = typeof spec.url === 'string' ? spec.url.trim() : '';
      const rawType = typeof spec.type === 'string' ? spec.type.trim().toLowerCase() : '';
      if (rawType === 'css' || rawType === 'json') {
        kind = rawType;
      } else {
        kind = CSS_URL_RE.test(url) ? 'css' : 'json';
      }
    } else {
      throw new TypeError('URL theme spec must be a URL string or an object with a "url" property.');
    }

    if (!isSafeThemeUrl(url)) {
      throw new TypeError(`Unsafe theme URL rejected: ${JSON.stringify(url)}`);
    }

    const allowRemote = loadOptions.allowRemote !== undefined
      ? Boolean(loadOptions.allowRemote)
      : defaultAllowRemote;

    if (isRemoteThemeUrl(url) && !allowRemote) {
      throw new Error(
        `Remote theme URL "${url}" is blocked. Set \`theme.allowRemote: true\` to opt in to remote HTTPS themes.`
      );
    }

    if (kind === 'css') {
      const id = typeof specObj.id === 'string' && specObj.id.trim()
        ? specObj.id.trim()
        : deriveThemeId(url, 'css');
      const label = typeof specObj.label === 'string' && specObj.label.trim()
        ? specObj.label.trim()
        : id;
      const mode = specObj.mode === THEME_MODE_LIGHT ? THEME_MODE_LIGHT : THEME_MODE_DARK;

      return [normalizeThemeDescriptor({
        id,
        label,
        family: typeof specObj.family === 'string' && specObj.family.trim() ? specObj.family.trim() : 'url',
        slug: typeof specObj.slug === 'string' && specObj.slug.trim() ? specObj.slug.trim() : id,
        mode,
        summary: typeof specObj.summary === 'string' && specObj.summary.trim()
          ? specObj.summary.trim()
          : `Stylesheet theme loaded from ${url}.`,
        source: url,
        cssUrl: url,
        tokens: specObj.tokens && typeof specObj.tokens === 'object' ? specObj.tokens : {},
        swatch: specObj.swatch && typeof specObj.swatch === 'object' ? specObj.swatch : undefined
      })];
    }

    const fetchFn = typeof loadOptions.fetchImpl === 'function' ? loadOptions.fetchImpl : defaultFetch;
    if (typeof fetchFn !== 'function') {
      throw new Error('No fetch implementation available for URL theme loader.');
    }

    const response = await fetchFn(url);
    if (!response || !response.ok) {
      const status = response && typeof response.status === 'number' ? response.status : 'unknown';
      throw new Error(`Failed to fetch theme JSON from "${url}" (HTTP ${status}).`);
    }

    const data = await response.json();
    return parseThemeJsonPayload(data, url, null);
  };
}

export default {
  createGitHubThemeLoader,
  createUrlThemeLoader
};
