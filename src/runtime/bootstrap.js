/**
 * @file bootstrap.js
 * @description Modular Runtime Presentation Assembler & Module Registry.
 *
 * Orchestrates Core, Ports, Theme Engine, and all opt-in/swappable Adapters
 * through a uniform `{ id, enabled, mount(ctx) => handle }` module lifecycle.
 * Every subsystem (theme, navigation/input, menu, overview map, HUD, orb,
 * fullscreen, hash router, print, math, extension advisory, cursor auto-hide,
 * laser pointer, telestrator) can be individually toggled, replaced, or extended.
 */

import { loadDeckFromDOM } from '../adapters/parsers/dom-loader.js';
import { loadConfigFromDOM } from '../adapters/parsers/config-loader.js';
import { attachMathToDOM } from '../adapters/parsers/math.js';
import { createCommandDispatcher } from '../ports/input.js';
import { createThemeManager } from '../ports/theme.js';
import { createUICoordinator } from '../ports/ui.js';
import {
  createAlbedoManifestLoader,
  registerCustomThemesFromConfig
} from '../adapters/theme/albedo-loader.js';
import {
  createGitHubThemeLoader,
  createUrlThemeLoader
} from '../adapters/theme/github-loader.js';
import { attachThemeApplier } from '../adapters/theme/dom-theme-applier.js';
import { attachKeyboardAdapter } from '../adapters/input/vim-keys.js';
import { attachTouchAdapter } from '../adapters/input/touch.js';
import { attachHashRouter } from '../adapters/input/hash-router.js';
import { attachVimExtensionAdvisory } from '../adapters/input/vim-extension-advisory.js';
import { attachViewportRenderer, injectViewportStyles } from '../adapters/render/viewport.js';
import { attachHudRenderer, injectHudStyles } from '../adapters/render/hud.js';
import { attachPresenterOrb, injectPresenterOrbStyles } from '../adapters/render/presenter-orb.js';
import { attachMapMode, injectMapStyles } from '../adapters/render/map-mode.js';
import { attachMenu, injectMenuStyles } from '../adapters/render/menu.js';
import { attachFullscreenAdapter } from '../adapters/render/fullscreen.js';
import { attachPrintAdapter, injectPrintStyles } from '../adapters/render/print.js';
import { attachCursorAutoHide, injectCursorAutoHideStyles } from '../adapters/render/cursor-auto-hide.js';
import { attachLaserPointer, injectLaserPointerStyles } from '../adapters/render/laser-pointer.js';
import { attachTelestrator, injectTelestratorStyles } from '../adapters/render/telestrator.js';

/**
 * Safely invokes teardown on any adapter handle (supports `.destroy()`, `.detach()`, or function).
 * @private
 */
function teardownHandle(handle) {
  if (!handle) return;
  if (typeof handle.destroy === 'function') {
    handle.destroy();
  } else if (typeof handle.detach === 'function') {
    handle.detach();
  } else if (typeof handle === 'function') {
    handle();
  }
}

/**
 * Creates a pluggable module registry for composing presentation subsystems.
 */
