/**
 * @file print.js
 * @description Print-to-PDF Outbound Adapter & Layout Flattening for paraslides.
 *
 * Provides static export fallbacks ensuring presentations can be printed
 * or exported to PDF via browser print (window.print() / Ctrl+P).
 *
 * Supports configurable flattening modes:
 * - 'main-only' (alias 'main'): Prints only primary slides (z = 0), omitting detour tracks.
 * - 'interleaved': Prints primary slides immediately followed by their attached detour slides.
 * - 'appendix': Prints all primary slides on the main track, followed by all detour slides in an appendix.
 *
 * Pure ES module with zero external runtime dependencies.
 */

/**
 * Print mode: Primary slides only (z = 0), hiding all detour slides.
 * @constant {string}
 */
export const PRINT_MODE_MAIN_ONLY = 'main-only';

/**
 * Print mode: Interleave each main slide immediately with its attached detour sequence.
 * @constant {string}
 */
export const PRINT_MODE_INTERLEAVED = 'interleaved';

/**
 * Print mode: Print all main track slides first, followed by detour appendix.
 * @constant {string}
 */
export const PRINT_MODE_APPENDIX = 'appendix';

/**
 * Frozen array of supported print mode identifiers.
 * @constant {ReadonlyArray<string>}
 */
export const PRINT_MODES = Object.freeze([
  PRINT_MODE_MAIN_ONLY,
  PRINT_MODE_INTERLEAVED,
  PRINT_MODE_APPENDIX
]);

export const PRINT_THEME_MATCH = 'theme';
export const PRINT_THEME_LIGHT = 'light';
export const PRINT_THEMES = Object.freeze([PRINT_THEME_MATCH, PRINT_THEME_LIGHT]);

/**
 * Base print stylesheet conforming to HTML_SCHEMA.md.
 * Flattens absolute 3D viewport coordinates into sequential print pages,
 * suppresses all interactive paraslides overlays, implements appendix layout,
 * and enforces crisp light-paper contrast across code, kbd, cards, and math.
 *
 * @constant {string}
 */
