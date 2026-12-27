/**
 * @file config-loader.js
 * @description Inbound Declarative Configuration Loader Adapter.
 *
 * Reads and parses presentation configuration from declarative HTML script elements
 * (<script type="application/json" id="paraslides-config">) or element data attributes
 * (data-paraslides-config / data-config) and merges them with default Core configuration.
 * Pure ES module with zero external runtime dependencies.
 */

import { createDefaultConfig, mergeConfig, validateConfig } from '../../core/config.js';

/**
 * Checks whether a value is a non-null plain object (not an array or primitive).
 * @private
 * @param {*} value
 * @returns {boolean}
 */
const DANGEROUS_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function safeJsonParse(rawText) {
  return JSON.parse(rawText, (key, value) => (
    DANGEROUS_JSON_KEYS.has(key) ? undefined : value
  ));
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Emits a warning if console.warn is available.
 * @private
 * @param {...*} args
 */
function warn(...args) {
  if (typeof console !== 'undefined' && typeof console.warn === 'function') {
    console.warn(...args);
  }
}

/**
 * Verifies that a candidate config script element is a `<script>` tag when `tagName` is present.
 * @private
 * @param {Element|object|null} el
 * @returns {boolean}
 */
function isValidScriptElement(el) {
  if (!el || typeof el !== 'object') return false;
  if (el.tagName && String(el.tagName).toUpperCase() !== 'SCRIPT') {
    return false;
  }
  return true;
}

/**
 * Locates the declarative `<script>` configuration element, checking `targetElement`
 * scope first before falling back to `doc.getElementById('paraslides-config')` and
 * `doc.querySelector(...)`.
 *
 * @private
 * @param {Element|object|null} targetElement
 * @param {Document|object|null} doc
 * @returns {Element|object|null}
 */
function findConfigScriptElement(targetElement, doc) {
  // 1. Check targetElement scope first (supports multi-deck documents cleanly)
  if (targetElement && typeof targetElement.querySelector === 'function') {
    const scoped = targetElement.querySelector('script#paraslides-config, script[data-paraslides-config]');
    if (isValidScriptElement(scoped)) {
      return scoped;
    }
  }

  // 2. Fall back to document scope
  if (doc) {
    if (typeof doc.getElementById === 'function') {
      const byId = doc.getElementById('paraslides-config');
      if (byId) {
        if (isValidScriptElement(byId)) {
          return byId;
        }
        warn('[paraslides] Ignoring #paraslides-config element because it is not a <script> tag.');
      }
    }

    if (typeof doc.querySelector === 'function') {
      const queried = doc.querySelector('script#paraslides-config, script[data-paraslides-config]');
      if (isValidScriptElement(queried)) {
        return queried;
      }
    }
  }

  return null;
}

/**
 * Validates a parsed candidate config layer and warns on schema issues before merging.
 * @private
 * @param {object} candidate
 * @param {string} sourceLabel
 */
function warnIfInvalid(candidate, sourceLabel) {
  const validation = validateConfig(candidate);
  if (!validation.isValid) {
    warn(`[paraslides] Configuration validation issues in ${sourceLabel}:`, validation.errors);
  }
}

/**
 * Loads and merges presentation configuration from the DOM and optional programmatic overrides.
 *
 * Precedence order (highest to lowest):
 * 1. options.overrides (explicit programmatic overrides)
 * 2. <script type="application/json" id="paraslides-config"> element content (targetElement scope first, then document)
 * 3. data-paraslides-config or data-config attribute on targetElement
 * 4. Core default configuration (createDefaultConfig())
 *
 * @param {Element|object} [targetElement] - Deck or presentation container element.
 * @param {object} [options={}] - Options.
 * @param {Document|object} [options.document] - Target document override.
 * @param {object} [options.overrides] - Programmatic configuration overrides.
 * @returns {object} Normalized, validated presentation configuration.
 */
export function loadConfigFromDOM(targetElement = null, options = {}) {
  const doc = options.document
    || (targetElement && targetElement.ownerDocument)
    || (typeof document !== 'undefined' ? document : null);

  let merged = createDefaultConfig();

  // 1. Check data attributes on targetElement
  if (targetElement) {
    const rawAttr = (typeof targetElement.getAttribute === 'function')
      ? (targetElement.getAttribute('data-paraslides-config') || targetElement.getAttribute('data-config'))
      : (targetElement.dataset?.paraslidesConfig || targetElement.dataset?.config);

    const trimmedAttr = typeof rawAttr === 'string' ? rawAttr.trim() : '';
    if (trimmedAttr) {
      try {
        const parsedAttr = safeJsonParse(trimmedAttr);
        if (!isPlainObject(parsedAttr)) {
          warn('[paraslides] Ignoring declarative config from data attribute: expected a JSON object.');
        } else {
          warnIfInvalid(parsedAttr, 'data attribute');
          merged = mergeConfig(merged, parsedAttr);
        }
      } catch (err) {
        warn('[paraslides] Failed to parse declarative config from data attribute:', err);
      }
    }
  }

  // 2. Check <script type="application/json" id="paraslides-config"> (targetElement scope first)
  const scriptEl = findConfigScriptElement(targetElement, doc);
  const trimmedScript = scriptEl && typeof scriptEl.textContent === 'string'
    ? scriptEl.textContent.trim()
    : '';
  if (trimmedScript) {
    try {
      const parsedScript = safeJsonParse(trimmedScript);
      if (!isPlainObject(parsedScript)) {
        warn('[paraslides] Ignoring declarative config from <script> element: expected a JSON object.');
      } else {
        warnIfInvalid(parsedScript, '<script> element');
        merged = mergeConfig(merged, parsedScript);
      }
    } catch (err) {
      warn('[paraslides] Failed to parse declarative config from <script> element:', err);
    }
  }

  // 3. Apply programmatic overrides (highest priority)
  if (options.overrides !== undefined && options.overrides !== null) {
    if (!isPlainObject(options.overrides)) {
      warn('[paraslides] Ignoring programmatic config overrides: expected a plain object.');
    } else {
      warnIfInvalid(options.overrides, 'programmatic overrides');
      merged = mergeConfig(merged, options.overrides);
    }
  }

  // 4. Final validation check on merged config
  const finalValidation = validateConfig(merged);
  if (!finalValidation.isValid) {
    warn('[paraslides] Merged configuration validation issues:', finalValidation.errors);
  }

  return merged;
}

export default loadConfigFromDOM;
