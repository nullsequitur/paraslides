/**
 * @file theme.test.js
 * @description Unit tests for Theme Management Port (src/ports/theme.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createThemeManager } from '../../src/ports/theme.js';

describe('Theme Management Port (src/ports/theme.js)', () => {
  it('initializes with all 4 built-in Albedo flavors and defaults to albedo-umbra', () => {
    const tm = createThemeManager();
    assert.strictEqual(tm.getActiveThemeId(), 'albedo-umbra');
    assert.strictEqual(tm.listThemes().length, 4);
    assert.strictEqual(tm.hasTheme('albedo-penumbra'), true);
    assert.strictEqual(tm.hasTheme('albedo-antumbra'), true);
    assert.strictEqual(tm.hasTheme('albedo-corona'), true);
  });

  it('supports auto theme reacting to prefersDark changes', () => {
    const tm = createThemeManager({ active: 'auto', prefersDark: true });
    const events = [];
    tm.subscribe((snap) => events.push(snap.activeId));

    assert.strictEqual(tm.getActiveThemeId(), 'albedo-umbra');
    tm.setPrefersDark(false);
    assert.strictEqual(tm.getActiveThemeId(), 'albedo-antumbra');
    assert.deepStrictEqual(events, ['albedo-umbra', 'albedo-antumbra']);
  });

  it('registers custom themes, switches, cycles, resets, and unregisters cleanly', () => {
    const tm = createThemeManager();
    tm.registerTheme({
      id: 'custom-noir',
      label: 'Custom Noir',
      mode: 'dark',
      tokens: { '--bg-main': '#000000', '--fg-main': '#ffffff', '--accent-main': '#ff00aa' }
    });

    assert.strictEqual(tm.listThemes().length, 5);
    tm.setTheme('custom-noir');
    assert.strictEqual(tm.getActiveThemeId(), 'custom-noir');

    tm.cycleTheme(1);
    assert.strictEqual(tm.getActiveThemeId(), 'albedo-umbra');

    tm.setTheme('custom-noir');
    tm.unregisterTheme('custom-noir');
    assert.strictEqual(tm.hasTheme('custom-noir'), false);
    assert.strictEqual(tm.getActiveThemeId(), 'albedo-umbra');

    assert.throws(() => tm.setTheme('does-not-exist'), RangeError);
  });

  it('delegates external source loading through registered loaders', async () => {
    const tm = createThemeManager();
    tm.registerLoader('github', async (spec) => ([{
      id: 'gh-nord',
      label: 'GitHub Nord',
      mode: 'dark',
      source: typeof spec === 'string' ? spec : spec.repo,
      tokens: { '--bg-main': '#2e3440', '--fg-main': '#eceff4', '--accent-main': '#88c0d0' }
    }]));

    const loaded = await tm.loadSource('github:nordtheme/nord');
    assert.strictEqual(loaded.length, 1);
    assert.strictEqual(tm.hasTheme('gh-nord'), true);

    await assert.rejects(() => tm.loadSource({ type: 'unknown' }), TypeError);
  });

  it('isolates subscriber errors and rolls back failed hydration', () => {
    const errors = [];
    const tm = createThemeManager({ onError: (e) => errors.push(e) });

    assert.throws(() => {
      tm.subscribe(() => { throw new Error('boom-hydrate'); });
    }, /boom-hydrate/);

    let called = false;
    tm.subscribe((snap) => {
      if (snap.reason === 'select') throw new Error('boom-select');
    });
    tm.subscribe((snap) => {
      if (snap.reason === 'select') called = true;
    });

    tm.setTheme('albedo-corona');
    assert.strictEqual(called, true);
    assert.strictEqual(errors.length, 1);
  });

  it('cycles safely with large negative or non-integer steps', () => {
    const tm = createThemeManager();
    const snap = tm.cycleTheme(-5);
    assert.strictEqual(snap.activeId, 'albedo-corona');
    const snap2 = tm.cycleTheme(NaN);
    assert.strictEqual(snap2.activeId, 'albedo-umbra');
  });
});
