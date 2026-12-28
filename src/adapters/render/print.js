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

/**
 * Base print stylesheet conforming to HTML_SCHEMA.md.
 * Flattens absolute 3D viewport coordinates into sequential print pages,
 * suppresses all interactive paraslides overlays, implements appendix layout,
 * and enforces crisp light-paper contrast across code, kbd, cards, and math.
 *
 * @constant {string}
 */
export const PRINT_BASE_STYLES = `
@media print {
  @page {
    size: landscape;
    margin: 0;
  }

  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
    color: #131420 !important;
    font-size: 14pt !important;
    width: 100% !important;
    height: auto !important;
    overflow: visible !important;
  }

  /* Flatten presentation viewport */
  #deck {
    position: static !important;
    width: 100% !important;
    height: auto !important;
    overflow: visible !important;
    perspective: none !important;
    transform: none !important;
    background: #ffffff !important;
    color: #131420 !important;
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

  /* Every slide occupies one full printed page without clipping tall content */
  .slide {
    position: relative !important;
    width: 100vw !important;
    min-height: 100vh !important;
    height: auto !important;
    box-sizing: border-box !important;
    opacity: 1 !important;
    visibility: visible !important;
    pointer-events: auto !important;
    transform: none !important;
    display: flex !important;
    flex-direction: column !important;
    justify-content: center !important;
    align-items: center !important;
    padding: 2.5rem 4rem !important;
    background: #ffffff !important;
    color: #131420 !important;
    page-break-after: always !important;
    page-break-inside: avoid !important;
    break-after: page !important;
    break-inside: avoid !important;
  }

  #deck > .deck-section:last-of-type > .deck-page:last-of-type > .slide:last-of-type,
  #deck > .paraslides-print-appendix > .slide:last-of-type {
    page-break-after: auto !important;
    break-after: auto !important;
  }

  /* Light-paper contrast overrides for typography, code, math, cards, and keys */
  .slide h1, .slide h2, .slide h3, .slide h4 {
    color: #131420 !important;
  }

  .slide p, .slide li {
    color: #2c2f45 !important;
  }

  .slide kbd {
    background: #f0eee9 !important;
    color: #131420 !important;
    border: 1px solid #858482 !important;
    box-shadow: none !important;
  }

  .slide pre,
  .slide pre code {
    white-space: pre-wrap !important;
    overflow-wrap: anywhere !important;
    overflow: visible !important;
  }

  .slide pre,
  .slide code {
    background: #f6f4f0 !important;
    color: #131420 !important;
    border-color: #c6c2ba !important;
  }

  .slide .math-formula {
    color: #131420 !important;
    background: transparent !important;
  }

  .slide .card {
    background: #faf9f5 !important;
    color: #131420 !important;
    border: 1px solid #c6c2ba !important;
    box-shadow: none !important;
  }

  /* Mode: main-only hides all detour slides */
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
    border-left: 4px solid var(--accent-detour, #9B4922) !important;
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
    border-left: 4px solid var(--accent-detour, #9B4922) !important;
  }

  /* Detour indicator badge on print */
  .slide.slide-detour::before {
    content: "[Detour Slide]";
    position: absolute;
    top: 2rem;
    right: 2rem;
    font-family: monospace;
    font-size: 0.8rem;
    color: var(--accent-detour, #9B4922);
    border: 1px solid var(--accent-detour, #9B4922);
    padding: 0.2rem 0.5rem;
    border-radius: 4px;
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
  .slide.slide-main.has-detour::after {
    display: none !important;
    visibility: hidden !important;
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

    for (const slide of detours) {
      const parent = slide.parentNode || slide.parentElement || null;
      let nextSibling = slide.nextSibling || null;
      if (!nextSibling && parent && Array.isArray(parent.children)) {
        const idx = parent.children.indexOf(slide);
        if (idx !== -1 && idx + 1 < parent.children.length) {
          nextSibling = parent.children[idx + 1];
        }
      }
      movedDetours.push({ node: slide, parent, nextSibling });
      slide.setAttribute?.('data-appendix-slide', 'true');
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

  // Initialize attribute
  setPrintMode(currentMode);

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
    root.removeAttribute?.('data-is-printing');
  }

  return {
    setPrintMode,
    getPrintMode,
    print,
    destroy
  };
}

export default attachPrintAdapter;