export const PRINT_BASE_STYLES = `
@layer paraslides-base {
  @media print {
    @page {
      size: landscape;
      margin: 0;
    }

    html[data-print-theme="light"],
    html[data-print-theme="light"] [data-theme],
    #deck[data-print-theme="light"] {
      color-scheme: light;
      --bg-main: #FEFDFA;
      --fg-main: #131420;
      --bg-detour: #F6F4F1;
      --fg-detour: #131420;
      --fg-secondary: #2C2F45;
      --fg-muted: #54576D;
      --fg-dim: #6C6F84;
      --accent-main: #562E8B;
      --accent-detour: #984A16;
      --orb-color-main: #562E8B;
      --orb-color-detour: #984A16;
      --orb-color-section-end: #893B8C;
      --surface-card: #F6F4F1;
      --surface-panel: #EDECE7;
      --surface-hover: #D9D7D0;
      --border-subtle: #C8C5BD;
      --border-muted: #A9A7A1;
      --code-bg: #F6F4F1;
      --code-fg: #156A98;
      --syntax-type: #137568;
      --syntax-math: #802054;
    }

    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: var(--bg-main, #FEFDFA) !important;
      color: var(--fg-main, #131420) !important;
      font-size: 11pt !important;
      width: 100% !important;
      height: auto !important;
      overflow: visible !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    /* Flatten presentation viewport */
    #deck {
      position: static !important;
      width: 100% !important;
      height: auto !important;
      overflow: visible !important;
      perspective: none !important;
      transform: none !important;
      background: var(--bg-main, #FEFDFA) !important;
      color: var(--fg-main, #131420) !important;
    }

    /* Flatten sections and pages into regular block flow */
    .deck-section,
    .deck-page {
      position: static !important;
      width: 100% !important;
      height: auto !important;
      transform: none !important;
      visibility: visible !important;
      overflow: visible !important;
      display: block !important;
      page-break-inside: auto !important;
    }

    /* Every slide occupies one exact full-bleed landscape sheet with zero overflow/blank pages */
    .slide {
      position: relative !important;
      inset: auto !important;
      width: 100% !important;
      height: 100vh !important;
      max-height: 100vh !important;
      overflow: hidden !important;
      box-sizing: border-box !important;
      opacity: 1 !important;
      visibility: visible !important;
      pointer-events: auto !important;
      transform: none !important;
      filter: none !important;
      display: flex !important;
      flex-direction: column !important;
      justify-content: center !important;
      align-items: center !important;
      padding: 2rem 3.5rem !important;
      background: var(--bg-main, #FEFDFA) !important;
      color: var(--fg-main, #131420) !important;
      page-break-after: always !important;
      page-break-inside: avoid !important;
      break-after: page !important;
      break-inside: avoid !important;
    }

    .slide .split-layout {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr) !important;
      gap: 1.75rem !important;
    }

    .slide .key-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      gap: 0 1.75rem !important;
    }

    #deck > .deck-section:last-of-type > .deck-page:last-of-type > .slide:last-of-type,
    #deck[data-print-mode="main"] > .deck-section:last-of-type > .deck-page:last-of-type > .slide.slide-main,
    #deck[data-print-mode="main-only"] > .deck-section:last-of-type > .deck-page:last-of-type > .slide.slide-main,
    #deck > .paraslides-print-appendix > .slide:last-of-type {
      page-break-after: auto !important;
      break-after: auto !important;
    }

    #deck .slide.slide-main {
      --accent-current: var(--accent-main) !important;
      --fg-current: var(--fg-main) !important;
    }

    #deck .slide.slide-detour {
      background: var(--bg-detour, var(--bg-main)) !important;
      color: var(--fg-detour, var(--fg-main)) !important;
      --accent-current: var(--accent-detour) !important;
      --fg-current: var(--fg-detour, var(--fg-main)) !important;
    }

    .slide kbd {
      background: var(--surface-hover, #D9D7D0) !important;
      color: var(--fg-main, #131420) !important;
      border: 1px solid var(--border-muted, #A9A7A1) !important;
      box-shadow: none !important;
    }

    .slide pre,
    .slide pre code,
    .slide .axis-diagram {
      background: var(--code-bg, #F6F4F1) !important;
      color: var(--code-fg, var(--fg-main, #131420)) !important;
      border-color: var(--border-subtle, #C8C5BD) !important;
      white-space: pre-wrap !important;
      overflow-wrap: anywhere !important;
      overflow: visible !important;
    }

    .slide .math-formula {
      color: var(--fg-main, #131420) !important;
      background: var(--surface-card, transparent) !important;
    }

    .slide .card {
      background: var(--surface-card, #F6F4F1) !important;
      color: var(--fg-main, #131420) !important;
      border: 1px solid var(--border-subtle, #C8C5BD) !important;
      box-shadow: none !important;
    }

    /* Mode: main / main-only hides all detour slides */
    #deck[data-print-mode="main"] .slide.slide-detour,
    #deck[data-print-mode="main"] [data-z]:not([data-z="0"]),
    #deck[data-print-mode="main-only"] .slide.slide-detour,
    #deck[data-print-mode="main-only"] [data-z]:not([data-z="0"]) {
      display: none !important;
      visibility: hidden !important;
      page-break-after: avoid !important;
      break-after: avoid !important;
    }

    /* Mode: interleaved shows both main and detour slides in DOM order */
    #deck[data-print-mode="interleaved"] .slide.slide-detour {
      display: flex !important;
      visibility: visible !important;
      border-left: 4px solid var(--accent-detour, #984A16) !important;
    }

    /* Mode: appendix keeps normal block flow and relies on beforeprint/afterprint DOM grouping */
    #deck[data-print-mode="appendix"],
    #deck[data-print-mode="appendix"] .deck-section,
    #deck[data-print-mode="appendix"] .deck-page,
    #deck[data-print-mode="appendix"] .paraslides-print-appendix {
      display: block !important;
      visibility: visible !important;
    }

    #deck[data-print-mode="appendix"] .slide.slide-detour {
      display: flex !important;
      visibility: visible !important;
      border-left: 4px solid var(--accent-detour, #984A16) !important;
    }

    #deck[data-print-mode="appendix"] .slide.slide-detour[data-appendix-section] .section-kicker {
      display: none !important;
    }

    #deck[data-print-mode="appendix"] .slide.slide-detour[data-appendix-section] .slide-content::before {
      content: attr(data-appendix-section);
      display: block;
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 0.8rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      margin-bottom: 0.65rem;
      color: var(--accent-detour, #984A16);
    }

    /* Hide ALL interactive paraslides UI chrome, overlays, and presenter tools during print */
    [data-paraslides-ui="true"],
    #hud,
    .paraslides-hud,
    #paraslides-map,
    .paraslides-map-overlay,
    #paraslides-menu,
    .paraslides-menu-overlay,
    #presenter-orb,
    .paraslides-presenter-orb,
    #laser-spotlight,
    .paraslides-laser-spotlight,
    #telestrator-canvas,
    .paraslides-telestrator-canvas,
    #telestrator-pointer,
    .paraslides-telestrator-pointer,
    .paraslides-extension-advisory,
    .paraslides-dock,
    .slide.slide-main.has-detour::after,
    .title-start,
    .slide-hint {
      display: none !important;
      visibility: hidden !important;
    }
  }
}
`.trim();

