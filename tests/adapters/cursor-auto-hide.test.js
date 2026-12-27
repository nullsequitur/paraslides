/**
 * @file cursor-auto-hide.test.js
 * @description Unit tests for Outbound Cursor Auto-Hide Adapter (src/adapters/render/cursor-auto-hide.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  attachCursorAutoHide,
  injectCursorAutoHideStyles,
  CURSOR_AUTO_HIDE_STYLES
} from '../../src/adapters/render/cursor-auto-hide.js';
import { createUICoordinator } from '../../src/ports/ui.js';
import { createMockElement } from '../fixtures/mock-dom.js';

describe('Cursor Auto-Hide Adapter (src/adapters/render/cursor-auto-hide.js)', () => {
  function createMockEnvironment(options = {}) {
    const listeners = new Map();
    let currentFullscreenElement = options.isFullscreen ? {} : null;

    const mockDoc = {
      get fullscreenElement() {
        return currentFullscreenElement;
      },
      set fullscreenElement(val) {
        currentFullscreenElement = val;
      },
      head: createMockElement('head'),
      body: createMockElement('body'),
      getElementById: () => null,
      createElement: (tag) => createMockElement(tag),
      addEventListener(type, handler) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(handler);
      },
      removeEventListener(type, handler) {
        if (listeners.has(type)) listeners.get(type).delete(handler);
      },
      dispatchEvent(event) {
        const type = typeof event === 'string' ? event : event?.type;
        const set = listeners.get(type);
        if (set) {
          for (const handler of Array.from(set)) {
            handler(event);
          }
        }
      }
    };

    return { mockDoc, listeners };
  }

  it('provides layered base stylesheet containing cursor: none', () => {
    assert.ok(typeof CURSOR_AUTO_HIDE_STYLES === 'string');
    assert.ok(CURSOR_AUTO_HIDE_STYLES.includes('@layer paraslides-base'));
    assert.ok(CURSOR_AUTO_HIDE_STYLES.includes('cursor: none !important'));
  });

  it('injects style element into document head once', () => {
    const { mockDoc } = createMockEnvironment();
    let injectedId = null;
    mockDoc.getElementById = (id) => (id === injectedId ? { id } : null);

    const style = injectCursorAutoHideStyles(mockDoc);
    assert.ok(style);
    assert.strictEqual(style.id, 'paraslides-cursor-auto-hide-styles');
    injectedId = 'paraslides-cursor-auto-hide-styles';

    const second = injectCursorAutoHideStyles(mockDoc);
    assert.strictEqual(second.id, 'paraslides-cursor-auto-hide-styles');
  });

  it('hides cursor after configured delayMs of inactivity', (t, done) => {
    const { mockDoc } = createMockEnvironment();
    const container = createMockElement('body');

    const visibilityChanges = [];
    const autoHide = attachCursorAutoHide(container, {
      document: mockDoc,
      delayMs: 30,
      onVisibilityChange: (hidden) => visibilityChanges.push(hidden)
    });

    assert.strictEqual(autoHide.isHidden(), false);
    assert.strictEqual(container.classList.contains('is-cursor-hidden'), false);

    setTimeout(() => {
      try {
        assert.strictEqual(autoHide.isHidden(), true);
        assert.strictEqual(container.classList.contains('is-cursor-hidden'), true);
        assert.strictEqual(container.getAttribute('data-cursor-hidden'), 'true');
        assert.deepStrictEqual(visibilityChanges, [true]);
        autoHide.destroy();
        done();
      } catch (err) {
        autoHide.destroy();
        done(err);
      }
    }, 60);
  });

  it('unhides cursor immediately upon pointer movement on doc and binds deduplicated listeners', (t, done) => {
    const { mockDoc, listeners } = createMockEnvironment();
    const container = createMockElement('body');

    const autoHide = attachCursorAutoHide(container, {
      document: mockDoc,
      delayMs: 25
    });

    // Single pointer movement listener (pointermove only, no duplicate mousemove) + pointerdown + keydown
    assert.strictEqual(listeners.get('pointermove')?.size, 1);
    assert.strictEqual(listeners.get('mousemove'), undefined);
    assert.strictEqual(listeners.get('pointerdown')?.size, 1);
    assert.strictEqual(listeners.get('keydown')?.size, 1);
    assert.strictEqual(listeners.get('mozfullscreenchange')?.size, 1);
    assert.strictEqual(listeners.get('MSFullscreenChange')?.size, 1);

    setTimeout(() => {
      try {
        assert.strictEqual(autoHide.isHidden(), true);

        // Simulate pointer movement on doc
        mockDoc.dispatchEvent({ type: 'pointermove' });

        assert.strictEqual(autoHide.isHidden(), false);
        assert.strictEqual(container.classList.contains('is-cursor-hidden'), false);
        assert.strictEqual(container.getAttribute('data-cursor-hidden'), null);

        autoHide.destroy();
        done();
      } catch (err) {
        autoHide.destroy();
        done(err);
      }
    }, 45);
  });

  it('respects fullscreenOnly setting including vendor-prefixed fullscreen events', (t, done) => {
    const { mockDoc } = createMockEnvironment({ isFullscreen: false });
    const container = createMockElement('body');

    const autoHide = attachCursorAutoHide(container, {
      document: mockDoc,
      delayMs: 25,
      fullscreenOnly: true
    });

    // Pointer activity while not in fullscreen should short-circuit and not hide
    mockDoc.dispatchEvent({ type: 'mousemove' });

    setTimeout(() => {
      try {
        assert.strictEqual(autoHide.isHidden(), false);
        assert.strictEqual(container.classList.contains('is-cursor-hidden'), false);

        // Enter fullscreen via mozfullscreenchange
        mockDoc.fullscreenElement = container;
        mockDoc.dispatchEvent({ type: 'mozfullscreenchange' });

        setTimeout(() => {
          try {
            assert.strictEqual(autoHide.isHidden(), true);
            assert.strictEqual(container.classList.contains('is-cursor-hidden'), true);

            // Exit fullscreen via MSFullscreenChange
            mockDoc.fullscreenElement = null;
            mockDoc.dispatchEvent({ type: 'MSFullscreenChange' });

            assert.strictEqual(autoHide.isHidden(), false);
            assert.strictEqual(container.classList.contains('is-cursor-hidden'), false);

            autoHide.destroy();
            done();
          } catch (err) {
            autoHide.destroy();
            done(err);
          }
        }, 45);
      } catch (err) {
        autoHide.destroy();
        done(err);
      }
    }, 45);
  });

  it('cleans up all timers and listeners upon destroy', () => {
    const { mockDoc, listeners } = createMockEnvironment();
    const container = createMockElement('body');

    const autoHide = attachCursorAutoHide(container, {
      document: mockDoc,
      delayMs: 100
    });

    autoHide.hide();
    assert.strictEqual(autoHide.isHidden(), true);

    autoHide.destroy();
    assert.strictEqual(autoHide.isHidden(), false);
    assert.strictEqual(container.classList.contains('is-cursor-hidden'), false);
    assert.strictEqual(listeners.get('pointermove')?.size || 0, 0);
    assert.strictEqual(listeners.get('mozfullscreenchange')?.size || 0, 0);
    assert.strictEqual(listeners.get('MSFullscreenChange')?.size || 0, 0);
  });

  it('ignores touch-only pointer events and stays visible while modal overlays are open', async () => {
    const { mockDoc } = createMockEnvironment();
    const container = createMockElement('body');
    const uiCoordinator = createUICoordinator();

    const autoHide = attachCursorAutoHide(container, {
      document: mockDoc,
      uiCoordinator,
      delayMs: 25
    });

    await new Promise((r) => setTimeout(r, 45));
    assert.strictEqual(autoHide.isHidden(), true);

    // Touch-only event must not disturb hidden cursor state
    mockDoc.dispatchEvent({ type: 'pointermove', pointerType: 'touch' });
    assert.strictEqual(autoHide.isHidden(), true);

    // Opening a modal overlay immediately reveals cursor and prevents re-hiding
    uiCoordinator.openOverlay('menu');
    assert.strictEqual(autoHide.isHidden(), false);
    await new Promise((r) => setTimeout(r, 45));
    assert.strictEqual(autoHide.isHidden(), false);

    autoHide.destroy();
  });
});
