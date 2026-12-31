/**
 * @file hud.test.js
 * @description Unit tests for HUD & Radar Indicator Outbound Adapter (src/adapters/render/hud.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  attachHudRenderer,
  injectHudStyles,
  HUD_BASE_STYLES
} from '../../src/adapters/render/hud.js';

import { loadDeckFromDOM } from '../../src/adapters/parsers/dom-loader.js';
import { createCommandDispatcher, COMMAND_TOGGLE_MENU } from '../../src/ports/input.js';
import {
  createMockElement,
  createStandardMockDeckDOM
} from '../fixtures/mock-dom.js';

describe('HUD & Radar Indicator Adapter (src/adapters/render/hud.js)', () => {
  describe('Initial State Hydration & Accessibility', () => {
    it('initializes scoped accessibility attributes and renders initial coordinates in MAIN mode', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      const hudContainer = createMockElement('aside', { id: 'hud' });
      const renderer = attachHudRenderer(dispatcher, hudContainer);

      // Container landmark (aria-live belongs strictly on .hud-coordinates, not whole #hud)
      assert.strictEqual(hudContainer.getAttribute('role'), 'region');
      assert.strictEqual(hudContainer.getAttribute('aria-live'), null);
      assert.strictEqual(hudContainer.getAttribute('data-paraslides-ui'), 'true');
      assert.ok(hudContainer.classList.contains('paraslides-hud'));

      // Root dataset attributes
      assert.strictEqual(hudContainer.getAttribute('data-mode'), 'MAIN');
      assert.strictEqual(hudContainer.getAttribute('data-active-y'), '0');
      assert.strictEqual(hudContainer.getAttribute('data-active-x'), '0');
      assert.strictEqual(hudContainer.getAttribute('data-active-z'), '0');

      // Coordinate readout at (0, 0, 0) carries aria-live="polite"
      const coordEl = hudContainer.querySelector('.hud-coordinates');
      assert.ok(coordEl);
      assert.strictEqual(coordEl.getAttribute('aria-live'), 'polite');
      assert.strictEqual(coordEl.getAttribute('role'), 'status');
      assert.strictEqual(coordEl.textContent, 'Col 1/2 · Row 1/3');

      // Detour cue displays dimmed i with tabindex="-1" at (0, 0, 0) since it has 0 detours
      const cueEl = hudContainer.querySelector('.hud-detour-cue');
      assert.ok(cueEl);
      assert.strictEqual(cueEl.textContent, 'i');
      assert.strictEqual(cueEl.getAttribute('data-visible'), 'true');
      assert.ok(cueEl.classList.contains('is-disabled'));
      assert.strictEqual(cueEl.getAttribute('aria-disabled'), 'true');
      assert.strictEqual(cueEl.getAttribute('tabindex'), '-1');

      // Radar container & hints are interactive navigation buttons
      const radarEl = hudContainer.querySelector('.hud-radar');
      assert.ok(radarEl);
      assert.strictEqual(radarEl.getAttribute('role'), 'group');
      assert.strictEqual(radarEl.getAttribute('aria-label'), 'Slide navigation');
      assert.strictEqual(radarEl.getAttribute('aria-hidden'), null);

      const hintUp = hudContainer.querySelector('.hud-hint-up');
      const hintDown = hudContainer.querySelector('.hud-hint-down');
      const hintLeft = hudContainer.querySelector('.hud-hint-left');
      const hintRight = hudContainer.querySelector('.hud-hint-right');

      assert.strictEqual(hintUp.tagName, 'BUTTON');
      assert.ok(hintUp.classList.contains('is-disabled'));
      assert.strictEqual(hintUp.getAttribute('data-enabled'), 'false');
      assert.strictEqual(hintUp.getAttribute('aria-disabled'), 'true');
      assert.strictEqual(hintUp.getAttribute('tabindex'), '-1');

      assert.ok(hintLeft.classList.contains('is-disabled'));
      assert.strictEqual(hintLeft.getAttribute('aria-disabled'), 'true');

      assert.ok(hintDown.classList.contains('is-active'));
      assert.strictEqual(hintDown.getAttribute('data-enabled'), 'true');
      assert.strictEqual(hintDown.getAttribute('aria-disabled'), 'false');
      assert.strictEqual(hintDown.getAttribute('tabindex'), '0');

      assert.ok(hintRight.classList.contains('is-active'));
      assert.strictEqual(hintRight.getAttribute('data-enabled'), 'true');
      assert.strictEqual(hintRight.getAttribute('aria-disabled'), 'false');
      assert.strictEqual(hintRight.getAttribute('tabindex'), '0');

      // Clicking/tapping enabled directional radar buttons navigates the deck
      hintRight.click();
      assert.strictEqual(dispatcher.getState().x, 1);
      hintDown.click();
      assert.strictEqual(dispatcher.getState().y, 1);
      hintLeft.click();
      assert.strictEqual(dispatcher.getState().x, 0);
      hintUp.click();
      assert.strictEqual(dispatcher.getState().y, 0);
      // Clicking disabled up button is a no-op
      hintUp.click();
      assert.strictEqual(dispatcher.getState().y, 0);

      renderer.destroy();
    });

    it('renders optional Menu button dispatching COMMAND_TOGGLE_MENU', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      let menuToggled = 0;
      dispatcher.subscribe((ev) => {
        if (ev.feedback?.toggleMenu) menuToggled++;
      });

      const hudContainer = createMockElement('aside', { id: 'hud' });
      const renderer = attachHudRenderer(dispatcher, hudContainer);

      const menuBtn = hudContainer.querySelector('.hud-menu-btn');
      assert.ok(menuBtn);
      assert.strictEqual(menuBtn.textContent, 'M');
      menuBtn.click();
      assert.strictEqual(menuToggled, 1);

      renderer.destroy();

      // Can be disabled via showMenuButton: false
      const hudNoMenu = createMockElement('aside', { id: 'hud-no-menu' });
      const r2 = attachHudRenderer(dispatcher, hudNoMenu, { showMenuButton: false });
      assert.strictEqual(hudNoMenu.querySelector('.hud-menu-btn'), null);
      r2.destroy();
    });

    it('reuses existing child elements if already present in container', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      const hudContainer = createMockElement('aside', { id: 'hud' });
      const customCoords = createMockElement('div', { className: 'hud-coordinates' });
      hudContainer.appendChild(customCoords);

      const renderer = attachHudRenderer(dispatcher, hudContainer);

      assert.strictEqual(hudContainer.querySelector('.hud-coordinates'), customCoords);
      assert.strictEqual(customCoords.textContent, 'Col 1/2 · Row 1/3');

      renderer.destroy();
    });
  });

  describe('Detour Availability Cue and Radar Wrapping in MAIN Mode', () => {
    it('displays morphing i button slot and section wrapping cues', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      const hudContainer = createMockElement('aside', { id: 'hud' });
      const renderer = attachHudRenderer(dispatcher, hudContainer);

      const cueEl = hudContainer.querySelector('.hud-detour-cue');
      const hintRight = hudContainer.querySelector('.hud-hint-right');
      const hintLeft = hudContainer.querySelector('.hud-hint-left');

      dispatcher.dispatch('MOVE_DOWN');
      assert.strictEqual(cueEl.textContent, 'i');
      assert.strictEqual(cueEl.getAttribute('data-visible'), 'true');
      assert.ok(cueEl.classList.contains('is-disabled'));
      assert.strictEqual(cueEl.getAttribute('aria-disabled'), 'true');
      assert.strictEqual(cueEl.getAttribute('tabindex'), '-1');

      assert.strictEqual(hintLeft.textContent, '↰');
      assert.ok(hintLeft.classList.contains('is-active'));
      assert.ok(hintLeft.classList.contains('is-wrap-hint'));

      assert.strictEqual(hintRight.classList.contains('has-detour-lookahead'), false);
      assert.strictEqual(hintLeft.classList.contains('has-detour-lookahead'), false);

      // Navigate to Page 1 (1, 1, 0) - 2 detours
      dispatcher.dispatch('MOVE_RIGHT');
      assert.strictEqual(cueEl.getAttribute('data-visible'), 'true');
      assert.ok(cueEl.classList.contains('is-active'));
      assert.strictEqual(cueEl.classList.contains('is-disabled'), false);
      assert.strictEqual(cueEl.textContent, 'i');
      assert.strictEqual(cueEl.getAttribute('aria-disabled'), 'false');
      assert.strictEqual(cueEl.getAttribute('tabindex'), '0');

      // Navigate to Page 2 (1, 2, 0) - 0 detours
      dispatcher.dispatch('MOVE_RIGHT');
      assert.strictEqual(cueEl.textContent, 'i');
      assert.ok(cueEl.classList.contains('is-disabled'));
      assert.strictEqual(cueEl.getAttribute('aria-disabled'), 'true');
      assert.strictEqual(cueEl.getAttribute('tabindex'), '-1');

      assert.strictEqual(hintRight.textContent, '↳');
      assert.ok(hintRight.classList.contains('is-active'));
      assert.ok(hintRight.classList.contains('is-wrap-hint'));

      renderer.destroy();
    });
  });

  describe('DETOUR Mode Transitions & Radar State', () => {
    it('updates coordinate readout, cues, and radar locks upon entering detour mode', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      const hudContainer = createMockElement('aside', { id: 'hud' });
      const renderer = attachHudRenderer(dispatcher, hudContainer);

      const coordEl = hudContainer.querySelector('.hud-coordinates');
      const cueEl = hudContainer.querySelector('.hud-detour-cue');
      const hintUp = hudContainer.querySelector('.hud-hint-up');
      const hintDown = hudContainer.querySelector('.hud-hint-down');
      const hintLeft = hudContainer.querySelector('.hud-hint-left');
      const hintRight = hudContainer.querySelector('.hud-hint-right');

      dispatcher.dispatch('MOVE_DOWN');
      dispatcher.dispatch('MOVE_RIGHT');

      assert.strictEqual(coordEl.textContent, 'Col 2/3 · Row 2/3');
      assert.strictEqual(cueEl.textContent, 'i');
      assert.ok(cueEl.classList.contains('is-active'));

      dispatcher.dispatch('ENTER_DETOUR');

      assert.strictEqual(hudContainer.getAttribute('data-mode'), 'DETOUR');
      assert.strictEqual(hudContainer.getAttribute('data-active-z'), '1');
      assert.strictEqual(coordEl.textContent, 'Col 2/3 · Dep 1/2');
      assert.strictEqual(cueEl.textContent, 'o');
      assert.ok(cueEl.classList.contains('is-active'));
      assert.strictEqual(cueEl.getAttribute('aria-disabled'), 'false');
      assert.strictEqual(cueEl.getAttribute('tabindex'), '0');

      assert.ok(hintUp.classList.contains('is-disabled'));
      assert.ok(hintDown.classList.contains('is-disabled'));
      assert.ok(hintLeft.classList.contains('is-disabled'));
      assert.ok(hintRight.classList.contains('is-active'));

      dispatcher.dispatch('MOVE_RIGHT');

      assert.strictEqual(coordEl.textContent, 'Col 2/3 · Dep 2/2');
      assert.strictEqual(hudContainer.getAttribute('data-active-z'), '2');
      assert.ok(hintLeft.classList.contains('is-active'));
      assert.ok(hintRight.classList.contains('is-disabled'));

      dispatcher.dispatch('EXIT_DETOUR');

      assert.strictEqual(hudContainer.getAttribute('data-mode'), 'MAIN');
      assert.strictEqual(hudContainer.getAttribute('data-active-z'), '0');
      assert.strictEqual(coordEl.textContent, 'Col 2/3 · Row 2/3');
      assert.strictEqual(cueEl.textContent, 'i');
      assert.ok(cueEl.classList.contains('is-active'));

      renderer.destroy();
    });

    it('formats coordinates with compactDetour option when enabled', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      const hudContainer = createMockElement('aside', { id: 'hud' });
      const renderer = attachHudRenderer(dispatcher, hudContainer, { compactDetour: true });

      dispatcher.dispatch('MOVE_DOWN');
      dispatcher.dispatch('MOVE_RIGHT');
      dispatcher.dispatch('ENTER_DETOUR');

      const coordEl = hudContainer.querySelector('.hud-coordinates');
      assert.strictEqual(coordEl.textContent, 'Dep 1/2');

      renderer.destroy();
    });

    it('allows entering and exiting detour via clicking or pressing Enter/Space on detour cue button', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      const hudContainer = createMockElement('aside', { id: 'hud' });
      const renderer = attachHudRenderer(dispatcher, hudContainer);

      const cueEl = hudContainer.querySelector('.hud-detour-cue');

      cueEl.dispatchEvent({ type: 'click' });
      assert.strictEqual(hudContainer.getAttribute('data-mode'), 'MAIN');

      dispatcher.dispatch('MOVE_DOWN');
      dispatcher.dispatch('MOVE_RIGHT');

      // Keyboard Enter enters detour and stops propagation
      let prevented = false;
      let stopped = false;
      cueEl.dispatchEvent({
        type: 'keydown',
        key: 'Enter',
        preventDefault: () => { prevented = true; },
        stopPropagation: () => { stopped = true; }
      });
      assert.strictEqual(prevented, true);
      assert.strictEqual(stopped, true);
      assert.strictEqual(hudContainer.getAttribute('data-mode'), 'DETOUR');
      assert.strictEqual(cueEl.textContent, 'o');

      // Keyboard Space exits detour
      cueEl.dispatchEvent({
        type: 'keydown',
        key: ' ',
        preventDefault: () => {},
        stopPropagation: () => {}
      });
      assert.strictEqual(hudContainer.getAttribute('data-mode'), 'MAIN');
      assert.strictEqual(cueEl.textContent, 'i');

      // Click still works
      cueEl.dispatchEvent({ type: 'click' });
      assert.strictEqual(hudContainer.getAttribute('data-mode'), 'DETOUR');
      cueEl.dispatchEvent({ type: 'click' });
      assert.strictEqual(hudContainer.getAttribute('data-mode'), 'MAIN');

      renderer.destroy();
    });
  });

  describe('Locked-Axis Quiet No-Op in DETOUR Mode', () => {
    it('keeps vertical navigation a quiet no-op without disruptive shake/pulse classes during DETOUR mode', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      const hudContainer = createMockElement('aside', { id: 'hud' });
      const renderer = attachHudRenderer(dispatcher, hudContainer);

      dispatcher.dispatch('MOVE_DOWN');
      dispatcher.dispatch('MOVE_RIGHT');
      dispatcher.dispatch('ENTER_DETOUR');

      const hintUp = hudContainer.querySelector('.hud-hint-up');
      const hintDown = hudContainer.querySelector('.hud-hint-down');
      assert.strictEqual(hintUp.classList.contains('is-disabled'), true);
      assert.strictEqual(hintDown.classList.contains('is-disabled'), true);

      dispatcher.dispatch('MOVE_DOWN');
      assert.strictEqual(hudContainer.classList.contains('is-locked-pulse'), false);
      assert.strictEqual(hudContainer.getAttribute('data-locked-attempt'), null);
      assert.strictEqual(hudContainer.getAttribute('data-active-y'), '1');
      assert.strictEqual(hudContainer.getAttribute('data-active-z'), '1');

      dispatcher.dispatch('MOVE_UP');
      assert.strictEqual(hudContainer.classList.contains('is-locked-pulse'), false);
      assert.strictEqual(hudContainer.getAttribute('data-active-y'), '1');

      renderer.destroy();
    });
  });

  describe('Cleanup & Destruction', () => {
    it('stops receiving updates after calling destroy()', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      const hudContainer = createMockElement('aside', { id: 'hud' });
      const renderer = attachHudRenderer(dispatcher, hudContainer);

      const coordEl = hudContainer.querySelector('.hud-coordinates');
      assert.strictEqual(coordEl.textContent, 'Col 1/2 · Row 1/3');

      renderer.destroy();

      dispatcher.dispatch('MOVE_RIGHT');
      assert.strictEqual(coordEl.textContent, 'Col 1/2 · Row 1/3');

      assert.doesNotThrow(() => renderer.destroy());
      assert.doesNotThrow(() => renderer());
    });

    it('can be invoked as a direct function: destroy()', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      const hudContainer = createMockElement('aside', { id: 'hud' });
      const destroy = attachHudRenderer(dispatcher, hudContainer);

      assert.strictEqual(typeof destroy, 'function');
      assert.strictEqual(typeof destroy.destroy, 'function');

      destroy();

      const coordEl = hudContainer.querySelector('.hud-coordinates');
      dispatcher.dispatch('MOVE_RIGHT');
      assert.strictEqual(coordEl.textContent, 'Col 1/2 · Row 1/3');
    });
  });

  describe('CSS Styles & Helpers', () => {
    it('exports layered HUD_BASE_STYLES using semantic tokens, dock rules, and reduced motion', () => {
      assert.ok(HUD_BASE_STYLES);
      assert.ok(HUD_BASE_STYLES.includes('@layer paraslides-base'));
      assert.ok(!HUD_BASE_STYLES.includes(':root'));
      assert.ok(HUD_BASE_STYLES.includes('.paraslides-dock'));
      assert.ok(HUD_BASE_STYLES.includes('.paraslides-hud'));
      assert.ok(HUD_BASE_STYLES.includes('.hud-coordinates'));
      assert.ok(HUD_BASE_STYLES.includes('.hud-detour-cue'));
      assert.ok(HUD_BASE_STYLES.includes('.hud-radar'));
      assert.strictEqual(HUD_BASE_STYLES.includes('.is-locked-pulse'), false);
      assert.strictEqual(HUD_BASE_STYLES.includes('hud-locked-shake'), false);
      assert.ok(HUD_BASE_STYLES.includes('--hud-accent'));
      assert.ok(HUD_BASE_STYLES.includes('--hud-accent-detour'));
      assert.ok(HUD_BASE_STYLES.includes('color-mix('));
      assert.ok(HUD_BASE_STYLES.includes('var(--z-dock, 1800)'));
      assert.ok(HUD_BASE_STYLES.includes('prefers-reduced-motion: reduce'));
    });

    it('injectHudStyles appends style element to document head', () => {
      const appended = [];
      const mockHead = {
        appendChild(child) {
          appended.push(child);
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

      const styleEl = injectHudStyles(mockDoc);
      assert.ok(styleEl);
      assert.strictEqual(styleEl.id, 'paraslides-hud-styles');
      assert.strictEqual(appended.length, 1);
      assert.strictEqual(appended[0], styleEl);

      mockDoc.getElementById = (id) => (id === 'paraslides-hud-styles' ? styleEl : null);
      const secondCall = injectHudStyles(mockDoc);
      assert.strictEqual(secondCall, styleEl);
      assert.strictEqual(appended.length, 1);
    });

    it('injectHudStyles returns null for invalid document target', () => {
      assert.strictEqual(injectHudStyles(null), null);
      assert.strictEqual(injectHudStyles({}), null);
    });
  });

  describe('HUD Visibility Toggle (b / COMMAND_TOGGLE_HUD)', () => {
    it('toggles .is-hidden and data-hidden on COMMAND_TOGGLE_HUD', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      const hudContainer = createMockElement('aside', { id: 'hud' });
      let visibleEvent = null;
      const renderer = attachHudRenderer(dispatcher, hudContainer, {
        onVisibilityChange: (v) => {
          visibleEvent = v;
        }
      });

      assert.strictEqual(renderer.isVisible(), true);
      assert.strictEqual(hudContainer.classList.contains('is-hidden'), false);

      dispatcher.dispatch('TOGGLE_HUD');

      assert.strictEqual(renderer.isVisible(), false);
      assert.strictEqual(hudContainer.classList.contains('is-hidden'), true);
      assert.strictEqual(hudContainer.getAttribute('data-hidden'), 'true');
      assert.strictEqual(visibleEvent, false);

      dispatcher.dispatch('TOGGLE_HUD');

      assert.strictEqual(renderer.isVisible(), true);
      assert.strictEqual(hudContainer.classList.contains('is-hidden'), false);
      assert.strictEqual(hudContainer.getAttribute('data-hidden'), null);
      assert.strictEqual(visibleEvent, true);

      renderer.hide();
      assert.strictEqual(renderer.isVisible(), false);
      renderer.show();
      assert.strictEqual(renderer.isVisible(), true);

      renderer.destroy();
    });
  });

  describe('Validation & Error Handling', () => {
    it('throws TypeError if dispatcher is invalid or missing subscribe', () => {
      const hudContainer = createMockElement('aside', { id: 'hud' });
      assert.throws(() => attachHudRenderer(null, hudContainer), TypeError);
      assert.throws(() => attachHudRenderer({}, hudContainer), TypeError);
      assert.throws(() => attachHudRenderer({ subscribe: 123 }, hudContainer), TypeError);
    });

    it('throws TypeError if hudElement is missing or invalid in headless environment', () => {
      const deckElement = createStandardMockDeckDOM();
      const { topology } = loadDeckFromDOM(deckElement);
      const dispatcher = createCommandDispatcher(topology);

      assert.throws(() => attachHudRenderer(dispatcher, 456), TypeError);
      assert.throws(() => attachHudRenderer(dispatcher, null), TypeError);
    });
  });
});
