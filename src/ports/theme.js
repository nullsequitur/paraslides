/**
 * @file theme.js
 * @description Theme Management Port bridging pure Core Theme models with external
 * theme loaders (Albedo, Custom, GitHub, URL) and UI renderers (Theme Applier, Menu).
 *
 * Pure JavaScript ES module with zero DOM, window, document, or fetch dependencies.
 */

import {
  THEME_AUTO,
  DEFAULT_THEME_ID,
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  getBuiltinThemes,
  normalizeThemeDescriptor,
  resolveActiveThemeId
} from '../core/theme.js';

/**
 * Creates a modular Theme Manager Port instance.
 *
 * @param {object} [options={}]
 * @param {string} [options.active='albedo-umbra'] - Active theme ID or 'auto'.
 * @param {string} [options.darkFallback='albedo-umbra'] - Dark fallback when active is 'auto'.
 * @param {string} [options.lightFallback='albedo-antumbra'] - Light fallback when active is 'auto'.
 * @param {boolean} [options.prefersDark=true] - Initial OS color-scheme preference.
 * @param {boolean} [options.includeBuiltins=true] - Register built-in Albedo 4-flavor themes.
 * @param {Array<object>} [options.initialThemes=[]] - Additional custom theme descriptors.
 * @param {Function} [options.onError=null] - Optional subscriber error handler.
 */
