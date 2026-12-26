/**
 * @file key-sequence.test.js
 * @description Unit tests for Pure Key Sequence & Count Prefix Buffer (src/adapters/input/key-sequence.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createKeySequenceBuffer } from '../../src/adapters/input/key-sequence.js';

function createFakeTimers() {
  let nextId = 1;
  const active = new Map();
  let scheduledCount = 0;
  let clearedCount = 0;

  return {
    setTimeoutFn(fn, ms) {
      const id = nextId++;
      scheduledCount++;
      active.set(id, { fn, ms });
      return id;
    },
    clearTimeoutFn(id) {
      if (active.delete(id)) {
        clearedCount++;
      }
    },
    flushAll() {
      const entries = Array.from(active.entries());
      active.clear();
      for (const [, entry] of entries) {
        entry.fn();
      }
    },
    get activeCount() {
      return active.size;
    },
    get scheduledCount() {
      return scheduledCount;
    },
    get clearedCount() {
      return clearedCount;
    }
  };
}

describe('Key Sequence Buffer (src/adapters/input/key-sequence.js)', () => {
  it('starts empty and inactive', () => {
    const timers = createFakeTimers();
    const buf = createKeySequenceBuffer({
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn
    });

    assert.strictEqual(buf.getCount(), 0);
    assert.strictEqual(buf.getPendingKey(), null);
    assert.strictEqual(buf.hasCount(), false);
    assert.strictEqual(buf.isActive(), false);
    assert.strictEqual(timers.activeCount, 0);
  });

  it('rejects leading 0 and non-digit inputs, accepts 1-9 and subsequent 0-9', () => {
    const timers = createFakeTimers();
    const buf = createKeySequenceBuffer({
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn
    });

    assert.strictEqual(buf.pushDigit('0'), false);
    assert.strictEqual(buf.pushDigit('a'), false);
    assert.strictEqual(buf.pushDigit('12'), false);
    assert.strictEqual(buf.pushDigit(''), false);
    assert.strictEqual(buf.pushDigit(null), false);
    assert.strictEqual(buf.hasCount(), false);

    assert.strictEqual(buf.pushDigit('2'), true);
    assert.strictEqual(buf.getCount(), 2);
    assert.strictEqual(buf.hasCount(), true);
    assert.strictEqual(buf.isActive(), true);

    assert.strictEqual(buf.pushDigit('0'), true);
    assert.strictEqual(buf.getCount(), 20);

    assert.strictEqual(buf.pushDigit(5), true);
    // Default maxCount is 100 -> 205 clamps to 100
    assert.strictEqual(buf.getCount(), 100);

    buf.destroy();
  });

  it('clamps huge counts to maxCount (DoS protection)', () => {
    const timers = createFakeTimers();
    const buf = createKeySequenceBuffer({
      maxCount: 50,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn
    });

    for (const d of '99999999') {
      assert.strictEqual(buf.pushDigit(d), true);
    }

    assert.strictEqual(buf.getCount(), 50);
    buf.destroy();
  });

  it('manages pending sequence keys while preserving count prefix (e.g. 5gg)', () => {
    const timers = createFakeTimers();
    const buf = createKeySequenceBuffer({
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn
    });

    buf.pushDigit('5');
    assert.strictEqual(buf.setPendingKey('g'), true);
    assert.strictEqual(buf.getCount(), 5);
    assert.strictEqual(buf.getPendingKey(), 'g');
    assert.strictEqual(buf.isActive(), true);

    // Pushing a new digit clears pendingKey
    buf.pushDigit('2');
    assert.strictEqual(buf.getPendingKey(), null);
    assert.strictEqual(buf.getCount(), 52);

    // Setting pending key to null clears it
    buf.setPendingKey('g');
    buf.setPendingKey(null);
    assert.strictEqual(buf.getPendingKey(), null);
    assert.strictEqual(buf.getCount(), 52);

    buf.destroy();
  });

  it('auto-resets on timeout and invokes onTimeout callback', () => {
    const timers = createFakeTimers();
    let timedOut = 0;
    const buf = createKeySequenceBuffer({
      timeoutMs: 1500,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      onTimeout: () => { timedOut++; }
    });

    buf.pushDigit('3');
    buf.setPendingKey('g');
    assert.strictEqual(timers.activeCount, 1);

    timers.flushAll();

    assert.strictEqual(timedOut, 1);
    assert.strictEqual(buf.getCount(), 0);
    assert.strictEqual(buf.getPendingKey(), null);
    assert.strictEqual(buf.isActive(), false);
    assert.strictEqual(timers.activeCount, 0);
  });

  it('disables timers when timeoutMs is 0', () => {
    const timers = createFakeTimers();
    const buf = createKeySequenceBuffer({
      timeoutMs: 0,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn
    });

    buf.pushDigit('4');
    buf.setPendingKey('g');
    assert.strictEqual(timers.scheduledCount, 0);
    assert.strictEqual(buf.getCount(), 4);
    assert.strictEqual(buf.getPendingKey(), 'g');

    buf.destroy();
  });

  it('clears pending timers on reset() and destroy(), and ignores input after destroy()', () => {
    const timers = createFakeTimers();
    const buf = createKeySequenceBuffer({
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn
    });

    buf.pushDigit('7');
    assert.strictEqual(timers.activeCount, 1);

    buf.reset();
    assert.strictEqual(timers.activeCount, 0);
    assert.strictEqual(buf.isActive(), false);

    buf.setPendingKey('g');
    assert.strictEqual(timers.activeCount, 1);

    buf.destroy();
    assert.strictEqual(timers.activeCount, 0);
    assert.strictEqual(buf.isActive(), false);

    // Subsequent mutations after destroy are ignored without scheduling timers
    assert.strictEqual(buf.pushDigit('3'), false);
    assert.strictEqual(buf.setPendingKey('g'), false);
    assert.strictEqual(timers.activeCount, 0);
  });
});
