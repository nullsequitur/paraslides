/**
 * @file vim-extension-advisory.test.js
 * @description Unit tests for Vim Browser Extension Detector & Advisory Adapter.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  EXTENSION_SIGNATURES,
  detectVimExtension,
  attachVimExtensionAdvisory,
  injectAdvisoryStyles,
  ADVISORY_BASE_STYLES
} from '../../src/adapters/input/vim-extension-advisory.js';
import { createMockElement } from '../fixtures/mock-dom.js';

describe('Vim Extension Advisory Adapter (src/adapters/input/vim-extension-advisory.js)', () => {
  it('exports frozen EXTENSION_SIGNATURES and entries', () => {
    assert.ok(Object.isFrozen(EXTENSION_SIGNATURES));
    assert.ok(EXTENSION_SIGNATURES.length >= 4);
    for (const sig of EXTENSION_SIGNATURES) {
      assert.ok(Object.isFrozen(sig));
      assert.strictEqual(typeof sig.name, 'string');
      assert.strictEqual(typeof sig.test, 'function');
    }
  });

  it('detects clean browser environment when no extension signatures are present', () => {
    const mockDoc = createMockElement('div');
    const mockWin = {};

    const status = detectVimExtension(mockDoc, mockWin);
    assert.strictEqual(status.detected, false);
    assert.strictEqual(status.name, null);
  });

  it('detects Vimium when vimium window property or DOM marker is present', () => {
    const mockDoc = createMockElement('div');
    const mockWin = { vimium: {} };

    const status = detectVimExtension(mockDoc, mockWin);
    assert.strictEqual(status.detected, true);
    assert.strictEqual(status.name, 'Vimium / Vimium C');
  });

  it('detects Surfingkeys when surfingkeys window property is present', () => {
    const mockDoc = createMockElement('div');
    const mockWin = { surfingkeys: {} };

    const status = detectVimExtension(mockDoc, mockWin);
    assert.strictEqual(status.detected, true);
    assert.strictEqual(status.name, 'Surfingkeys');
  });

  it('detects extension DOM markers safely when win is null (no null dereference)', () => {
    // Vimium DOM marker with win: null
    const vimiumDoc = createMockElement('div');
    vimiumDoc.appendChild(createMockElement('div', { className: 'vimiumReset' }));
    assert.deepStrictEqual(detectVimExtension(vimiumDoc, null), {
      detected: true,
      name: 'Vimium / Vimium C'
    });

    // Surfingkeys DOM marker with win: null
    const skDoc = createMockElement('div');
    skDoc.appendChild(createMockElement('div', { id: 'sk_hud' }));
    assert.deepStrictEqual(detectVimExtension(skDoc, null), {
      detected: true,
      name: 'Surfingkeys'
    });

    // cVim DOM marker with win: null
    const cvimDoc = createMockElement('div');
    cvimDoc.appendChild(createMockElement('div', { id: 'cvim_hud' }));
    assert.deepStrictEqual(detectVimExtension(cvimDoc, null), {
      detected: true,
      name: 'cVim'
    });

    // Tridactyl DOM marker with win: null
    const triDoc = createMockElement('div');
    triDoc.appendChild(createMockElement('div', { id: 'tridactyl-input' }));
    assert.deepStrictEqual(detectVimExtension(triDoc, null), {
      detected: true,
      name: 'Tridactyl'
    });
  });

  it('detects extension window globals safely when doc is null', () => {
    assert.deepStrictEqual(detectVimExtension(null, { vimium: true }), {
      detected: true,
      name: 'Vimium / Vimium C'
    });
    assert.deepStrictEqual(detectVimExtension(null, { tri: {} }), {
      detected: true,
      name: 'Tridactyl'
    });
    assert.deepStrictEqual(detectVimExtension(null, null), {
      detected: false,
      name: null
    });
  });

  it('attaches advisory banner using createElement/textContent (zero innerHTML) and supports dismissal', () => {
    const bodyEl = createMockElement('body');
    let innerHTMLAssigned = false;

    const mockDoc = {
      body: bodyEl,
      createElement: (tag) => {
        const el = createMockElement(tag);
        Object.defineProperty(el, 'innerHTML', {
          set() {
            innerHTMLAssigned = true;
          },
          get() {
            return '';
          }
        });
        return el;
      },
      getElementById: () => null
    };
    const mockWin = {
      vimium: true,
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    const advisory = attachVimExtensionAdvisory(bodyEl, {
      document: mockDoc,
      window: mockWin,
      autoDismissMs: 0
    });

    const banner = bodyEl.querySelector('.paraslides-extension-advisory');
    assert.ok(banner);
    assert.strictEqual(banner.getAttribute('role'), 'status');
    assert.strictEqual(banner.getAttribute('data-paraslides-ui'), 'true');
    assert.strictEqual(innerHTMLAssigned, false);

    const strong = banner.querySelector('strong');
    const kbd = banner.querySelector('kbd');
    assert.ok(strong);
    assert.ok(strong.textContent.includes('Vimium / Vimium C detected:'));
    assert.ok(kbd);
    assert.strictEqual(kbd.textContent, 'i');

    // Dismiss banner
    advisory.dismiss();
    assert.strictEqual(bodyEl.querySelector('.paraslides-extension-advisory'), null);

    advisory.destroy();
  });

  it('removes close button click listener on dismiss() and nulls advisoryEl even if externally detached', () => {
    const bodyEl = createMockElement('body');
    let closeAddCount = 0;
    let closeRemoveCount = 0;

    const mockDoc = {
      body: bodyEl,
      createElement: (tag) => {
        const el = createMockElement(tag);
        if (tag === 'button') {
          const origAdd = el.addEventListener.bind(el);
          const origRemove = el.removeEventListener.bind(el);
          el.addEventListener = (type, fn) => {
            if (type === 'click') closeAddCount++;
            origAdd(type, fn);
          };
          el.removeEventListener = (type, fn) => {
            if (type === 'click') closeRemoveCount++;
            origRemove(type, fn);
          };
        }
        return el;
      },
      getElementById: () => null
    };
    const mockWin = {
      vimium: true,
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    const advisory = attachVimExtensionAdvisory(bodyEl, {
      document: mockDoc,
      window: mockWin,
      autoDismissMs: 0
    });

    assert.strictEqual(closeAddCount, 1);
    const banner = bodyEl.querySelector('.paraslides-extension-advisory');
    assert.ok(banner);

    // Simulate external removal of banner before dismiss()
    bodyEl.removeChild(banner);
    assert.strictEqual(banner.parentNode, null);

    advisory.dismiss();
    assert.strictEqual(closeRemoveCount, 1);

    // Since advisoryEl was nulled, re-checking can re-render the advisory
    assert.strictEqual(advisory.check(), true);
    assert.ok(bodyEl.querySelector('.paraslides-extension-advisory'));
    assert.strictEqual(closeAddCount, 2);

    advisory.destroy();
    assert.strictEqual(closeRemoveCount, 2);
  });

  it('skips attaching load listener when initial check() already detected an extension', () => {
    const bodyEl = createMockElement('body');
    const mockDoc = {
      body: bodyEl,
      createElement: (tag) => createMockElement(tag),
      getElementById: () => null
    };
    let loadListenersAdded = 0;
    let loadListenersRemoved = 0;
    const mockWin = {
      vimium: true,
      addEventListener: (type) => {
        if (type === 'load') loadListenersAdded++;
      },
      removeEventListener: (type) => {
        if (type === 'load') loadListenersRemoved++;
      }
    };

    const advisory = attachVimExtensionAdvisory(bodyEl, {
      document: mockDoc,
      window: mockWin,
      autoDismissMs: 0
    });

    assert.strictEqual(loadListenersAdded, 0);
    advisory.destroy();
    assert.strictEqual(loadListenersRemoved, 0);
  });

  it('attaches and cleans up load listener when initial check() does not detect an extension', () => {
    const bodyEl = createMockElement('body');
    const mockDoc = {
      body: bodyEl,
      createElement: (tag) => createMockElement(tag),
      getElementById: () => null
    };
    let loadListenersAdded = 0;
    let loadListenersRemoved = 0;
    const mockWin = {
      addEventListener: (type) => {
        if (type === 'load') loadListenersAdded++;
      },
      removeEventListener: (type) => {
        if (type === 'load') loadListenersRemoved++;
      }
    };

    const advisory = attachVimExtensionAdvisory(bodyEl, {
      document: mockDoc,
      window: mockWin,
      autoDismissMs: 0
    });

    assert.strictEqual(loadListenersAdded, 1);
    advisory.destroy();
    assert.strictEqual(loadListenersRemoved, 1);
  });

  it('exports valid CSS styles wrapped in @layer paraslides-base using semantic HUD variables', () => {
    assert.ok(ADVISORY_BASE_STYLES);
    assert.ok(ADVISORY_BASE_STYLES.includes('@layer paraslides-base'));
    assert.ok(ADVISORY_BASE_STYLES.includes('.paraslides-extension-advisory'));
    assert.ok(ADVISORY_BASE_STYLES.includes('var(--hud-bg'));
    assert.ok(ADVISORY_BASE_STYLES.includes('var(--hud-fg'));
    assert.ok(ADVISORY_BASE_STYLES.includes('var(--hud-border'));
    assert.ok(ADVISORY_BASE_STYLES.includes('var(--hud-accent'));
  });

  it('injectAdvisoryStyles is idempotent', () => {
    const headEl = createMockElement('head');
    const styles = new Map();
    const mockDoc = {
      head: headEl,
      createElement: (tag) => createMockElement(tag),
      getElementById: (id) => styles.get(id) || null
    };
    const origAppend = headEl.appendChild.bind(headEl);
    headEl.appendChild = (node) => {
      if (node.id) styles.set(node.id, node);
      return origAppend(node);
    };

    const first = injectAdvisoryStyles(mockDoc);
    const second = injectAdvisoryStyles(mockDoc);
    assert.strictEqual(first, second);
    assert.strictEqual(headEl.children.length, 1);
  });
});
