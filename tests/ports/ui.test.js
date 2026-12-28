/**
 * @file ui.test.js
 * @description Unit tests for UI & Overlay Coordination Port (src/ports/ui.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createUICoordinator } from '../../src/ports/ui.js';

describe('UI & Overlay Coordination Port (src/ports/ui.js)', () => {
  it('enforces mutual exclusion between exclusive overlays and tracks deck input suspension', () => {
    const ui = createUICoordinator();
    assert.strictEqual(ui.isOverlayOpen(), false);
    assert.strictEqual(ui.isInputSuspended(), false);

    ui.openOverlay('map');
    assert.strictEqual(ui.isOverlayOpen('map'), true);
    assert.strictEqual(ui.getActiveOverlay(), 'map');
    assert.strictEqual(ui.isInputSuspended(), true);

    // Opening menu automatically closes exclusive map overlay
    ui.openOverlay('menu');
    assert.strictEqual(ui.isOverlayOpen('menu'), true);
    assert.strictEqual(ui.isOverlayOpen('map'), false);
    assert.strictEqual(ui.getActiveOverlay(), 'menu');

    assert.strictEqual(ui.closeTopOverlay(), 'menu');
    assert.strictEqual(ui.isOverlayOpen(), false);
    assert.strictEqual(ui.isInputSuspended(), false);
  });

  it('enforces exclusive tool groups (laser vs telestrator)', () => {
    const ui = createUICoordinator();

    ui.setToolActive('laser', true, { exclusiveGroup: 'pointer' });
    assert.strictEqual(ui.isToolActive('laser'), true);
    assert.strictEqual(ui.isToolActive('telestrator'), false);

    ui.setToolActive('telestrator', true, { exclusiveGroup: 'pointer' });
    assert.strictEqual(ui.isToolActive('telestrator'), true);
    assert.strictEqual(ui.isToolActive('laser'), false);

    assert.strictEqual(ui.toggleTool('telestrator', { exclusiveGroup: 'pointer' }), false);
    assert.strictEqual(ui.isToolActive('telestrator'), false);
    assert.strictEqual(ui.hasActiveTool(), false);

    ui.setToolActive('laser', true, { exclusiveGroup: 'pointer' });
    ui.setToolActive('notes', true, { exclusiveGroup: 'aux' });
    assert.strictEqual(ui.hasActiveTool(), true);
    assert.strictEqual(ui.hasActiveTool('pointer'), true);
    assert.strictEqual(ui.hasActiveTool('aux'), true);

    assert.deepStrictEqual(ui.deactivateAllTools('pointer'), ['laser']);
    assert.strictEqual(ui.isToolActive('laser'), false);
    assert.strictEqual(ui.isToolActive('notes'), true);
    assert.strictEqual(ui.hasActiveTool('pointer'), false);
    assert.strictEqual(ui.hasActiveTool(), true);

    assert.deepStrictEqual(ui.deactivateAllTools(), ['notes']);
    assert.strictEqual(ui.hasActiveTool(), false);
    assert.deepStrictEqual(ui.deactivateAllTools(), []);
  });

  it('manages flags and notifies subscribers with error isolation', () => {
    const snapshots = [];
    const ui = createUICoordinator({ onError: () => {} });
    ui.subscribe((snap) => snapshots.push(snap.type));

    ui.setFlag('hudVisible', false);
    assert.strictEqual(ui.getFlag('hudVisible'), false);
    assert.deepStrictEqual(snapshots, ['hydrate', 'flag:change']);
  });

  it('normalizes trimmed overlay, tool, and flag IDs consistently', () => {
    const ui = createUICoordinator();
    assert.strictEqual(ui.toggleOverlay(' menu '), true);
    assert.strictEqual(ui.isOverlayOpen(' menu '), true);
    assert.strictEqual(ui.toggleOverlay(' menu '), false);
    assert.strictEqual(ui.isOverlayOpen('menu'), false);

    assert.strictEqual(ui.toggleTool(' laser '), true);
    assert.strictEqual(ui.isToolActive(' laser '), true);
    assert.strictEqual(ui.toggleTool(' laser '), false);

    ui.setFlag(' hudVisible ', true);
    assert.strictEqual(ui.getFlag('hudVisible'), true);
  });
});
