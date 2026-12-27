/**
 * @file laser-pointer.test.js
 * @description Unit tests for Outbound Glowing Laser Spotlight Adapter (src/adapters/render/laser-pointer.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  attachLaserPointer,
  injectLaserPointerStyles,
  LASER_POINTER_BASE_STYLES
} from '../../src/adapters/render/laser-pointer.js';
import { createUICoordinator } from '../../src/ports/ui.js';
import { MODE_MAIN, MODE_DETOUR } from '../../src/core/state.js';
import { createMockElement } from '../fixtures/mock-dom.js';

describe('Glowing Laser Spotlight Adapter (src/adapters/render/laser-pointer.js)', () => {
  function createMockEnvironment() {
    const listeners = new Map();
    const headEl = createMockElement('head');
    const bodyEl = createMockElement('body');

    let laserEl = null;

    const mockDoc = {
      head: headEl,
      body: bodyEl,
      getElementById: (id) => (id === 'laser-spotlight' ? laserEl : null),
      createElement: (tag) => {
        const el = createMockElement(tag);
        if (tag === 'aside' || tag === 'div') {
          laserEl = el;
        }
        return el;
      },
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

    return { mockDoc, headEl, bodyEl, listeners };
  }

  it('provides layered base stylesheet with cursor-hidden suppression and z-pointer layer', () => {
    assert.ok(typeof LASER_POINTER_BASE_STYLES === 'string');
    assert.ok(LASER_POINTER_BASE_STYLES.includes('@layer paraslides-base'));
    assert.ok(!LASER_POINTER_BASE_STYLES.includes(':root'));
    assert.ok(LASER_POINTER_BASE_STYLES.includes('--laser-color'));
    assert.ok(LASER_POINTER_BASE_STYLES.includes('var(--z-pointer, 4000)'));
    assert.ok(LASER_POINTER_BASE_STYLES.includes('body.is-cursor-hidden #laser-spotlight'));
    assert.ok(LASER_POINTER_BASE_STYLES.includes('paraslides-laser-spotlight'));
  });

  it('injects style element into document head once', () => {
    const { mockDoc } = createMockEnvironment();
    let injected = null;
    mockDoc.getElementById = (id) => (id === 'paraslides-laser-spotlight-styles' ? injected : null);

    const style = injectLaserPointerStyles(mockDoc);
    assert.ok(style);
    assert.strictEqual(style.id, 'paraslides-laser-spotlight-styles');
    injected = style;

    const second = injectLaserPointerStyles(mockDoc);
    assert.strictEqual(second, style);
  });

  it('initializes inactive and mounts laser spotlight with data-paraslides-ui', () => {
    const { mockDoc, bodyEl } = createMockEnvironment();
    const mockDispatcher = { subscribe: () => () => {} };

    const laser = attachLaserPointer(mockDispatcher, bodyEl, { document: mockDoc });

    assert.strictEqual(laser.isEnabled(), false);
    const laserEl = bodyEl.querySelector('#laser-spotlight');
    assert.ok(laserEl);
    assert.strictEqual(laserEl.getAttribute('data-paraslides-ui'), 'true');
    assert.strictEqual(laserEl.classList.contains('is-active'), false);
    assert.strictEqual(bodyEl.classList.contains('has-laser-active'), false);

    laser.destroy();
  });

  it('toggles laser active state on COMMAND_TOGGLE_LASER feedback event', () => {
    const { mockDoc, bodyEl } = createMockEnvironment();
    let subscriber = null;
    const mockDispatcher = {
      subscribe: (fn) => {
        subscriber = fn;
        return () => {};
      }
    };

    let toggledState = null;
    const laser = attachLaserPointer(mockDispatcher, bodyEl, {
      document: mockDoc,
      onToggle: (enabled) => {
        toggledState = enabled;
      }
    });

    const laserEl = bodyEl.querySelector('#laser-spotlight');

    subscriber({ feedback: { toggleLaser: true }, mode: MODE_MAIN, z: 0 });
    assert.strictEqual(laser.isEnabled(), true);
    assert.strictEqual(laserEl.classList.contains('is-active'), true);
    assert.strictEqual(bodyEl.classList.contains('has-laser-active'), true);
    assert.strictEqual(toggledState, true);

    subscriber({ feedback: { toggleLaser: true }, mode: MODE_MAIN, z: 0 });
    assert.strictEqual(laser.isEnabled(), false);
    assert.strictEqual(laserEl.classList.contains('is-active'), false);
    assert.strictEqual(bodyEl.classList.contains('has-laser-active'), false);
    assert.strictEqual(toggledState, false);

    laser.destroy();
  });

  it('short-circuits pointermove while inactive and writes semicolon-safe style declarations when active', () => {
    const { mockDoc, bodyEl, listeners } = createMockEnvironment();
    const mockDispatcher = { subscribe: () => () => {} };

    const laser = attachLaserPointer(mockDispatcher, bodyEl, {
      document: mockDoc,
      size: 20,
      glowSpread: 18,
      color: '#ff3344'
    });

    const laserEl = bodyEl.querySelector('#laser-spotlight');

    // Single listener on doc only
    assert.strictEqual(listeners.get('pointermove')?.size, 1);
    assert.strictEqual(listeners.get('mousemove'), undefined);

    // Inactive short-circuit
    mockDoc.dispatchEvent({ type: 'pointermove', clientX: 300, clientY: 200 });
    assert.strictEqual((laserEl.getAttribute('style') || '').includes('translate3d'), false);

    laser.enable();
    mockDoc.dispatchEvent({ type: 'pointermove', clientX: 300, clientY: 200 });

    const style = laserEl.getAttribute('style') || '';
    assert.ok(style.includes('--laser-size: 20px;'), `Missing --laser-size: ${style}`);
    assert.ok(style.includes('--laser-glow: 18px;'), `Missing --laser-glow: ${style}`);
    assert.ok(style.includes('--laser-current-color: #ff3344;'), `Missing color: ${style}`);
    assert.ok(style.includes('transform: translate3d(290px, 190px, 0);'), `Missing transform: ${style}`);
    // Ensure declarations are never concatenated without ';'
    assert.strictEqual(/#ff3344\s+transform:/i.test(style), false);

    laser.destroy();
  });

  it('uses native element.style.setProperty / style.transform when available', () => {
    const { mockDoc, bodyEl } = createMockEnvironment();
    const styleProps = new Map();
    const origCreate = mockDoc.createElement;
    mockDoc.createElement = (tag) => {
      const el = origCreate(tag);
      el.style = {
        transform: '',
        setProperty(k, v) {
          styleProps.set(k, v);
        }
      };
      return el;
    };

    const laser = attachLaserPointer({ subscribe: () => () => {} }, bodyEl, {
      document: mockDoc,
      size: 24,
      color: '#00ff88'
    });

    const laserEl = bodyEl.querySelector('#laser-spotlight');
    assert.strictEqual(styleProps.get('--laser-size'), '24px');
    assert.strictEqual(styleProps.get('--laser-current-color'), '#00ff88');

    laser.enable();
    mockDoc.dispatchEvent({ type: 'pointermove', clientX: 112, clientY: 212 });
    assert.strictEqual(laserEl.style.transform, 'translate3d(100px, 200px, 0)');

    laser.destroy();
  });

  it('deactivates automatically when another pointer tool activates via uiCoordinator', () => {
    const { mockDoc, bodyEl } = createMockEnvironment();
    const uiCoordinator = createUICoordinator();
    const laser = attachLaserPointer({ subscribe: () => () => {} }, bodyEl, {
      document: mockDoc,
      uiCoordinator
    });

    laser.enable();
    assert.strictEqual(laser.isEnabled(), true);
    assert.strictEqual(uiCoordinator.isToolActive('laser'), true);

    uiCoordinator.setToolActive('telestrator', true, { exclusiveGroup: 'pointer' });
    assert.strictEqual(laser.isEnabled(), false);

    // Re-enable laser and open an overlay -> suspends cursor hiding & laser visibility until closed
    laser.enable();
    assert.strictEqual(bodyEl.classList.contains('has-laser-active'), true);
    uiCoordinator.openOverlay('menu');
    assert.strictEqual(bodyEl.classList.contains('has-laser-active'), false);
    assert.strictEqual(bodyEl.querySelector('#laser-spotlight').classList.contains('is-active'), false);
    uiCoordinator.closeOverlay('menu');
    assert.strictEqual(bodyEl.classList.contains('has-laser-active'), true);

    laser.destroy();
  });

  it('switches accent color between MAIN and DETOUR mode when no explicit color is set', () => {
    const { mockDoc, bodyEl } = createMockEnvironment();
    let subscriber = null;
    const mockDispatcher = {
      subscribe: (fn) => {
        subscriber = fn;
        return () => {};
      }
    };

    const laser = attachLaserPointer(mockDispatcher, bodyEl, { document: mockDoc });
    const laserEl = bodyEl.querySelector('#laser-spotlight');

    subscriber({ mode: MODE_DETOUR, z: 1 });
    assert.strictEqual(laserEl.getAttribute('data-mode'), 'DETOUR');

    subscriber({ mode: MODE_MAIN, z: 0 });
    assert.strictEqual(laserEl.getAttribute('data-mode'), 'MAIN');

    laser.destroy();
  });

  it('cleans up elements and event listeners on destroy', () => {
    const { mockDoc, bodyEl, listeners } = createMockEnvironment();
    let unsubscribed = false;
    const mockDispatcher = {
      subscribe: () => () => {
        unsubscribed = true;
      }
    };

    const laser = attachLaserPointer(mockDispatcher, bodyEl, { document: mockDoc });
    laser.enable();

    assert.ok(bodyEl.querySelector('#laser-spotlight'));

    laser.destroy();

    assert.strictEqual(unsubscribed, true);
    assert.strictEqual(listeners.get('pointermove')?.size || 0, 0);
    assert.strictEqual(bodyEl.querySelector('#laser-spotlight'), null);
    assert.strictEqual(bodyEl.classList.contains('has-laser-active'), false);
  });
});
