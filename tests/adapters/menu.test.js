/**
 * @file menu.test.js
 * @description Unit tests for Unified Modular Command/Settings Menu Adapter (src/adapters/render/menu.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  attachMenu,
  injectMenuStyles,
  MENU_BASE_STYLES,
  createThemesPanel,
  createActionsPanel,
  createHelpPanel
} from '../../src/adapters/render/menu.js';
import { createDeckTopology } from '../../src/core/model.js';
import {
  createCommandDispatcher,
  COMMAND_TOGGLE_MENU,
  COMMAND_TOGGLE_HELP,
  COMMAND_TOGGLE_MAP,
  COMMAND_TOGGLE_HUD,
  COMMAND_TOGGLE_LASER,
  COMMAND_TOGGLE_TELESTRATOR,
  COMMAND_CLEAR_TELESTRATOR,
  COMMAND_TOGGLE_FULLSCREEN,
  COMMAND_TOGGLE_ORB
} from '../../src/ports/input.js';
import { createThemeManager } from '../../src/ports/theme.js';
import { createUICoordinator } from '../../src/ports/ui.js';
import { createMockDeck } from '../fixtures/deck-fixture.js';
import { createMockElement } from '../fixtures/mock-dom.js';

function createMockEnv() {
  const winListeners = new Map();
  const headEl = createMockElement('head');
  const bodyEl = createMockElement('body');
  let activeElement = null;

  const mockWindow = {
    addEventListener(type, handler) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(handler);
    },
    removeEventListener(type, handler) {
      winListeners.get(type)?.delete(handler);
    },
    dispatchEvent(event) {
      const type = typeof event === 'string' ? event : event?.type;
      const set = winListeners.get(type);
      if (set) {
        for (const h of [...set]) h(event);
      }
    }
  };

  const mockDoc = {
    head: headEl,
    body: bodyEl,
    defaultView: mockWindow,
    get activeElement() {
      return activeElement;
    },
    set activeElement(v) {
      activeElement = v;
    },
    getElementById(id) {
      return headEl.querySelector(`#${id}`) || bodyEl.querySelector(`#${id}`);
    },
    createElement(tag) {
      const el = createMockElement(tag);
      el.value = '';
      el.style = {
        _props: new Map(),
        setProperty(k, v) {
          this._props.set(k, String(v));
        },
        getPropertyValue(k) {
          return this._props.get(k) || '';
        }
      };
      el.focus = () => {
        activeElement = el;
      };
      return el;
    }
  };

  return { mockDoc, mockWindow, headEl, bodyEl, winListeners };
}

describe('Unified Modular Command/Settings Menu Adapter (src/adapters/render/menu.js)', () => {
  const topology = createDeckTopology(createMockDeck());

  it('exports layered zero-hardcoded-color stylesheet and injects once', () => {
    assert.ok(MENU_BASE_STYLES.includes('@layer paraslides-base'));
    assert.ok(MENU_BASE_STYLES.includes('#paraslides-menu'));
    assert.ok(MENU_BASE_STYLES.includes('var(--z-menu, 2500)'));
    assert.ok(MENU_BASE_STYLES.includes('prefers-reduced-motion: reduce'));
    assert.strictEqual(/#[0-9a-f]{3,8}\b/i.test(MENU_BASE_STYLES), false, 'MENU_BASE_STYLES must have zero hardcoded hex colors');
    assert.strictEqual(/rgba?\(/i.test(MENU_BASE_STYLES), false, 'MENU_BASE_STYLES must have zero hardcoded rgba() colors');

    const { mockDoc, headEl } = createMockEnv();
    const s1 = injectMenuStyles(mockDoc);
    const s2 = injectMenuStyles(mockDoc);
    assert.ok(s1);
    assert.strictEqual(s1, s2);
    assert.strictEqual(headEl.children.length, 1);
  });

  it('opens and closes on COMMAND_TOGGLE_MENU, Escape, and backdrop click with focus restoration', () => {
    const { mockDoc, mockWindow, bodyEl } = createMockEnv();
    const dispatcher = createCommandDispatcher(topology);
    const uiCoordinator = createUICoordinator();
    const themeManager = createThemeManager();

    let focusRestored = false;
    mockDoc.activeElement = { focus: () => { focusRestored = true; } };

    const menu = attachMenu(dispatcher, {
      container: bodyEl,
      documentRef: mockDoc,
      windowRef: mockWindow,
      themeManager,
      uiCoordinator
    });

    const el = menu.getElement();
    assert.strictEqual(el.id, 'paraslides-menu');
    assert.strictEqual(el.getAttribute('role'), 'dialog');
    assert.strictEqual(el.getAttribute('aria-modal'), 'true');
    assert.strictEqual(el.getAttribute('aria-hidden'), 'true');
    assert.strictEqual(el.getAttribute('data-paraslides-ui'), 'true');
    assert.strictEqual(menu.isOpen(), false);

    // Toggle open via COMMAND_TOGGLE_MENU
    dispatcher.dispatch(COMMAND_TOGGLE_MENU);
    assert.strictEqual(menu.isOpen(), true);
    assert.strictEqual(el.getAttribute('aria-hidden'), 'false');
    assert.strictEqual(uiCoordinator.isOverlayOpen('menu'), true);
    assert.strictEqual(uiCoordinator.isInputSuspended(), true);

    // Close via Escape restores focus
    mockWindow.dispatchEvent({
      type: 'keydown',
      key: 'Escape',
      preventDefault() {},
      stopImmediatePropagation() {}
    });
    assert.strictEqual(menu.isOpen(), false);
    assert.strictEqual(el.getAttribute('aria-hidden'), 'true');
    assert.strictEqual(uiCoordinator.isOverlayOpen('menu'), false);
    assert.strictEqual(focusRestored, true);

    // Open and close via backdrop click
    menu.open();
    assert.strictEqual(menu.isOpen(), true);
    el.dispatchEvent({ type: 'click', target: el });
    assert.strictEqual(menu.isOpen(), false);

    // Exclusive overlay coordination: opening 'map' closes 'menu'
    menu.open();
    assert.strictEqual(menu.isOpen(), true);
    uiCoordinator.openOverlay('map');
    assert.strictEqual(menu.isOpen(), false);

    menu.destroy();
  });

  it('renders Themes panel with Auto, 4-swatch theme cards, badges, selection, reset, and live re-render', () => {
    const { mockDoc, mockWindow, bodyEl } = createMockEnv();
    const dispatcher = createCommandDispatcher(topology);
    const themeManager = createThemeManager({ active: 'albedo-umbra' });

    const menu = attachMenu(dispatcher, {
      container: bodyEl,
      documentRef: mockDoc,
      windowRef: mockWindow,
      themeManager
    });

    menu.open('themes');
    const el = menu.getElement();

    // Auto (System) button
    const autoBtn = el.querySelector('.paraslides-theme-auto-btn');
    assert.ok(autoBtn);
    assert.strictEqual(autoBtn.getAttribute('aria-pressed'), 'false');

    // 4 built-in Albedo themes rendered
    const cards = el.querySelectorAll('.paraslides-theme-card');
    assert.strictEqual(cards.length, 4);

    // Each card has 4 color swatch dots, label, mode badge, source badge
    const umbraCard = cards.find((c) => c.getAttribute('data-theme-id') === 'albedo-umbra');
    assert.ok(umbraCard);
    assert.strictEqual(umbraCard.querySelectorAll('.paraslides-theme-swatch').length, 4);
    assert.strictEqual(umbraCard.querySelector('.paraslides-theme-label').textContent, 'Albedo Umbra');
    assert.strictEqual(umbraCard.querySelector('.paraslides-theme-mode-badge').textContent, 'dark');
    assert.strictEqual(umbraCard.querySelector('.paraslides-theme-source-badge').textContent, 'albedo');
    assert.strictEqual(umbraCard.querySelector('.paraslides-theme-check').textContent, '✓');

    // Click Antumbra (light theme) to switch immediately
    const antumbraCard = cards.find((c) => c.getAttribute('data-theme-id') === 'albedo-antumbra');
    assert.ok(antumbraCard);
    antumbraCard.click();
    assert.strictEqual(themeManager.getActiveThemeId(), 'albedo-antumbra');

    // Auto re-rendered with checkmark on Antumbra
    const updatedAntumbra = el.querySelectorAll('.paraslides-theme-card')
      .find((c) => c.getAttribute('data-theme-id') === 'albedo-antumbra');
    assert.strictEqual(updatedAntumbra.querySelector('.paraslides-theme-check').textContent, '✓');

    // Keyboard Enter selects Corona
    const coronaCard = el.querySelectorAll('.paraslides-theme-card')
      .find((c) => c.getAttribute('data-theme-id') === 'albedo-corona');
    coronaCard.dispatchEvent({ type: 'keydown', key: 'Enter', preventDefault() {}, stopPropagation() {} });
    assert.strictEqual(themeManager.getActiveThemeId(), 'albedo-corona');

    // Select Auto (System)
    el.querySelector('.paraslides-theme-auto-btn').click();
    assert.strictEqual(themeManager.getRequestedThemeId(), 'auto');
    assert.strictEqual(el.querySelector('.paraslides-theme-auto-btn').getAttribute('aria-pressed'), 'true');

    // Reset to Default
    el.querySelector('.paraslides-theme-reset-btn').click();
    assert.strictEqual(themeManager.getActiveThemeId(), 'albedo-umbra');

    // Live re-render when a new custom theme is registered
    themeManager.registerTheme({
      id: 'my-solar',
      label: 'My Solar',
      mode: 'light',
      source: 'custom',
      tokens: { '--bg-main': '#fdf6e3', '--accent-main': '#268bd2' }
    });
    const refreshedCards = el.querySelectorAll('.paraslides-theme-card');
    assert.strictEqual(refreshedCards.length, 5);
    const solarCard = refreshedCards.find((c) => c.getAttribute('data-theme-id') === 'my-solar');
    assert.strictEqual(solarCard.querySelector('.paraslides-theme-source-badge').textContent, 'custom');

    // Roving keyboard navigation inside Themes panel body (ArrowRight / l moves between theme cards)
    const themeCards = el.querySelectorAll('.paraslides-theme-card');
    themeCards[0].focus();
    mockWindow.dispatchEvent({ type: 'keydown', key: 'ArrowRight', preventDefault() {}, stopImmediatePropagation() {} });
    assert.strictEqual(mockDoc.activeElement, themeCards[1]);
    assert.strictEqual(el.querySelector('.paraslides-menu-body').getAttribute('data-active-panel'), 'themes');

    menu.destroy();
  });

  it('supports inline remote theme loading when allowRemoteThemes is enabled', async () => {
    const { mockDoc, mockWindow, bodyEl } = createMockEnv();
    const dispatcher = createCommandDispatcher(topology);
    const themeManager = createThemeManager();

    themeManager.registerLoader('github', async (spec) => {
      if (spec.includes('bad')) throw new Error('Repository not found');
      return [{
        id: 'gh-eclipse',
        label: 'GH Eclipse',
        mode: 'dark',
        source: 'github:demo/eclipse',
        tokens: { '--bg-main': '#0e0e18', '--accent-main': '#ff77aa' }
      }];
    });

    const menu = attachMenu(dispatcher, {
      container: bodyEl,
      documentRef: mockDoc,
      windowRef: mockWindow,
      themeManager,
      allowRemoteThemes: true
    });

    menu.open('themes');
    const el = menu.getElement();

    const input = el.querySelector('.paraslides-theme-remote-input');
    const loadBtn = el.querySelector('.paraslides-theme-remote-btn');
    assert.ok(input);
    assert.ok(loadBtn);

    // Load a valid remote GitHub theme
    input.value = 'github:demo/eclipse';
    loadBtn.click();
    await new Promise((r) => setTimeout(r, 10));

    assert.strictEqual(themeManager.hasTheme('gh-eclipse'), true);
    const ghCard = el.querySelectorAll('.paraslides-theme-card')
      .find((c) => c.getAttribute('data-theme-id') === 'gh-eclipse');
    assert.ok(ghCard);
    assert.strictEqual(ghCard.querySelector('.paraslides-theme-source-badge').textContent, 'github');

    // Error feedback on failed load
    const input2 = el.querySelector('.paraslides-theme-remote-input');
    const loadBtn2 = el.querySelector('.paraslides-theme-remote-btn');
    input2.value = 'github:demo/bad';
    loadBtn2.click();
    await new Promise((r) => setTimeout(r, 10));

    const status = el.querySelector('.paraslides-theme-remote-status');
    assert.strictEqual(status.getAttribute('data-state'), 'error');
    assert.ok(status.textContent.includes('Repository not found'));

    menu.destroy();
  });

  it('renders Actions panel dispatching commands and controlling printAdapter modes', () => {
    const { mockDoc, mockWindow, bodyEl } = createMockEnv();
    const dispatcher = createCommandDispatcher(topology);
    const dispatched = [];
    const origDispatch = dispatcher.dispatch;
    const wrappedDispatcher = {
      ...dispatcher,
      dispatch(cmd) {
        dispatched.push(typeof cmd === 'object' ? cmd.type : cmd);
        return origDispatch(cmd);
      }
    };

    let printMode = 'interleaved';
    let printed = false;
    const mockPrintAdapter = {
      getPrintMode: () => printMode,
      setPrintMode: (m) => { printMode = m; },
      print: () => { printed = true; }
    };

    const menu = attachMenu(wrappedDispatcher, {
      container: bodyEl,
      documentRef: mockDoc,
      windowRef: mockWindow,
      printAdapter: mockPrintAdapter,
      defaultPanel: 'actions'
    });

    menu.open();
    const el = menu.getElement();

    const actionButtons = el.querySelectorAll('.paraslides-action-btn');
    const findCmdBtn = (cmd) => actionButtons.find((b) => b.getAttribute('data-command') === cmd);

    // Verify no duplicate shortcut text in action labels
    const mapBtn = findCmdBtn(COMMAND_TOGGLE_MAP);
    assert.strictEqual(mapBtn.querySelector('.paraslides-action-label').textContent, 'Overview Map');
    assert.strictEqual(mapBtn.querySelector('.paraslides-action-key').textContent, 'm');

    findCmdBtn(COMMAND_TOGGLE_HUD).click();
    assert.strictEqual(menu.isOpen(), true);
    findCmdBtn(COMMAND_TOGGLE_ORB).click();
    findCmdBtn(COMMAND_CLEAR_TELESTRATOR).click();

    // Visual/tool actions auto-close menu so presenter immediately sees the slide/tool
    findCmdBtn(COMMAND_TOGGLE_LASER).click();
    assert.strictEqual(menu.isOpen(), false);

    menu.open('actions');
    el.querySelectorAll('.paraslides-action-btn').find((b) => b.getAttribute('data-command') === COMMAND_TOGGLE_TELESTRATOR).click();
    assert.strictEqual(menu.isOpen(), false);

    menu.open('actions');
    el.querySelectorAll('.paraslides-action-btn').find((b) => b.getAttribute('data-command') === COMMAND_TOGGLE_FULLSCREEN).click();
    assert.strictEqual(menu.isOpen(), false);

    menu.open('actions');
    el.querySelectorAll('.paraslides-action-btn').find((b) => b.getAttribute('data-command') === COMMAND_TOGGLE_MAP).click();
    assert.strictEqual(menu.isOpen(), false);

    assert.deepStrictEqual(dispatched, [
      COMMAND_TOGGLE_HUD,
      COMMAND_TOGGLE_ORB,
      COMMAND_CLEAR_TELESTRATOR,
      COMMAND_TOGGLE_LASER,
      COMMAND_TOGGLE_TELESTRATOR,
      COMMAND_TOGGLE_FULLSCREEN,
      COMMAND_TOGGLE_MAP
    ]);

    // Reopen and test print mode buttons
    menu.open('actions');
    const appendixBtn = el.querySelectorAll('.paraslides-print-mode-btn')
      .find((b) => b.getAttribute('data-print-mode') === 'appendix');
    assert.ok(appendixBtn);
    appendixBtn.click();
    assert.strictEqual(printMode, 'appendix');

    const printTrigger = el.querySelector('.paraslides-print-trigger-btn');
    assert.ok(printTrigger);
    printTrigger.click();
    assert.strictEqual(printed, true);
    assert.strictEqual(menu.isOpen(), false);

    // Toggle menu closed with 'M' and ':' shortcuts
    menu.open('themes');
    mockWindow.dispatchEvent({ type: 'keydown', key: 'M', preventDefault() {}, stopImmediatePropagation() {} });
    assert.strictEqual(menu.isOpen(), false);

    menu.open('themes');
    mockWindow.dispatchEvent({ type: 'keydown', key: ':', preventDefault() {}, stopImmediatePropagation() {} });
    assert.strictEqual(menu.isOpen(), false);

    // Roving keyboard navigation inside Actions panel body
    menu.open('actions');
    const actionBtns = el.querySelectorAll('.paraslides-action-btn');
    actionBtns[0].focus();
    mockWindow.dispatchEvent({ type: 'keydown', key: 'ArrowRight', preventDefault() {}, stopImmediatePropagation() {} });
    assert.strictEqual(mockDoc.activeElement, actionBtns[1]);
    assert.strictEqual(el.querySelector('.paraslides-menu-body').getAttribute('data-active-panel'), 'actions');

    menu.destroy();
  });

  it('supports pluggable panel registration, ordering, ArrowLeft/ArrowRight tab switching, and unregisterPanel', () => {
    const { mockDoc, mockWindow, bodyEl } = createMockEnv();
    const dispatcher = createCommandDispatcher(topology);

    const menu = attachMenu(dispatcher, {
      container: bodyEl,
      documentRef: mockDoc,
      windowRef: mockWindow
    });

    let openCount = 0;
    let closeCount = 0;
    const unregister = menu.registerPanel({
      id: 'shortcuts',
      label: 'Shortcuts',
      order: 15,
      render(panelContainer, ctx) {
        const note = ctx.document.createElement('p');
        note.classList.add('custom-shortcuts-note');
        note.textContent = 'Custom shortcuts panel';
        panelContainer.appendChild(note);
      },
      onOpen: () => { openCount++; },
      onClose: () => { closeCount++; }
    });

    // Sorted by order: themes (10), shortcuts (15), actions (20), help (30)
    assert.deepStrictEqual(menu.getPanels().map((p) => p.id), ['themes', 'shortcuts', 'actions', 'help']);

    menu.open('themes');
    // ArrowRight moves from themes -> shortcuts
    mockWindow.dispatchEvent({
      type: 'keydown',
      key: 'ArrowRight',
      preventDefault() {},
      stopImmediatePropagation() {}
    });
    assert.strictEqual(openCount, 1);
    assert.ok(menu.getElement().querySelector('.custom-shortcuts-note'));

    // ArrowRight moves from shortcuts -> actions
    mockWindow.dispatchEvent({
      type: 'keydown',
      key: 'ArrowRight',
      preventDefault() {},
      stopImmediatePropagation() {}
    });
    assert.strictEqual(closeCount, 1);
    assert.strictEqual(menu.getElement().querySelector('.paraslides-menu-body').getAttribute('data-active-panel'), 'actions');

    // ArrowLeft moves back to shortcuts
    mockWindow.dispatchEvent({
      type: 'keydown',
      key: 'ArrowLeft',
      preventDefault() {},
      stopImmediatePropagation() {}
    });
    assert.strictEqual(openCount, 2);

    // Unregister removes custom panel and falls back cleanly
    assert.strictEqual(unregister(), true);
    assert.deepStrictEqual(menu.getPanels().map((p) => p.id), ['themes', 'actions', 'help']);
    assert.strictEqual(menu.unregisterPanel('nonexistent'), false);

    menu.destroy();
    assert.strictEqual(bodyEl.querySelector('#paraslides-menu'), null);
  });

  it('opens Help cheat sheet panel on COMMAND_TOGGLE_HELP and toggles cleanly with ?', () => {
    const { mockDoc, mockWindow, bodyEl } = createMockEnv();
    const dispatcher = createCommandDispatcher(topology);
    const themeManager = createThemeManager({ active: 'albedo-umbra' });

    const menu = attachMenu(dispatcher, {
      container: bodyEl,
      documentRef: mockDoc,
      windowRef: mockWindow,
      themeManager,
      config: { navigation: { continuousWrap: false, verticalMemory: 'sectionMemory' }, print: { mode: 'appendix' } }
    });

    dispatcher.dispatch(COMMAND_TOGGLE_HELP);
    assert.strictEqual(menu.isOpen(), true);
    assert.strictEqual(menu.getElement().querySelector('.paraslides-menu-body').getAttribute('data-active-panel'), 'help');
    assert.ok(menu.getElement().querySelectorAll('.paraslides-help-group').length >= 4);
    assert.ok(menu.getElement().querySelectorAll('.paraslides-help-option-pill').some((p) => p.textContent.includes('Wrap: off')));

    // Jump button switches to Themes tab
    const themesJump = menu.getElement().querySelector('[data-jump-panel="themes"]');
    assert.ok(themesJump);
    themesJump.click();
    assert.strictEqual(menu.getElement().querySelector('.paraslides-menu-body').getAttribute('data-active-panel'), 'themes');

    // Pressing '?' while on Themes jumps back to Help; pressing '?' on Help closes Menu
    mockWindow.dispatchEvent({ type: 'keydown', key: '?', preventDefault() {}, stopImmediatePropagation() {} });
    assert.strictEqual(menu.isOpen(), true);
    assert.strictEqual(menu.getElement().querySelector('.paraslides-menu-body').getAttribute('data-active-panel'), 'help');

    mockWindow.dispatchEvent({ type: 'keydown', key: '?', preventDefault() {}, stopImmediatePropagation() {} });
    assert.strictEqual(menu.isOpen(), false);

    menu.destroy();
  });

  it('exports createThemesPanel, createActionsPanel, and createHelpPanel factories directly', () => {
    const tPanel = createThemesPanel();
    const aPanel = createActionsPanel();
    const hPanel = createHelpPanel();
    assert.strictEqual(tPanel.id, 'themes');
    assert.strictEqual(typeof tPanel.render, 'function');
    assert.strictEqual(aPanel.id, 'actions');
    assert.strictEqual(typeof aPanel.render, 'function');
    assert.strictEqual(hPanel.id, 'help');
    assert.strictEqual(typeof hPanel.render, 'function');
  });
});
