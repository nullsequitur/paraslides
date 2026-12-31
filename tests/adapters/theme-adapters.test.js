/**
 * @file theme-adapters.test.js
 * @description Unit tests for Theme Adapters (dom-theme-applier, albedo-loader,
 * github-loader) and build-time GitHub theme sync (scripts/sync-themes.mjs).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { BUILTIN_ALBEDO_FLAVORS } from '../../src/core/theme.js';
import { createThemeManager } from '../../src/ports/theme.js';
import {
  attachThemeApplier,
  ACTIVE_THEME_STYLE_ID,
  THEME_LINK_ATTR
} from '../../src/adapters/theme/dom-theme-applier.js';
import {
  createAlbedoManifestLoader,
  registerCustomThemesFromConfig
} from '../../src/adapters/theme/albedo-loader.js';
import {
  createGitHubThemeLoader,
  createUrlThemeLoader
} from '../../src/adapters/theme/github-loader.js';
import {
  syncAlbedoThemes,
  validateAlbedoAssets,
  validateVendoredSnapshot,
  parseCliArgs,
  DEFAULT_ALBEDO_OUT_DIR
} from '../../scripts/sync-themes.mjs';
import { createMockElement } from '../fixtures/mock-dom.js';

function createMockDocument() {
  const html = createMockElement('html');
  const head = createMockElement('head');
  const body = createMockElement('body');
  html.appendChild(head);
  html.appendChild(body);

  return {
    documentElement: html,
    head,
    body,
    createElement: (tag) => createMockElement(tag),
    getElementById: (id) => html.querySelector(`#${id}`),
    querySelector: (sel) => html.querySelector(sel),
    querySelectorAll: (sel) => html.querySelectorAll(sel)
  };
}

function createMockStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    dump: () => Object.fromEntries(store.entries())
  };
}

function createMockWindow(initialMatches = true, storage = createMockStorage()) {
  const listeners = new Set();
  const mql = {
    matches: initialMatches,
    addEventListener(type, fn) {
      if (type === 'change') listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'change') listeners.delete(fn);
    },
    emit(matches) {
      mql.matches = matches;
      for (const fn of [...listeners]) {
        fn({ matches });
      }
    },
    listenerCount: () => listeners.size
  };

  return {
    localStorage: storage,
    matchMedia: () => mql,
    mql
  };
}

describe('DOM Theme Applier (src/adapters/theme/dom-theme-applier.js)', () => {
  it('hydrates active theme onto targetElement, injects layered CSS, and switches cleanly', () => {
    const doc = createMockDocument();
    const storage = createMockStorage();
    const win = createMockWindow(true, storage);
    const tm = createThemeManager();

    const applier = attachThemeApplier(tm, {
      documentRef: doc,
      windowRef: win,
      storage
    });

    assert.strictEqual(applier.getCurrentThemeId(), 'albedo-umbra');
    assert.strictEqual(doc.documentElement.getAttribute('data-theme'), 'albedo-umbra');
    assert.strictEqual(doc.documentElement.getAttribute('data-theme-mode'), 'dark');

    const styleEl = doc.getElementById(ACTIVE_THEME_STYLE_ID);
    assert.ok(styleEl, 'active theme <style> should be injected');
    assert.ok(styleEl.textContent.includes('@layer paraslides-theme'));
    assert.ok(styleEl.textContent.includes('[data-theme="albedo-umbra"]'));
    assert.ok(styleEl.textContent.includes('--bg-main: #171723;'));

    // Switching theme updates DOM attributes, CSS, and persists selection
    applier.applyTheme('albedo-antumbra');
    assert.strictEqual(doc.documentElement.getAttribute('data-theme'), 'albedo-antumbra');
    assert.strictEqual(doc.documentElement.getAttribute('data-theme-mode'), 'light');
    assert.ok(styleEl.textContent.includes('[data-theme="albedo-antumbra"]'));
    assert.ok(styleEl.textContent.includes('--bg-main: #FBF8EF;'));
    assert.strictEqual(storage.getItem('paraslides:theme'), 'albedo-antumbra');

    applier.destroy();
  });

  it('restores persisted theme from localStorage and reacts to prefers-color-scheme in auto mode', () => {
    const doc = createMockDocument();
    const storage = createMockStorage({ 'paraslides:theme': 'auto' });
    const win = createMockWindow(false, storage); // OS prefers light
    const tm = createThemeManager({ active: 'albedo-umbra' });

    const applier = attachThemeApplier(tm, {
      documentRef: doc,
      windowRef: win,
      storage,
      persist: true
    });

    // Restored 'auto' + prefersDark=false -> albedo-antumbra
    assert.strictEqual(applier.getCurrentThemeId(), 'albedo-antumbra');
    assert.strictEqual(doc.documentElement.getAttribute('data-theme'), 'albedo-antumbra');
    assert.strictEqual(doc.documentElement.getAttribute('data-theme-mode'), 'light');

    // OS switches to dark -> automatically transitions to albedo-umbra
    win.mql.emit(true);
    assert.strictEqual(applier.getCurrentThemeId(), 'albedo-umbra');
    assert.strictEqual(doc.documentElement.getAttribute('data-theme'), 'albedo-umbra');
    assert.strictEqual(doc.documentElement.getAttribute('data-theme-mode'), 'dark');

    // Destroy cleans up media query listener and injected styles
    applier.destroy();
    assert.strictEqual(win.mql.listenerCount(), 0);
    assert.strictEqual(doc.getElementById(ACTIVE_THEME_STYLE_ID), null);
  });

  it('injects custom token CSS and external stylesheet <link> when theme.cssUrl is set, and cleans up on switch/destroy', () => {
    const doc = createMockDocument();
    const win = createMockWindow(true);
    const tm = createThemeManager();

    tm.registerTheme({
      id: 'ext-css-theme',
      label: 'External CSS Theme',
      mode: 'light',
      cssUrl: 'https://github.com/example/theme/releases/latest/download/theme.css',
      tokens: {
        '--bg-main': '#ffffff',
        '--fg-main': '#111111',
        '--accent-main': '#3366cc'
      }
    });

    const applier = attachThemeApplier(tm, {
      documentRef: doc,
      windowRef: win,
      persist: false,
      allowRemote: true
    });

    assert.strictEqual(doc.querySelector(`link[${THEME_LINK_ATTR}]`), null);

    tm.setTheme('ext-css-theme');
    const linkEl = doc.querySelector(`link[${THEME_LINK_ATTR}]`);
    assert.ok(linkEl, 'external CSS link should be injected');
    assert.strictEqual(linkEl.getAttribute('rel'), 'stylesheet');
    assert.strictEqual(
      linkEl.getAttribute('href'),
      'https://github.com/example/theme/releases/latest/download/theme.css'
    );

    const styleEl = doc.getElementById(ACTIVE_THEME_STYLE_ID);
    assert.ok(styleEl.textContent.includes('--accent-main: #3366cc;'));

    // Switching back to a theme without cssUrl removes the link
    tm.setTheme('albedo-corona');
    assert.strictEqual(doc.querySelector(`link[${THEME_LINK_ATTR}]`), null);

    // Switching back and calling destroy removes both style and link
    tm.setTheme('ext-css-theme');
    assert.ok(doc.querySelector(`link[${THEME_LINK_ATTR}]`));
    applier.destroy();
    assert.strictEqual(doc.querySelector(`link[${THEME_LINK_ATTR}]`), null);
    assert.strictEqual(doc.getElementById(ACTIVE_THEME_STYLE_ID), null);
  });

  it('blocks remote cssUrl injection when allowRemote is false', () => {
    const doc = createMockDocument();
    const win = createMockWindow(true);
    const tm = createThemeManager();

    tm.registerTheme({
      id: 'blocked-remote-css',
      label: 'Blocked Remote CSS',
      mode: 'dark',
      cssUrl: 'https://evil.example/track.css',
      tokens: { '--bg-main': '#111111' }
    });

    const applier = attachThemeApplier(tm, {
      documentRef: doc,
      windowRef: win,
      persist: false,
      allowRemote: false
    });

    tm.setTheme('blocked-remote-css');
    assert.strictEqual(doc.querySelector(`link[${THEME_LINK_ATTR}]`), null);
    applier.destroy();
  });
});

describe('Albedo Loader & Custom Config Registration (src/adapters/theme/albedo-loader.js)', () => {
  it('loads and parses an Albedo manifest via mock fetch', async () => {
    const fakeManifest = {
      name: 'albedo',
      flavors: BUILTIN_ALBEDO_FLAVORS.map((f) => ({ ...f }))
    };

    let fetchedUrl = null;
    const loader = createAlbedoManifestLoader({
      fetchImpl: async (url) => {
        fetchedUrl = url;
        return { ok: true, status: 200, json: async () => fakeManifest };
      }
    });

    const themes = await loader();
    assert.strictEqual(fetchedUrl, './src/themes/albedo/manifest.json');
    assert.strictEqual(themes.length, 4);
    assert.strictEqual(themes[0].id, 'albedo-umbra');

    await assert.rejects(() => loader('javascript:alert(1)'), TypeError);
  });

  it('registers single or array custom themes from themeConfig.custom', () => {
    const tm = createThemeManager();

    const single = registerCustomThemesFromConfig(tm, {
      custom: {
        id: 'studio-warm',
        label: 'Studio Warm',
        mode: 'light',
        tokens: { '--bg-main': '#faf4ed', '--fg-main': '#575279', '--accent-main': '#b4637a' }
      }
    });
    assert.strictEqual(single.length, 1);
    assert.strictEqual(tm.hasTheme('studio-warm'), true);
    assert.strictEqual(tm.getTheme('studio-warm').source, 'config');

    const many = registerCustomThemesFromConfig(tm, {
      custom: [
        { id: 'brand-a', label: 'Brand A', mode: 'dark', tokens: { '--bg-main': '#101018' } },
        { id: 'brand-b', label: 'Brand B', mode: 'light', tokens: { '--bg-main': '#f8f8fc' } }
      ]
    });
    assert.strictEqual(many.length, 2);
    assert.strictEqual(tm.hasTheme('brand-a'), true);
    assert.strictEqual(tm.hasTheme('brand-b'), true);

    assert.deepStrictEqual(registerCustomThemesFromConfig(tm, { custom: null }), []);
  });
});

describe('GitHub & URL Theme Loaders (src/adapters/theme/github-loader.js)', () => {
  it('rejects GitHub fetch when allowRemote is false (opt-in enforcement)', async () => {
    let fetchCalled = false;
    const loader = createGitHubThemeLoader({
      allowRemote: false,
      fetchImpl: async () => {
        fetchCalled = true;
        return { ok: true, status: 200, json: async () => ({}) };
      }
    });

    await assert.rejects(
      () => loader('github:nullsequitur/albedo'),
      /Remote GitHub theme loading is disabled/
    );
    assert.strictEqual(fetchCalled, false, 'fetch must never be invoked when allowRemote is false');
  });

  it('loads Albedo manifest from GitHub when allowRemote is true', async () => {
    const requestedUrls = [];
    const loader = createGitHubThemeLoader({
      allowRemote: true,
      fetchImpl: async (url) => {
        requestedUrls.push(url);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            name: 'albedo',
            flavors: BUILTIN_ALBEDO_FLAVORS.slice(0, 2)
          })
        };
      }
    });

    const tm = createThemeManager({ includeBuiltins: false });
    tm.registerLoader('github', loader);

    const loaded = await tm.loadSource('github:nullsequitur/albedo@v1.0.0');
    assert.strictEqual(loaded.length, 2);
    assert.strictEqual(
      requestedUrls[0],
      'https://github.com/nullsequitur/albedo/releases/download/v1.0.0/manifest.json'
    );
    assert.strictEqual(tm.hasTheme('albedo-umbra'), true);
    assert.strictEqual(tm.getTheme('albedo-umbra').source, 'github:nullsequitur/albedo@v1.0.0');
  });

  it('falls back to CSS-backed theme descriptor when GitHub manifest returns 404 or is null', async () => {
    const loader = createGitHubThemeLoader({
      allowRemote: true,
      fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) })
    });

    const fallbackFrom404 = await loader('github:acme/cyber-theme');
    assert.strictEqual(fallbackFrom404.length, 1);
    assert.strictEqual(
      fallbackFrom404[0].cssUrl,
      'https://github.com/acme/cyber-theme/releases/latest/download/albedo.css'
    );
    assert.strictEqual(fallbackFrom404[0].source, 'github:acme/cyber-theme');

    const cssOnly = await loader({
      type: 'github',
      repo: 'acme/paper-theme',
      ref: 'main',
      strategy: 'raw',
      manifest: null,
      css: 'dist/paper.css',
      id: 'acme-paper',
      label: 'Acme Paper',
      mode: 'light'
    });
    assert.strictEqual(cssOnly.length, 1);
    assert.strictEqual(cssOnly[0].id, 'acme-paper');
    assert.strictEqual(cssOnly[0].mode, 'light');
    assert.strictEqual(
      cssOnly[0].cssUrl,
      'https://raw.githubusercontent.com/acme/paper-theme/main/dist/paper.css'
    );
  });

  it('enforces safe URLs and allowRemote policy in createUrlThemeLoader', async () => {
    const loader = createUrlThemeLoader({
      allowRemote: false,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'local-json-theme',
          label: 'Local JSON Theme',
          mode: 'dark',
          tokens: { '--bg-main': '#121212', '--fg-main': '#eeeeee' }
        })
      })
    });

    // Unsafe URLs always rejected
    await assert.rejects(() => loader({ type: 'css', url: 'javascript:alert(1)' }), TypeError);
    await assert.rejects(() => loader({ type: 'json', url: 'data:application/json,{}' }), TypeError);
    await assert.rejects(() => loader({ type: 'css', url: 'http://insecure.example/t.css' }), TypeError);

    // Remote HTTPS blocked when allowRemote is false
    await assert.rejects(
      () => loader({ type: 'json', url: 'https://example.com/theme.json' }),
      /Remote theme URL/
    );

    // Local relative URLs allowed even when allowRemote is false
    const localJson = await loader({ type: 'json', url: './themes/local.json' });
    assert.strictEqual(localJson.length, 1);
    assert.strictEqual(localJson[0].id, 'local-json-theme');

    const localCss = await loader({ type: 'css', url: './themes/local.css', id: 'local-css', mode: 'light' });
    assert.strictEqual(localCss.length, 1);
    assert.strictEqual(localCss[0].id, 'local-css');
    assert.strictEqual(localCss[0].cssUrl, './themes/local.css');
    assert.strictEqual(localCss[0].mode, 'light');

    // Remote HTTPS allowed when allowRemote is true (including query-string CSS URLs)
    const remoteCss = await loader(
      { type: 'css', url: 'https://example.com/custom.css', id: 'remote-css' },
      { allowRemote: true }
    );
    assert.strictEqual(remoteCss[0].cssUrl, 'https://example.com/custom.css');

    const queryCss = await loader('./themes/local.css?v=2');
    assert.strictEqual(queryCss[0].cssUrl, './themes/local.css?v=2');

    // Backslash protocol-relative URL rejected
    await assert.rejects(() => loader('/\\evil.example/theme.css'), TypeError);

    // Non-404 manifest errors in GitHub loader must reject rather than registering ghost themes
    const failingGhLoader = createGitHubThemeLoader({
      allowRemote: true,
      fetchImpl: async () => { throw new Error('Network offline'); }
    });
    await assert.rejects(() => failingGhLoader('github:acme/offline-theme'), /Network offline/);
  });
});

describe('Build-Time Theme Sync Script (scripts/sync-themes.mjs)', () => {
  it('validates the vendored Albedo snapshot in src/themes/albedo/', async () => {
    const result = await validateVendoredSnapshot(DEFAULT_ALBEDO_OUT_DIR);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.flavorCount, 4);
    assert.deepStrictEqual(result.flavorIds, [
      'albedo-umbra',
      'albedo-penumbra',
      'albedo-antumbra',
      'albedo-corona'
    ]);
  });

  it('syncs verified CSS & manifest into a target directory using mock fetch', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'paraslides-sync-'));
    try {
      const mockCss = ':root { --albedo-base: #171723; }';
      const mockManifest = JSON.stringify({
        name: 'albedo',
        flavors: BUILTIN_ALBEDO_FLAVORS
      });

      const requested = [];
      const res = await syncAlbedoThemes({
        repo: 'nullsequitur/albedo',
        ref: 'v1.0.0',
        outDir: tmpDir,
        logger: { log() {}, warn() {} },
        fetchImpl: async (url) => {
          requested.push(url);
          if (url.endsWith('albedo.css')) {
            return { ok: true, status: 200, text: async () => mockCss };
          }
          if (url.endsWith('manifest.json')) {
            return { ok: true, status: 200, text: async () => mockManifest };
          }
          return { ok: false, status: 404, text: async () => '' };
        }
      });

      assert.strictEqual(res.status, 'synced');
      assert.strictEqual(res.flavorCount, 4);
      assert.ok(requested.includes('https://github.com/nullsequitur/albedo/releases/download/v1.0.0/albedo.css'));
      assert.ok(requested.includes('https://github.com/nullsequitur/albedo/releases/download/v1.0.0/manifest.json'));

      const writtenCss = await fs.readFile(path.join(tmpDir, 'albedo.css'), 'utf8');
      assert.strictEqual(writtenCss, mockCss);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('falls back to verifying vendored snapshot on HTTP 404 when allowFallback is true', async () => {
    const logs = [];
    const res = await syncAlbedoThemes({
      repo: 'nullsequitur/albedo',
      ref: 'latest',
      outDir: DEFAULT_ALBEDO_OUT_DIR,
      allowFallback: true,
      logger: { log: (m) => logs.push(m), warn: (m) => logs.push(m) },
      fetchImpl: async () => ({ ok: false, status: 404, text: async () => 'Not Found' })
    });

    assert.strictEqual(res.status, 'fallback');
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.flavorCount, 4);
    assert.ok(logs.some((m) => m.includes('Falling back to vendored snapshot')));

    // Without allowFallback, HTTP 404 rejects
    await assert.rejects(
      () => syncAlbedoThemes({
        repo: 'nullsequitur/albedo',
        ref: 'latest',
        outDir: DEFAULT_ALBEDO_OUT_DIR,
        allowFallback: false,
        logger: { log() {}, warn() {} },
        fetchImpl: async () => ({ ok: false, status: 404, text: async () => 'Not Found' })
      }),
      /HTTP 404/
    );
  });

  it('rejects malformed CSS or manifest in validateAlbedoAssets and parses CLI flags', () => {
    assert.throws(
      () => validateAlbedoAssets({ cssText: 'body { color: red; }', manifestJson: '{}' }),
      /--albedo-base/
    );
    assert.throws(
      () => validateAlbedoAssets({ cssText: ':root { --albedo-base: #000; }', manifestJson: '{invalid' }),
      /failed to parse JSON/
    );

    const parsed = parseCliArgs(['--repo', 'owner/repo', '--ref=v2.0.0', '--allow-fallback', '--check']);
    assert.strictEqual(parsed.repo, 'owner/repo');
    assert.strictEqual(parsed.ref, 'v2.0.0');
    assert.strictEqual(parsed.allowFallback, true);
    assert.strictEqual(parsed.checkOnly, true);

    assert.throws(() => parseCliArgs(['--out=']), TypeError);
    assert.throws(() => parseCliArgs(['--repo', '--allow-fallback']), TypeError);
  });

  it('keeps BUILTIN_ALBEDO_FLAVORS in parity with vendored src/themes/albedo/manifest.json', async () => {
    const manifestText = await fs.readFile(path.join(DEFAULT_ALBEDO_OUT_DIR, 'manifest.json'), 'utf8');
    const manifest = JSON.parse(manifestText);
    assert.strictEqual(manifest.flavors.length, BUILTIN_ALBEDO_FLAVORS.length);
    for (let i = 0; i < manifest.flavors.length; i++) {
      assert.strictEqual(BUILTIN_ALBEDO_FLAVORS[i].id, manifest.flavors[i].id);
      assert.deepStrictEqual(BUILTIN_ALBEDO_FLAVORS[i].neutrals, manifest.flavors[i].neutrals);
      assert.deepStrictEqual(BUILTIN_ALBEDO_FLAVORS[i].accents, manifest.flavors[i].accents);
    }
  });
});