export function createModuleRegistry(initialModules = []) {
  const definitions = new Map();
  const mounted = new Map();
  const mountOrder = [];

  function register(moduleDef) {
    if (!moduleDef || typeof moduleDef !== 'object' || typeof moduleDef.id !== 'string' || !moduleDef.id.trim()) {
      throw new TypeError('Module definition must include a non-empty string "id".');
    }
    if (typeof moduleDef.mount !== 'function') {
      throw new TypeError(`Module "${moduleDef.id}" must provide a mount(ctx) function.`);
    }
    definitions.set(moduleDef.id.trim(), moduleDef);
    return () => unregister(moduleDef.id.trim());
  }

  function unregister(id) {
    if (mounted.has(id)) {
      teardownHandle(mounted.get(id));
      mounted.delete(id);
      const idx = mountOrder.indexOf(id);
      if (idx !== -1) mountOrder.splice(idx, 1);
    }
    return definitions.delete(id);
  }

  function get(id) {
    return mounted.get(id) || null;
  }

  function has(id) {
    return mounted.has(id);
  }

  function list() {
    return Array.from(definitions.keys());
  }

  function listMounted() {
    return [...mountOrder];
  }

  function mountAll(ctx, { exclude = [] } = {}) {
    const excludeSet = new Set(exclude);
    try {
      for (const [id, def] of definitions.entries()) {
        if (excludeSet.has(id)) continue;
        if (typeof def.enabled === 'function' && !def.enabled(ctx.config, ctx)) {
          continue;
        }
        // If re-mounting an already-mounted ID, tear down the prior handle first
        if (mounted.has(id)) {
          teardownHandle(mounted.get(id));
          mounted.delete(id);
          const prevIdx = mountOrder.indexOf(id);
          if (prevIdx !== -1) mountOrder.splice(prevIdx, 1);
        }
        const handle = def.mount(ctx);
        if (handle !== null && handle !== undefined) {
          mounted.set(id, handle);
          mountOrder.push(id);
        }
      }
    } catch (err) {
      destroyAll();
      throw err;
    }
    return mounted;
  }

  function destroyAll() {
    // Destroy in reverse mount order so dependents detach before foundations
    for (let i = mountOrder.length - 1; i >= 0; i--) {
      const id = mountOrder[i];
      try {
        teardownHandle(mounted.get(id));
      } catch (_err) {
        // Isolate teardown failures
      }
      mounted.delete(id);
    }
    mountOrder.length = 0;
  }

  for (const mod of initialModules) {
    register(mod);
  }

  return Object.freeze({
    register,
    unregister,
    get,
    has,
    list,
    listMounted,
    mountAll,
    destroyAll
  });
}

/**
 * Resolves or creates the shared bottom-right `.paraslides-dock` flex container
 * that cleanly decouples `#hud` and `#presenter-orb`.
 * @private
 */
function ensureDockContainer(doc, body, hudEl) {
  if (!doc || !body) return { dockEl: null, created: false };

  let existing = typeof doc.querySelector === 'function' ? doc.querySelector('.paraslides-dock') : null;
  if (existing) {
    return { dockEl: existing, created: false };
  }

  if (typeof doc.createElement !== 'function') {
    return { dockEl: null, created: false };
  }

  const dockEl = doc.createElement('div');
  dockEl.className = 'paraslides-dock';
  if (typeof dockEl.setAttribute === 'function') {
    dockEl.setAttribute('data-paraslides-ui', 'true');
  }

  // Move pre-existing #hud into the dock so HUD and Orb flex cleanly together
  if (hudEl && typeof dockEl.appendChild === 'function') {
    if (hudEl.parentNode && typeof hudEl.parentNode.removeChild === 'function') {
      hudEl.parentNode.removeChild(hudEl);
    }
    dockEl.appendChild(hudEl);
  }

  if (typeof body.appendChild === 'function') {
    body.appendChild(dockEl);
  }

  return { dockEl, created: true };
}

/**
 * Returns the default ordered list of built-in modular presentation subsystems.
 */
