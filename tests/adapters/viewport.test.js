/**
 * @file viewport.test.js
 * @description Unit tests for Viewport Renderer Outbound Adapter (src/adapters/render/viewport.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  attachViewportRenderer,
  injectViewportStyles,
  VIEWPORT_BASE_STYLES
} from '../../src/adapters/render/viewport.js';

import { loadDeckFromDOM } from '../../src/adapters/parsers/dom-loader.js';
import { createCommandDispatcher } from '../../src/ports/input.js';
import {
  createMockElement,
  createStandardMockDeckDOM
} from '../fixtures/mock-dom.js';

describe('Viewport Renderer Adapter (src/adapters/render/viewport.js)', () => {
  describe('Initial State Hydration', () => {
    it('synchronizes root attributes and active classes upon attachment', () => {
      const rootElement = createStandardMockDeckDOM();
      const { topology, slideMap } = loadDeckFromDOM(rootElement);
      const dispatcher = createCommandDispatcher(topology);

      const renderer = attachViewportRenderer(dispatcher, rootElement, { slideMap });

      assert.strictEqual(rootElement.getAttribute('data-mode'), 'MAIN');
      assert.strictEqual(rootElement.getAttribute('data-active-y'), '0');
      assert.strictEqual(rootElement.getAttribute('data-active-x'), '0');
      assert.strictEqual(rootElement.getAttribute('data-active-z'), '0');

      const slide000 = slideMap.getSlide(0, 0, 0);
      assert.ok(slide000);
      assert.ok(slide000.classList.contains('is-active'));
      assert.strictEqual(slide000.getAttribute('data-active'), 'true');

      const slide010 = slideMap.getSlide(0, 1, 0);
      assert.strictEqual(slide010.classList.contains('is-active'), false);
      assert.strictEqual(slide010.getAttribute('data-active'), null);

      const sec0 = slideMap.getSection(0);
      assert.ok(sec0.classList.contains('is-active-section'));
      assert.strictEqual(sec0.getAttribute('data-active'), 'true');

      const page00 = slideMap.getPage(0, 0);
      assert.ok(page00.classList.contains('is-active-page'));
      assert.strictEqual(page00.getAttribute('data-active'), 'true');

      const sec1 = slideMap.getSection(1);
      assert.strictEqual(sec1.classList.contains('is-active-section'), false);

      renderer.destroy();
    });

    it('builds slideMap automatically when options.slideMap is omitted', () => {
      const rootElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(rootElement);
      const dispatcher = createCommandDispatcher(topology);

      const renderer = attachViewportRenderer(dispatcher, rootElement);

      assert.strictEqual(rootElement.getAttribute('data-mode'), 'MAIN');
      assert.strictEqual(rootElement.getAttribute('data-active-y'), '0');
      assert.strictEqual(rootElement.getAttribute('data-active-x'), '0');
      assert.strictEqual(rootElement.getAttribute('data-active-z'), '0');

      const slide000 = rootElement.querySelector('.slide');
      assert.ok(slide000.classList.contains('is-active'));

      renderer.destroy();
    });

    it('ensures .has-detour is applied on primary slides with detours', () => {
      const rootElement = createStandardMockDeckDOM();
      const { topology, slideMap } = loadDeckFromDOM(rootElement);
      const dispatcher = createCommandDispatcher(topology);

      const renderer = attachViewportRenderer(dispatcher, rootElement, { slideMap });

      const mainWithDetours = slideMap.getSlide(1, 1, 0);
      assert.ok(mainWithDetours.classList.contains('has-detour'));
      assert.strictEqual(mainWithDetours.getAttribute('data-has-detour'), 'true');

      const mainWithoutDetours = slideMap.getSlide(0, 0, 0);
      assert.strictEqual(mainWithoutDetours.classList.contains('has-detour'), false);

      renderer.destroy();
    });
  });

  describe('Navigation Transitions & Attribute Sync', () => {
    it('updates active classes and coordinates on MOVE_RIGHT and MOVE_LEFT', () => {
      const rootElement = createStandardMockDeckDOM();
      const { topology, slideMap } = loadDeckFromDOM(rootElement);
      const dispatcher = createCommandDispatcher(topology);
      const renderer = attachViewportRenderer(dispatcher, rootElement, { slideMap });

      const slide000 = slideMap.getSlide(0, 0, 0);
      const slide010 = slideMap.getSlide(0, 1, 0);
      const page00 = slideMap.getPage(0, 0);
      const page01 = slideMap.getPage(0, 1);

      dispatcher.dispatch('MOVE_RIGHT');

      assert.strictEqual(rootElement.getAttribute('data-active-x'), '1');
      assert.strictEqual(rootElement.getAttribute('data-active-y'), '0');
      assert.strictEqual(rootElement.getAttribute('data-mode'), 'MAIN');

      assert.strictEqual(slide000.classList.contains('is-active'), false);
      assert.strictEqual(slide000.getAttribute('data-active'), null);
      assert.ok(slide010.classList.contains('is-active'));
      assert.strictEqual(slide010.getAttribute('data-active'), 'true');

      assert.strictEqual(page00.classList.contains('is-active-page'), false);
      assert.ok(page01.classList.contains('is-active-page'));

      dispatcher.dispatch('MOVE_LEFT');

      assert.strictEqual(rootElement.getAttribute('data-active-x'), '0');
      assert.ok(slide000.classList.contains('is-active'));
      assert.strictEqual(slide010.classList.contains('is-active'), false);
      assert.ok(page00.classList.contains('is-active-page'));
      assert.strictEqual(page01.classList.contains('is-active-page'), false);

      renderer.destroy();
    });

    it('updates active section on MOVE_DOWN and MOVE_UP with cursor memory', () => {
      const rootElement = createStandardMockDeckDOM();
      const { topology, slideMap } = loadDeckFromDOM(rootElement);
      const dispatcher = createCommandDispatcher(topology);
      const renderer = attachViewportRenderer(dispatcher, rootElement, { slideMap });

      const sec0 = slideMap.getSection(0);
      const sec1 = slideMap.getSection(1);

      dispatcher.dispatch('MOVE_DOWN');

      assert.strictEqual(rootElement.getAttribute('data-active-y'), '1');
      assert.strictEqual(rootElement.getAttribute('data-active-x'), '0');

      assert.strictEqual(sec0.classList.contains('is-active-section'), false);
      assert.ok(sec1.classList.contains('is-active-section'));

      const slide100 = slideMap.getSlide(1, 0, 0);
      assert.ok(slide100.classList.contains('is-active'));

      dispatcher.dispatch('MOVE_UP');

      assert.strictEqual(rootElement.getAttribute('data-active-y'), '0');
      assert.ok(sec0.classList.contains('is-active-section'));
      assert.strictEqual(sec1.classList.contains('is-active-section'), false);

      renderer.destroy();
    });

    it('transitions mode, coordinates, and .is-detour-parent on ENTER_DETOUR and EXIT_DETOUR', () => {
      const rootElement = createStandardMockDeckDOM();
      const { topology, slideMap } = loadDeckFromDOM(rootElement);
      const dispatcher = createCommandDispatcher(topology);
      const renderer = attachViewportRenderer(dispatcher, rootElement, { slideMap });

      dispatcher.dispatch('MOVE_DOWN');
      dispatcher.dispatch('MOVE_RIGHT');

      assert.strictEqual(rootElement.getAttribute('data-mode'), 'MAIN');
      assert.strictEqual(rootElement.getAttribute('data-active-y'), '1');
      assert.strictEqual(rootElement.getAttribute('data-active-x'), '1');
      assert.strictEqual(rootElement.getAttribute('data-active-z'), '0');

      const mainSlide110 = slideMap.getSlide(1, 1, 0);
      const detour1 = slideMap.getSlide(1, 1, 1);
      const detour2 = slideMap.getSlide(1, 1, 2);

      assert.ok(mainSlide110.classList.contains('is-active'));
      assert.strictEqual(mainSlide110.classList.contains('is-detour-parent'), false);
      assert.strictEqual(detour1.classList.contains('is-active'), false);

      // Enter Detour Mode -> parent .slide-main receives .is-detour-parent
      dispatcher.dispatch('ENTER_DETOUR');

      assert.strictEqual(rootElement.getAttribute('data-mode'), 'DETOUR');
      assert.strictEqual(rootElement.getAttribute('data-active-z'), '1');

      assert.strictEqual(mainSlide110.classList.contains('is-active'), false);
      assert.strictEqual(mainSlide110.classList.contains('is-detour-parent'), true);
      assert.strictEqual(mainSlide110.getAttribute('data-detour-parent'), 'true');
      assert.ok(detour1.classList.contains('is-active'));
      assert.strictEqual(detour1.getAttribute('data-active'), 'true');

      // Scrub forward in detour track -> parent stays .is-detour-parent
      dispatcher.dispatch('MOVE_RIGHT');

      assert.strictEqual(rootElement.getAttribute('data-mode'), 'DETOUR');
      assert.strictEqual(rootElement.getAttribute('data-active-z'), '2');
      assert.strictEqual(mainSlide110.classList.contains('is-detour-parent'), true);
      assert.strictEqual(detour1.classList.contains('is-active'), false);
      assert.ok(detour2.classList.contains('is-active'));

      // Exit Detour Mode -> .is-detour-parent cleared
      dispatcher.dispatch('EXIT_DETOUR');

      assert.strictEqual(rootElement.getAttribute('data-mode'), 'MAIN');
      assert.strictEqual(rootElement.getAttribute('data-active-z'), '0');
      assert.strictEqual(mainSlide110.classList.contains('is-detour-parent'), false);
      assert.strictEqual(mainSlide110.getAttribute('data-detour-parent'), null);
      assert.strictEqual(detour2.classList.contains('is-active'), false);
      assert.ok(mainSlide110.classList.contains('is-active'));

      renderer.destroy();
    });

    it('sets CSS variables when element.style.setProperty is supported', () => {
      const rootElement = createStandardMockDeckDOM();
      const styles = new Map();
      rootElement.style = {
        setProperty(prop, val) {
          styles.set(prop, String(val));
        },
        getPropertyValue(prop) {
          return styles.get(prop) || '';
        }
      };

      const { topology, slideMap } = loadDeckFromDOM(rootElement);
      const dispatcher = createCommandDispatcher(topology);
      const renderer = attachViewportRenderer(dispatcher, rootElement, { slideMap });

      assert.strictEqual(styles.get('--active-y'), '0');
      assert.strictEqual(styles.get('--active-x'), '0');
      assert.strictEqual(styles.get('--active-z'), '0');
      assert.strictEqual(styles.get('--mode'), 'MAIN');

      dispatcher.dispatch('MOVE_RIGHT');
      assert.strictEqual(styles.get('--active-x'), '1');

      renderer.destroy();
    });

    it('invokes optional onRender callback on every state change', () => {
      const rootElement = createStandardMockDeckDOM();
      const { topology, slideMap } = loadDeckFromDOM(rootElement);
      const dispatcher = createCommandDispatcher(topology);

      const renderEvents = [];
      const renderer = attachViewportRenderer(dispatcher, rootElement, {
        slideMap,
        onRender: (ev) => renderEvents.push(ev)
      });

      assert.strictEqual(renderEvents.length, 1);
      assert.strictEqual(renderEvents[0].y, 0);
      assert.strictEqual(renderEvents[0].x, 0);

      dispatcher.dispatch('MOVE_RIGHT');
      assert.strictEqual(renderEvents.length, 2);
      assert.strictEqual(renderEvents[1].x, 1);

      renderer.destroy();
    });
  });

  describe('Cleanup & Destruction', () => {
    it('stops receiving updates and clears stale active / detour-parent classes on destroy()', () => {
      const rootElement = createStandardMockDeckDOM();
      const { topology, slideMap } = loadDeckFromDOM(rootElement);
      const dispatcher = createCommandDispatcher(topology);

      const renderer = attachViewportRenderer(dispatcher, rootElement, { slideMap });

      dispatcher.dispatch('MOVE_DOWN');
      dispatcher.dispatch('MOVE_RIGHT');
      dispatcher.dispatch('ENTER_DETOUR');

      const mainSlide = slideMap.getSlide(1, 1, 0);
      const detourSlide = slideMap.getSlide(1, 1, 1);
      assert.strictEqual(mainSlide.classList.contains('is-detour-parent'), true);
      assert.strictEqual(detourSlide.classList.contains('is-active'), true);

      renderer.destroy();

      assert.strictEqual(mainSlide.classList.contains('is-detour-parent'), false);
      assert.strictEqual(mainSlide.getAttribute('data-detour-parent'), null);
      assert.strictEqual(detourSlide.classList.contains('is-active'), false);
      assert.strictEqual(detourSlide.getAttribute('data-active'), null);

      const prevX = rootElement.getAttribute('data-active-x');
      dispatcher.dispatch('EXIT_DETOUR');
      dispatcher.dispatch('MOVE_RIGHT');
      assert.strictEqual(rootElement.getAttribute('data-active-x'), prevX);

      assert.doesNotThrow(() => renderer.destroy());
      assert.doesNotThrow(() => renderer());
    });

    it('can be invoked as a function directly: destroy()', () => {
      const rootElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(rootElement);
      const dispatcher = createCommandDispatcher(topology);

      const destroy = attachViewportRenderer(dispatcher, rootElement);
      assert.strictEqual(typeof destroy, 'function');
      assert.strictEqual(typeof destroy.destroy, 'function');

      destroy();

      dispatcher.dispatch('MOVE_RIGHT');
      assert.strictEqual(rootElement.getAttribute('data-active-x'), '0');
    });
  });

  describe('CSS Styles & Helpers', () => {
    it('exports layered VIEWPORT_BASE_STYLES with per-section theming, detour parent, and reduced motion', () => {
      assert.ok(VIEWPORT_BASE_STYLES);
      assert.ok(VIEWPORT_BASE_STYLES.includes('@layer paraslides-base'));
      assert.ok(!VIEWPORT_BASE_STYLES.includes(':root'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('--bg-main'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('--bg-detour'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('data-mode="MAIN"'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('data-mode="DETOUR"'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('#deck[data-mode="MAIN"] .deck-section'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('.is-active'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('.is-detour-parent'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('.has-detour'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('perspective'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('scale(0.95)'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('.slide.slide-detour'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('translateX'));
      assert.ok(VIEWPORT_BASE_STYLES.includes('prefers-reduced-motion: reduce'));
      assert.strictEqual(VIEWPORT_BASE_STYLES.includes('.slide.slide-main.has-detour::after'), false);
    });

    it('injects styles using root.ownerDocument when injectStyles: true', () => {
      const appended = [];
      const mockDoc = {
        head: { appendChild: (child) => { appended.push(child); return child; } },
        getElementById: () => null,
        createElement: (tag) => createMockElement(tag)
      };
      const rootElement = createStandardMockDeckDOM();
      rootElement.ownerDocument = mockDoc;
      const { topology, slideMap } = loadDeckFromDOM(rootElement);
      const dispatcher = createCommandDispatcher(topology);

      const renderer = attachViewportRenderer(dispatcher, rootElement, {
        slideMap,
        injectStyles: true
      });

      assert.strictEqual(appended.length, 1);
      assert.strictEqual(appended[0].id, 'paraslides-viewport-styles');
      renderer.destroy();
    });

    it('injectViewportStyles creates and appends a style tag to target head', () => {
      const children = [];
      const mockHead = {
        appendChild(child) {
          children.push(child);
          return child;
        }
      };
      const mockDoc = {
        head: mockHead,
        getElementById() {
          return null;
        },
        createElement(tagName) {
          return createMockElement(tagName);
        }
      };

      const styleEl = injectViewportStyles(mockDoc);
      assert.ok(styleEl);
      assert.strictEqual(styleEl.id, 'paraslides-viewport-styles');
      assert.strictEqual(children.length, 1);
      assert.strictEqual(children[0], styleEl);

      mockDoc.getElementById = (id) => (id === 'paraslides-viewport-styles' ? styleEl : null);
      const secondCall = injectViewportStyles(mockDoc);
      assert.strictEqual(secondCall, styleEl);
      assert.strictEqual(children.length, 1);
    });

    it('injectViewportStyles gracefully returns null for invalid document', () => {
      assert.strictEqual(injectViewportStyles(null), null);
      assert.strictEqual(injectViewportStyles({}), null);
    });
  });

  describe('Validation & Error Handling', () => {
    it('throws TypeError if dispatcher is invalid or missing subscribe', () => {
      const rootElement = createStandardMockDeckDOM();
      assert.throws(() => attachViewportRenderer(null, rootElement), TypeError);
      assert.throws(() => attachViewportRenderer({}, rootElement), TypeError);
      assert.throws(() => attachViewportRenderer({ subscribe: 'not-func' }, rootElement), TypeError);
    });

    it('throws TypeError if rootElement is missing or invalid', () => {
      const { topology } = loadDeckFromDOM(createStandardMockDeckDOM());
      const dispatcher = createCommandDispatcher(topology);
      assert.throws(() => attachViewportRenderer(dispatcher, 123), TypeError);
    });
  });
});
