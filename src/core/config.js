/**
 * @file config.js
 * @description Pure Core Extensible Configuration Schema, Defaults, Validation & Merger.
 *
 * Provides a modular, section-extensible domain configuration schema covering
 * theme selection, navigation, input presets, menus, HUD, orb, print, math,
 * and presenter tools. Pure JavaScript with zero DOM/CSS dependencies.
 */

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function deepClone(value) {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(deepClone);
  }
  if (!isPlainObject(value)) {
    return value;
  }
  const copy = {};
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    copy[key] = deepClone(value[key]);
  }
  return copy;
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  Object.freeze(obj);
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return obj;
}

/**
 * Default presentation configuration schema covering all modular subsystems.
 * @constant {Readonly<object>}
 */
export const DEFAULT_CONFIG = deepFreeze({
  theme: {
    active: 'albedo-umbra',
    darkFallback: 'albedo-umbra',
    lightFallback: 'albedo-antumbra',
    persist: true,
    allowRemote: false,
    custom: null,
    sources: []
  },
  navigation: {
    continuousWrap: true,
    countTimeoutMs: 1500,
    verticalMemory: 'stickyColumn',
    maxCount: 100
  },
  input: {
    enabled: true,
    presets: ['vim', 'arrows', 'chrome', 'presenter'],
    bindings: {},
    capture: true,
    enableCounts: true,
    enableSequences: true
  },
  touch: {
    enabled: true,
    swipeThresholdPx: 48,
    verticalSwipe: true,
    maxSwipeDurationMs: 800
  },
  hud: {
    enabled: true,
    visible: true
  },
  presenterOrb: {
    enabled: true,
    visible: true
  },
  mapMode: {
    enabled: true
  },
  menu: {
    enabled: true,
    defaultPanel: 'themes'
  },
  fullscreen: {
    enabled: true
  },
  hashRouter: {
    enabled: true,
    useReplaceState: true
  },
  print: {
    enabled: true,
    mode: 'main'
  },
  extensionAdvisory: {
    enabled: true,
    autoDismissMs: 10000
  },
  math: {
    enabled: true
  },
  cursorAutoHide: {
    enabled: true,
    delayMs: 2500,
    fullscreenOnly: true
  },
  laserPointer: {
    enabled: true,
    size: 9,
    glowSpread: 5,
    color: null
  },
  telestrator: {
    enabled: true,
    fadeDurationMs: 3000,
    strokeWidth: 3,
    pointerSize: 14,
    color: null
  }
});

/**
 * Registry of optional plugin/extension config sections registered at runtime.
 * @private
 */
const registeredSections = new Map();

/**
 * Registers an external module's configuration section (defaults + optional validator/merger).
 *
 * @param {string} name - Section key name.
 * @param {object} defaults - Plain object of default values for this section.
 * @param {{ validate?: (section: object, errors: string[]) => void, merge?: (base: object, overrides: object) => object }} [hooks={}]
 * @returns {() => void} Unregister callback.
 */
export function registerConfigSection(name, defaults, hooks = {}) {
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new TypeError('Config section name must be a non-empty string.');
  }
  if (!isPlainObject(defaults)) {
    throw new TypeError('Config section defaults must be a plain object.');
  }
  const key = name.trim();
  if (DANGEROUS_KEYS.has(key) || Object.prototype.hasOwnProperty.call(DEFAULT_CONFIG, key)) {
    throw new TypeError(`Cannot register reserved or built-in config section: "${key}".`);
  }
  const entry = {
    defaults: deepFreeze(deepClone(defaults)),
    validate: typeof hooks.validate === 'function' ? hooks.validate : null,
    merge: typeof hooks.merge === 'function' ? hooks.merge : null
  };
  registeredSections.set(key, entry);
  return () => {
    if (registeredSections.get(key) === entry) {
      registeredSections.delete(key);
    }
  };
}

/**
 * Lists all registered extension config section names.
 * @returns {string[]}
 */
export function getRegisteredConfigSections() {
  return Array.from(registeredSections.keys());
}