export function createBuiltinModules() {
  return [
    {
      id: 'theme',
      enabled: () => true,
      mount(ctx) {
        return attachThemeApplier(ctx.themeManager, {
          documentRef: ctx.documentRef,
          windowRef: ctx.windowRef,
          targetElement: ctx.themeTarget,
          persist: ctx.config.theme?.persist !== false,
          allowRemote: Boolean(ctx.config.theme?.allowRemote),
          storage: ctx.storage
        });
      }
    },
    {
      id: 'viewport',
      enabled: () => true,
      mount(ctx) {
        if (ctx.injectStyles) injectViewportStyles(ctx.documentRef);
        return attachViewportRenderer(ctx.dispatcher, ctx.deckEl, {
          slideMap: ctx.slideMap,
          injectStyles: false
        });
      }
    },
    {
      id: 'dock',
      enabled: (cfg) => cfg.hud?.enabled !== false || cfg.presenterOrb?.enabled !== false,
      mount(ctx) {
        const { dockEl, created } = ensureDockContainer(ctx.documentRef, ctx.overlayRoot, ctx.hudEl);
        ctx.dockEl = dockEl;
        return {
          element: dockEl,
          destroy() {
            if (created && dockEl && dockEl.parentNode && typeof dockEl.parentNode.removeChild === 'function') {
              // Restore pre-existing #hud back to overlayRoot if needed
              if (ctx.hudEl && ctx.hudEl.parentNode === dockEl && ctx.overlayRoot && typeof ctx.overlayRoot.appendChild === 'function') {
                dockEl.removeChild(ctx.hudEl);
                ctx.overlayRoot.appendChild(ctx.hudEl);
              }
              dockEl.parentNode.removeChild(dockEl);
            }
          }
        };
      }
    },
    {
      id: 'hud',
      enabled: (cfg) => cfg.hud?.enabled !== false,
      mount(ctx) {
        if (ctx.injectStyles) injectHudStyles(ctx.documentRef);
        const container = ctx.hudEl || ctx.dockEl || ctx.overlayRoot;
        if (!container) return null;
        const handle = attachHudRenderer(ctx.dispatcher, container, {
          injectStyles: false,
          showMenuButton: ctx.config.menu?.enabled !== false
        });
        if (ctx.config.hud?.visible === false) {
          if (typeof handle.setVisible === 'function') {
            handle.setVisible(false);
          } else if (typeof handle.hide === 'function') {
            handle.hide();
          }
        }
        return handle;
      }
    },
    {
      id: 'presenterOrb',
      enabled: (cfg) => cfg.presenterOrb?.enabled !== false,
      mount(ctx) {
        if (ctx.injectStyles) injectPresenterOrbStyles(ctx.documentRef);
        const target = ctx.dockEl || ctx.overlayRoot;
        if (!target) return null;
        const handle = attachPresenterOrb(ctx.dispatcher, target, {
          injectStyles: false,
          document: ctx.documentRef,
          documentRef: ctx.documentRef
        });
        if (ctx.config.presenterOrb?.visible === false) {
          if (typeof handle.setVisible === 'function') {
            handle.setVisible(false);
          } else if (typeof handle.hide === 'function') {
            handle.hide();
          }
        }
        return handle;
      }
    },
    {
      id: 'print',
      enabled: (cfg) => cfg.print?.enabled !== false,
      mount(ctx) {
        if (ctx.injectStyles) injectPrintStyles(ctx.documentRef);
        const mode = ctx.config.print?.mode || 'main';
        const normalizedMode = mode === 'main' ? 'main-only' : mode;
        return attachPrintAdapter(ctx.deckEl, ctx.windowRef, {
          mode: normalizedMode,
          defaultMode: normalizedMode,
          injectStyles: false
        });
      }
    },
    {
      id: 'mapMode',
      enabled: (cfg) => cfg.mapMode?.enabled !== false,
      mount(ctx) {
        if (ctx.injectStyles) injectMapStyles(ctx.documentRef);
        return attachMapMode(ctx.dispatcher, ctx.overlayRoot || ctx.deckEl, {
          topology: ctx.topology,
          keyTarget: ctx.windowRef,
          document: ctx.documentRef,
          documentRef: ctx.documentRef,
          uiCoordinator: ctx.uiCoordinator,
          bufferTimeout: ctx.config.navigation?.countTimeoutMs,
          injectStyles: false
        });
      }
    },
    {
      id: 'menu',
      enabled: (cfg) => cfg.menu?.enabled !== false,
      mount(ctx) {
        if (ctx.injectStyles) injectMenuStyles(ctx.documentRef);
        return attachMenu(ctx.dispatcher, {
          container: ctx.overlayRoot || ctx.deckEl,
          document: ctx.documentRef,
          documentRef: ctx.documentRef,
          window: ctx.windowRef,
          windowRef: ctx.windowRef,
          themeManager: ctx.themeManager,
          uiCoordinator: ctx.uiCoordinator,
          printAdapter: ctx.registry.get('print'),
          getPrintAdapter: () => ctx.registry.get('print'),
          config: ctx.config,
          defaultPanel: ctx.config.menu?.defaultPanel || 'themes',
          allowRemoteThemes: Boolean(ctx.config.theme?.allowRemote),
          injectStyles: false
        });
      }
    },
    {
      id: 'fullscreen',
      enabled: (cfg) => cfg.fullscreen?.enabled !== false,
      mount(ctx) {
        const fsTarget = ctx.documentRef?.documentElement || ctx.deckEl;
        return attachFullscreenAdapter(ctx.dispatcher, fsTarget, {
          document: ctx.documentRef,
          documentRef: ctx.documentRef,
          window: ctx.windowRef,
          windowRef: ctx.windowRef,
          uiCoordinator: ctx.uiCoordinator
        });
      }
    },
    {
      id: 'hashRouter',
      enabled: (cfg) => cfg.hashRouter?.enabled !== false,
      mount(ctx) {
        return attachHashRouter(ctx.dispatcher, ctx.windowRef, {
          useReplaceState: ctx.config.hashRouter?.useReplaceState !== false
        });
      }
    },
    {
      id: 'keyboard',
      enabled: (cfg) => cfg.input?.enabled !== false,
      mount(ctx) {
        const inputCfg = ctx.config.input || {};
        const navCfg = ctx.config.navigation || {};
        return attachKeyboardAdapter(ctx.dispatcher, ctx.windowRef, {
          presets: inputCfg.presets,
          bindings: inputCfg.bindings,
          capture: inputCfg.capture !== false,
          countTimeoutMs: navCfg.countTimeoutMs,
          maxCount: navCfg.maxCount,
          enableCounts: inputCfg.enableCounts !== false,
          enableSequences: inputCfg.enableSequences !== false,
          uiCoordinator: ctx.uiCoordinator
        });
      }
    },
    {
      id: 'touch',
      enabled: (cfg) => cfg.touch?.enabled !== false,
      mount(ctx) {
        if (!ctx.deckEl || typeof ctx.deckEl.addEventListener !== 'function') return null;
        const touchCfg = ctx.config.touch || {};
        return attachTouchAdapter(ctx.dispatcher, ctx.deckEl, {
          swipeThresholdPx: touchCfg.swipeThresholdPx,
          verticalSwipe: touchCfg.verticalSwipe !== false,
          maxSwipeDurationMs: touchCfg.maxSwipeDurationMs,
          uiCoordinator: ctx.uiCoordinator
        });
      }
    },
    {
      id: 'extensionAdvisory',
      enabled: (cfg) => cfg.extensionAdvisory?.enabled !== false,
      mount(ctx) {
        if (!ctx.overlayRoot) return null;
        return attachVimExtensionAdvisory(ctx.overlayRoot, {
          window: ctx.windowRef,
          windowRef: ctx.windowRef,
          document: ctx.documentRef,
          documentRef: ctx.documentRef,
          autoDismissMs: ctx.config.extensionAdvisory?.autoDismissMs,
          injectStyles: ctx.injectStyles
        });
      }
    },
    {
      id: 'cursorAutoHide',
      enabled: (cfg) => cfg.cursorAutoHide?.enabled !== false,
      mount(ctx) {
        if (!ctx.overlayRoot) return null;
        if (ctx.injectStyles) injectCursorAutoHideStyles(ctx.documentRef);
        return attachCursorAutoHide(ctx.overlayRoot, {
          ...ctx.config.cursorAutoHide,
          document: ctx.documentRef,
          documentRef: ctx.documentRef,
          uiCoordinator: ctx.uiCoordinator,
          injectStyles: false
        });
      }
    },
    {
      id: 'laserPointer',
      enabled: (cfg) => cfg.laserPointer?.enabled !== false,
      mount(ctx) {
        if (!ctx.overlayRoot) return null;
        if (ctx.injectStyles) injectLaserPointerStyles(ctx.documentRef);
        return attachLaserPointer(ctx.dispatcher, ctx.overlayRoot, {
          ...ctx.config.laserPointer,
          document: ctx.documentRef,
          documentRef: ctx.documentRef,
          uiCoordinator: ctx.uiCoordinator,
          injectStyles: false
        });
      }
    },
    {
      id: 'telestrator',
      enabled: (cfg) => cfg.telestrator?.enabled !== false,
      mount(ctx) {
        if (!ctx.overlayRoot) return null;
        if (ctx.injectStyles) injectTelestratorStyles(ctx.documentRef);
        return attachTelestrator(ctx.dispatcher, ctx.overlayRoot, {
          ...ctx.config.telestrator,
          document: ctx.documentRef,
          documentRef: ctx.documentRef,
          window: ctx.windowRef,
          windowRef: ctx.windowRef,
          uiCoordinator: ctx.uiCoordinator,
          injectStyles: false
        });
      }
    },
    {
      id: 'math',
      enabled: (cfg) => cfg.math?.enabled !== false,
      mount(ctx) {
        attachMathToDOM(ctx.deckEl, { document: ctx.documentRef });
        return { destroy() {} };
      }
    }
  ];
}

