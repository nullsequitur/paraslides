import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { attachMapMode, injectMapStyles, MAP_BASE_STYLES } from '../../src/adapters/render/map-mode.js';
import { createDeckTopology } from '../../src/core/model.js';
import { createCommandDispatcher, COMMAND_TOGGLE_MAP } from '../../src/ports/input.js';
import { createUICoordinator } from '../../src/ports/ui.js';
import { createMockDeck } from '../fixtures/deck-fixture.js';
import { createMockElement } from '../fixtures/mock-dom.js';

describe('Overview / Map Mode Adapter (src/adapters/render/map-mode.js)', () => {
  const topology = createDeckTopology(createMockDeck());

  describe('Initialization & Overlay Structure', () => {
    it('creates #paraslides-map container with accessibility and data-paraslides-ui attributes', () => {
      const root = createMockElement('div', { id: 'deck' });
      const dispatcher = createCommandDispatcher(topology);
      const mapMode = attachMapMode(dispatcher, root);

      assert.equal(mapMode.isOpen(), false);
      const overlay = root.querySelector('#paraslides-map');
      assert.ok(overlay);
      assert.equal(overlay.getAttribute('role'), 'dialog');
      assert.equal(overlay.getAttribute('aria-modal'), 'true');
      assert.equal(overlay.getAttribute('aria-hidden'), 'true');
      assert.equal(overlay.getAttribute('data-paraslides-ui'), 'true');

      mapMode.destroy();
    });

    it('preserves pre-existing #paraslides-map element on destroy when not created by adapter', () => {
      const root = createMockElement('div', { id: 'deck' });
      const preExisting = createMockElement('div', { id: 'paraslides-map' });
      root.appendChild(preExisting);
      const dispatcher = createCommandDispatcher(topology);

      const mapMode = attachMapMode(dispatcher, root);
      mapMode.destroy();

      assert.strictEqual(root.querySelector('#paraslides-map'), preExisting);
    });

    it('injectMapStyles appends layered semantic stylesheet with zero hardcoded hex colors', () => {
      const appended = [];
      const mockDoc = {
        createElement: (tag) => ({ tagName: tag, id: '', textContent: '' }),
        head: { appendChild: (el) => appended.push(el) }
      };
      const styleEl = injectMapStyles(mockDoc);
      assert.ok(styleEl);
      assert.equal(appended.length, 1);
      assert.ok(MAP_BASE_STYLES.includes('@layer paraslides-base'));
      assert.ok(MAP_BASE_STYLES.includes('#paraslides-map'));
      assert.ok(MAP_BASE_STYLES.includes('var(--z-map, 2000)'));
      assert.ok(MAP_BASE_STYLES.includes('var(--surface-panel'));
      assert.ok(MAP_BASE_STYLES.includes('var(--surface-card)'));
      assert.ok(MAP_BASE_STYLES.includes('var(--accent-detour)'));
      assert.ok(MAP_BASE_STYLES.includes('prefers-reduced-motion: reduce'));
      assert.strictEqual(/#[0-9a-f]{3,8}\b/i.test(MAP_BASE_STYLES), false, 'MAP_BASE_STYLES must contain zero hardcoded hex colors');
      assert.strictEqual(/rgba?\(/i.test(MAP_BASE_STYLES), false, 'MAP_BASE_STYLES must contain zero hardcoded rgba() colors');
    });
  });

  describe('Open, Close, Focus Management, and Coordinator Integration', () => {
    it('toggles aria-hidden, restores previous focus, and invokes onToggle', () => {
      const root = createMockElement('div', { id: 'deck' });
      let restoredFocus = false;
      const priorEl = { focus: () => { restoredFocus = true; } };
      const mockDoc = {
        activeElement: priorEl,
        head: createMockElement('head')
      };

      const dispatcher = createCommandDispatcher(topology);
      let toggledState = null;
      const mapMode = attachMapMode(dispatcher, root, {
        document: mockDoc,
        onToggle: (open) => {
          toggledState = open;
        }
      });

      const overlay = root.querySelector('#paraslides-map');

      assert.equal(mapMode.isOpen(), false);
      assert.equal(overlay.getAttribute('aria-hidden'), 'true');

      mapMode.open();
      assert.equal(mapMode.isOpen(), true);
      assert.equal(overlay.getAttribute('data-open'), 'true');
      assert.equal(overlay.getAttribute('aria-hidden'), 'false');
      assert.ok(overlay.classList.contains('is-open'));
      assert.equal(toggledState, true);

      mapMode.close();
      assert.equal(mapMode.isOpen(), false);
      assert.equal(overlay.getAttribute('data-open'), 'false');
      assert.equal(overlay.getAttribute('aria-hidden'), 'true');
      assert.equal(restoredFocus, true);
      assert.equal(toggledState, false);

      mapMode.toggle();
      assert.equal(mapMode.isOpen(), true);

      mapMode.toggle();
      assert.equal(mapMode.isOpen(), false);

      mapMode.destroy();
    });

    it('integrates with uiCoordinator and auto-closes when another exclusive overlay opens', () => {
      const root = createMockElement('div', { id: 'deck' });
      const dispatcher = createCommandDispatcher(topology);
      const uiCoordinator = createUICoordinator();
      const mapMode = attachMapMode(dispatcher, root, { uiCoordinator });

      mapMode.open();
      assert.equal(mapMode.isOpen(), true);
      assert.equal(uiCoordinator.isOverlayOpen('map'), true);
      assert.equal(uiCoordinator.isInputSuspended(), true);

      // Opening menu overlay automatically closes map
      uiCoordinator.openOverlay('menu');
      assert.equal(mapMode.isOpen(), false);
      assert.equal(uiCoordinator.isOverlayOpen('map'), false);
      assert.equal(uiCoordinator.isOverlayOpen('menu'), true);

      // Opening map again closes menu
      mapMode.open();
      assert.equal(mapMode.isOpen(), true);
      assert.equal(uiCoordinator.isOverlayOpen('map'), true);
      assert.equal(uiCoordinator.isOverlayOpen('menu'), false);

      mapMode.close();
      assert.equal(uiCoordinator.isOverlayOpen('map'), false);

      mapMode.destroy();
    });

    it('toggles overlay upon dispatching COMMAND_TOGGLE_MAP', () => {
      const root = createMockElement('div', { id: 'deck' });
      const dispatcher = createCommandDispatcher(topology);
      const mapMode = attachMapMode(dispatcher, root);

      assert.equal(mapMode.isOpen(), false);

      dispatcher.dispatch(COMMAND_TOGGLE_MAP);
      assert.equal(mapMode.isOpen(), true);

      dispatcher.dispatch(COMMAND_TOGGLE_MAP);
      assert.equal(mapMode.isOpen(), false);

      mapMode.destroy();
    });
  });

  describe('2D Grid Matrix & Delegated Slide Selection', () => {
    it('renders sections, page cards, detour badges, and active state highlights', () => {
      const root = createMockElement('div', { id: 'deck' });
      const dispatcher = createCommandDispatcher(topology);
      const mapMode = attachMapMode(dispatcher, root);

      mapMode.open();

      const overlay = root.querySelector('#paraslides-map');
      assert.ok(overlay);

      const sectionTitles = overlay.querySelectorAll('.paraslides-map-section-title');
      assert.equal(sectionTitles.length, 3);
      assert.equal(sectionTitles[0].textContent, 'Section 0: Introduction');
      assert.equal(sectionTitles[1].textContent, 'Section 1: Architecture Deep Dive');

      const cards = overlay.querySelectorAll('.paraslides-map-card');
      assert.equal(cards.length, 6);

      assert.ok(cards[0].classList.contains('is-active-card'));
      assert.equal(cards[0].getAttribute('data-active'), 'true');

      const detourCard = cards[3];
      assert.equal(detourCard.getAttribute('data-y'), '1');
      assert.equal(detourCard.getAttribute('data-x'), '1');
      assert.ok(detourCard.classList.contains('has-detour-stack'));

      const badge = detourCard.querySelector('.paraslides-map-detour-badge');
      assert.ok(badge);
      assert.equal(badge.textContent, 'Detour (+2)');

      mapMode.destroy();
    });

    it('delegates click on page card (or its inner title) to dispatch NAVIGATE_TO and close map', () => {
      const root = createMockElement('div', { id: 'deck' });
      const dispatcher = createCommandDispatcher(topology);
      const mapMode = attachMapMode(dispatcher, root);

      mapMode.open();

      assert.equal(dispatcher.getState().y, 0);
      assert.equal(dispatcher.getState().x, 0);

      const overlay = root.querySelector('#paraslides-map');
      const cards = overlay.querySelectorAll('.paraslides-map-card');

      const targetCard = cards[4];
      assert.equal(targetCard.getAttribute('data-y'), '1');
      assert.equal(targetCard.getAttribute('data-x'), '2');

      targetCard.click();

      const state = dispatcher.getState();
      assert.equal(state.y, 1);
      assert.equal(state.x, 2);
      assert.equal(state.z, 0);
      assert.equal(mapMode.isOpen(), false);

      // Also verify bubbling from nested title inside card
      mapMode.open();
      const nestedTitle = overlay.querySelectorAll('.paraslides-map-card')[1].querySelector('.paraslides-map-card-title');
      nestedTitle.click();
      assert.equal(dispatcher.getState().y, 0);
      assert.equal(dispatcher.getState().x, 1);
      assert.equal(mapMode.isOpen(), false);

      mapMode.destroy();
    });

    it('clicking close button closes the map', () => {
      const root = createMockElement('div', { id: 'deck' });
      const dispatcher = createCommandDispatcher(topology);
      const mapMode = attachMapMode(dispatcher, root);

      mapMode.open();
      assert.equal(mapMode.isOpen(), true);

      const overlay = root.querySelector('#paraslides-map');
      const closeBtn = overlay.querySelector('.paraslides-map-close-btn');
      assert.ok(closeBtn);

      closeBtn.click();
      assert.equal(mapMode.isOpen(), false);

      mapMode.destroy();
    });
  });

  describe('Strict Vim Keyboard Navigation & Confirmation / Cancellation', () => {
    function createMockEventTarget() {
      const listeners = [];
      return {
        addEventListener(type, handler, capture) {
          listeners.push({ type, handler, capture });
        },
        removeEventListener(type, handler) {
          const idx = listeners.findIndex((l) => l.type === type && l.handler === handler);
          if (idx !== -1) listeners.splice(idx, 1);
        },
        dispatchEvent(event) {
          const copy = [...listeners];
          for (const l of copy) {
            if (l.type === (event.type || 'keydown')) {
              l.handler(event);
            }
          }
        }
      };
    }

    function pressKey(target, key, extra = {}) {
      target.dispatchEvent({
        type: 'keydown',
        key,
        target: extra.target || null,
        ctrlKey: Boolean(extra.ctrlKey),
        metaKey: Boolean(extra.metaKey),
        altKey: Boolean(extra.altKey),
        shiftKey: Boolean(extra.shiftKey),
        preventDefault() {},
        stopImmediatePropagation() {},
        stopPropagation() {}
      });
    }

    it('navigates grid strictly with h/j/k/l without section wrapping', () => {
      const root = createMockElement('div', { id: 'deck' });
      const keyTarget = createMockEventTarget();
      const dispatcher = createCommandDispatcher(topology);
      const mapMode = attachMapMode(dispatcher, root, { keyTarget });

      mapMode.open();
      assert.deepEqual(mapMode.getSelected(), { y: 0, x: 0 });

      pressKey(keyTarget, 'l');
      assert.deepEqual(mapMode.getSelected(), { y: 0, x: 1 });

      pressKey(keyTarget, 'l');
      assert.deepEqual(mapMode.getSelected(), { y: 0, x: 1 });

      pressKey(keyTarget, 'j');
      assert.deepEqual(mapMode.getSelected(), { y: 1, x: 1 });

      pressKey(keyTarget, 'l');
      assert.deepEqual(mapMode.getSelected(), { y: 1, x: 2 });

      pressKey(keyTarget, 'j');
      assert.deepEqual(mapMode.getSelected(), { y: 2, x: 0 });

      pressKey(keyTarget, 'j');
      assert.deepEqual(mapMode.getSelected(), { y: 2, x: 0 });

      pressKey(keyTarget, 'k');
      assert.deepEqual(mapMode.getSelected(), { y: 1, x: 0 });

      pressKey(keyTarget, 'h');
      assert.deepEqual(mapMode.getSelected(), { y: 1, x: 0 });

      mapMode.destroy();
    });

    it('supports 0, $, gg, G and count multipliers', () => {
      const root = createMockElement('div', { id: 'deck' });
      const keyTarget = createMockEventTarget();
      const dispatcher = createCommandDispatcher(topology);
      const mapMode = attachMapMode(dispatcher, root, { keyTarget });

      mapMode.open();

      pressKey(keyTarget, '$');
      assert.deepEqual(mapMode.getSelected(), { y: 0, x: 1 });

      pressKey(keyTarget, '0');
      assert.deepEqual(mapMode.getSelected(), { y: 0, x: 0 });

      pressKey(keyTarget, 'G');
      assert.deepEqual(mapMode.getSelected(), { y: 2, x: 0 });

      pressKey(keyTarget, 'g');
      pressKey(keyTarget, 'g');
      assert.deepEqual(mapMode.getSelected(), { y: 0, x: 0 });

      pressKey(keyTarget, '2');
      pressKey(keyTarget, 'j');
      assert.deepEqual(mapMode.getSelected(), { y: 2, x: 0 });

      mapMode.destroy();
    });

    it('confirms focused or selected card on Enter and Space', () => {
      const root = createMockElement('div', { id: 'deck' });
      const keyTarget = createMockEventTarget();
      const dispatcher = createCommandDispatcher(topology);
      const mapMode = attachMapMode(dispatcher, root, { keyTarget });

      mapMode.open();
      pressKey(keyTarget, 'j');
      pressKey(keyTarget, '2');
      pressKey(keyTarget, 'l');
      assert.deepEqual(mapMode.getSelected(), { y: 1, x: 2 });

      assert.equal(dispatcher.getState().y, 0);

      pressKey(keyTarget, 'Enter');

      assert.equal(dispatcher.getState().y, 1);
      assert.equal(dispatcher.getState().x, 2);
      assert.equal(mapMode.isOpen(), false);

      // Confirm a specifically focused card via event.target on Space
      mapMode.open();
      const overlay = root.querySelector('#paraslides-map');
      const card01 = overlay.querySelectorAll('.paraslides-map-card')[1];
      pressKey(keyTarget, ' ', { target: card01 });

      assert.equal(dispatcher.getState().y, 0);
      assert.equal(dispatcher.getState().x, 1);
      assert.equal(mapMode.isOpen(), false);

      mapMode.destroy();
    });

    it('cancels selection with Escape or m and preserves original position', () => {
      const root = createMockElement('div', { id: 'deck' });
      const keyTarget = createMockEventTarget();
      const dispatcher = createCommandDispatcher(topology);
      const mapMode = attachMapMode(dispatcher, root, { keyTarget });

      mapMode.open();
      pressKey(keyTarget, 'j');
      pressKey(keyTarget, 'l');
      assert.deepEqual(mapMode.getSelected(), { y: 1, x: 1 });

      pressKey(keyTarget, 'Escape');
      assert.equal(mapMode.isOpen(), false);
      assert.equal(dispatcher.getState().y, 0);
      assert.equal(dispatcher.getState().x, 0);

      mapMode.open();
      pressKey(keyTarget, 'j');
      pressKey(keyTarget, 'm');
      assert.equal(mapMode.isOpen(), false);
      assert.equal(dispatcher.getState().y, 0);
      assert.equal(dispatcher.getState().x, 0);

      mapMode.destroy();
    });
  });

  describe('Validation & Error Handling', () => {
    it('throws TypeError if dispatcher is invalid', () => {
      const root = createMockElement('div', { id: 'deck' });
      assert.throws(() => attachMapMode(null, root), TypeError);
    });
  });
});