/**
 * Creates a fresh, deep copy of the default configuration schema (including any registered sections).
 *
 * @returns {object} Mutable clone of default configuration.
 */
export function createDefaultConfig() {
  const base = deepClone(DEFAULT_CONFIG);
  for (const [key, entry] of registeredSections.entries()) {
    base[key] = deepClone(entry.defaults);
  }
  return base;
}

/**
 * Helper to validate finite numbers within bounds.
 * @private
 */
function checkNumberField(section, field, path, { min = -Infinity, exclusiveMin = false } = {}, errors) {
  if (section[field] === undefined) return;
  const val = section[field];
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    errors.push(`${path} must be a finite number.`);
    return;
  }
  if (exclusiveMin ? val <= min : val < min) {
    const comparator = exclusiveMin ? `greater than ${min}` : (min === 0 ? 'non-negative' : `>= ${min}`);
    errors.push(`${path} must be ${comparator}.`);
  }
}

/**
 * Validates a configuration object against schema, type, finiteness, and value bounds.
 *
 * @param {*} config - Candidate configuration object.
 * @returns {{ isValid: boolean, errors: string[] }} Validation result.
 */
export function validateConfig(config) {
  const errors = [];

  if (!isPlainObject(config)) {
    return {
      isValid: false,
      errors: ['Configuration must be a non-null object.']
    };
  }

  const sectionKeys = [
    'theme', 'navigation', 'input', 'touch', 'hud', 'presenterOrb', 'mapMode',
    'menu', 'fullscreen', 'hashRouter', 'print', 'extensionAdvisory',
    'math', 'cursorAutoHide', 'laserPointer', 'telestrator'
  ];

  for (const key of sectionKeys) {
    if (config[key] !== undefined && !isPlainObject(config[key])) {
      errors.push(`${key} must be a plain object.`);
    }
  }

  if (isPlainObject(config.cursorAutoHide)) {
    if (config.cursorAutoHide.enabled !== undefined && typeof config.cursorAutoHide.enabled !== 'boolean') {
      errors.push('cursorAutoHide.enabled must be a boolean.');
    }
    if (config.cursorAutoHide.fullscreenOnly !== undefined && typeof config.cursorAutoHide.fullscreenOnly !== 'boolean') {
      errors.push('cursorAutoHide.fullscreenOnly must be a boolean.');
    }
    checkNumberField(config.cursorAutoHide, 'delayMs', 'cursorAutoHide.delayMs', { min: 0 }, errors);
  }

  if (isPlainObject(config.laserPointer)) {
    if (config.laserPointer.enabled !== undefined && typeof config.laserPointer.enabled !== 'boolean') {
      errors.push('laserPointer.enabled must be a boolean.');
    }
    checkNumberField(config.laserPointer, 'size', 'laserPointer.size', { min: 0, exclusiveMin: true }, errors);
    checkNumberField(config.laserPointer, 'glowSpread', 'laserPointer.glowSpread', { min: 0 }, errors);
    if (config.laserPointer.color !== undefined && config.laserPointer.color !== null && typeof config.laserPointer.color !== 'string') {
      errors.push('laserPointer.color must be a string or null.');
    }
  }

  if (isPlainObject(config.telestrator)) {
    if (config.telestrator.enabled !== undefined && typeof config.telestrator.enabled !== 'boolean') {
      errors.push('telestrator.enabled must be a boolean.');
    }
    checkNumberField(config.telestrator, 'fadeDurationMs', 'telestrator.fadeDurationMs', { min: 0 }, errors);
    checkNumberField(config.telestrator, 'strokeWidth', 'telestrator.strokeWidth', { min: 0, exclusiveMin: true }, errors);
    checkNumberField(config.telestrator, 'pointerSize', 'telestrator.pointerSize', { min: 0, exclusiveMin: true }, errors);
    if (config.telestrator.color !== undefined && config.telestrator.color !== null && typeof config.telestrator.color !== 'string') {
      errors.push('telestrator.color must be a string or null.');
    }
  }

  if (isPlainObject(config.navigation)) {
    if (config.navigation.continuousWrap !== undefined && typeof config.navigation.continuousWrap !== 'boolean') {
      errors.push('navigation.continuousWrap must be a boolean.');
    }
    checkNumberField(config.navigation, 'countTimeoutMs', 'navigation.countTimeoutMs', { min: 0 }, errors);
    checkNumberField(config.navigation, 'maxCount', 'navigation.maxCount', { min: 1 }, errors);
    if (
      config.navigation.verticalMemory !== undefined &&
      config.navigation.verticalMemory !== 'stickyColumn' &&
      config.navigation.verticalMemory !== 'sectionMemory'
    ) {
      errors.push('navigation.verticalMemory must be "stickyColumn" or "sectionMemory".');
    }
  }

  if (isPlainObject(config.theme)) {
    if (config.theme.active !== undefined && typeof config.theme.active !== 'string') {
      errors.push('theme.active must be a string.');
    }
    if (config.theme.persist !== undefined && typeof config.theme.persist !== 'boolean') {
      errors.push('theme.persist must be a boolean.');
    }
    if (config.theme.allowRemote !== undefined && typeof config.theme.allowRemote !== 'boolean') {
      errors.push('theme.allowRemote must be a boolean.');
    }
    if (config.theme.sources !== undefined && !Array.isArray(config.theme.sources)) {
      errors.push('theme.sources must be an array.');
    }
    if (config.theme.custom !== undefined && config.theme.custom !== null && !isPlainObject(config.theme.custom) && !Array.isArray(config.theme.custom)) {
      errors.push('theme.custom must be a plain object, array of theme objects, or null.');
    }
  }

  if (isPlainObject(config.print)) {
    if (config.print.mode !== undefined && !['main', 'interleaved', 'appendix'].includes(config.print.mode)) {
      errors.push('print.mode must be "main", "interleaved", or "appendix".');
    }
  }

  if (isPlainObject(config.extensionAdvisory)) {
    checkNumberField(config.extensionAdvisory, 'autoDismissMs', 'extensionAdvisory.autoDismissMs', { min: 0 }, errors);
  }

  if (isPlainObject(config.input)) {
    if (config.input.presets !== undefined && !Array.isArray(config.input.presets)) {
      errors.push('input.presets must be an array of preset names.');
    }
    if (config.input.bindings !== undefined && !isPlainObject(config.input.bindings)) {
      errors.push('input.bindings must be a plain object.');
    }
  }

  if (isPlainObject(config.touch)) {
    if (config.touch.enabled !== undefined && typeof config.touch.enabled !== 'boolean') {
      errors.push('touch.enabled must be a boolean.');
    }
    if (config.touch.verticalSwipe !== undefined && typeof config.touch.verticalSwipe !== 'boolean') {
      errors.push('touch.verticalSwipe must be a boolean.');
    }
    checkNumberField(config.touch, 'swipeThresholdPx', 'touch.swipeThresholdPx', { min: 0, exclusiveMin: true }, errors);
    checkNumberField(config.touch, 'maxSwipeDurationMs', 'touch.maxSwipeDurationMs', { min: 0 }, errors);
  }

  // Run validators for any registered extension sections
  for (const [key, entry] of registeredSections.entries()) {
    if (config[key] !== undefined) {
      if (!isPlainObject(config[key])) {
        errors.push(`${key} must be a plain object.`);
      } else if (entry.validate) {
        entry.validate(config[key], errors);
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

/**
 * Helper for safe finite numeric clamping.
 * @private
 */
function clampFinite(value, min, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, value);
}

/**
 * Deep-merges user configuration overrides into a base configuration object.
 * Clamps finite numeric values to valid thresholds, ignores NaN/Infinity/wrong types,
 * and preserves registered/custom sections cleanly.
 *
 * @param {object} [base=createDefaultConfig()] - Base configuration.
 * @param {object|null|undefined} [overrides=null] - User configuration overrides.
 * @returns {object} Merged configuration object.
 */
function applySectionOverrides(result, source) {
  if (!isPlainObject(source)) return;

  if (isPlainObject(source.cursorAutoHide)) {
    const src = source.cursorAutoHide;
    if (typeof src.enabled === 'boolean') result.cursorAutoHide.enabled = src.enabled;
    result.cursorAutoHide.delayMs = clampFinite(src.delayMs, 0, result.cursorAutoHide.delayMs);
    if (typeof src.fullscreenOnly === 'boolean') result.cursorAutoHide.fullscreenOnly = src.fullscreenOnly;
  }

  if (isPlainObject(source.laserPointer)) {
    const src = source.laserPointer;
    if (typeof src.enabled === 'boolean') result.laserPointer.enabled = src.enabled;
    result.laserPointer.size = clampFinite(src.size, 1, result.laserPointer.size);
    result.laserPointer.glowSpread = clampFinite(src.glowSpread, 0, result.laserPointer.glowSpread);
    if (typeof src.color === 'string' || src.color === null) result.laserPointer.color = src.color;
  }

  if (isPlainObject(source.telestrator)) {
    const src = source.telestrator;
    if (typeof src.enabled === 'boolean') result.telestrator.enabled = src.enabled;
    result.telestrator.fadeDurationMs = clampFinite(src.fadeDurationMs, 0, result.telestrator.fadeDurationMs);
    result.telestrator.strokeWidth = clampFinite(src.strokeWidth, 1, result.telestrator.strokeWidth);
    result.telestrator.pointerSize = clampFinite(src.pointerSize, 4, result.telestrator.pointerSize);
    if (typeof src.color === 'string' || src.color === null) result.telestrator.color = src.color;
  }

  if (isPlainObject(source.navigation)) {
    const src = source.navigation;
    if (typeof src.continuousWrap === 'boolean') result.navigation.continuousWrap = src.continuousWrap;
    result.navigation.countTimeoutMs = clampFinite(src.countTimeoutMs, 0, result.navigation.countTimeoutMs);
    result.navigation.maxCount = Math.trunc(clampFinite(src.maxCount, 1, result.navigation.maxCount));
    if (src.verticalMemory === 'stickyColumn' || src.verticalMemory === 'sectionMemory') {
      result.navigation.verticalMemory = src.verticalMemory;
    }
  }

  if (isPlainObject(source.theme)) {
    const src = source.theme;
    if (typeof src.active === 'string' && src.active.trim().length > 0) result.theme.active = src.active.trim();
    if (typeof src.darkFallback === 'string' && src.darkFallback.trim().length > 0) result.theme.darkFallback = src.darkFallback.trim();
    if (typeof src.lightFallback === 'string' && src.lightFallback.trim().length > 0) result.theme.lightFallback = src.lightFallback.trim();
    if (typeof src.persist === 'boolean') result.theme.persist = src.persist;
    if (typeof src.allowRemote === 'boolean') result.theme.allowRemote = src.allowRemote;
    if (src.custom === null || isPlainObject(src.custom) || Array.isArray(src.custom)) {
      result.theme.custom = deepClone(src.custom);
    }
    if (Array.isArray(src.sources)) {
      result.theme.sources = deepClone(src.sources);
    }
  }

  if (isPlainObject(source.input)) {
    const src = source.input;
    if (typeof src.enabled === 'boolean') result.input.enabled = src.enabled;
    if (Array.isArray(src.presets)) result.input.presets = [...src.presets];
    if (isPlainObject(src.bindings)) {
      result.input.bindings = { ...result.input.bindings, ...deepClone(src.bindings) };
    }
    if (typeof src.capture === 'boolean') result.input.capture = src.capture;
    if (typeof src.enableCounts === 'boolean') result.input.enableCounts = src.enableCounts;
    if (typeof src.enableSequences === 'boolean') result.input.enableSequences = src.enableSequences;
  }

  if (isPlainObject(source.touch)) {
    const src = source.touch;
    if (typeof src.enabled === 'boolean') result.touch.enabled = src.enabled;
    if (typeof src.verticalSwipe === 'boolean') result.touch.verticalSwipe = src.verticalSwipe;
    result.touch.swipeThresholdPx = clampFinite(src.swipeThresholdPx, 10, result.touch.swipeThresholdPx);
    result.touch.maxSwipeDurationMs = clampFinite(src.maxSwipeDurationMs, 0, result.touch.maxSwipeDurationMs);
  }

  if (isPlainObject(source.hud)) {
    if (typeof source.hud.enabled === 'boolean') result.hud.enabled = source.hud.enabled;
    if (typeof source.hud.visible === 'boolean') result.hud.visible = source.hud.visible;
  }

  if (isPlainObject(source.presenterOrb)) {
    if (typeof source.presenterOrb.enabled === 'boolean') result.presenterOrb.enabled = source.presenterOrb.enabled;
    if (typeof source.presenterOrb.visible === 'boolean') result.presenterOrb.visible = source.presenterOrb.visible;
  }

  if (isPlainObject(source.mapMode)) {
    if (typeof source.mapMode.enabled === 'boolean') result.mapMode.enabled = source.mapMode.enabled;
  }

  if (isPlainObject(source.menu)) {
    if (typeof source.menu.enabled === 'boolean') result.menu.enabled = source.menu.enabled;
    if (typeof source.menu.defaultPanel === 'string' && source.menu.defaultPanel.trim()) {
      result.menu.defaultPanel = source.menu.defaultPanel.trim();
    }
  }

  if (isPlainObject(source.fullscreen)) {
    if (typeof source.fullscreen.enabled === 'boolean') result.fullscreen.enabled = source.fullscreen.enabled;
  }

  if (isPlainObject(source.hashRouter)) {
    if (typeof source.hashRouter.enabled === 'boolean') result.hashRouter.enabled = source.hashRouter.enabled;
    if (typeof source.hashRouter.useReplaceState === 'boolean') result.hashRouter.useReplaceState = source.hashRouter.useReplaceState;
  }

  if (isPlainObject(source.print)) {
    if (typeof source.print.enabled === 'boolean') result.print.enabled = source.print.enabled;
    if (['main', 'interleaved', 'appendix'].includes(source.print.mode)) {
      result.print.mode = source.print.mode;
    }
  }

  if (isPlainObject(source.extensionAdvisory)) {
    if (typeof source.extensionAdvisory.enabled === 'boolean') result.extensionAdvisory.enabled = source.extensionAdvisory.enabled;
    result.extensionAdvisory.autoDismissMs = clampFinite(source.extensionAdvisory.autoDismissMs, 0, result.extensionAdvisory.autoDismissMs);
  }

  if (isPlainObject(source.math)) {
    if (typeof source.math.enabled === 'boolean') result.math.enabled = source.math.enabled;
  }

  // Merge registered extension sections and preserve any safe custom user sections
  const builtInKeys = new Set(Object.keys(DEFAULT_CONFIG));
  for (const key of Object.keys(source)) {
    if (DANGEROUS_KEYS.has(key) || builtInKeys.has(key)) continue;
    const reg = registeredSections.get(key);
    if (reg) {
      if (isPlainObject(source[key])) {
        result[key] = reg.merge
          ? reg.merge(result[key] || deepClone(reg.defaults), deepClone(source[key]))
          : { ...(result[key] || deepClone(reg.defaults)), ...deepClone(source[key]) };
      }
    } else if (source[key] !== undefined) {
      result[key] = isPlainObject(result[key]) && isPlainObject(source[key])
        ? { ...result[key], ...deepClone(source[key]) }
        : deepClone(source[key]);
    }
  }
}

export function mergeConfig(base = createDefaultConfig(), overrides = null) {
  const result = createDefaultConfig();

  if (isPlainObject(base)) {
    applySectionOverrides(result, base);
  }
  if (isPlainObject(overrides)) {
    applySectionOverrides(result, overrides);
  }

  return result;
}

export default {
  DEFAULT_CONFIG,
  createDefaultConfig,
  validateConfig,
  mergeConfig,
  registerConfigSection,
  getRegisteredConfigSections
};
