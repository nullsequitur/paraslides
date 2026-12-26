/**
 * @file telestrator.test.js
 * @description Unit tests for Outbound Ephemeral Fading Telestrator Adapter (src/adapters/render/telestrator.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  attachTelestrator,
  injectTelestratorStyles,
  TELESTRATOR_BASE_STYLES
} from '../../src/adapters/render/telestrator.js';
import { attachLaserPointer } from '../../src/adapters/render/laser-pointer.js';
import { createUICoordinator } from '../../src/ports/ui.js';
import { MODE_MAIN, MODE_DETOUR } from '../../src/core/state.js';
import { createMockElement } from '../fixtures/mock-dom.js';

describe('Ephemeral Fading Telestrator Adapter (src/adapters/render/telestrator.js)', () => {
  function createMockCanvasContext() {
    const operations = [];
    return {
      operations,
      strokeStyle: '#000000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      shadowBlur: 0,
      shadowColor: 'transparent',
      clearRect(x, y, w, h) {
        operations.push({ op: 'clearRect', x, y, w, h });
      },
      beginPath() {
        operations.push({ op: 'beginPath' });
      },
      moveTo(x, y) {
        operations.push({ op: 'moveTo', x, y });
      },
      lineTo(x, y) {
        operations.push({ op: 'lineTo', x, y });
      },
      quadraticCurveTo(cpx, cpy, x, y) {
        operations.push({ op: 'quadraticCurveTo', cpx, cpy, x, y });
      },
      stroke() {
        operations.push({
          op: 'stroke',
          strokeStyle: this.strokeStyle,
          globalAlpha: this.globalAlpha,
          shadowBlur: this.shadowBlur,
          shadowColor: this.shadowColor
        });
      },
      save() {
        operations.push({ op: 'save' });
      },
      restore() {
        operations.push({ op: 'restore' });
      },
      setTransform(a, b, c, d, e, f) {
        operations.push({ op: 'setTransform', a, b, c, d, e, f });
      },
      scale(sx, sy) {
        operations.push({ op: 'scale', sx, sy });
      }
    };
  }

  function createMockEnvironment(opts = {}) {
    const docListeners = new Map();
    const winListeners = new Map();
    const headEl = createMockElement('head');
    const bodyEl = createMockElement('body');
    const mockCtx = createMockCanvasContext();

    let canvasEl = null;
    const rafQueue = [];
    let rafSeq = 1;

    const mockWindow = {
      innerWidth: 1920,
      innerHeight: 1080,
      devicePixelRatio: 2,
      PointerEvent: function PointerEvent() {},
      getComputedStyle: opts.getComputedStyle || (() => ({
        getPropertyValue: (prop) => {
          if (prop === '--telestrator-color') return '#A68CD6';
          if (prop === '--telestrator-core') return '#EBEBF5';
          return '';
        }
      })),
      addEventListener(type, handler) {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type).add(handler);
      },
      removeEventListener(type, handler) {
        if (winListeners.has(type)) winListeners.get(type).delete(handler);
      },
      dispatchEvent(event) {
        const type = typeof event === 'string' ? event : event?.type;
        const set = winListeners.get(type);
        if (set) {
          for (const handler of Array.from(set)) {
            handler(event);
          }
        }
      },
      requestAnimationFrame: opts.manualRaf
        ? (cb) => {
            const id = rafSeq++;
            rafQueue.push({ id, cb });
            return id;
          }
        : (cb) => setTimeout(() => cb(16.67), 16),
      cancelAnimationFrame: opts.manualRaf
        ? (id) => {
            const idx = rafQueue.findIndex((item) => item.id === id);
            if (idx !== -1) rafQueue.splice(idx, 1);
          }
        : (id) => clearTimeout(id)
    };

    const mockDoc = {
      head: headEl,
      body: bodyEl,
      defaultView: mockWindow,
      getElementById: (id) => {
        if (id === 'telestrator-canvas') return canvasEl;
        return bodyEl.querySelector(`#${id}`);
      },
      createElement: (tag) => {
        const el = createMockElement(tag);
        if (tag === 'canvas') {
          el.width = 1920;
          el.height = 1080;
          el.getContext = (type) => (type === '2d' ? mockCtx : null);
          canvasEl = el;
        }
        return el;
      },
      addEventListener(type, handler) {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type).add(handler);
      },
      removeEventListener(type, handler) {
        if (docListeners.has(type)) docListeners.get(type).delete(handler);
      },
      dispatchEvent(event) {
        const type = typeof event === 'string' ? event : event?.type;
        const set = docListeners.get(type);
        if (set) {
          for (const handler of Array.from(set)) {
            handler(event);
          }
        }
      }
    };

    return { mockDoc, mockWindow, mockCtx, headEl, bodyEl, docListeners, winListeners, rafQueue };
  }

  it('provides layered base stylesheet with semantic theme tokens and z-index layers', () => {
    assert.ok(typeof TELESTRATOR_BASE_STYLES === 'string');
    assert.ok(TELESTRATOR_BASE_STYLES.includes('@layer paraslides-base'));
    assert.ok(!TELESTRATOR_BASE_STYLES.includes(':root'));
    assert.ok(TELESTRATOR_BASE_STYLES.includes('paraslides-telestrator-canvas'));
    assert.ok(TELESTRATOR_BASE_STYLES.includes('paraslides-telestrator-pointer'));
    assert.ok(TELESTRATOR_BASE_STYLES.includes('--telestrator-color'));
    assert.ok(TELESTRATOR_BASE_STYLES.includes('var(--z-telestrator, 1500)'));
    assert.ok(TELESTRATOR_BASE_STYLES.includes('var(--z-pointer, 4000)'));
    assert.ok(TELESTRATOR_BASE_STYLES.includes('cursor: none !important'));
  });

  it('injects style element into document head once', () => {
    const { mockDoc } = createMockEnvironment();
    let injected = null;
    mockDoc.getElementById = (id) => (id === 'paraslides-telestrator-styles' ? injected : null);

    const style = injectTelestratorStyles(mockDoc);
    assert.ok(style);
    assert.strictEqual(style.id, 'paraslides-telestrator-styles');
    injected = style;

    const second = injectTelestratorStyles(mockDoc);
    assert.strictEqual(second, style);
  });

  it('initializes inactive, tags data-paraslides-ui, and applies pointerSize CSS variable', () => {
    const { mockDoc, mockWindow, bodyEl } = createMockEnvironment();
    const mockDispatcher = { subscribe: () => () => {} };

    const telestrator = attachTelestrator(mockDispatcher, bodyEl, {
      document: mockDoc,
      window: mockWindow,
      pointerSize: 20
    });

    assert.strictEqual(telestrator.isActive(), false);
    const canvas = bodyEl.querySelector('#telestrator-canvas');
    assert.ok(canvas);
    assert.strictEqual(canvas.classList.contains('is-active'), false);
    assert.strictEqual(canvas.getAttribute('data-paraslides-ui'), 'true');

    const pointer = bodyEl.querySelector('#telestrator-pointer');
    assert.ok(pointer);
    assert.strictEqual(pointer.classList.contains('is-active'), false);
    assert.strictEqual(pointer.getAttribute('data-paraslides-ui'), 'true');
    assert.ok(pointer.getAttribute('style')?.includes('--telestrator-pointer-size: 20px;'));

    telestrator.destroy();
  });

  it('toggles drawing mode and activates glowing dot pointer on COMMAND_TOGGLE_TELESTRATOR', () => {
    const { mockDoc, mockWindow, bodyEl } = createMockEnvironment();
    let subscriber = null;
    const mockDispatcher = {
      subscribe: (fn) => {
        subscriber = fn;
        return () => {};
      }
    };

    let toggledState = null;
    const telestrator = attachTelestrator(mockDispatcher, bodyEl, {
      document: mockDoc,
      window: mockWindow,
      onToggle: (active) => {
        toggledState = active;
      }
    });

    const canvas = bodyEl.querySelector('#telestrator-canvas');
    const pointer = bodyEl.querySelector('#telestrator-pointer');

    subscriber({ feedback: { toggleTelestrator: true }, mode: MODE_MAIN, z: 0 });
    assert.strictEqual(telestrator.isActive(), true);
    assert.strictEqual(canvas.classList.contains('is-active'), true);
    assert.strictEqual(pointer.classList.contains('is-active'), true);
    assert.strictEqual(toggledState, true);

    subscriber({ feedback: { toggleTelestrator: true }, mode: MODE_MAIN, z: 0 });
    assert.strictEqual(telestrator.isActive(), false);
    assert.strictEqual(canvas.classList.contains('is-active'), false);
    assert.strictEqual(pointer.classList.contains('is-active'), false);
    assert.strictEqual(toggledState, false);

    telestrator.destroy();
  });

  it('short-circuits pointermove when inactive and updates pointer with semicolon-safe styles when active', () => {
    const { mockDoc, mockWindow, bodyEl, docListeners } = createMockEnvironment();
    const mockDispatcher = { subscribe: () => () => {} };

    const telestrator = attachTelestrator(mockDispatcher, bodyEl, {
      document: mockDoc,
      window: mockWindow,
      pointerSize: 14,
      color: '#ff00aa'
    });

    const pointer = bodyEl.querySelector('#telestrator-pointer');
    assert.ok(pointer);

    // Only a single pointermove listener registered on doc (not 4x duplicate listeners)
    assert.strictEqual(docListeners.get('pointermove')?.size, 1);
    assert.strictEqual(docListeners.get('mousemove'), undefined);

    // Inactive short-circuit: style must NOT receive transform
    mockDoc.dispatchEvent({ type: 'pointermove', clientX: 250, clientY: 180 });
    assert.strictEqual((pointer.getAttribute('style') || '').includes('translate3d'), false);

    // Active: updates transform cleanly separated by semicolons from custom properties
    telestrator.enable();
    mockDoc.dispatchEvent({ type: 'pointermove', clientX: 250, clientY: 180 });
    const style = pointer.getAttribute('style') || '';
    assert.ok(style.includes('--telestrator-pointer-size: 14px;'), `Missing pointer size: ${style}`);
    assert.ok(style.includes('--telestrator-current-color: #ff00aa;'), `Missing explicit color: ${style}`);
    assert.ok(style.includes('transform: translate3d(243px, 173px, 0);'), `Missing transform: ${style}`);
    // Ensure no concatenation without semicolon
    assert.strictEqual(/#ff00aa\s+transform:/i.test(style), false);

    telestrator.destroy();
  });

  it('smoothly decays strokes over fadeDurationMs even when rAF passes DOMHighResTimeStamp, and stops rAF when faded', () => {
    let fakeEpochMs = 1_700_000_000_000;
    const { mockDoc, mockWindow, mockCtx, bodyEl, rafQueue } = createMockEnvironment({ manualRaf: true });
    const mockDispatcher = { subscribe: () => () => {} };

    const telestrator = attachTelestrator(mockDispatcher, bodyEl, {
      document: mockDoc,
      window: mockWindow,
      fadeDurationMs: 1000,
      strokeWidth: 4,
      now: () => fakeEpochMs
    });

    const canvas = bodyEl.querySelector('#telestrator-canvas');
    telestrator.enable();

    canvas.dispatchEvent({ type: 'pointerdown', clientX: 100, clientY: 100 });
    fakeEpochMs += 50;
    canvas.dispatchEvent({ type: 'pointermove', clientX: 150, clientY: 120 });
    fakeEpochMs += 50;
    canvas.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 180 });
    canvas.dispatchEvent({ type: 'pointerup', clientX: 200, clientY: 180 });

    assert.strictEqual(telestrator.getStrokeCount(), 1);
    assert.strictEqual(rafQueue.length, 1);

    // Simulate halfway through fade (500ms elapsed), while browser rAF passes small DOMHighResTimeStamp (16.67)
    fakeEpochMs += 500;
    mockCtx.operations.length = 0;
    const frame1 = rafQueue.shift();
    frame1.cb(16.67);

    assert.strictEqual(telestrator.getStrokeCount(), 1, 'Stroke should still be alive halfway through fade');
    const midStrokeOps = mockCtx.operations.filter((op) => op.op === 'stroke');
    assert.ok(midStrokeOps.length >= 2, 'Should render outer halo + core beam');
    assert.ok(midStrokeOps[0].globalAlpha > 0.2 && midStrokeOps[0].globalAlpha < 0.8,
      `Expected smooth decayed alpha around ~0.38, got ${midStrokeOps[0].globalAlpha}`);
    assert.strictEqual(rafQueue.length, 1, 'rAF loop should continue while stroke is fading');

    // Advance past fadeDurationMs (1050ms total)
    fakeEpochMs += 550;
    const frame2 = rafQueue.shift();
    frame2.cb(33.33);

    assert.strictEqual(telestrator.getStrokeCount(), 0, 'Stroke should be pruned once faded out');
    assert.strictEqual(rafQueue.length, 0, 'rAF loop MUST stop once all strokes fade out');

    telestrator.destroy();
  });

  it('uses computed light-theme --telestrator-core color for inner stroke beam and setTransform on resize', () => {
    const { mockDoc, mockWindow, mockCtx, bodyEl } = createMockEnvironment({
      manualRaf: true,
      getComputedStyle: () => ({
        getPropertyValue: (prop) => {
          if (prop === '--telestrator-color') return '#69499C';
          if (prop === '--telestrator-core') return '#1B1C2B';
          return '';
        }
      })
    });
    const mockDispatcher = { subscribe: () => () => {} };

    const telestrator = attachTelestrator(mockDispatcher, bodyEl, {
      document: mockDoc,
      window: mockWindow,
      fadeDurationMs: 0
    });

    const canvas = bodyEl.querySelector('#telestrator-canvas');
    telestrator.enable();

    canvas.dispatchEvent({ type: 'pointerdown', clientX: 50, clientY: 50 });
    canvas.dispatchEvent({ type: 'pointermove', clientX: 90, clientY: 90 });

    const strokes = mockCtx.operations.filter((op) => op.op === 'stroke');
    assert.ok(strokes.some((s) => s.strokeStyle === '#1B1C2B'), 'Inner core beam should use computed light-theme ink');

    mockCtx.operations.length = 0;
    mockWindow.dispatchEvent({ type: 'resize' });
    assert.ok(mockCtx.operations.some((op) => op.op === 'setTransform' && op.a === 2 && op.d === 2));
    assert.ok(mockCtx.operations.some((op) => op.op === 'stroke'), 'Resize should re-render active strokes');

    telestrator.destroy();
  });

  it('coordinates mutual exclusion with Laser Spotlight via uiCoordinator', () => {
    const { mockDoc, mockWindow, bodyEl } = createMockEnvironment({ manualRaf: true });
    const uiCoordinator = createUICoordinator();
    const mockDispatcher = { subscribe: () => () => {} };

    const telestrator = attachTelestrator(mockDispatcher, bodyEl, {
      document: mockDoc,
      window: mockWindow,
      uiCoordinator
    });
    const laser = attachLaserPointer(mockDispatcher, bodyEl, {
      document: mockDoc,
      window: mockWindow,
      uiCoordinator
    });

    telestrator.enable();
    assert.strictEqual(telestrator.isActive(), true);
    assert.strictEqual(laser.isEnabled(), false);

    // Activating Laser must automatically deactivate Telestrator
    laser.enable();
    assert.strictEqual(laser.isEnabled(), true);
    assert.strictEqual(telestrator.isActive(), false);

    // Activating Telestrator must automatically deactivate Laser
    telestrator.enable();
    assert.strictEqual(telestrator.isActive(), true);
    assert.strictEqual(laser.isEnabled(), false);

    telestrator.destroy();
    laser.destroy();
  });

  it('captures drawing strokes and renders glowing line with bezier smoothing and fading decay', (t, done) => {
    const { mockDoc, mockWindow, mockCtx, bodyEl } = createMockEnvironment();
    const mockDispatcher = { subscribe: () => () => {} };

    const telestrator = attachTelestrator(mockDispatcher, bodyEl, {
      document: mockDoc,
      window: mockWindow,
      fadeDurationMs: 500,
      strokeWidth: 4
    });

    const canvas = bodyEl.querySelector('#telestrator-canvas');
    telestrator.enable();

    canvas.dispatchEvent({ type: 'pointerdown', clientX: 100, clientY: 100 });
    canvas.dispatchEvent({ type: 'pointermove', clientX: 150, clientY: 120 });
    canvas.dispatchEvent({ type: 'pointermove', clientX: 200, clientY: 180 });
    canvas.dispatchEvent({ type: 'pointerup', clientX: 200, clientY: 180 });

    setTimeout(() => {
      try {
        const hasBezier = mockCtx.operations.some((op) => op.op === 'quadraticCurveTo');
        const hasStroke = mockCtx.operations.some((op) => op.op === 'stroke');
        const hasGlow = mockCtx.operations.some((op) => op.op === 'stroke' && op.shadowBlur > 0);
        assert.ok(hasBezier, 'Should render with quadratic bezier curve');
        assert.ok(hasStroke, 'Should call stroke');
        assert.ok(hasGlow, 'Should render glowing outer halo with shadowBlur');
        telestrator.destroy();
        done();
      } catch (err) {
        telestrator.destroy();
        done(err);
      }
    }, 40);
  });

  it('clears drawings immediately on COMMAND_CLEAR_TELESTRATOR feedback event or clear() call', () => {
    const { mockDoc, mockWindow, mockCtx, bodyEl } = createMockEnvironment({ manualRaf: true });
    let subscriber = null;
    const mockDispatcher = {
      subscribe: (fn) => {
        subscriber = fn;
        return () => {};
      }
    };

    const telestrator = attachTelestrator(mockDispatcher, bodyEl, {
      document: mockDoc,
      window: mockWindow
    });

    const canvas = bodyEl.querySelector('#telestrator-canvas');
    telestrator.enable();

    canvas.dispatchEvent({ type: 'pointerdown', clientX: 50, clientY: 50 });
    canvas.dispatchEvent({ type: 'pointermove', clientX: 80, clientY: 80 });
    canvas.dispatchEvent({ type: 'pointerup' });

    assert.strictEqual(telestrator.getStrokeCount(), 1);

    subscriber({ feedback: { clearTelestrator: true } });
    assert.strictEqual(telestrator.getStrokeCount(), 0);
    assert.ok(mockCtx.operations.some((op) => op.op === 'clearRect'));

    telestrator.destroy();
  });

  it('switches accent attribute between MAIN and DETOUR mode', () => {
    const { mockDoc, mockWindow, bodyEl } = createMockEnvironment({ manualRaf: true });
    let subscriber = null;
    const mockDispatcher = {
      subscribe: (fn) => {
        subscriber = fn;
        return () => {};
      }
    };

    const telestrator = attachTelestrator(mockDispatcher, bodyEl, {
      document: mockDoc,
      window: mockWindow
    });

    const canvas = bodyEl.querySelector('#telestrator-canvas');

    subscriber({ mode: MODE_DETOUR, z: 2 });
    assert.strictEqual(canvas.getAttribute('data-mode'), 'DETOUR');

    subscriber({ mode: MODE_MAIN, z: 0 });
    assert.strictEqual(canvas.getAttribute('data-mode'), 'MAIN');

    telestrator.destroy();
  });

  it('cleans up elements, timers, and event listeners on destroy', () => {
    const { mockDoc, mockWindow, bodyEl, docListeners } = createMockEnvironment({ manualRaf: true });
    let unsubscribed = false;
    const mockDispatcher = {
      subscribe: () => () => {
        unsubscribed = true;
      }
    };

    const telestrator = attachTelestrator(mockDispatcher, bodyEl, {
      document: mockDoc,
      window: mockWindow
    });

    assert.ok(bodyEl.querySelector('#telestrator-canvas'));
    assert.ok(bodyEl.querySelector('#telestrator-pointer'));

    telestrator.destroy();

    assert.strictEqual(unsubscribed, true);
    assert.strictEqual(docListeners.get('pointermove')?.size || 0, 0);
    assert.strictEqual(bodyEl.querySelector('#telestrator-canvas'), null);
    assert.strictEqual(bodyEl.querySelector('#telestrator-pointer'), null);
  });
});
