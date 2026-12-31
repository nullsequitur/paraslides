/**
 * @file presenter-orb.test.js
 * @description Unit tests for Outbound Presenter Status Orb Adapter.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  attachPresenterOrb,
  injectPresenterOrbStyles,
  ORB_BASE_STYLES
} from '../../src/adapters/render/presenter-orb.js';
import { loadDeckFromDOM } from '../../src/adapters/parsers/dom-loader.js';
import { createCommandDispatcher } from '../../src/ports/input.js';
import {
  createMockElement,
  createStandardMockDeckDOM
} from '../fixtures/mock-dom.js';

describe('Presenter Status Orb Adapter (src/adapters/render/presenter-orb.js)', () => {
  it('initializes in normal status at origin with button accessibility attributes', () => {
    const deck = createStandardMockDeckDOM();
    const { topology } = loadDeckFromDOM(deck);
    const dispatcher = createCommandDispatcher(topology);

    const bodyEl = createMockElement('body');
    const mockDoc = {
      body: bodyEl,
      getElementById: () => null,
      createElement: (tag) => createMockElement(tag),
      querySelector: () => null
    };

    const orb = attachPresenterOrb(dispatcher, bodyEl, { document: mockDoc });

    const orbEl = bodyEl.querySelector('#presenter-orb');
    assert.ok(orbEl);
    assert.strictEqual(orb.getStatus(), 'normal');
    assert.strictEqual(orbEl.getAttribute('data-status'), 'normal');
    assert.strictEqual(orbEl.getAttribute('role'), 'button');
    assert.strictEqual(orbEl.getAttribute('tabindex'), '-1');
    assert.strictEqual(orbEl.getAttribute('aria-disabled'), 'true');
    assert.strictEqual(orbEl.getAttribute('data-paraslides-ui'), 'true');

    orb.destroy();
  });

  it('changes status to detour-available when navigating to a slide with detours', () => {
    const deck = createStandardMockDeckDOM();
    const { topology } = loadDeckFromDOM(deck);
    const dispatcher = createCommandDispatcher(topology);

    const bodyEl = createMockElement('body');
    const mockDoc = {
      body: bodyEl,
      getElementById: () => null,
      createElement: (tag) => createMockElement(tag),
      querySelector: () => null
    };

    const orb = attachPresenterOrb(dispatcher, bodyEl, { document: mockDoc });

    dispatcher.dispatch('MOVE_DOWN');
    dispatcher.dispatch('MOVE_RIGHT');

    assert.strictEqual(orb.getStatus(), 'detour-available');
    const orbEl = bodyEl.querySelector('#presenter-orb');
    assert.strictEqual(orbEl.getAttribute('data-status'), 'detour-available');

    dispatcher.dispatch('ENTER_DETOUR');
    assert.strictEqual(orb.getStatus(), 'in-detour');
    assert.strictEqual(orbEl.getAttribute('data-status'), 'in-detour');

    dispatcher.dispatch('EXIT_DETOUR');
    assert.strictEqual(orb.getStatus(), 'detour-available');

    orb.destroy();
  });

  it('changes status to section-end at the final slide of a section', () => {
    const deck = createStandardMockDeckDOM();
    const { topology } = loadDeckFromDOM(deck);
    const dispatcher = createCommandDispatcher(topology);

    const bodyEl = createMockElement('body');
    const mockDoc = {
      body: bodyEl,
      getElementById: () => null,
      createElement: (tag) => createMockElement(tag),
      querySelector: () => null
    };

    const orb = attachPresenterOrb(dispatcher, bodyEl, { document: mockDoc });

    dispatcher.dispatch('MOVE_RIGHT');

    assert.strictEqual(orb.getStatus(), 'section-end');
    const orbEl = bodyEl.querySelector('#presenter-orb');
    assert.strictEqual(orbEl.getAttribute('data-status'), 'section-end');

    orb.destroy();
  });

  it('toggles visibility on COMMAND_TOGGLE_ORB (B key)', () => {
    const deck = createStandardMockDeckDOM();
    const { topology } = loadDeckFromDOM(deck);
    const dispatcher = createCommandDispatcher(topology);

    const bodyEl = createMockElement('body');
    const mockDoc = {
      body: bodyEl,
      getElementById: () => null,
      createElement: (tag) => createMockElement(tag),
      querySelector: () => null
    };

    const orb = attachPresenterOrb(dispatcher, bodyEl, { document: mockDoc });
    const orbEl = bodyEl.querySelector('#presenter-orb');

    assert.strictEqual(orb.isVisible(), true);
    assert.strictEqual(orbEl.classList.contains('is-hidden'), false);

    dispatcher.dispatch('TOGGLE_ORB');
    assert.strictEqual(orb.isVisible(), false);
    assert.strictEqual(orbEl.classList.contains('is-hidden'), true);
    assert.strictEqual(orbEl.getAttribute('data-hidden'), 'true');
    assert.strictEqual(orbEl.getAttribute('tabindex'), '-1');

    dispatcher.dispatch('TOGGLE_ORB');
    assert.strictEqual(orb.isVisible(), true);
    assert.strictEqual(orbEl.classList.contains('is-hidden'), false);
    assert.strictEqual(orbEl.getAttribute('tabindex'), '-1');

    // Becomes keyboard-focusable on detour slides
    dispatcher.dispatch('MOVE_DOWN');
    dispatcher.dispatch('MOVE_RIGHT');
    assert.strictEqual(orbEl.getAttribute('tabindex'), '0');
    assert.strictEqual(orbEl.getAttribute('aria-disabled'), 'false');

    orb.destroy();
  });

  it('supports click and Enter/Space keyboard activation for detour-and-section-end', () => {
    const deck = createStandardMockDeckDOM([
      {
        title: 'Section 0',
        pages: [
          {
            title: 'Final Slide With Detours',
            detours: [{ title: 'Deep Dive Detour' }]
          }
        ]
      },
      {
        title: 'Section 1',
        pages: [{ title: 'Next Section', detours: [] }]
      }
    ]);
    const { topology } = loadDeckFromDOM(deck);
    const dispatcher = createCommandDispatcher(topology);

    const bodyEl = createMockElement('body');
    const mockDoc = {
      body: bodyEl,
      getElementById: () => null,
      createElement: (tag) => createMockElement(tag),
      querySelector: () => null
    };

    const orb = attachPresenterOrb(dispatcher, bodyEl, { document: mockDoc });
    const orbEl = bodyEl.querySelector('#presenter-orb');

    assert.strictEqual(orb.getStatus(), 'detour-and-section-end');
    assert.strictEqual(orbEl.getAttribute('data-status'), 'detour-and-section-end');
    assert.ok(orbEl.getAttribute('title').includes('Detour available'));

    // Click enters detour
    orbEl.click();
    assert.strictEqual(orb.getStatus(), 'in-detour');

    // Space exits detour
    let prevented = false;
    let stopped = false;
    orbEl.dispatchEvent({
      type: 'keydown',
      key: ' ',
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped = true; }
    });
    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, true);
    assert.strictEqual(orb.getStatus(), 'detour-and-section-end');

    // Enter re-enters detour
    orbEl.dispatchEvent({
      type: 'keydown',
      key: 'Enter',
      preventDefault: () => {},
      stopPropagation: () => {}
    });
    assert.strictEqual(orb.getStatus(), 'in-detour');

    orb.destroy();
  });

  it('adjusts standalone HUD with has-orb-adjacent, but skips HUD DOM hacks inside shared .paraslides-dock', () => {
    const deck = createStandardMockDeckDOM();
    const { topology } = loadDeckFromDOM(deck);
    const dispatcher = createCommandDispatcher(topology);

    // 1. Standalone on body: backward-compatible has-orb-adjacent
    const bodyEl = createMockElement('body');
    const hudEl = createMockElement('aside', { id: 'hud' });
    bodyEl.appendChild(hudEl);

    const mockDoc = {
      body: bodyEl,
      getElementById: (id) => (id === 'hud' ? hudEl : null),
      createElement: (tag) => createMockElement(tag),
      querySelector: (sel) => (sel === '#hud' || sel === '.paraslides-hud' ? hudEl : null)
    };

    const orb = attachPresenterOrb(dispatcher, bodyEl, { document: mockDoc });
    assert.strictEqual(hudEl.classList.contains('has-orb-adjacent'), true);

    dispatcher.dispatch('TOGGLE_ORB');
    assert.strictEqual(hudEl.classList.contains('has-orb-adjacent'), false);

    dispatcher.dispatch('TOGGLE_ORB');
    assert.strictEqual(hudEl.classList.contains('has-orb-adjacent'), true);

    orb.destroy();
    assert.strictEqual(hudEl.classList.contains('has-orb-adjacent'), false);

    // 2. Shared .paraslides-dock: no DOM class hack on #hud
    const dockEl = createMockElement('div', { className: 'paraslides-dock' });
    const dockedHud = createMockElement('aside', { id: 'hud' });
    dockEl.appendChild(dockedHud);
    const dockDoc = {
      body: dockEl,
      getElementById: (id) => (id === 'hud' ? dockedHud : null),
      createElement: (tag) => createMockElement(tag),
      querySelector: (sel) => (sel === '#hud' ? dockedHud : null)
    };
    const dockedOrb = attachPresenterOrb(dispatcher, dockEl, { document: dockDoc });
    assert.strictEqual(dockedHud.classList.contains('has-orb-adjacent'), false);
    dockedOrb.destroy();
  });

  it('exports layered CSS styles preserving dual-ring box-shadow during breathing animation', () => {
    assert.ok(ORB_BASE_STYLES);
    assert.ok(ORB_BASE_STYLES.includes('@layer paraslides-base'));
    assert.ok(!ORB_BASE_STYLES.includes(':root'));
    assert.ok(!ORB_BASE_STYLES.includes(':fullscreen'));
    assert.ok(ORB_BASE_STYLES.includes('var(--z-dock, 1800)'));
    assert.ok(ORB_BASE_STYLES.includes('.paraslides-dock #presenter-orb'));
    assert.ok(ORB_BASE_STYLES.includes('.paraslides-presenter-orb'));
    assert.ok(ORB_BASE_STYLES.includes('--orb-size'));
    assert.ok(ORB_BASE_STYLES.includes('--orb-color-normal'));
    assert.ok(ORB_BASE_STYLES.includes('--orb-color-detour'));
    assert.ok(ORB_BASE_STYLES.includes('--orb-color-section-end'));
    assert.ok(ORB_BASE_STYLES.includes('prefers-reduced-motion: reduce'));

    // Extract @keyframes paraslides-orb-breathe block and confirm it does NOT animate box-shadow
    const kfMatch = ORB_BASE_STYLES.match(/@keyframes\s+paraslides-orb-breathe\s*\{[\s\S]*?\n\s*\}/);
    assert.ok(kfMatch, 'Should contain paraslides-orb-breathe keyframes');
    assert.strictEqual(kfMatch[0].includes('box-shadow'), false,
      'paraslides-orb-breathe must NOT override box-shadow (preserves dual-ring glow)');
  });
});
