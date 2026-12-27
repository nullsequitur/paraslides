/**
 * @file core-ports-regressions.test.js
 * @description Regression & extensibility tests for Core & Ports fixes.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDeckTopology, isBrandedTopology } from '../../src/core/model.js';
import { createInitialState, updateCoordinates, resetDetourMemory, MODE_MAIN, MODE_DETOUR } from '../../src/core/state.js';
import {
  COMMAND_MOVE_LEFT,
  COMMAND_MOVE_RIGHT,
  COMMAND_MOVE_UP,
  COMMAND_MOVE_DOWN,
  COMMAND_ENTER_DETOUR,
  COMMAND_RESET_DETOUR_MEMORY,
  COMMAND_JUMP_END,
  COMMAND_JUMP_ROW,
  COMMAND_NEXT_SLIDE,
  COMMAND_NAVIGATE_TO,
  COMMAND_TOGGLE_MENU,
  processCommand,
  computeCapabilities,
  buildStatePayload
} from '../../src/core/navigator.js';
import {
  createDefaultConfig,
  validateConfig,
  mergeConfig,
  registerConfigSection
} from '../../src/core/config.js';
import { createCommandDispatcher, COMMANDS } from '../../src/ports/input.js';
import { isValidStatePayload, createSubscriberRegistry } from '../../src/ports/output.js';
import { serializeToJSON, isValidTopology } from '../../src/ports/serialization.js';
import { createMockDeck, createMockSections } from '../fixtures/deck-fixture.js';

describe('Core & Ports Bug Fixes & Extensibility Regressions', () => {
  const topology = createDeckTopology(createMockSections());

  it('model validates detour elements and preserves deck-level metadata', () => {
    assert.throws(
      () => createDeckTopology([{ pages: [{ id: 'p0', detours: [null] }] }]),
      TypeError
    );
    const withMeta = createDeckTopology({ title: 'My Deck', sections: createMockSections() });
    assert.strictEqual(withMeta.title, 'My Deck');
    assert.strictEqual(isBrandedTopology(withMeta), true);
    assert.strictEqual(isValidTopology({ sections: [{ pages: [null] }] }), false);
  });

  it('resetDetourMemory preserves desiredX/isStickyEol and rejects single-axis args', () => {
    let s = createInitialState(topology);
    s = updateCoordinates(s, { y: 1, x: 2, z: 0, desiredX: 2, isStickyEol: true }, topology);
    const reset = resetDetourMemory(s, 1, 1);
    assert.strictEqual(reset.desiredX, 2);
    assert.strictEqual(reset.isStickyEol, true);
    assert.throws(() => resetDetourMemory(s, 1), TypeError);
  });

  it('config rejects NaN/Infinity/arrays and supports registerConfigSection', () => {
    const cfg = createDefaultConfig();
    cfg.cursorAutoHide.delayMs = Number.NaN;
    cfg.laserPointer.size = Number.POSITIVE_INFINITY;
    cfg.navigation.countTimeoutMs = -5;
    const v = validateConfig(cfg);
    assert.strictEqual(v.isValid, false);
    assert.ok(v.errors.length >= 3);

    const merged = mergeConfig(null, {
      cursorAutoHide: { delayMs: Number.NaN },
      laserPointer: { size: Number.POSITIVE_INFINITY },
      navigation: { continuousWrap: false, countTimeoutMs: 750, verticalMemory: 'sectionMemory' },
      theme: { active: 'albedo-antumbra', allowRemote: true },
      customPlugin: { foo: 'bar' }
    });
    assert.strictEqual(merged.cursorAutoHide.delayMs, 2500);
    assert.strictEqual(merged.laserPointer.size, 9);
    assert.strictEqual(merged.navigation.continuousWrap, false);
    assert.strictEqual(merged.navigation.countTimeoutMs, 750);
    assert.strictEqual(merged.navigation.verticalMemory, 'sectionMemory');
    assert.strictEqual(merged.theme.active, 'albedo-antumbra');
    assert.strictEqual(merged.customPlugin.foo, 'bar');

    const unreg = registerConfigSection('timer', { durationMin: 15 });
    try {
      const defWithTimer = createDefaultConfig();
      assert.strictEqual(defWithTimer.timer.durationMin, 15);
    } finally {
      unreg();
    }
  });

  it('navigator honors continuousWrap: false and verticalMemory: sectionMemory', () => {
    const s0 = createInitialState(topology);
    // Section 0 has 2 pages (x=0, x=1)
    const s1 = processCommand(topology, s0, COMMAND_MOVE_RIGHT, { continuousWrap: false }).state;
    assert.strictEqual(s1.y, 0);
    assert.strictEqual(s1.x, 1);

    // At xMax with continuousWrap: false -> strict stop (no wrap to section 1)
    const s2 = processCommand(topology, s1, COMMAND_MOVE_RIGHT, { continuousWrap: false }).state;
    assert.strictEqual(s2.y, 0);
    assert.strictEqual(s2.x, 1);
    const caps = computeCapabilities(topology, s2, { continuousWrap: false });
    assert.strictEqual(caps.canMoveRight, false);
    assert.strictEqual(caps.willWrapNextSection, false);

    // Section memory strategy restores lastX[newY]
    const down = processCommand(topology, s1, COMMAND_MOVE_DOWN, { verticalMemory: 'sectionMemory' }).state;
    assert.strictEqual(down.y, 1);
    assert.strictEqual(down.x, 0); // lastX[1] was 0, not stickyColumn 1
    const up = processCommand(topology, down, COMMAND_MOVE_UP, { verticalMemory: 'sectionMemory' }).state;
    assert.strictEqual(up.y, 0);
    assert.strictEqual(up.x, 1); // lastX[0] restored
  });

  it('navigator guards COMMAND_JUMP_ROW NaN/float, JSON-safe desiredX on JUMP_END, and NEXT_SLIDE at deck end', () => {
    const s0 = createInitialState(topology);
    const nanRes = processCommand(topology, s0, { type: COMMAND_JUMP_ROW, targetY: Number.NaN });
    assert.strictEqual(nanRes.state, s0);

    const floatRes = processCommand(topology, s0, { type: COMMAND_JUMP_ROW, targetY: 1.9 });
    assert.strictEqual(floatRes.state.y, 1);

    const endRes = processCommand(topology, s0, COMMAND_JUMP_END);
    assert.strictEqual(Number.isFinite(endRes.state.desiredX), true);
    assert.strictEqual(endRes.state.isStickyEol, true);
    assert.strictEqual(JSON.parse(JSON.stringify(endRes.state)).desiredX, 1);

    // Final slide detour NEXT_SLIDE exits cleanly to z=0
    const singleDetourDeck = createDeckTopology([{ pages: [{ id: 'only', detours: [{ id: 'd1' }] }] }]);
    let ds = createInitialState(singleDetourDeck);
    ds = processCommand(singleDetourDeck, ds, COMMAND_ENTER_DETOUR).state;
    assert.strictEqual(ds.mode, MODE_DETOUR);
    const nextRes = processCommand(singleDetourDeck, ds, COMMAND_NEXT_SLIDE);
    assert.strictEqual(nextRes.state.mode, MODE_MAIN);
    assert.strictEqual(nextRes.state.z, 0);

    // Empty NAVIGATE_TO while in detour is a no-op
    const noopNav = processCommand(singleDetourDeck, ds, { type: COMMAND_NAVIGATE_TO });
    assert.strictEqual(noopNav.state, ds);

    // RESET_DETOUR_MEMORY & TOGGLE_MENU
    const menuRes = processCommand(topology, s0, COMMAND_TOGGLE_MENU);
    assert.strictEqual(menuRes.feedback.toggleMenu, true);

    const resetRes = processCommand(singleDetourDeck, ds, COMMAND_RESET_DETOUR_MEMORY);
    assert.strictEqual(resetRes.state.lastZ[0][0], 1);

    // RESET_DETOUR_MEMORY with { all: true } in DETOUR_MODE also jumps back to z = 1
    const multiDetour = createDeckTopology({
      sections: [{ pages: [{ id: 'p0', detours: [{ id: 'd1' }, { id: 'd2' }] }] }]
    });
    let ms = createInitialState(multiDetour);
    ms = processCommand(multiDetour, ms, COMMAND_ENTER_DETOUR).state;
    ms = processCommand(multiDetour, ms, COMMAND_MOVE_RIGHT).state;
    assert.strictEqual(ms.z, 2);
    const resetAllRes = processCommand(multiDetour, ms, { type: COMMAND_RESET_DETOUR_MEMORY, all: true });
    assert.strictEqual(resetAllRes.state.z, 1);
    assert.strictEqual(resetAllRes.state.lastZ[0][0], 1);

    // Feedback cannot overwrite core coordinates in buildStatePayload
    const safePayload = buildStatePayload(topology, s0, { y: 999, mode: 'HACKED' });
    assert.strictEqual(safePayload.y, 0);
    assert.strictEqual(safePayload.mode, MODE_MAIN);
  });

  it('ports/input brands raw deck, validates initialState, supports config/customCommands, and isolates subscriber errors', () => {
    const rawDeck = createMockDeck();
    const dispatcher = createCommandDispatcher(rawDeck, {
      config: { navigation: { continuousWrap: false } },
      onError: () => {}
    });

    // Mutating rawDeck externally must NOT affect dispatcher topology
    rawDeck.sections[0].pages.push({ id: 'injected' });
    assert.strictEqual(dispatcher.getTopology().sections[0].pages.length, 2);
    assert.strictEqual(COMMANDS.TOGGLE_MENU, 'TOGGLE_MENU');

    // Invalid initialState bounds rejected
    const badState = { y: 99, x: 0, z: 0, mode: MODE_MAIN, lastX: [0, 0, 0], lastZ: [[1, 1], [1, 1, 1], [1]] };
    assert.throws(() => createCommandDispatcher(topology, badState), RangeError);

    // Empty options object `{}` is treated as options bag, not invalid initialState
    const emptyOptsDispatcher = createCommandDispatcher(topology, {});
    assert.strictEqual(emptyOptsDispatcher.getState().y, 0);

    // Custom command registration + invalid state rejection
    dispatcher.registerCommand('CUSTOM_PING', (_top, state) => ({ state, feedback: { pinged: true } }));
    const pingRes = dispatcher.dispatch('CUSTOM_PING');
    assert.strictEqual(pingRes.feedback.pinged, true);

    dispatcher.registerCommand('CUSTOM_BAD_STATE', (_top, state) => ({ state: { ...state, y: 999 } }));
    assert.throws(() => dispatcher.dispatch('CUSTOM_BAD_STATE'), RangeError);

    // Subscriber error isolation & FIFO re-entrancy
    const received = [];
    dispatcher.subscribe((ev) => {
      if (ev.command === COMMAND_MOVE_RIGHT) throw new Error('broken-adapter');
    });
    dispatcher.subscribe((ev) => {
      if (ev.command) received.push(ev.command);
    });
    dispatcher.dispatch(COMMAND_MOVE_RIGHT);
    assert.deepStrictEqual(received, [COMMAND_MOVE_RIGHT]);

    // Output payload validation rejects DETOUR + canMoveUp:true and z > detourCount
    const valid = dispatcher.getPayload();
    assert.strictEqual(isValidStatePayload({ ...valid, z: 1, mode: MODE_DETOUR, isVerticalLocked: true, hasDetour: true, detourCount: 1, canMoveUp: true }), false);
    assert.strictEqual(isValidStatePayload({ ...valid, z: 3, mode: MODE_DETOUR, isVerticalLocked: true, hasDetour: true, detourCount: 1, canMoveUp: false, canMoveDown: false }), false);

    // serializeToJSON handles null options safely
    assert.ok(serializeToJSON(topology, null).includes('"sections"'));

    // Subscriber registry error isolation
    const errors = [];
    const reg = createSubscriberRegistry({ onError: (e) => errors.push(e) });
    let secondCalled = false;
    reg.subscribe(() => { throw new Error('fail-first'); });
    reg.subscribe(() => { secondCalled = true; });
    reg.notify({ ok: true });
    assert.strictEqual(secondCalled, true);
    assert.strictEqual(errors.length, 1);
  });
});
