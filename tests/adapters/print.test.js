import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  attachPrintAdapter,
  injectPrintStyles,
  PRINT_BASE_STYLES,
  PRINT_MODE_MAIN_ONLY,
  PRINT_MODE_INTERLEAVED,
  PRINT_MODE_APPENDIX,
  PRINT_MODES
} from '../../src/adapters/render/print.js';
import { createMockElement, createStandardMockDeckDOM } from '../fixtures/mock-dom.js';

/**
 * Creates a mock window object with print and event listener support.
 */
function createMockPrintWindow() {
  const listeners = new Map();
  let printCalled = false;

  return {
    addEventListener(event, handler) {
      if (!listeners.has(event)) {
        listeners.set(event, new Set());
      }
      listeners.get(event).add(handler);
    },
    removeEventListener(event, handler) {
      if (listeners.has(event)) {
        listeners.get(event).delete(handler);
      }
    },
    dispatchEvent(eventName) {
      if (listeners.has(eventName)) {
        for (const handler of listeners.get(eventName)) {
          handler({ type: eventName });
        }
      }
    },
    print() {
      printCalled = true;
    },
    wasPrintCalled() {
      return printCalled;
    }
  };
}

describe('Print-to-PDF Adapter (src/adapters/render/print.js)', () => {
  describe('Constants & Stylesheet', () => {
    it('exports all expected print mode constants', () => {
      assert.equal(PRINT_MODE_MAIN_ONLY, 'main-only');
      assert.equal(PRINT_MODE_INTERLEAVED, 'interleaved');
      assert.equal(PRINT_MODE_APPENDIX, 'appendix');
      assert.deepEqual(PRINT_MODES, ['main-only', 'interleaved', 'appendix']);
      assert.ok(Object.isFrozen(PRINT_MODES));
    });

    it('exports PRINT_BASE_STYLES suppressing all UI overlays with light-paper contrast and appendix rules', () => {
      assert.ok(PRINT_BASE_STYLES.includes('@layer paraslides-base'));
      assert.ok(PRINT_BASE_STYLES.includes('@media print'));
      assert.ok(PRINT_BASE_STYLES.includes('data-print-theme="light"'));
      assert.ok(PRINT_BASE_STYLES.includes('page-break-after: always'));
      assert.ok(PRINT_BASE_STYLES.includes('break-after: page'));
      assert.ok(PRINT_BASE_STYLES.includes('#deck[data-print-mode="main-only"]'));
      assert.ok(PRINT_BASE_STYLES.includes('#deck[data-print-mode="appendix"]'));
      assert.ok(PRINT_BASE_STYLES.includes('[data-paraslides-ui="true"]'));
      assert.ok(PRINT_BASE_STYLES.includes('#hud'));
      assert.ok(PRINT_BASE_STYLES.includes('#paraslides-menu'));
      assert.ok(PRINT_BASE_STYLES.includes('#presenter-orb'));
      assert.ok(PRINT_BASE_STYLES.includes('#laser-spotlight'));
      assert.ok(PRINT_BASE_STYLES.includes('#telestrator-canvas'));
      assert.ok(PRINT_BASE_STYLES.includes('#telestrator-pointer'));
      assert.ok(PRINT_BASE_STYLES.includes('.paraslides-extension-advisory'));
      assert.ok(PRINT_BASE_STYLES.includes('.paraslides-dock'));
      assert.ok(PRINT_BASE_STYLES.includes('.slide kbd'));
      assert.ok(PRINT_BASE_STYLES.includes('.slide pre'));
      assert.ok(PRINT_BASE_STYLES.includes('.slide .math-formula'));
      assert.ok(PRINT_BASE_STYLES.includes('.slide .card'));
      assert.ok(PRINT_BASE_STYLES.includes('var(--accent-detour, #984A16)'));
    });

    it('injectPrintStyles appends stylesheet to document head', () => {
      const appended = [];
      const mockDoc = {
        createElement: (tag) => ({ tagName: tag, id: '', textContent: '' }),
        head: { appendChild: (el) => appended.push(el) }
      };
      const styleEl = injectPrintStyles(mockDoc);
      assert.ok(styleEl);
      assert.equal(appended.length, 1);
    });
  });

  describe('Initialization & Print Mode Configuration', () => {
    it('initializes with default interleaved mode and applies data-print-mode attribute', () => {
      const root = createMockElement('div', { id: 'deck' });
      const mockWin = createMockPrintWindow();
      const adapter = attachPrintAdapter(root, mockWin);

      assert.equal(adapter.getPrintMode(), 'interleaved');
      assert.equal(root.getAttribute('data-print-mode'), 'interleaved');

      adapter.destroy();
    });

    it('accepts custom initial mode and normalizes "main" alias to "main-only"', () => {
      const root = createMockElement('div', { id: 'deck' });
      const mockWin = createMockPrintWindow();
      const adapter = attachPrintAdapter(root, mockWin, { mode: 'main' });

      assert.equal(adapter.getPrintMode(), 'main-only');
      assert.equal(root.getAttribute('data-print-mode'), 'main-only');

      adapter.destroy();
    });

    it('switches print modes via setPrintMode', () => {
      const root = createMockElement('div', { id: 'deck' });
      const mockWin = createMockPrintWindow();
      const adapter = attachPrintAdapter(root, mockWin);

      adapter.setPrintMode('main-only');
      assert.equal(adapter.getPrintMode(), 'main-only');
      assert.equal(root.getAttribute('data-print-mode'), 'main-only');

      adapter.setPrintMode('appendix');
      assert.equal(adapter.getPrintMode(), 'appendix');
      assert.equal(root.getAttribute('data-print-mode'), 'appendix');

      assert.equal(adapter.getPrintTheme(), 'theme');
      assert.equal(root.getAttribute('data-print-theme'), 'theme');
      adapter.setPrintTheme('light');
      assert.equal(adapter.getPrintTheme(), 'light');
      assert.equal(root.getAttribute('data-print-theme'), 'light');
      assert.throws(() => adapter.setPrintTheme('invalid'), TypeError);

      adapter.destroy();
    });

    it('throws TypeError when setting invalid print mode', () => {
      const root = createMockElement('div', { id: 'deck' });
      const mockWin = createMockPrintWindow();
      const adapter = attachPrintAdapter(root, mockWin);

      assert.throws(() => adapter.setPrintMode('invalid-mode'), TypeError);

      adapter.destroy();
    });
  });

  describe('Print Events, Appendix Flattening & Actions', () => {
    it('handles beforeprint and afterprint events', () => {
      const root = createMockElement('div', { id: 'deck' });
      const mockWin = createMockPrintWindow();
      let beforeFired = false;
      let afterFired = false;

      const adapter = attachPrintAdapter(root, mockWin, {
        onBeforePrint: () => {
          beforeFired = true;
        },
        onAfterPrint: () => {
          afterFired = true;
        }
      });

      mockWin.dispatchEvent('beforeprint');
      assert.equal(root.getAttribute('data-is-printing'), 'true');
      assert.equal(beforeFired, true);

      mockWin.dispatchEvent('afterprint');
      assert.equal(root.getAttribute('data-is-printing'), null);
      assert.equal(afterFired, true);

      adapter.destroy();
    });

    it('moves detour slides into appendix container on beforeprint and restores them on afterprint', () => {
      const deck = createStandardMockDeckDOM();
      const mockWin = createMockPrintWindow();
      const adapter = attachPrintAdapter(deck, mockWin, { mode: PRINT_MODE_APPENDIX });

      const originalDetours = deck.querySelectorAll('.slide-detour');
      assert.equal(originalDetours.length, 2);
      const originalParent = originalDetours[0].parentNode;
      assert.ok(originalParent.classList.contains('deck-page'));

      // beforeprint moves detours into .paraslides-print-appendix at end of #deck
      mockWin.dispatchEvent('beforeprint');
      const appendix = deck.querySelector('.paraslides-print-appendix');
      assert.ok(appendix);
      assert.equal(appendix.children.length, 2);
      assert.equal(originalDetours[0].getAttribute('data-appendix-slide'), 'true');
      assert.ok(originalDetours[0].getAttribute('data-appendix-section')?.startsWith('Appendix A'));
      assert.equal(originalDetours[0].parentNode, appendix);
      assert.equal(deck.children[deck.children.length - 1], appendix);

      // afterprint restores detour slides to original page and removes appendix container
      mockWin.dispatchEvent('afterprint');
      assert.equal(deck.querySelector('.paraslides-print-appendix'), null);
      assert.equal(originalDetours[0].parentNode, originalParent);
      assert.equal(originalDetours[1].parentNode, originalParent);
      assert.equal(originalDetours[0].getAttribute('data-appendix-slide'), null);
      assert.equal(originalDetours[0].getAttribute('data-appendix-section'), null);

      // Verify multi-detour sibling order is preserved even with a trailing sibling node
      const trailing = createMockElement('div', { className: 'trailing-marker' });
      originalParent.appendChild(trailing);
      mockWin.dispatchEvent('beforeprint');
      mockWin.dispatchEvent('afterprint');
      const idxD1 = originalParent.children.indexOf(originalDetours[0]);
      const idxD2 = originalParent.children.indexOf(originalDetours[1]);
      const idxTrail = originalParent.children.indexOf(trailing);
      assert.ok(idxD1 < idxD2 && idxD2 < idxTrail, 'Detours must restore in exact original order before trailing sibling');

      adapter.destroy();
    });

    it('triggers window.print() via print() method', () => {
      const root = createMockElement('div', { id: 'deck' });
      const mockWin = createMockPrintWindow();
      const adapter = attachPrintAdapter(root, mockWin);

      assert.equal(mockWin.wasPrintCalled(), false);
      adapter.print();
      assert.equal(mockWin.wasPrintCalled(), true);

      adapter.destroy();
    });

    it('cleans up listeners, attributes, and pending appendix container upon destroy()', () => {
      const deck = createStandardMockDeckDOM();
      const mockWin = createMockPrintWindow();
      const adapter = attachPrintAdapter(deck, mockWin, { mode: PRINT_MODE_APPENDIX });

      mockWin.dispatchEvent('beforeprint');
      assert.ok(deck.querySelector('.paraslides-print-appendix'));

      adapter.destroy();
      assert.equal(deck.querySelector('.paraslides-print-appendix'), null);
      assert.equal(deck.getAttribute('data-print-mode'), null);
      assert.equal(deck.getAttribute('data-is-printing'), null);
    });
  });

  describe('Validation & Error Handling', () => {
    it('throws TypeError if root element is invalid', () => {
      assert.throws(() => attachPrintAdapter(null), TypeError);
    });
  });
});
