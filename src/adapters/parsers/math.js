/**
 * @file math.js
 * @description LaTeX Math Rendering Adapter for paraslides.
 *
 * Scans slide content for inline ($...$) and display ($$...$$) LaTeX math equations.
 * Delegates to KaTeX (`globalThis.katex`) or a custom `options.renderer` when available,
 * and falls back to styled semantic HTML markup when no external math engine is loaded.
 *
 * Pure JavaScript ES module with zero mandatory runtime dependencies.
 */

const IGNORED_SELECTOR = 'script, style, pre, code, .math-inline, .math-display';
const IGNORED_TAGS = new Set(['SCRIPT', 'STYLE', 'PRE', 'CODE']);

/**
 * Escapes HTML attribute characters for safe data-latex embedding.
 * @private
 * @param {string} str
 * @returns {string}
 */
function escapeAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Default fallback renderer when KaTeX or a custom renderer is not present.
 * Wraps math in semantic spans/divs with data attributes and raw code tags.
 *
 * @param {string} latex - Raw LaTeX formula.
 * @param {{ displayMode: boolean }} context - Context options.
 * @returns {string} HTML markup.
 */
export function defaultMathRenderer(latex, { displayMode = false } = {}) {
  const safeLatex = escapeAttr(latex.trim());
  if (displayMode) {
    return `<div class="math-display" data-latex="${safeLatex}"><code class="latex-raw">\\[ ${safeLatex} \\]</code></div>`;
  }
  return `<span class="math-inline" data-latex="${safeLatex}"><code class="latex-raw">\\( ${safeLatex} \\)</code></span>`;
}

/**
 * Resolves active math rendering function based on options or browser globals.
 *
 * @private
 * @param {object} [options={}] - Options.
 * @returns {(latex: string, context: { displayMode: boolean }) => string}
 */
function resolveRenderer(options = {}) {
  if (typeof options.renderer === 'function') {
    return options.renderer;
  }

  // Check KaTeX global
  if (typeof globalThis !== 'undefined' && globalThis.katex && typeof globalThis.katex.renderToString === 'function') {
    return (latex, { displayMode }) => {
      try {
        return globalThis.katex.renderToString(latex, {
          displayMode,
          throwOnError: false,
          trust: false
        });
      } catch (err) {
        return defaultMathRenderer(latex, { displayMode });
      }
    };
  }

  return defaultMathRenderer;
}

/**
 * Extracts all math expressions from a text string.
 *
 * @param {string} text - Input text.
 * @returns {Array<{ type: 'display'|'inline', latex: string, raw: string, start: number, end: number }>}
 */
export function extractMath(text) {
  if (typeof text !== 'string') return [];

  const results = [];
  let i = 0;
  const len = text.length;

  while (i < len) {
    // Skip any escaped character pair (handles \$ as well as \\$ where \\ is an escaped backslash)
    if (text[i] === '\\' && i + 1 < len) {
      i += 2;
      continue;
    }

    // Check display math $$...$$
    if (text[i] === '$' && i + 1 < len && text[i + 1] === '$') {
      const start = i;
      let closing = -1;
      for (let j = i + 2; j < len - 1; j++) {
        if (text[j] === '\\') {
          j++; // skip escaped character (handles \$$ and \\)
          continue;
        }
        if (text[j] === '$' && text[j + 1] === '$') {
          closing = j;
          break;
        }
      }

      if (closing !== -1 && closing > i + 2) {
        const latex = text.substring(i + 2, closing);
        const raw = text.substring(start, closing + 2);
        results.push({
          type: 'display',
          latex,
          raw,
          start,
          end: closing + 2
        });
        i = closing + 2;
        continue;
      }

      // Unclosed $$ (or empty $$$$): advance past both $ instead of falling through to inline $
      i += 2;
      continue;
    }

    // Check inline math $...$
    if (text[i] === '$') {
      const start = i;
      // Find closing $ (not preceded by \)
      let closing = -1;
      for (let j = i + 1; j < len; j++) {
        if (text[j] === '\\') {
          j++; // skip escaped char
          continue;
        }
        if (text[j] === '$') {
          // Avoid matching empty $$ or colliding with a display-math opener $$
          if (j === start + 1 || (j + 1 < len && text[j + 1] === '$')) break;
          closing = j;
          break;
        }
        if (text[j] === '\n') {
          // Inline math must not cross multiple lines
          break;
        }
      }

      if (closing !== -1) {
        const latex = text.substring(i + 1, closing);
        const charAfterClosing = closing + 1 < len ? text[closing + 1] : '';
        // Reject whitespace-padded $ and currency false positives ($50-$100, $10/$20)
        if (!/^\s/.test(latex) && !/\s$/.test(latex) && !/\d/.test(charAfterClosing)) {
          const raw = text.substring(start, closing + 1);
          results.push({
            type: 'inline',
            latex,
            raw,
            start,
            end: closing + 1
          });
          i = closing + 1;
          continue;
        }
      }
    }

    i++;
  }

  return results;
}

/**
 * Replaces inline and display LaTeX math equations with rendered HTML.
 *
 * @param {string} text - Input text or HTML snippet.
 * @param {object} [options={}] - Options (e.g. renderer).
 * @returns {string} Text with math replaced by rendered HTML.
 */
export function renderMathInText(text, options = {}) {
  if (typeof text !== 'string') return '';

  const mathBlocks = extractMath(text);
  if (mathBlocks.length === 0) return text;

  const renderer = resolveRenderer(options);
  let result = '';
  let lastIndex = 0;

  for (const block of mathBlocks) {
    result += text.substring(lastIndex, block.start);
    const rendered = renderer(block.latex, { displayMode: block.type === 'display' });
    result += rendered;
    lastIndex = block.end;
  }

  result += text.substring(lastIndex);
  return result;
}

