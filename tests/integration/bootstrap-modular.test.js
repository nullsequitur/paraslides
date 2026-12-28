/**
 * @file bootstrap-modular.test.js
 * @description End-to-end integration tests for the modular runtime bootstrap
 * (src/runtime/bootstrap.js), Albedo/custom/GitHub theming, modular Menu,
 * exclusive overlay/tool coordination, and opt-in/out module lifecycle.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { mountPresentation, createModuleRegistry } from '../../src/runtime/bootstrap.js';
import { createMockElement, createStandardMockDeckDOM } from '../fixtures/mock-dom.js';

function createRichMockEnvironment(configJson = null) {
  const head = createMockElement('head');
  const body = createMockElement('body');
  const html = createMockElement('html');
  html.appendChild(head);
  html.appendChild(body);

  const deckEl = createStandardMockDeckDOM();
  const hudEl = createMockElement('aside', { id: 'hud' });
  body.appendChild(deckEl);
  body.appendChild(hudEl);

  if (configJson !== null) {
    const scriptEl = createMockElement('script', {
      id: 'paraslides-config',
      attributes: { type: 'application/json' },
      textContent: JSON.stringify(configJson)
    });
    body.appendChild(scriptEl);
  }

  const docListeners = [];
  const doc = {
    head,
    body,
    documentElement: html,
    activeElement: null,
    createElement(tag) {
      const el = createMockElement(tag);
      el.ownerDocument = doc;
      return el;
    },
    createTextNode(text) {
      return { nodeType: 3, nodeValue: text, textContent: text };
    },
    getElementById(id) {
      return html.querySelector(`#${id}`);
    },
    querySelector(sel) {
      return html.querySelector(sel);
    },
    querySelectorAll(sel) {
      return html.querySelectorAll(sel);
    },
    addEventListener(type, fn, capture = false) {
      docListeners.push({ type, fn, capture: Boolean(capture) });
    },
    removeEventListener(type, fn, capture = false) {
      const idx = docListeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === Boolean(capture));
      if (idx !== -1) docListeners.splice(idx, 1);
    },
    dispatchEvent(ev) {
      for (const l of [...docListeners]) {
        if (l.type === ev.type) l.fn(ev);
      }
    }
  };

  const winListeners = [];
  let currentHash = '';
  const win = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    location: {
      get hash() { return currentHash; },
      set hash(v) { currentHash = v; },
      pathname: '/index.html',
      search: ''
    },
    history: {
      replaceState(_s, _t, url) {
        const idx = url.indexOf('#');
        if (idx !== -1) currentHash = url.slice(idx);
      }
    },
    matchMedia() {
      return {
        matches: true,
        addEventListener() {},
        removeEventListener() {}
      };
    },
    requestAnimationFrame() { return 1; },
    cancelAnimationFrame() {},
    addEventListener(type, fn, capture = false) {
      winListeners.push({ type, fn, capture: Boolean(capture) });
    },
    removeEventListener(type, fn, capture = false) {
      const idx = winListeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === Boolean(capture));
      if (idx !== -1) winListeners.splice(idx, 1);
    },
    dispatchEvent(ev) {
      let stopped = false;
      ev.stopImmediatePropagation = () => { stopped = true; };
      ev.stopPropagation = () => { stopped = true; };
      const matching = winListeners.filter((l) => l.type === ev.type);
      matching.sort((a, b) => (b.capture ? 1 : 0) - (a.capture ? 1 : 0));
      for (const l of matching) {
        if (stopped) break;
        l.fn(ev);
      }
    }
  };

  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); }
  };

  return { doc, win, html, head, body, deckEl, hudEl, storage };
}

function pressKey(win, key, extra = {}) {
  win.dispatchEvent({
    type: 'keydown',
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: Boolean(extra.shiftKey),
    repeat: false,
    target: null,
    preventDefault() {}
  });
}

describe('Modular Runtime Bootstrap & Full Presentation Integration (src/runtime/bootstrap.js)', () => {
  it('mounts full modular presentation with Albedo default, Menu/Map exclusivity, Laser/Telestrator exclusivity, and clean destroy', () => {
    const env = createRichMockEnvironment({
      theme: {
        active: 'albedo-umbra',
        persist: true,
        custom: {
          id: 'my-deck-theme',
          label: 'My Deck Theme',
          mode: 'light',
          tokens: { '--bg-main': '#ffffff', '--fg-main': '#111111', '--accent-main': '#0055ff' }
        }
      },
      navigation: {
        continuousWrap: false,
        countTimeoutMs: 1200
      }
    });

    const app = mountPresentation('#deck', {
      documentRef: env.doc,
      windowRef: env.win,
      storage: env.storage,
      injectStyles: false
    });

    // 1. Theme defaults to albedo-umbra + inline custom theme is registered
    assert.strictEqual(app.themeManager.getActiveThemeId(), 'albedo-umbra');
    assert.strictEqual(app.themeManager.hasTheme('my-deck-theme'), true);
    assert.strictEqual(env.html.getAttribute('data-theme'), 'albedo-umbra');

    // 2. Navigation config continuousWrap: false is honored end-to-end
    pressKey(env.win, 'l'); // (0, 1)
    assert.strictEqual(app.dispatcher.getState().x, 1);
    pressKey(env.win, 'l'); // strict stop at xMax of section 0!
    assert.strictEqual(app.dispatcher.getState().y, 0);
    assert.strictEqual(app.dispatcher.getState().x, 1);

    // 3. Shared .paraslides-dock mounts HUD and Presenter Orb cleanly decoupled
    assert.ok(env.doc.querySelector('.paraslides-dock'));
    assert.ok(app.getModule('hud'));
    assert.ok(app.getModule('presenterOrb'));

    // 4. Modular Menu opens with 'M', suspends deck keys, and closes Map exclusively
    const menu = app.getModule('menu');
    const map = app.getModule('mapMode');
    assert.strictEqual(menu.isOpen(), false);
    pressKey(env.win, 'm');
    assert.strictEqual(map.isOpen(), true);

    // Close map, open menu with ':'
    pressKey(env.win, 'Escape');
    assert.strictEqual(map.isOpen(), false);

    pressKey(env.win, ':');
    assert.strictEqual(menu.isOpen(), true);
    assert.strictEqual(app.uiCoordinator.isInputSuspended(), true);

    // '?' switches to Help cheat sheet panel and toggles cleanly
    pressKey(env.win, '?', { shiftKey: true });
    assert.strictEqual(menu.isOpen(), true);
    assert.strictEqual(menu.getElement().querySelector('.paraslides-menu-body').getAttribute('data-active-panel'), 'help');
    pressKey(env.win, '?', { shiftKey: true });
    assert.strictEqual(menu.isOpen(), false);
    assert.strictEqual(app.uiCoordinator.isInputSuspended(), false);

    // Reopen Menu with ':' and switch to custom theme via themeManager
    pressKey(env.win, ':');
    assert.strictEqual(menu.isOpen(), true);
    app.themeManager.setTheme('my-deck-theme');
    assert.strictEqual(env.html.getAttribute('data-theme'), 'my-deck-theme');
    assert.strictEqual(env.html.getAttribute('data-theme-mode'), 'light');

    // Close menu via Escape
    pressKey(env.win, 'Escape');
    assert.strictEqual(menu.isOpen(), false);
    assert.strictEqual(app.uiCoordinator.isInputSuspended(), false);

    // 5. Laser and Telestrator mutual exclusion via uiCoordinator
    const laser = app.getModule('laserPointer');
    const telestrator = app.getModule('telestrator');
    pressKey(env.win, 'p');
    assert.strictEqual(laser.isEnabled(), true);
    assert.strictEqual(telestrator.isActive(), false);
    assert.strictEqual(app.uiCoordinator.isToolActive('laser'), true);

    pressKey(env.win, 't');
    assert.strictEqual(telestrator.isActive(), true);
    assert.strictEqual(laser.isEnabled(), false);
    assert.strictEqual(app.uiCoordinator.isToolActive('telestrator'), true);
    assert.strictEqual(app.uiCoordinator.isToolActive('laser'), false);

    // Escape deactivates active presenter tool (Telestrator -> off) without touching slide state
    pressKey(env.win, 'Escape');
    assert.strictEqual(telestrator.isActive(), false);
    assert.strictEqual(app.uiCoordinator.isToolActive('telestrator'), false);

    // Full layered Escape sequence in fullscreen: Menu -> Laser -> Detour -> Fullscreen exit
    let fsEl = null;
    env.doc.fullscreenElement = null;
    Object.defineProperty(env.doc, 'fullscreenElement', {
      get: () => fsEl,
      set: (v) => { fsEl = v; },
      configurable: true
    });
    env.doc.exitFullscreen = () => {
      fsEl = null;
      env.doc.dispatchEvent({ type: 'fullscreenchange' });
      return Promise.resolve();
    };
    env.html.requestFullscreen = () => {
      fsEl = env.html;
      env.doc.dispatchEvent({ type: 'fullscreenchange' });
      return Promise.resolve();
    };

    // Navigate to a slide with detours: (1, 1) in standard mock deck
    app.dispatcher.dispatch({ type: 'NAVIGATE_TO', y: 1, x: 1, z: 0 });
    pressKey(env.win, 'f');
    assert.strictEqual(app.getModule('fullscreen').isFullscreen(), true);
    pressKey(env.win, 'i');
    assert.strictEqual(app.dispatcher.getState().z, 1);
    pressKey(env.win, 'p');
    assert.strictEqual(laser.isEnabled(), true);
    pressKey(env.win, 'M');
    assert.strictEqual(menu.isOpen(), true);

    // 1st Esc: closes Menu only
    pressKey(env.win, 'Escape');
    assert.strictEqual(menu.isOpen(), false);
    assert.strictEqual(laser.isEnabled(), true);
    assert.strictEqual(app.dispatcher.getState().z, 1);
    assert.strictEqual(app.getModule('fullscreen').isFullscreen(), true);

    // 2nd Esc: disables Laser only
    pressKey(env.win, 'Escape');
    assert.strictEqual(laser.isEnabled(), false);
    assert.strictEqual(app.dispatcher.getState().z, 1);
    assert.strictEqual(app.getModule('fullscreen').isFullscreen(), true);

    // 3rd Esc: exits Detour only
    pressKey(env.win, 'Escape');
    assert.strictEqual(app.dispatcher.getState().z, 0);
    assert.strictEqual(app.getModule('fullscreen').isFullscreen(), true);

    // 4th Esc: exits Fullscreen
    pressKey(env.win, 'Escape');
    assert.strictEqual(app.getModule('fullscreen').isFullscreen(), false);

    // 6. Clean full teardown
    app.destroy();
    assert.strictEqual(app.listModules().length, 0);
  });

  it('supports disabling individual modules via config and plugging custom modules via registry', () => {
    const env = createRichMockEnvironment({
      hud: { enabled: false },
      presenterOrb: { enabled: false },
      laserPointer: { enabled: false },
      telestrator: { enabled: false },
      menu: { enabled: false }
    });

    let customMounted = false;
    let customDestroyed = false;

    const app = mountPresentation('#deck', {
      documentRef: env.doc,
      windowRef: env.win,
      storage: env.storage,
      injectStyles: false,
      modules: [{
        id: 'speakerNotes',
        mount() {
          customMounted = true;
          return { destroy() { customDestroyed = true; } };
        }
      }]
    });

    assert.strictEqual(app.getModule('hud'), null);
    assert.strictEqual(app.getModule('presenterOrb'), null);
    assert.strictEqual(app.getModule('laserPointer'), null);
    assert.strictEqual(app.getModule('telestrator'), null);
    assert.strictEqual(app.getModule('menu'), null);
    assert.strictEqual(customMounted, true);
    assert.ok(app.getModule('viewport'));
    assert.ok(app.getModule('keyboard'));

    app.destroy();
    assert.strictEqual(customDestroyed, true);
  });

  it('loads opt-in GitHub remote theme sources when theme.allowRemote is true', async () => {
    const env = createRichMockEnvironment({
      theme: {
        active: 'remote-albedo-umbra',
        allowRemote: true,
        sources: ['github:nullsequitur/albedo@v1.0.0']
      }
    });

    const mockFetch = async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          name: 'remote-albedo',
          flavors: [{
            id: 'remote-albedo-umbra',
            label: 'Remote Umbra',
            mode: 'dark',
            neutrals: { bg0: '#0b0b14', bg1: '#11111c', base: '#171723', surface0: '#1e1e2c', surface1: '#272739', surface2: '#33334b', overlay0: '#4c4d6a', overlay1: '#66678a', overlay2: '#8284a6', subtext0: '#9ea0be', subtext1: '#bdbfd7', text: '#ebebf5' },
            accents: { amethyst: '#a68cd6', violet: '#a3a6f0', indigo: '#88acef', sapphire: '#67b3eb', sky: '#4bb9d3', teal: '#4bbdaf', sage: '#70bd7d', gold: '#c5aa53', amber: '#df9e5a', copper: '#eb9772', coral: '#ee938a', crimson: '#ed91a2', maroon: '#e791bd', rose: '#d695dc' }
          }]
        };
      }
    });

    const app = mountPresentation('#deck', {
      documentRef: env.doc,
      windowRef: env.win,
      storage: env.storage,
      fetchImpl: mockFetch,
      injectStyles: false
    });

    const results = await app.sourcesReady;
    assert.strictEqual(results.length, 1);
    assert.strictEqual(results[0].ok, true);
    assert.strictEqual(app.themeManager.hasTheme('remote-albedo-umbra'), true);
    assert.strictEqual(app.themeManager.getActiveThemeId(), 'remote-albedo-umbra');
    // Passive async default theme application must NOT clobber/write user localStorage
    assert.strictEqual(env.storage.getItem('paraslides:theme'), null);

    app.destroy();
  });

  it('validates createModuleRegistry contract and rolls back earlier modules on mount failure', () => {
    const reg = createModuleRegistry();
    assert.throws(() => reg.register({}), TypeError);
    assert.throws(() => reg.register({ id: 'x' }), TypeError);

    let firstDestroyed = false;
    reg.register({
      id: 'first',
      mount() {
        return { destroy() { firstDestroyed = true; } };
      }
    });
    reg.register({
      id: 'boom',
      mount() {
        throw new Error('mount-failed');
      }
    });
    assert.throws(() => reg.mountAll({ config: {} }), /mount-failed/);
    assert.strictEqual(firstDestroyed, true);
    assert.deepStrictEqual(reg.listMounted(), []);
  });

  it('honors print.mode, hud.visible, presenterOrb.visible, and preserves persisted theme during async loadThemeSources', async () => {
    const env = createRichMockEnvironment({
      print: { mode: 'appendix' },
      hud: { visible: false },
      presenterOrb: { visible: false },
      theme: {
        active: 'albedo-umbra',
        allowRemote: true,
        sources: ['github:nullsequitur/albedo@v1.0.0']
      }
    });
    // User previously chose albedo-antumbra in localStorage
    env.storage.setItem('paraslides:theme', 'albedo-antumbra');

    const mockFetch = async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          name: 'remote-albedo',
          flavors: [{
            id: 'remote-albedo-umbra',
            label: 'Remote Umbra',
            mode: 'dark',
            neutrals: { bg0: '#0b0b14', bg1: '#11111c', base: '#171723', surface0: '#1e1e2c', surface1: '#272739', surface2: '#33334b', overlay0: '#4c4d6a', overlay1: '#66678a', overlay2: '#8284a6', subtext0: '#9ea0be', subtext1: '#bdbfd7', text: '#ebebf5' },
            accents: { amethyst: '#a68cd6', violet: '#a3a6f0', indigo: '#88adf0', sapphire: '#68b4eb', sky: '#4cbad4', teal: '#4bbeb0', sage: '#70bd7d', gold: '#c5aa53', amber: '#df9f5b', copper: '#eb9874', coral: '#ee948b', crimson: '#ed92a3', maroon: '#e792be', rose: '#d696dc' }
          }]
        };
      }
    });

    const app = mountPresentation('#deck', {
      documentRef: env.doc,
      windowRef: env.win,
      storage: env.storage,
      fetchImpl: mockFetch,
      injectStyles: false
    });

    assert.strictEqual(app.getModule('print').getPrintMode(), 'appendix');
    assert.strictEqual(app.getModule('hud').isVisible(), false);
    assert.strictEqual(app.getModule('presenterOrb').isVisible(), false);

    await app.sourcesReady;
    // Persisted user theme must NOT be overwritten back to config.theme.active
    assert.strictEqual(app.themeManager.getActiveThemeId(), 'albedo-antumbra');

    app.destroy();
  });
});