/**
 * Normalizes a print mode string (`'main'` alias maps to `'main-only'`).
 *
 * @private
 * @param {string} mode
 * @returns {string}
 */
function normalizePrintMode(mode) {
  if (mode === 'main') return PRINT_MODE_MAIN_ONLY;
  return mode;
}

/**
 * Injects the Print-to-PDF stylesheet into a target document head.
 *
 * @param {Document|object|null} [target] - Target document.
 * @returns {Element|null} The created or existing style element.
 */
export function injectPrintStyles(target = (typeof document !== 'undefined' ? document : null)) {
  if (!target || typeof target.createElement !== 'function') {
    return null;
  }
  const existing = target.getElementById ? target.getElementById('paraslides-print-styles') : null;
  if (existing) {
    return existing;
  }
  const styleEl = target.createElement('style');
  styleEl.id = 'paraslides-print-styles';
  styleEl.textContent = PRINT_BASE_STYLES;
  const head = target.head || (target.querySelector ? target.querySelector('head') : null) || target.body || target;
  if (head && typeof head.appendChild === 'function') {
    head.appendChild(styleEl);
  }
  return styleEl;
}

/**
 * Resolves a root container element from an Element, selector, or document.
 *
 * @private
 * @param {Element|string|null|undefined} input
 * @returns {Element|object}
 */
function resolveRoot(input) {
  let target = input;
  if (typeof target === 'string') {
    if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
      const found = document.querySelector(target);
      if (!found) {
        throw new TypeError(`No DOM element found matching selector "${target}".`);
      }
      target = found;
    } else {
      throw new TypeError(`Cannot resolve selector "${target}" without a global document.`);
    }
  }

  if (target === null || target === undefined) {
    if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
      target = document.querySelector('#deck') || document.body;
    }
  }

  if (!target || typeof target !== 'object') {
    throw new TypeError('Root element must be a valid DOM element or selector.');
  }

  return target;
}

/**
 * Creates a minimal fallback container element when `ownerDocument.createElement` is unavailable.
 *
 * @private
 * @param {string} tagName
 * @returns {object}
 */
function createSimpleElement(tagName) {
  const attrs = new Map();
  const classSet = new Set();
  const children = [];
  return {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    children,
    parentNode: null,
    parentElement: null,
    classList: {
      add(...tokens) {
        tokens.forEach((t) => classSet.add(String(t)));
        attrs.set('class', Array.from(classSet).join(' '));
      },
      remove(...tokens) {
        tokens.forEach((t) => classSet.delete(String(t)));
      },
      contains(t) {
        return classSet.has(String(t));
      }
    },
    setAttribute(k, v) {
      attrs.set(k, String(v));
    },
    getAttribute(k) {
      return attrs.has(k) ? attrs.get(k) : null;
    },
    removeAttribute(k) {
      attrs.delete(k);
    },
    appendChild(child) {
      if (child.parentNode && typeof child.parentNode.removeChild === 'function') {
        child.parentNode.removeChild(child);
      }
      child.parentNode = this;
      child.parentElement = this;
      children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx !== -1) {
        children.splice(idx, 1);
        child.parentNode = null;
        child.parentElement = null;
      }
      return child;
    }
  };
}

