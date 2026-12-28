/**
 * @file fullscreen.test.js
 * @description Unit tests for Outbound Fullscreen Adapter (src/adapters/render/fullscreen.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  attachFullscreenAdapter,
  isFullscreen,
  requestFullscreen,
  exitFullscreen,
  toggleFullscreen
} from '../../src/adapters/render/fullscreen.js';
import { COMMAND_TOGGLE_FULLSCREEN } from '../../src/core/navigator.js';
import { createCommandDispatcher } from '../../src/ports/input.js';
import { createDeckTopology } from '../../src/core/model.js';
import { createMockDeck } from '../fixtures/deck-fixture.js';

describe('Fullscreen Adapter (src/adapters/render/fullscreen.js)', () => {
  const topology = createDeckTopology(createMockDeck());

  function createMockFullscreenEnvironment() {
    let currentFullscreenElement = null;
    const listeners = new Map();

    const mockDoc = {
      get fullscreenElement() {
        return currentFullscreenElement;
      },
      set fullscreenElement(val) {
        currentFullscreenElement = val;
      },
      exitFullscreen() {
        currentFullscreenElement = null;
        this.dispatchEvent({ type: 'fullscreenchange' });
        return Promise.resolve();
      },
      addEventListener(type, handler) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(handler);
      },
      removeEventListener(type, handler) {
        if (listeners.has(type)) listeners.get(type).delete(handler);
      },
      dispatchEvent(event) {
        const set = listeners.get(event.type);
        if (set) {
          for (const handler of Array.from(set)) {
            handler(event);
          }
        }
      }
    };

    const mockElement = {
      ownerDocument: mockDoc,
      requestFullscreen() {
        currentFullscreenElement = mockElement;
        mockDoc.dispatchEvent({ type: 'fullscreenchange' });
        return Promise.resolve();
      }
    };

    mockDoc.documentElement = mockElement;

    return { mockDoc, mockElement, listeners };
  }

  it('detects fullscreen state via isFullscreen', () => {
    const { mockDoc, mockElement } = createMockFullscreenEnvironment();

    assert.equal(isFullscreen(mockDoc), false);
    mockElement.requestFullscreen();
    assert.equal(isFullscreen(mockDoc), true);
    mockDoc.exitFullscreen();
    assert.equal(isFullscreen(mockDoc), false);
  });

  it('toggles fullscreen via toggleFullscreen', () => {
    const { mockDoc, mockElement } = createMockFullscreenEnvironment();

    toggleFullscreen(mockElement, mockDoc);
    assert.equal(isFullscreen(mockDoc), true);

    toggleFullscreen(mockElement, mockDoc);
    assert.equal(isFullscreen(mockDoc), false);
  });

  it('attaches adapter to dispatcher, listens to all vendor fullscreen events, and cleans up on destroy', () => {
    const { mockDoc, mockElement, listeners } = createMockFullscreenEnvironment();
    const dispatcher = createCommandDispatcher(topology);

    const changes = [];
    const adapter = attachFullscreenAdapter(dispatcher, mockElement, {
      document: mockDoc,
      onChange: (fs) => {
        changes.push(fs);
      }
    });

    assert.equal(listeners.get('fullscreenchange')?.size, 1);
    assert.equal(listeners.get('webkitfullscreenchange')?.size, 1);
    assert.equal(listeners.get('mozfullscreenchange')?.size, 1);
    assert.equal(listeners.get('MSFullscreenChange')?.size, 1);

    assert.equal(adapter.isFullscreen(), false);

    dispatcher.dispatch(COMMAND_TOGGLE_FULLSCREEN);
    assert.equal(adapter.isFullscreen(), true);
    assert.equal(changes[changes.length - 1], true);

    // Vendor-prefixed events also notify onChange
    mockDoc.fullscreenElement = null;
    mockDoc.dispatchEvent({ type: 'mozfullscreenchange' });
    assert.equal(changes[changes.length - 1], false);

    mockDoc.fullscreenElement = mockElement;
    mockDoc.dispatchEvent({ type: 'MSFullscreenChange' });
    assert.equal(changes[changes.length - 1], true);

    adapter.destroy();
    assert.equal(listeners.get('fullscreenchange')?.size || 0, 0);
    assert.equal(listeners.get('webkitfullscreenchange')?.size || 0, 0);
    assert.equal(listeners.get('mozfullscreenchange')?.size || 0, 0);
    assert.equal(listeners.get('MSFullscreenChange')?.size || 0, 0);
  });

  it('throws TypeError if dispatcher is invalid', () => {
    assert.throws(() => attachFullscreenAdapter(null), TypeError);
    assert.throws(() => attachFullscreenAdapter({}), TypeError);
  });

  it('locks Escape synchronously on entering fullscreen and enforces layered Escape precedence (overlay -> tool -> detour -> fullscreen)', async () => {
    const { mockDoc, mockElement } = createMockFullscreenEnvironment();
    const dispatcher = createCommandDispatcher(topology);
    const winListeners = new Map();
    const lockedCalls = [];
    let unlockedCount = 0;

    const mockWin = {
      navigator: {
        keyboard: {
          lock(keys) {
            lockedCalls.push(keys);
            return Promise.resolve();
          },
          unlock() {
            unlockedCount++;
          }
        }
      },
      addEventListener(type, fn) {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        winListeners.get(type)?.delete(fn);
      },
      dispatchKey(ev) {
        for (const fn of winListeners.get('keydown') || []) fn(ev);
      }
    };

    let overlayOpen = true;
    let toolActive = true;
    const mockUI = {
      isOverlayOpen: () => overlayOpen,
      hasActiveTool: () => toolActive
    };

    const adapter = attachFullscreenAdapter(dispatcher, mockElement, {
      document: mockDoc,
      window: mockWin,
      uiCoordinator: mockUI
    });

    // Enter fullscreen -> requests Keyboard Lock for Escape once (deduplicated across request + fullscreenchange)
    await adapter.request();
    assert.equal(adapter.isFullscreen(), true);
    assert.deepEqual(lockedCalls, [['Escape']]);

    // 1. Overlay open -> Escape does NOT exit fullscreen
    mockWin.dispatchKey({ key: 'Escape', defaultPrevented: false, preventDefault() {} });
    assert.equal(adapter.isFullscreen(), true);

    // 2. Active presenter tool (Laser / Telestrator) -> Escape does NOT exit fullscreen
    overlayOpen = false;
    mockWin.dispatchKey({ key: 'Escape', defaultPrevented: false, preventDefault() {} });
    assert.equal(adapter.isFullscreen(), true);

    // 3. Detour mode (z > 0) -> Escape does NOT exit fullscreen
    toolActive = false;
    dispatcher.dispatch({ type: 'NAVIGATE_TO', y: 1, x: 1, z: 1 });
    mockWin.dispatchKey({ key: 'Escape', defaultPrevented: false, preventDefault() {} });
    assert.equal(adapter.isFullscreen(), true);

    // 4. Main mode + no overlays + no active tools -> Escape exits fullscreen and unlocks keyboard
    dispatcher.dispatch({ type: 'EXIT_DETOUR' });
    mockWin.dispatchKey({ key: 'Escape', defaultPrevented: false, preventDefault() {} });
    assert.equal(adapter.isFullscreen(), false);
    assert.ok(unlockedCount >= 1);

    adapter.destroy();
  });

  it('retries Keyboard Lock after requestFullscreen resolves if initial synchronous lock rejects', async () => {
    const { mockDoc, mockElement } = createMockFullscreenEnvironment();
    const dispatcher = createCommandDispatcher(topology);
    let attempts = 0;

    const mockWin = {
      navigator: {
        keyboard: {
          lock() {
            attempts += 1;
            if (attempts === 1) {
              return Promise.reject(new Error('Not in fullscreen yet'));
            }
            return Promise.resolve();
          },
          unlock() {}
        }
      },
      addEventListener() {},
      removeEventListener() {}
    };

    const adapter = attachFullscreenAdapter(dispatcher, mockElement, {
      document: mockDoc,
      window: mockWin
    });

    await adapter.request();
    await Promise.resolve();
    assert.equal(adapter.isFullscreen(), true);
    assert.equal(attempts, 2);

    adapter.destroy();
  });
});
