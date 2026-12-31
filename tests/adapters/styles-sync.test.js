/**
 * @file styles-sync.test.js
 * @description Automated CSS Sync Guard verifying that every CSS class and ID created
 * by render/input adapters has matching stylesheet rules in `src/styles/*.css` (preventing
 * silent drift when presentations run with `injectStyles: false`).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STYLES_DIR = path.resolve(__dirname, '../../src/styles');

async function readStyle(name) {
  return fs.readFile(path.join(STYLES_DIR, name), 'utf8');
}

describe('Stylesheet & Adapter Sync Guard (src/styles/*.css)', () => {
  it('menu.css defines rules for every class created by src/adapters/render/menu.js', async () => {
    const css = await readStyle('menu.css');
    const requiredSelectors = [
      '#paraslides-menu',
      '.paraslides-menu-overlay',
      '.paraslides-menu-dialog',
      '.paraslides-menu-header',
      '.paraslides-menu-title',
      '.paraslides-menu-tabs',
      '.paraslides-menu-tab',
      '.paraslides-menu-close-btn',
      '.paraslides-menu-body',
      '.paraslides-menu-empty',
      '.paraslides-menu-footer',
      '.paraslides-theme-toolbar',
      '.paraslides-theme-auto-btn',
      '.paraslides-theme-reset-btn',
      '.paraslides-theme-grid',
      '.paraslides-theme-card',
      '.paraslides-theme-card-top',
      '.paraslides-theme-swatches',
      '.paraslides-theme-swatch',
      '.paraslides-theme-check',
      '.paraslides-theme-label',
      '.paraslides-theme-badges',
      '.paraslides-theme-mode-badge',
      '.paraslides-theme-source-badge',
      '.paraslides-theme-remote',
      '.paraslides-theme-remote-row',
      '.paraslides-theme-remote-input',
      '.paraslides-theme-remote-btn',
      '.paraslides-theme-remote-status',
      '.paraslides-actions-section-title',
      '.paraslides-actions-grid',
      '.paraslides-action-btn',
      '.paraslides-action-label',
      '.paraslides-action-key',
      '.paraslides-print-section',
      '.paraslides-print-controls',
      '.paraslides-print-modes',
      '.paraslides-print-mode-btn',
      '.paraslides-print-trigger-btn',
      '.paraslides-help-grid',
      '.paraslides-help-group',
      '.paraslides-help-group-title',
      '.paraslides-help-list',
      '.paraslides-help-row',
      '.paraslides-help-key',
      '.paraslides-help-desc',
      '.paraslides-help-options',
      '.paraslides-help-option-pill',
      '.paraslides-help-jump-btn',
      'prefers-reduced-motion: reduce'
    ];

    for (const sel of requiredSelectors) {
      assert.ok(css.includes(sel), `src/styles/menu.css is missing selector/rule: ${sel}`);
    }
  });

  it('viewport.css defines detour non-ghosting, per-section overrides, and cursor-hidden laser/telestrator suppression', async () => {
    const css = await readStyle('viewport.css');
    assert.ok(css.includes('#deck[data-mode="MAIN"] .deck-section'), 'Missing per-section MAIN override scoping');
    assert.ok(css.includes('#deck[data-mode="DETOUR"] .deck-section'), 'Missing per-section DETOUR override scoping');
    assert.ok(css.includes('body.is-cursor-hidden #laser-spotlight'), 'Missing cursor-hidden laser suppression');
    assert.ok(css.includes('body.is-cursor-hidden #telestrator-pointer'), 'Missing cursor-hidden telestrator suppression');
    assert.strictEqual(css.includes('blur(2px)'), false, 'Detour parent must not ghost/blur behind detour slide');
    assert.strictEqual(css.includes('opacity: 0.22'), false, 'Detour parent must have opacity: 0');
    assert.ok(css.includes('var(--slide-height, 100vh)'), 'Section vertical transform must track --slide-height (100dvh)');
    assert.ok(css.includes('transform-style: flat'), 'viewport.css must flatten preserve-3d on mobile/touch viewports');
    assert.ok(css.includes('env(safe-area-inset-bottom'), 'viewport.css must respect safe-area-inset-bottom');
  });

  it('print.css uses block flow for appendix mode and defines light-paper kbd/code/card contrast', async () => {
    const css = await readStyle('print.css');
    assert.strictEqual(css.includes('display: contents'), false, 'print.css must not use display: contents in appendix mode');
    assert.strictEqual(css.includes('flex-direction: column !important;\n    }\n\n    #deck[data-print-mode="appendix"]'), false);
    assert.ok(css.includes('--surface-hover:'), 'print.css must override --surface-hover for readable <kbd>');
    assert.ok(css.includes('.slide kbd'), 'print.css must style .slide kbd for print contrast');
    assert.ok(css.includes('.paraslides-print-appendix'), 'print.css must style .paraslides-print-appendix');
  });

  it('map.css defines all overview map classes and prefers-reduced-motion', async () => {
    const css = await readStyle('map.css');
    const required = [
      '#paraslides-map',
      '.paraslides-map-header',
      '.paraslides-map-title',
      '.paraslides-map-help',
      '.paraslides-map-close-btn',
      '.paraslides-map-grid',
      '.paraslides-map-section',
      '.paraslides-map-section-title',
      '.paraslides-map-pages',
      '.paraslides-map-card',
      '.paraslides-map-card-number',
      '.paraslides-map-card-title',
      '.paraslides-map-detour-badge',
      'prefers-reduced-motion: reduce'
    ];
    for (const sel of required) {
      assert.ok(css.includes(sel), `src/styles/map.css is missing: ${sel}`);
    }
  });

  it('hud.css removes locked shake, preserves dual-ring orb breathe, and includes focus-visible & reduced motion', async () => {
    const css = await readStyle('hud.css');
    assert.strictEqual(css.includes('hud-locked-shake'), false);
    assert.strictEqual(css.includes('is-locked-pulse'), false);
    assert.ok(css.includes(':focus-visible'));
    assert.ok(css.includes('prefers-reduced-motion: reduce'));
    assert.ok(css.includes('env(safe-area-inset-bottom'), 'hud.css must respect safe-area-inset-bottom');
    assert.ok(css.includes('@media (max-width: 640px)'), 'hud.css must include mobile responsive sizing');
    const breatheMatch = css.match(/@keyframes paraslides-orb-breathe\s*\{[\s\S]*?\n  \}/);
    assert.ok(breatheMatch, 'paraslides-orb-breathe keyframes must exist');
    assert.strictEqual(breatheMatch[0].includes('box-shadow'), false, 'orb breathe must not animate box-shadow');
  });
});