/**
 * Determines whether a DOM node resides inside an ignored element
 * (`script, style, pre, code, .math-inline, .math-display`).
 * Uses `.closest()` when available with an ancestor walk fallback for mock DOMs.
 *
 * @private
 * @param {Node} node
 * @param {Element} stopAt
 * @returns {boolean}
 */
function isInsideIgnoredElement(node, stopAt) {
  let current = node.parentElement || node.parentNode;
  if (!current) return false;

  if (typeof current.closest === 'function') {
    const match = current.closest(IGNORED_SELECTOR);
    if (!match) return false;
    if (stopAt && typeof stopAt.contains === 'function') {
      return match === stopAt || stopAt.contains(match);
    }
    return true;
  }

  while (current && current !== stopAt) {
    const tag = (current.tagName || '').toUpperCase();
    if (IGNORED_TAGS.has(tag)) return true;
    if (
      current.classList?.contains('math-inline') ||
      current.classList?.contains('math-display')
    ) {
      return true;
    }
    if (
      typeof current.className === 'string' &&
      /(^|\s)(math-inline|math-display)($|\s)/.test(current.className)
    ) {
      return true;
    }
    current = current.parentElement || current.parentNode;
  }

  return false;
}

/**
 * Collects eligible TextNodes inside a slide element.
 *
 * @private
 * @param {Element} slide
 * @param {Document|object|null} doc
 * @returns {Array<Node>}
 */
function collectEligibleTextNodes(slide, doc) {
  const textNodes = [];

  if (doc && typeof doc.createTreeWalker === 'function') {
    const walker = doc.createTreeWalker(slide, 4 /* NodeFilter.SHOW_TEXT */, null);
    let currentNode = walker.nextNode();
    while (currentNode) {
      if (
        !isInsideIgnoredElement(currentNode, slide) &&
        currentNode.nodeValue &&
        currentNode.nodeValue.includes('$')
      ) {
        textNodes.push(currentNode);
      }
      currentNode = walker.nextNode();
    }
    return textNodes;
  }

  // Fallback recursive traversal over childNodes for mock DOMs without TreeWalker
  function walk(node) {
    const children = node.childNodes || node.children;
    if (!children) return;
    for (const child of children) {
      if (child.nodeType === 3) {
        if (
          !isInsideIgnoredElement(child, slide) &&
          child.nodeValue &&
          child.nodeValue.includes('$')
        ) {
          textNodes.push(child);
        }
      } else if (child.nodeType === 1) {
        walk(child);
      }
    }
  }

  walk(slide);
  return textNodes;
}

/**
 * Parses a single rendered math HTML fragment and inserts its nodes before `anchorNode`.
 *
 * @private
 * @param {Document|object} doc
 * @param {Node} parent
 * @param {Node} anchorNode
 * @param {string} renderedHtml
 */
function insertMathFragment(doc, parent, anchorNode, renderedHtml) {
  const template = typeof doc.createElement === 'function' ? doc.createElement('template') : null;
  if (template && template.content && typeof template.content === 'object') {
    template.innerHTML = renderedHtml;
    while (template.content.firstChild) {
      parent.insertBefore(template.content.firstChild, anchorNode);
    }
    return;
  }

  const tempSpan = doc.createElement('span');
  tempSpan.innerHTML = renderedHtml;
  while (tempSpan.firstChild) {
    parent.insertBefore(tempSpan.firstChild, anchorNode);
  }
}

/**
 * In-place DOM Math Adapter.
 * Scans slide elements inside a root deck element and safely renders LaTeX formulas
 * in text nodes without parsing non-math text as HTML.
 *
 * @param {Element} rootElement - Root DOM element (e.g. #deck).
 * @param {object} [options={}] - Options forwarded to math renderer (`renderer`, `document`).
 */
export function attachMathToDOM(rootElement, options = {}) {
  if (!rootElement || typeof rootElement.querySelectorAll !== 'function') {
    return;
  }

  const doc = options.document
    || rootElement.ownerDocument
    || (typeof document !== 'undefined' ? document : null);

  if (!doc || typeof doc.createTextNode !== 'function' || typeof doc.createElement !== 'function') {
    return;
  }

  const renderer = resolveRenderer(options);
  const slideElements = new Set(rootElement.querySelectorAll('.slide, article'));

  for (const slide of slideElements) {
    const textNodes = collectEligibleTextNodes(slide, doc);

    for (const node of textNodes) {
      const text = node.nodeValue;
      const parent = node.parentNode;
      if (!text || !parent) continue;

      const mathBlocks = extractMath(text);
      if (mathBlocks.length === 0) continue;

      let lastIndex = 0;
      for (const block of mathBlocks) {
        if (block.start > lastIndex) {
          parent.insertBefore(doc.createTextNode(text.substring(lastIndex, block.start)), node);
        }

        const renderedHtml = renderer(block.latex, {
          displayMode: block.type === 'display'
        });
        insertMathFragment(doc, parent, node, renderedHtml);

        lastIndex = block.end;
      }

      if (lastIndex < text.length) {
        parent.insertBefore(doc.createTextNode(text.substring(lastIndex)), node);
      }

      parent.removeChild(node);
    }
  }
}

export default {
  extractMath,
  renderMathInText,
  defaultMathRenderer,
  attachMathToDOM
};
