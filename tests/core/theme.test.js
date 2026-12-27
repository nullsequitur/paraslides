/**
 * @file theme.test.js
 * @description Unit tests for pure Core Theme Domain Model (src/core/theme.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  THEME_AUTO,
  THEME_MODE_DARK,
  THEME_MODE_LIGHT,
  DEFAULT_THEME_ID,
  BUILTIN_ALBEDO_FLAVORS,
  getBuiltinThemes,
  mapAlbedoFlavorToTokens,
  normalizeThemeDescriptor,
  parseAlbedoManifest,
  resolveGitHubThemeSpec,
  isSafeThemeUrl,
  resolveActiveThemeId,
  sanitizeTokenValue,
  buildThemeCSS
} from '../../src/core/theme.js';

describe('Pure Core Theme Domain (src/core/theme.js)', () => {
  it('provides all 4 built-in Albedo flavors with complete mapped tokens', () => {
    const builtins = getBuiltinThemes();
    assert.strictEqual(builtins.length, 4);
    assert.deepStrictEqual(
      builtins.map((t) => t.id),
      ['albedo-umbra', 'albedo-penumbra', 'albedo-antumbra', 'albedo-corona']
    );

    const umbra = builtins[0];
    assert.strictEqual(umbra.mode, THEME_MODE_DARK);
    assert.strictEqual(umbra.tokens['--bg-main'], '#171723');
    assert.strictEqual(umbra.tokens['--accent-main'], '#A68CD6');
    assert.strictEqual(umbra.tokens['--accent-detour'], '#EB9874');
    assert.strictEqual(umbra.tokens['--hud-bg'], 'color-mix(in srgb, #1E1E2C 86%, transparent)');
    assert.strictEqual(umbra.tokens['--telestrator-core'], '#EBEBF5');
    assert.ok(Object.isFrozen(umbra));
    assert.ok(Object.isFrozen(umbra.tokens));

    const antumbra = builtins[2];
    assert.strictEqual(antumbra.mode, THEME_MODE_LIGHT);
    assert.strictEqual(antumbra.tokens['--bg-main'], '#F6F3EA');
    assert.strictEqual(antumbra.tokens['--fg-main'], '#1B1C2B');
    assert.strictEqual(antumbra.tokens['--telestrator-core'], '#1B1C2B');
  });

  it('normalizes custom semantic token themes and sanitizes unsafe CSS values', () => {
    const custom = normalizeThemeDescriptor({
      id: 'my-solar',
      label: 'My Solar',
      mode: 'light',
      tokens: {
        '--bg-main': '#fdf6e3',
        'fg-main': '#073642',
        '--accent-main': '#268bd2',
        '--evil-injection': '#fff; } body { display:none',
        '--evil-url': 'url(https://evil.example/x)'
      }
    });

    assert.strictEqual(custom.id, 'my-solar');
    assert.strictEqual(custom.mode, THEME_MODE_LIGHT);
    assert.strictEqual(custom.tokens['--bg-main'], '#fdf6e3');
    assert.strictEqual(custom.tokens['--fg-main'], '#073642');
    assert.strictEqual(custom.tokens['--evil-injection'], undefined);
    assert.strictEqual(custom.tokens['--evil-url'], undefined);
    assert.strictEqual(custom.swatch.base, '#fdf6e3');
  });

  it('rejects invalid theme ids and unsafe token values', () => {
    assert.throws(() => normalizeThemeDescriptor({ id: '' }), TypeError);
    assert.throws(() => normalizeThemeDescriptor({ id: 'bad id; {}' }), TypeError);
    assert.strictEqual(sanitizeTokenValue('red; background: url(x)'), null);
    assert.strictEqual(sanitizeTokenValue('<script>alert(1)</script>'), null);
    assert.strictEqual(sanitizeTokenValue('#A68CD6'), '#A68CD6');
  });

  it('parses Albedo manifest.json (array flavors) and palette.json (object flavors)', () => {
    const arrayManifest = {
      name: 'albedo',
      flavors: BUILTIN_ALBEDO_FLAVORS.map((f) => ({ ...f, label: f.slug }))
    };
    const parsedA = parseAlbedoManifest(arrayManifest, 'github:nullsequitur/albedo');
    assert.strictEqual(parsedA.length, 4);
    assert.strictEqual(parsedA[0].source, 'github:nullsequitur/albedo');
    assert.ok(parsedA[0].label.toLowerCase().includes('albedo'));

    const mapManifest = {
      name: 'albedo',
      flavors: { umbra: BUILTIN_ALBEDO_FLAVORS[0] }
    };
    const parsedB = parseAlbedoManifest(mapManifest);
    assert.strictEqual(parsedB.length, 1);
    assert.strictEqual(parsedB[0].id, 'albedo-umbra');

    assert.throws(() => parseAlbedoManifest({}), TypeError);
  });

  it('resolves GitHub theme specs safely for latest release, pinned tag, and raw branch', () => {
    const latest = resolveGitHubThemeSpec('github:nullsequitur/albedo');
    assert.strictEqual(latest.repo, 'nullsequitur/albedo');
    assert.strictEqual(latest.cssUrl, 'https://github.com/nullsequitur/albedo/releases/latest/download/albedo.css');
    assert.strictEqual(latest.manifestUrl, 'https://github.com/nullsequitur/albedo/releases/latest/download/manifest.json');

    const tagged = resolveGitHubThemeSpec('github:nullsequitur/albedo@v1.2.0');
    assert.strictEqual(tagged.cssUrl, 'https://github.com/nullsequitur/albedo/releases/download/v1.2.0/albedo.css');

    const rawBranch = resolveGitHubThemeSpec({
      type: 'github',
      repo: 'user/my-theme',
      ref: 'main',
      strategy: 'raw',
      css: 'dist/theme.css',
      manifest: 'dist/manifest.json'
    });
    assert.strictEqual(rawBranch.cssUrl, 'https://raw.githubusercontent.com/user/my-theme/main/dist/theme.css');
    assert.strictEqual(rawBranch.manifestUrl, 'https://raw.githubusercontent.com/user/my-theme/main/dist/manifest.json');

    // Reject path traversal & invalid repos
    assert.throws(() => resolveGitHubThemeSpec('github:../etc/passwd'), TypeError);
    assert.throws(() => resolveGitHubThemeSpec({ repo: 'owner/repo', css: '../secret.css' }), TypeError);
    assert.throws(() => resolveGitHubThemeSpec('http://evil.com/theme'), TypeError);
  });

  it('validates safe theme URLs and rejects javascript:/data:/http:', () => {
    assert.strictEqual(isSafeThemeUrl('./themes/custom.css'), true);
    assert.strictEqual(isSafeThemeUrl('/assets/theme.json'), true);
    assert.strictEqual(isSafeThemeUrl('https://github.com/nullsequitur/albedo/releases/latest/download/albedo.css'), true);
    assert.strictEqual(isSafeThemeUrl('http://localhost:8000/theme.css'), true);
    assert.strictEqual(isSafeThemeUrl('javascript:alert(1)'), false);
    assert.strictEqual(isSafeThemeUrl('data:text/css,body{}'), false);
    assert.strictEqual(isSafeThemeUrl('//evil.example/x.css'), false);
    assert.strictEqual(isSafeThemeUrl('http://example.com/x.css'), false);
  });

  it('resolves auto theme based on prefersDark and builds scoped CSS', () => {
    assert.strictEqual(resolveActiveThemeId(THEME_AUTO, true), 'albedo-umbra');
    assert.strictEqual(resolveActiveThemeId(THEME_AUTO, false), 'albedo-antumbra');
    assert.strictEqual(resolveActiveThemeId('albedo-corona', true), 'albedo-corona');
    assert.strictEqual(DEFAULT_THEME_ID, 'albedo-umbra');

    const css = buildThemeCSS(BUILTIN_ALBEDO_FLAVORS[0]);
    assert.ok(css.includes('[data-theme="albedo-umbra"]'));
    assert.ok(css.includes('color-scheme: dark;'));
    assert.ok(css.includes('--bg-main: #171723;'));
  });

  it('throws on invalid flavor passed to mapAlbedoFlavorToTokens', () => {
    assert.throws(() => mapAlbedoFlavorToTokens(null), TypeError);
    assert.throws(() => mapAlbedoFlavorToTokens({}), TypeError);
  });

  it('sanitizes Albedo flavor neutrals/accents and blocks CSS escape/comment/quote/backslash URL bypasses', () => {
    const poisoned = normalizeThemeDescriptor({
      id: 'evil-albedo',
      mode: 'dark',
      cssUrl: 'javascript:alert(1)',
      neutrals: {
        base: '#000; } } @import url("https://evil.example/x.css"); .x { --a: 1',
        text: '#fff'
      },
      accents: {
        amethyst: 'u\\72l(https://evil.example/x)',
        copper: '#eb9874 /* comment'
      }
    });

    assert.strictEqual(poisoned.tokens['--bg-main'], undefined);
    assert.strictEqual(poisoned.tokens['--accent-main'], undefined);
    assert.strictEqual(poisoned.tokens['--accent-detour'], undefined);
    assert.strictEqual(poisoned.tokens['--fg-main'], '#fff');
    assert.strictEqual(poisoned.cssUrl, null);

    assert.strictEqual(sanitizeTokenValue('u\\72l(https://evil.example)'), null);
    assert.strictEqual(sanitizeTokenValue('#fff /* unclosed'), null);
    assert.strictEqual(sanitizeTokenValue('#fff\n} body { display: none'), null);
    assert.strictEqual(sanitizeTokenValue('rgb(1, 2, 3'), null);
    assert.strictEqual(sanitizeTokenValue('image-set("x.png" 1x)'), null);
    assert.strictEqual(sanitizeTokenValue('color-mix(in srgb, #1E1E2C 86%, transparent)'), 'color-mix(in srgb, #1E1E2C 86%, transparent)');

    assert.strictEqual(isSafeThemeUrl('/\\evil.com/theme.css'), false);
    assert.strictEqual(isSafeThemeUrl('/assets/theme.css?v=2'), true);
  });
});
