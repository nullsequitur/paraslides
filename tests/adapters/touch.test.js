/**
 * @file touch.test.js
 * @description Unit tests for Touch & Swipe Inbound Adapter (src/adapters/input/touch.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { attachTouchAdapter } from '../../src/adapters/input/touch.js';
import { createCommandDispatcher } from '../../src/ports/input.js';
import { createUICoordinator } from '../../src/ports/ui.js';
import { loadDeckFromDOM } from '../../src/adapters/parsers/dom-loader.js';
import { createMockElement, createStandardMockDeckDOM } from '../fixtures/mock-dom.js';

function createTouchTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type, event) {
      const fns = listeners.get(type);
      if (!fns) return;
      for (const fn of [...fns]) fn(event);
    },
    listenerCount(type) {
      return listeners.get(type)?.size || 0;
    }
  };
}

function simulateSwipe(target, {
  startX = 200,
  startY = 300,
  endX = 100,
  endY = 300,
  touchTarget = null,
  multiTouchDuringMove = false,
  startTouches = null
} = {}) {
  const t0 = { identifier: 1, clientX: startX, clientY: startY };
  const tEnd = { identifier: 1, clientX: endX, clientY: endY };

  target.emit('touchstart', {
    target: touchTarget || createMockElement('article'),
    touches: startTouches || [t0],
    changedTouches: [t0]
  });

  if (multiTouchDuringMove) {
    target.emit('touchmove', {
      touches: [t0, { identifier: 2, clientX: startX + 20, clientY: startY + 20 }]
    });
  }

  target.emit('touchend', {
    target: touchTarget || createMockElement('article'),
    touches: [],
    changedTouches: [tEnd]
  });
}

describe('Touch & Swipe Inbound Adapter (src/adapters/input/touch.js)', () => {
  it('dispatches MOVE_RIGHT on swipe left and MOVE_LEFT on swipe right', () => {
    const { topology } = loadDeckFromDOM(createStandardMockDeckDOM());
    const dispatcher = createCommandDispatcher(topology);
    const target = createTouchTarget();

    const detach = attachTouchAdapter(dispatcher, target);

    assert.strictEqual(dispatcher.getState().x, 0);
    assert.strictEqual(dispatcher.getState().y, 0);

    // Swipe left -> MOVE_RIGHT -> (0, 1, 0)
    simulateSwipe(target, { startX: 250, startY: 300, endX: 120, endY: 305 });
    assert.strictEqual(dispatcher.getState().x, 1);
    assert.strictEqual(dispatcher.getState().y, 0);

    // Swipe right -> MOVE_LEFT -> (0, 0, 0)
    simulateSwipe(target, { startX: 120, startY: 300, endX: 250, endY: 295 });
    assert.strictEqual(dispatcher.getState().x, 0);
    assert.strictEqual(dispatcher.getState().y, 0);

    detach();
    assert.strictEqual(target.listenerCount('touchstart'), 0);
    assert.strictEqual(target.listenerCount('touchend'), 0);
  });

  it('dispatches MOVE_DOWN on swipe up and MOVE_UP on swipe down at scroll edges, and locks vertical in DETOUR', () => {
    const { topology } = loadDeckFromDOM(createStandardMockDeckDOM());
    const dispatcher = createCommandDispatcher(topology);
    const target = createTouchTarget();

    const detach = attachTouchAdapter(dispatcher, target);

    // Swipe up -> MOVE_DOWN -> (1, 0, 0)
    simulateSwipe(target, { startX: 200, startY: 400, endX: 205, endY: 250 });
    assert.strictEqual(dispatcher.getState().y, 1);

    // Swipe left -> (1, 1, 0), enter detour -> (1, 1, 1)
    simulateSwipe(target, { startX: 260, startY: 300, endX: 120, endY: 300 });
    dispatcher.dispatch('ENTER_DETOUR');
    assert.strictEqual(dispatcher.getState().z, 1);

    // Swipe left in DETOUR scrubs to z = 2
    simulateSwipe(target, { startX: 260, startY: 300, endX: 120, endY: 300 });
    assert.strictEqual(dispatcher.getState().z, 2);

    // Swipe up/down in DETOUR remains strictly locked on y=1, z=2
    simulateSwipe(target, { startX: 200, startY: 400, endX: 200, endY: 200 });
    assert.strictEqual(dispatcher.getState().y, 1);
    assert.strictEqual(dispatcher.getState().z, 2);

    // Exit detour and swipe down -> MOVE_UP -> y = 0
    dispatcher.dispatch('EXIT_DETOUR');
    simulateSwipe(target, { startX: 200, startY: 200, endX: 200, endY: 380 });
    assert.strictEqual(dispatcher.getState().y, 0);

    detach();
  });

  it('yields to vertical scrolling inside tall slides when not at top/bottom scroll edge', () => {
    const { topology } = loadDeckFromDOM(createStandardMockDeckDOM());
    const dispatcher = createCommandDispatcher(topology);
    const target = createTouchTarget();

    const detach = attachTouchAdapter(dispatcher, target);

    const tallSlide = createMockElement('article');
    tallSlide.scrollHeight = 1200;
    tallSlide.clientHeight = 600;
    tallSlide.scrollTop = 200; // mid-scroll (neither at top nor bottom)
    const childP = createMockElement('p');
    tallSlide.appendChild(childP);

    // Swipe up while mid-scroll should NOT jump sections
    simulateSwipe(target, { startX: 200, startY: 400, endX: 200, endY: 200, touchTarget: childP });
    assert.strictEqual(dispatcher.getState().y, 0);

    // Scroll to bottom edge -> swipe up SHOULD now advance to next section
    tallSlide.scrollTop = 600;
    simulateSwipe(target, { startX: 200, startY: 400, endX: 200, endY: 200, touchTarget: childP });
    assert.strictEqual(dispatcher.getState().y, 1);

    // Scroll mid-way -> swipe down should NOT jump back up
    tallSlide.scrollTop = 100;
    simulateSwipe(target, { startX: 200, startY: 200, endX: 200, endY: 400, touchTarget: childP });
    assert.strictEqual(dispatcher.getState().y, 1);

    // At top edge -> swipe down SHOULD move up
    tallSlide.scrollTop = 0;
    simulateSwipe(target, { startX: 200, startY: 200, endX: 200, endY: 400, touchTarget: childP });
    assert.strictEqual(dispatcher.getState().y, 0);

    detach();
  });

  it('yields to horizontally scrollable code blocks when they can scroll in the swipe direction', () => {
    const { topology } = loadDeckFromDOM(createStandardMockDeckDOM());
    const dispatcher = createCommandDispatcher(topology);
    const target = createTouchTarget();

    const detach = attachTouchAdapter(dispatcher, target);

    const pre = createMockElement('pre');
    pre.scrollWidth = 900;
    pre.clientWidth = 340;
    pre.scrollLeft = 0;
    const code = createMockElement('code');
    pre.appendChild(code);

    // Swipe left while code block can scroll right -> yields to code scroll
    simulateSwipe(target, { startX: 260, startY: 300, endX: 120, endY: 300, touchTarget: code });
    assert.strictEqual(dispatcher.getState().x, 0);

    // At right edge of code block -> swipe left advances slide
    pre.scrollLeft = 560;
    simulateSwipe(target, { startX: 260, startY: 300, endX: 120, endY: 300, touchTarget: code });
    assert.strictEqual(dispatcher.getState().x, 1);

    detach();
  });

  it('does NOT let offscreen sibling slides on .deck-section/.deck-page/.slide block swipe left', () => {
    const { topology } = loadDeckFromDOM(createStandardMockDeckDOM());
    const dispatcher = createCommandDispatcher(topology);
    const target = createTouchTarget();

    const detach = attachTouchAdapter(dispatcher, target);

    // Simulate real browser geometry where sibling pages/detours at translateX(100vw)
    // inflate scrollWidth on .deck-section, .deck-page, and .slide with scrollLeft = 0
    const section = createMockElement('section', { className: 'deck-section' });
    section.scrollWidth = 1560;
    section.clientWidth = 390;
    section.scrollLeft = 0;

    const page = createMockElement('div', { className: 'deck-page' });
    page.scrollWidth = 780;
    page.clientWidth = 390;
    page.scrollLeft = 0;

    const slide = createMockElement('article', { className: 'slide slide-main' });
    slide.scrollWidth = 420;
    slide.clientWidth = 390;
    slide.scrollLeft = 0;

    const heading = createMockElement('h1');
    slide.appendChild(heading);
    page.appendChild(slide);
    section.appendChild(page);

    // Swipe left (dx < 0) MUST advance to (0, 1, 0) instead of yielding to structural scrollWidth
    simulateSwipe(target, { startX: 300, startY: 300, endX: 120, endY: 300, touchTarget: heading });
    assert.strictEqual(dispatcher.getState().x, 1);

    // Swipe right (dx > 0) returns to (0, 0, 0)
    simulateSwipe(target, { startX: 120, startY: 300, endX: 300, endY: 300, touchTarget: heading });
    assert.strictEqual(dispatcher.getState().x, 0);

    detach();
  });

  it('ignores multi-touch pinch-zoom, interactive controls, slow drags, open overlays, and active telestrator', () => {
    const { topology } = loadDeckFromDOM(createStandardMockDeckDOM());
    const dispatcher = createCommandDispatcher(topology);
    const uiCoordinator = createUICoordinator();
    const target = createTouchTarget();

    let now = 1000;
    const detach = attachTouchAdapter(dispatcher, target, {
      uiCoordinator,
      now: () => now,
      maxSwipeDurationMs: 500
    });

    // Multi-touch during move (pinch zoom) -> ignored
    simulateSwipe(target, { startX: 260, startY: 300, endX: 100, endY: 300, multiTouchDuringMove: true });
    assert.strictEqual(dispatcher.getState().x, 0);

    // Interactive button target -> ignored
    const btn = createMockElement('button');
    simulateSwipe(target, { startX: 260, startY: 300, endX: 100, endY: 300, touchTarget: btn });
    assert.strictEqual(dispatcher.getState().x, 0);

    // Open overlay (menu) -> ignored
    uiCoordinator.openOverlay('menu');
    simulateSwipe(target, { startX: 260, startY: 300, endX: 100, endY: 300 });
    assert.strictEqual(dispatcher.getState().x, 0);
    uiCoordinator.closeOverlay('menu');

    // Active telestrator -> ignored
    uiCoordinator.setToolActive('telestrator', true, { exclusiveGroup: 'presenter-pointer' });
    simulateSwipe(target, { startX: 260, startY: 300, endX: 100, endY: 300 });
    assert.strictEqual(dispatcher.getState().x, 0);
    uiCoordinator.setToolActive('telestrator', false);

    // Slow drag exceeding maxSwipeDurationMs -> ignored
    target.emit('touchstart', {
      target: createMockElement('article'),
      touches: [{ identifier: 1, clientX: 260, clientY: 300 }]
    });
    now += 900;
    target.emit('touchend', {
      target: createMockElement('article'),
      touches: [],
      changedTouches: [{ identifier: 1, clientX: 100, clientY: 300 }]
    });
    assert.strictEqual(dispatcher.getState().x, 0);

    // Short tap below threshold -> ignored
    simulateSwipe(target, { startX: 200, startY: 300, endX: 180, endY: 300 });
    assert.strictEqual(dispatcher.getState().x, 0);

    // Valid fast swipe -> dispatches MOVE_RIGHT
    simulateSwipe(target, { startX: 260, startY: 300, endX: 100, endY: 300 });
    assert.strictEqual(dispatcher.getState().x, 1);

    detach();
  });

  it('validates dispatcher and target arguments', () => {
    const target = createTouchTarget();
    assert.throws(() => attachTouchAdapter(null, target), TypeError);
    assert.throws(() => attachTouchAdapter({ dispatch() {} }, null), TypeError);
  });
});