/**
 * Mounts a full, modular paraslides presentation on a target deck element.
 *
 * @param {string|HTMLElement} deckTarget - CSS selector (e.g. `'#deck'`) or DOM element.
 * @param {object} [options={}]
 * @param {object} [options.config] - Programmatic config overrides (highest precedence).
 * @param {Document} [options.documentRef] - Document reference (defaults to global `document`).
 * @param {Window} [options.windowRef] - Window reference (defaults to global `window`).
 * @param {HTMLElement} [options.hudElement] - Explicit HUD container element.
 * @param {HTMLElement} [options.overlayRoot] - Root element for overlays/tools (defaults to `document.body`).
 * @param {HTMLElement} [options.themeTarget] - Element receiving `data-theme` (defaults to `document.documentElement`).
 * @param {Storage} [options.storage] - Optional storage backend for theme persistence.
 * @param {Function} [options.fetchImpl] - Custom fetch implementation for theme loaders.
 * @param {boolean} [options.injectStyles=true] - Inject adapter fallback styles for enabled modules.
 * @param {Array<object>} [options.modules=[]] - Additional or replacement module definitions.
 * @param {string[]} [options.excludeModules=[]] - Built-in module IDs to skip.
 * @param {object} [options.initialState] - Optional custom initial navigation state.
 * @returns {Readonly<object>} Runtime presentation handle with `.destroy()`.
 */