export function createThemeManager(options = {}) {
  const themes = new Map();
  const loaders = new Map();
  const subscribers = new Set();

  const onError = typeof options.onError === 'function' ? options.onError : null;
  const darkFallback = typeof options.darkFallback === 'string' && options.darkFallback.trim()
    ? options.darkFallback.trim()
    : DEFAULT_DARK_THEME_ID;
  const lightFallback = typeof options.lightFallback === 'string' && options.lightFallback.trim()
    ? options.lightFallback.trim()
    : DEFAULT_LIGHT_THEME_ID;

  let prefersDark = typeof options.prefersDark === 'boolean' ? options.prefersDark : true;
  const defaultActiveId = typeof options.active === 'string' && options.active.trim()
    ? options.active.trim()
    : DEFAULT_THEME_ID;
  let requestedId = defaultActiveId;

  if (options.includeBuiltins !== false) {
    for (const builtin of getBuiltinThemes()) {
      themes.set(builtin.id, builtin);
    }
  }

  if (Array.isArray(options.initialThemes)) {
    for (const raw of options.initialThemes) {
      const normalized = normalizeThemeDescriptor(raw);
      themes.set(normalized.id, normalized);
    }
  }

  function getResolvedTheme() {
    const targetId = resolveActiveThemeId(requestedId, prefersDark, { darkFallback, lightFallback });
    if (themes.has(targetId)) {
      return themes.get(targetId);
    }
    if (themes.has(darkFallback)) {
      return themes.get(darkFallback);
    }
    const first = themes.values().next();
    return first.done ? null : first.value;
  }

  function buildSnapshot(reason = 'update') {
    const resolved = getResolvedTheme();
    return Object.freeze({
      reason,
      requestedId,
      isAuto: requestedId === THEME_AUTO,
      activeId: resolved ? resolved.id : requestedId,
      theme: resolved,
      prefersDark,
      themes: Object.freeze(Array.from(themes.values()))
    });
  }

  function notify(reason) {
    const snapshot = buildSnapshot(reason);
    for (const listener of [...subscribers]) {
      if (!subscribers.has(listener)) continue;
      try {
        listener(snapshot);
      } catch (err) {
        if (onError) {
          try {
            onError(err, listener, snapshot);
          } catch {
            // Isolate failing error handler
          }
        }
      }
    }
    return snapshot;
  }

  function registerTheme(rawDescriptor) {
    const descriptor = normalizeThemeDescriptor(rawDescriptor);
    themes.set(descriptor.id, descriptor);
    notify('register');
    return descriptor;
  }

  function registerThemes(rawList) {
    if (!Array.isArray(rawList)) {
      throw new TypeError('registerThemes expects an array of theme descriptors.');
    }
    const registered = [];
    for (const item of rawList) {
      const descriptor = normalizeThemeDescriptor(item);
      themes.set(descriptor.id, descriptor);
      registered.push(descriptor);
    }
    if (registered.length > 0) {
      notify('register');
    }
    return registered;
  }

  function unregisterTheme(id) {
    if (typeof id !== 'string' || !themes.has(id)) return false;
    const removed = themes.delete(id);
    if (removed) {
      if (requestedId === id) {
        requestedId = defaultActiveId;
      }
      notify('unregister');
    }
    return removed;
  }

  function getTheme(id) {
    if (typeof id !== 'string') return null;
    return themes.get(id) || null;
  }

  function hasTheme(id) {
    return typeof id === 'string' && themes.has(id);
  }

  function listThemes() {
    return Array.from(themes.values());
  }

  function setTheme(id, opts = {}) {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new TypeError('Theme id must be a non-empty string.');
    }
    const cleanId = id.trim();
    if (cleanId !== THEME_AUTO && !themes.has(cleanId)) {
      throw new RangeError(`Theme "${cleanId}" is not registered.`);
    }
    const reason = (opts && typeof opts.reason === 'string' && opts.reason.trim())
      ? opts.reason.trim()
      : 'select';
    requestedId = cleanId;
    return notify(reason);
  }

  function cycleTheme(step = 1) {
    const list = listThemes();
    if (list.length === 0) return buildSnapshot('cycle');
    const safeStep = Number.isInteger(step) ? step : 1;
    const resolved = getResolvedTheme();
    const currentIdx = resolved ? list.findIndex((t) => t.id === resolved.id) : -1;
    const baseIdx = currentIdx >= 0 ? currentIdx : 0;
    const nextIdx = (((baseIdx + safeStep) % list.length) + list.length) % list.length;
    requestedId = list[nextIdx].id;
    return notify('cycle');
  }

  function resetTheme() {
    requestedId = defaultActiveId;
    return notify('reset');
  }

  function setPrefersDark(value) {
    const next = Boolean(value);
    if (next === prefersDark) return buildSnapshot('prefersColorScheme');
    prefersDark = next;
    return notify('prefersColorScheme');
  }

  function registerLoader(type, loaderFn) {
    if (typeof type !== 'string' || !type.trim()) {
      throw new TypeError('Theme loader type must be a non-empty string.');
    }
    if (typeof loaderFn !== 'function') {
      throw new TypeError('Theme loader must be a function.');
    }
    const key = type.trim().toLowerCase();
    loaders.set(key, loaderFn);
    return () => {
      if (loaders.get(key) === loaderFn) loaders.delete(key);
    };
  }

  async function loadSource(sourceSpec, loadOptions = {}) {
    const specType = typeof sourceSpec === 'string'
      ? (sourceSpec.trim().startsWith('github:') ? 'github' : 'url')
      : (sourceSpec && typeof sourceSpec === 'object' && typeof sourceSpec.type === 'string'
        ? sourceSpec.type.trim().toLowerCase()
        : null);

    if (!specType || !loaders.has(specType)) {
      throw new TypeError(`No theme loader registered for source type "${specType}".`);
    }

    const loaderFn = loaders.get(specType);
    const result = await loaderFn(sourceSpec, loadOptions);
    const loadedThemes = Array.isArray(result) ? result : (result ? [result] : []);
    if (loadedThemes.length > 0) {
      registerThemes(loadedThemes);
    }
    return loadedThemes;
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('Theme subscriber must be a function.');
    }
    subscribers.add(listener);
    const unsubscribe = () => subscribers.delete(listener);
    try {
      listener(buildSnapshot('hydrate'));
    } catch (err) {
      unsubscribe();
      throw err;
    }
    return unsubscribe;
  }

  return Object.freeze({
    registerTheme,
    registerThemes,
    unregisterTheme,
    getTheme,
    hasTheme,
    listThemes,
    getActiveThemeId: () => {
      const resolved = getResolvedTheme();
      return resolved ? resolved.id : requestedId;
    },
    getRequestedThemeId: () => requestedId,
    getResolvedTheme,
    setTheme,
    cycleTheme,
    resetTheme,
    setPrefersDark,
    registerLoader,
    loadSource,
    subscribe,
    getSnapshot: () => buildSnapshot('read')
  });
}
