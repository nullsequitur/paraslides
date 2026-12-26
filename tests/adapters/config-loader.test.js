/**
 * @file config-loader.test.js
 * @description Unit tests for Inbound Declarative Config Loader Adapter (src/adapters/parsers/config-loader.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { loadConfigFromDOM } from '../../src/adapters/parsers/config-loader.js';
import { createMockElement } from '../fixtures/mock-dom.js';

function captureWarnings(fn) {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const result = fn();
    return { result, warnings };
  } finally {
    console.warn = originalWarn;
  }
}

describe('Inbound Declarative Config Loader (src/adapters/parsers/config-loader.js)', () => {
  it('returns default config when no config script or attribute is present', () => {
    const deck = createMockElement('main', { id: 'deck' });
    const mockDoc = {
      getElementById: (id) => (id === 'deck' ? deck : null),
      querySelector: () => null
    };

    const config = loadConfigFromDOM(deck, { document: mockDoc });

    assert.strictEqual(config.cursorAutoHide.delayMs, 2500);
    assert.strictEqual(config.laserPointer.size, 16);
    assert.strictEqual(config.telestrator.fadeDurationMs, 3000);
  });

  it('parses declarative JSON from <script id="paraslides-config">', () => {
    const scriptEl = createMockElement('script', {
      id: 'paraslides-config',
      type: 'application/json'
    });
    scriptEl.textContent = JSON.stringify({
      cursorAutoHide: { delayMs: 4000 },
      laserPointer: { color: '#ff0055', size: 24 },
      telestrator: { strokeWidth: 5 }
    });

    const deck = createMockElement('main', { id: 'deck' });
    const mockDoc = {
      getElementById: (id) => {
        if (id === 'paraslides-config') return scriptEl;
        if (id === 'deck') return deck;
        return null;
      },
      querySelector: (sel) => (sel === '#paraslides-config' ? scriptEl : null)
    };

    const config = loadConfigFromDOM(deck, { document: mockDoc });

    assert.strictEqual(config.cursorAutoHide.delayMs, 4000);
    assert.strictEqual(config.laserPointer.color, '#ff0055');
    assert.strictEqual(config.laserPointer.size, 24);
    assert.strictEqual(config.telestrator.strokeWidth, 5);
    // Preserved default
    assert.strictEqual(config.telestrator.fadeDurationMs, 3000);
  });

  it('checks targetElement scope before falling back to document #paraslides-config', () => {
    const deck = createMockElement('main', { id: 'deck-a' });
    const scopedScript = createMockElement('script', {
      attributes: { 'data-paraslides-config': '' },
      textContent: JSON.stringify({ cursorAutoHide: { delayMs: 1111 } })
    });
    deck.appendChild(scopedScript);

    const docScript = createMockElement('script', {
      id: 'paraslides-config',
      textContent: JSON.stringify({ cursorAutoHide: { delayMs: 9999 } })
    });
    const mockDoc = {
      getElementById: (id) => (id === 'paraslides-config' ? docScript : null),
      querySelector: () => docScript
    };

    const config = loadConfigFromDOM(deck, { document: mockDoc });
    assert.strictEqual(config.cursorAutoHide.delayMs, 1111);
  });

  it('ignores #paraslides-config when it is not a <script> tag and warns', () => {
    const fakeDiv = createMockElement('div', {
      id: 'paraslides-config',
      textContent: JSON.stringify({ cursorAutoHide: { delayMs: 500 } })
    });
    const deck = createMockElement('main', { id: 'deck' });
    const mockDoc = {
      getElementById: (id) => (id === 'paraslides-config' ? fakeDiv : null),
      querySelector: () => null
    };

    const { result: config, warnings } = captureWarnings(() =>
      loadConfigFromDOM(deck, { document: mockDoc })
    );

    assert.strictEqual(config.cursorAutoHide.delayMs, 2500);
    assert.ok(warnings.length >= 1);
  });

  it('parses config from data-paraslides-config attribute on target element', () => {
    const deck = createMockElement('main', {
      id: 'deck',
      attributes: {
        'data-paraslides-config': JSON.stringify({
          laserPointer: { enabled: false },
          telestrator: { fadeDurationMs: 6000 }
        })
      }
    });
    const mockDoc = {
      getElementById: () => null,
      querySelector: () => null
    };

    const config = loadConfigFromDOM(deck, { document: mockDoc });

    assert.strictEqual(config.laserPointer.enabled, false);
    assert.strictEqual(config.telestrator.fadeDurationMs, 6000);
    assert.strictEqual(config.cursorAutoHide.delayMs, 2500);
  });

  it('rejects non-plain-object JSON (null, array, primitive) with console.warn and returns safe defaults', () => {
    for (const payload of ['null', '[1, 2, 3]', '"hello"', '42', 'true']) {
      const scriptEl = createMockElement('script', {
        id: 'paraslides-config',
        textContent: payload
      });
      const deck = createMockElement('main', {
        id: 'deck',
        attributes: { 'data-paraslides-config': payload }
      });
      const mockDoc = {
        getElementById: (id) => (id === 'paraslides-config' ? scriptEl : null),
        querySelector: () => null
      };

      const { result: config, warnings } = captureWarnings(() =>
        loadConfigFromDOM(deck, { document: mockDoc })
      );

      assert.strictEqual(config.cursorAutoHide.delayMs, 2500);
      assert.strictEqual(config.laserPointer.size, 16);
      assert.ok(warnings.length >= 2);
    }
  });

  it('warns on schema validation issues while still returning a safe merged config', () => {
    const scriptEl = createMockElement('script', {
      id: 'paraslides-config',
      textContent: JSON.stringify({
        cursorAutoHide: { delayMs: -500 },
        laserPointer: { size: -4 },
        print: { mode: 'invalid-mode' }
      })
    });
    const deck = createMockElement('main', { id: 'deck' });
    const mockDoc = {
      getElementById: (id) => (id === 'paraslides-config' ? scriptEl : null),
      querySelector: () => null
    };

    const { result: config, warnings } = captureWarnings(() =>
      loadConfigFromDOM(deck, { document: mockDoc })
    );

    assert.ok(warnings.length >= 1);
    assert.strictEqual(config.cursorAutoHide.delayMs, 0);
    assert.strictEqual(config.laserPointer.size, 1);
    assert.strictEqual(config.print.mode, 'main');
  });

  it('falls back safely to defaults when script JSON is malformed without crashing', () => {
    const scriptEl = createMockElement('script', {
      id: 'paraslides-config',
      type: 'application/json'
    });
    scriptEl.textContent = 'MALFORMED { json: not valid';

    const deck = createMockElement('main', { id: 'deck' });
    const mockDoc = {
      getElementById: (id) => (id === 'paraslides-config' ? scriptEl : null),
      querySelector: () => null
    };

    const { result: config, warnings } = captureWarnings(() =>
      loadConfigFromDOM(deck, { document: mockDoc })
    );

    assert.strictEqual(config.cursorAutoHide.delayMs, 2500);
    assert.strictEqual(config.laserPointer.size, 16);
    assert.ok(warnings.length >= 1);
  });

  it('allows programmatic overrides to take highest precedence', () => {
    const scriptEl = createMockElement('script', {
      id: 'paraslides-config',
      type: 'application/json'
    });
    scriptEl.textContent = JSON.stringify({
      cursorAutoHide: { delayMs: 4000 }
    });

    const deck = createMockElement('main', { id: 'deck' });
    const mockDoc = {
      getElementById: (id) => (id === 'paraslides-config' ? scriptEl : null),
      querySelector: () => null
    };

    const config = loadConfigFromDOM(deck, {
      document: mockDoc,
      overrides: {
        cursorAutoHide: { delayMs: 1200 }
      }
    });

    assert.strictEqual(config.cursorAutoHide.delayMs, 1200);
  });
});
