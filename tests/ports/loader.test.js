/**
 * @file loader.test.js
 * @description Unit tests for Inbound DeckLoaderPort (src/ports/loader.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { isBrandedTopology } from '../../src/core/model.js';
import {
  isValidLoader,
  createLoaderRegistry,
  loadFromJSON,
  getDefaultLoaderRegistry,
  loadDeck
} from '../../src/ports/loader.js';
import { createMockDeck } from '../fixtures/deck-fixture.js';

describe('Inbound DeckLoaderPort (src/ports/loader.js)', () => {
  it('validates loader contracts', () => {
    assert.strictEqual(isValidLoader(() => {}), true);
    assert.strictEqual(isValidLoader({ format: 'md', load: () => {} }), true);
    assert.strictEqual(isValidLoader({ format: '', load: () => {} }), false);
    assert.strictEqual(isValidLoader(null), false);
  });

  it('loads JSON decks via built-in loader and returns branded frozen topology', () => {
    const raw = createMockDeck();
    const topology = loadDeck(JSON.stringify(raw), 'json');
    assert.strictEqual(isBrandedTopology(topology), true);
    assert.strictEqual(topology.sections.length, 3);
    assert.ok(Object.isFrozen(topology));
  });

  it('supports isolated custom registries and normalizes raw objects', () => {
    const reg = createLoaderRegistry();
    reg.register('custom', () => createMockDeck());
    assert.strictEqual(reg.has('custom'), true);
    assert.deepStrictEqual(reg.getFormats(), ['custom']);

    const top = reg.load('ignored', 'custom');
    assert.strictEqual(isBrandedTopology(top), true);
    assert.strictEqual(reg.unregister('custom'), true);
    assert.throws(() => reg.load('ignored', 'custom'), TypeError);
    assert.ok(getDefaultLoaderRegistry().has('json'));
    assert.strictEqual(isBrandedTopology(loadFromJSON(createMockDeck())), true);
  });
});