/**
 * Attaches the Print-to-PDF Layout Adapter to a presentation root element.
 *
 * @param {Element|string|object} [rootElement] - Presentation container (#deck).
 * @param {Window|object} [windowTarget] - Window object for listening to beforeprint/afterprint.
 * @param {object} [options={}] - Options.
 * @param {'main-only'|'main'|'interleaved'|'appendix'} [options.mode='interleaved'] - Initial flattening mode.
 * @param {Document|object} [options.document] - Document override.
 * @param {boolean} [options.injectStyles=false] - Whether to automatically inject PRINT_BASE_STYLES.
 * @param {() => void} [options.onBeforePrint] - Optional callback triggered before printing.
 * @param {() => void} [options.onAfterPrint] - Optional callback triggered after printing.
 * @returns {{
 *   setPrintMode: (mode: string) => void,
 *   getPrintMode: () => string,
 *   print: () => void,
 *   destroy: () => void
 * }}
 */
export function attachPrintAdapter(
  rootElement,
  windowTarget = (typeof window !== 'undefined' ? window : null),
  options = {}
) {
  const root = resolveRoot(rootElement);
  const doc = options.document || root.ownerDocument || (typeof document !== 'undefined' ? document : null);

  if (options.injectStyles) {
    injectPrintStyles(doc);
  }

  const normalizedInitial = normalizePrintMode(options.mode);
  let currentMode = PRINT_MODES.includes(normalizedInitial)
    ? normalizedInitial
    : PRINT_MODE_INTERLEAVED;
  let currentTheme = PRINT_THEMES.includes(options.printTheme)
    ? options.printTheme
    : PRINT_THEME_MATCH;

  let appendixContainer = null;
  let movedDetours = [];

  /**
   * Restores any detour slides moved to the temporary print appendix container
   * in reverse order so multi-detour sibling relationships remain intact.
   */
  function restoreAppendixLayout() {
    if (movedDetours.length > 0) {
      for (let i = movedDetours.length - 1; i >= 0; i--) {
        const { node, parent, nextSibling } = movedDetours[i];
        node.removeAttribute?.('data-appendix-slide');
        node.removeAttribute?.('data-appendix-section');
        const contentEl = node.querySelector?.('.slide-content');
        contentEl?.removeAttribute?.('data-appendix-section');
        if (parent) {
          if (typeof parent.insertBefore === 'function' && nextSibling && nextSibling.parentNode === parent) {
            parent.insertBefore(node, nextSibling);
          } else if (typeof parent.appendChild === 'function') {
            parent.appendChild(node);
          }
        }
      }
      movedDetours = [];
    }

    if (appendixContainer && appendixContainer.parentNode && typeof appendixContainer.parentNode.removeChild === 'function') {
      appendixContainer.parentNode.removeChild(appendixContainer);
    }
    appendixContainer = null;
  }

  /**
   * Moves detour slides into an appendix container at the end of `#deck` for `appendix` print mode.
   */
  function buildAppendixLayout() {
    restoreAppendixLayout();
    if (currentMode !== PRINT_MODE_APPENDIX) return;
    if (typeof root.querySelectorAll !== 'function' || typeof root.appendChild !== 'function') return;

    const detours = Array.from(root.querySelectorAll('.slide-detour'));
    if (detours.length === 0) return;

    appendixContainer = (doc && typeof doc.createElement === 'function')
      ? doc.createElement('section')
      : createSimpleElement('section');
    appendixContainer.classList?.add('deck-section', 'paraslides-print-appendix');
    appendixContainer.setAttribute?.('data-print-appendix', 'true');

    const sectionLetters = new Map();
    let letterIndex = 0;

    function resolveSectionTitle(slide) {
      let cur = slide.parentNode || slide.parentElement || null;
      while (cur && cur !== root) {
        if (cur.classList?.contains?.('deck-section')) {
          return cur.getAttribute?.('data-section-title') || '';
        }
        cur = cur.parentNode || cur.parentElement || null;
      }
      return '';
    }

    for (const slide of detours) {
      const parent = slide.parentNode || slide.parentElement || null;
      let nextSibling = slide.nextSibling || null;
      if (!nextSibling && parent && Array.isArray(parent.children)) {
        const idx = parent.children.indexOf(slide);
        if (idx !== -1 && idx + 1 < parent.children.length) {
          nextSibling = parent.children[idx + 1];
        }
      }
      const sectionTitle = resolveSectionTitle(slide);
      const sectionKey = sectionTitle || '__default__';
      if (!sectionLetters.has(sectionKey)) {
        const letter = String.fromCharCode(65 + (letterIndex % 26));
        letterIndex += 1;
        sectionLetters.set(sectionKey, sectionTitle ? `Appendix ${letter} · ${sectionTitle}` : `Appendix ${letter}`);
      }
      const appendixLabel = sectionLetters.get(sectionKey);

      movedDetours.push({ node: slide, parent, nextSibling });
      slide.setAttribute?.('data-appendix-slide', 'true');
      slide.setAttribute?.('data-appendix-section', appendixLabel);
      const contentEl = slide.querySelector?.('.slide-content');
      contentEl?.setAttribute?.('data-appendix-section', appendixLabel);
      appendixContainer.appendChild(slide);
    }

    root.appendChild(appendixContainer);
  }

  /**
   * Sets the active flattening print mode.
   *
   * @param {string} mode - 'main-only' | 'main' | 'interleaved' | 'appendix'.
   * @throws {TypeError} If mode is not recognized.
   */
  function setPrintMode(mode) {
    const normalized = normalizePrintMode(mode);
    if (!PRINT_MODES.includes(normalized)) {
      throw new TypeError(`Unknown print mode: "${mode}". Valid modes: ${PRINT_MODES.join(', ')}`);
    }
    currentMode = normalized;
    root.setAttribute?.('data-print-mode', currentMode);
  }

  /**
   * Returns the currently configured print flattening mode.
   * @returns {string}
   */
  function getPrintMode() {
    return currentMode;
  }

  /**
   * Sets the print color theme ('theme' preserves the active presentation theme; 'light' forces light paper).
   *
   * @param {'theme'|'light'} printTheme
   */
  function setPrintTheme(printTheme) {
    if (!PRINT_THEMES.includes(printTheme)) {
      throw new TypeError(`Unknown print theme: "${printTheme}". Valid themes: ${PRINT_THEMES.join(', ')}`);
    }
    currentTheme = printTheme;
    root.setAttribute?.('data-print-theme', currentTheme);
    doc?.documentElement?.setAttribute?.('data-print-theme', currentTheme);
  }

  function getPrintTheme() {
    return currentTheme;
  }

  // Initialize attributes
  setPrintMode(currentMode);
  setPrintTheme(currentTheme);

  function handleBeforePrint() {
    root.setAttribute?.('data-is-printing', 'true');
    if (currentMode === PRINT_MODE_APPENDIX) {
      buildAppendixLayout();
    }
    if (typeof options.onBeforePrint === 'function') {
      options.onBeforePrint();
    }
  }

  function handleAfterPrint() {
    restoreAppendixLayout();
    root.removeAttribute?.('data-is-printing');
    if (typeof options.onAfterPrint === 'function') {
      options.onAfterPrint();
    }
  }

  if (windowTarget && typeof windowTarget.addEventListener === 'function') {
    windowTarget.addEventListener('beforeprint', handleBeforePrint);
    windowTarget.addEventListener('afterprint', handleAfterPrint);
  }

  /**
   * Triggers the browser print dialog.
   */
  function print() {
    if (windowTarget && typeof windowTarget.print === 'function') {
      windowTarget.print();
    }
  }

  /**
   * Cleans up event listeners, temporary appendix nodes, and attributes.
   */
  function destroy() {
    restoreAppendixLayout();
    if (windowTarget && typeof windowTarget.removeEventListener === 'function') {
      windowTarget.removeEventListener('beforeprint', handleBeforePrint);
      windowTarget.removeEventListener('afterprint', handleAfterPrint);
    }
    root.removeAttribute?.('data-print-mode');
    root.removeAttribute?.('data-print-theme');
    doc?.documentElement?.removeAttribute?.('data-print-theme');
    root.removeAttribute?.('data-is-printing');
  }

  return {
    setPrintMode,
    getPrintMode,
    setPrintTheme,
    getPrintTheme,
    print,
    destroy
  };
}

export default attachPrintAdapter;