export function mountPresentation(deckTarget, options = {}) {
  const doc = options.documentRef || (typeof document !== 'undefined' ? document : null);
  const win = options.windowRef || (typeof window !== 'undefined' ? window : null);

  const deckEl = typeof deckTarget === 'string'
    ? (doc && typeof doc.querySelector === 'function' ? doc.querySelector(deckTarget) : null)
    : deckTarget;

  if (!deckEl) {
    throw new TypeError(`Could not resolve deck element from target: ${String(deckTarget)}`);
  }

  const config = loadConfigFromDOM(deckEl, {
    document: doc,
    overrides: options.config || null
  });
  const { topology, slideMap } = loadDeckFromDOM(deckEl);

  const dispatcher = createCommandDispatcher(topology, {
    config,
    initialState: options.initialState ?? null
  });

  const uiCoordinator = createUICoordinator();

  const themeManager = createThemeManager({
    active: config.theme?.active,
    darkFallback: config.theme?.darkFallback,
    lightFallback: config.theme?.lightFallback
  });

  // Register modular theme loaders (Albedo manifest, opt-in GitHub, and URL)
  const allowRemote = Boolean(config.theme?.allowRemote);
  themeManager.registerLoader('albedo', createAlbedoManifestLoader({ fetchImpl: options.fetchImpl }));
  themeManager.registerLoader('github', createGitHubThemeLoader({ fetchImpl: options.fetchImpl, allowRemote }));
  const urlLoader = createUrlThemeLoader({ fetchImpl: options.fetchImpl, allowRemote });
  themeManager.registerLoader('url', urlLoader);
  themeManager.registerLoader('json', urlLoader);
  themeManager.registerLoader('css', urlLoader);

  // Register any inline custom themes declared in config.theme.custom without crashing on malformed entries
  try {
    registerCustomThemesFromConfig(themeManager, config.theme);
  } catch (err) {
    if (typeof console !== 'undefined' && typeof console.warn === 'function') {
      console.warn('[paraslides] Ignoring invalid custom theme entry in config.theme.custom:', err);
    }
  }

  const hudEl = options.hudElement || (doc && typeof doc.getElementById === 'function' ? doc.getElementById('hud') : null);
  const overlayRoot = options.overlayRoot || doc?.body || deckEl;
  const themeTarget = options.themeTarget || doc?.documentElement || deckEl;

  const registry = createModuleRegistry(createBuiltinModules());
  if (Array.isArray(options.modules)) {
    for (const customMod of options.modules) {
      registry.register(customMod);
    }
  }

  const ctx = {
    config,
    topology,
    slideMap,
    dispatcher,
    uiCoordinator,
    themeManager,
    deckEl,
    hudEl,
    dockEl: null,
    overlayRoot,
    themeTarget,
    documentRef: doc,
    windowRef: win,
    storage: options.storage,
    injectStyles: options.injectStyles !== false,
    registry
  };

  registry.mountAll(ctx, { exclude: options.excludeModules || [] });

  let destroyed = false;
  let userSelectedTheme = false;
  const unsubThemeSelection = themeManager.subscribe((snapshot) => {
    if (snapshot && (snapshot.reason === 'select' || snapshot.reason === 'cycle' || snapshot.reason === 'reset')) {
      userSelectedTheme = true;
    }
  });

  /**
   * Loads any external theme sources declared in `config.theme.sources`.
   * Failures on individual sources are collected without crashing the presentation.
   * Respects user/persisted theme selections and stops immediately if destroyed.
   */
  async function loadThemeSources() {
    if (destroyed) return [];
    const sources = Array.isArray(config.theme?.sources) ? config.theme.sources : [];
    const results = [];
    for (const spec of sources) {
      if (destroyed) break;
      try {
        const loaded = await themeManager.loadSource(spec);
        if (destroyed) break;
        results.push({ spec, ok: true, themes: loaded });
      } catch (err) {
        results.push({ spec, ok: false, error: err });
      }
    }
    if (destroyed) return results;

    if (!userSelectedTheme) {
      const themeApplier = registry.get('theme');
      const deferredId = themeApplier?.getDeferredPersistedId?.() || null;
      const restoredPersisted = Boolean(themeApplier?.hasRestoredPersistedTheme?.());

      if (deferredId && themeManager.hasTheme(deferredId)) {
        themeManager.setTheme(deferredId, { reason: 'restore' });
      } else if (
        !restoredPersisted &&
        config.theme?.active &&
        themeManager.hasTheme(config.theme.active) &&
        themeManager.getActiveThemeId() !== config.theme.active
      ) {
        themeManager.setTheme(config.theme.active, { reason: 'config' });
      }
    }
    return results;
  }

  // Trigger configured sources in the background if any are declared
  const sourcesReady = (Array.isArray(config.theme?.sources) && config.theme.sources.length > 0)
    ? loadThemeSources()
    : Promise.resolve([]);

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (typeof unsubThemeSelection === 'function') {
      unsubThemeSelection();
    }
    registry.destroyAll();
  }

  return Object.freeze({
    config,
    topology,
    slideMap,
    dispatcher,
    uiCoordinator,
    themeManager,
    registry,
    getModule: (id) => registry.get(id),
    listModules: () => registry.listMounted(),
    loadThemeSources,
    sourcesReady,
    destroy
  });
}

export default {
  createModuleRegistry,
  createBuiltinModules,
  mountPresentation
};
