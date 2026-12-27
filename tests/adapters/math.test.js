/**
 * @file math.test.js
 * @description Unit tests for Math Rendering Adapter (src/adapters/parsers/math.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  extractMath,
  renderMathInText,
  defaultMathRenderer,
  attachMathToDOM
} from '../../src/adapters/parsers/math.js';

/**
 * Lightweight DOM helper with real TextNode + fragment support for testing attachMathToDOM.
 */
function createMathTestDOM() {
  function makeTextNode(value) {
    return {
      nodeType: 3,
      nodeValue: String(value),
      parentNode: null,
      parentElement: null
    };
  }

  function makeElement(tagName, { className = '', withClosest = true } = {}) {
    const childNodes = [];
    const classes = new Set(className.split(/\s+/).filter(Boolean));

    const el = {
      nodeType: 1,
      tagName: tagName.toUpperCase(),
      className,
      childNodes,
      children: childNodes,
      parentNode: null,
      parentElement: null,
      classList: {
        contains: (c) => classes.has(c)
      },
      appendChild(child) {
        child.parentNode = el;
        child.parentElement = el;
        childNodes.push(child);
        return child;
      },
      insertBefore(newNode, refNode) {
        if (newNode.parentNode && newNode.parentNode.removeChild) {
          newNode.parentNode.removeChild(newNode);
        }
        newNode.parentNode = el;
        newNode.parentElement = el;
        const idx = childNodes.indexOf(refNode);
        if (idx === -1) {
          childNodes.push(newNode);
        } else {
          childNodes.splice(idx, 0, newNode);
        }
        return newNode;
      },
      removeChild(child) {
        const idx = childNodes.indexOf(child);
        if (idx !== -1) {
          childNodes.splice(idx, 1);
          child.parentNode = null;
          child.parentElement = null;
        }
        return child;
      },
      get firstChild() {
        return childNodes[0] || null;
      },
      querySelectorAll(sel) {
        const results = [];
        const parts = sel.split(',').map((s) => s.trim());
        function matches(node) {
          return parts.some((p) => {
            if (p.startsWith('.')) return node.classList?.contains(p.slice(1));
            return (node.tagName || '').toUpperCase() === p.toUpperCase();
          });
        }
        function walk(node) {
          for (const ch of node.childNodes) {
            if (ch.nodeType === 1) {
              if (matches(ch)) results.push(ch);
              walk(ch);
            }
          }
        }
        walk(el);
        return results;
      }
    };

    if (withClosest) {
      el.closest = function (selector) {
        const parts = selector.split(',').map((s) => s.trim());
        let cur = el;
        while (cur) {
          const hit = parts.some((p) => {
            if (p.startsWith('.')) return cur.classList?.contains(p.slice(1));
            return (cur.tagName || '').toUpperCase() === p.toUpperCase();
          });
          if (hit) return cur;
          cur = cur.parentElement || cur.parentNode;
        }
        return null;
      };
    }

    return el;
  }

  const parsedFragments = [];

  const mockDoc = {
    createTextNode: makeTextNode,
    createElement(tag) {
      const container = makeElement(tag);
      let rawHtml = '';
      Object.defineProperty(container, 'innerHTML', {
        get() {
          return rawHtml;
        },
        set(val) {
          rawHtml = String(val);
          parsedFragments.push(rawHtml);
          // Create a representative math wrapper element matching the rendered class
          const isDisplay = rawHtml.includes('math-display');
          const mathEl = makeElement(isDisplay ? 'div' : 'span', {
            className: isDisplay ? 'math-display' : 'math-inline'
          });
          mathEl.rawHtml = rawHtml;
          const codeEl = makeElement('code', { className: 'latex-raw' });
          codeEl.appendChild(makeTextNode(rawHtml));
          mathEl.appendChild(codeEl);
          container.appendChild(mathEl);
        }
      });
      return container;
    },
    createTreeWalker(root) {
      const flat = [];
      function collect(node) {
        for (const ch of node.childNodes) {
          if (ch.nodeType === 3) flat.push(ch);
          else if (ch.nodeType === 1) collect(ch);
        }
      }
      collect(root);
      let cursor = -1;
      return {
        nextNode() {
          cursor++;
          return cursor < flat.length ? flat[cursor] : null;
        }
      };
    }
  };

  return { makeTextNode, makeElement, mockDoc, parsedFragments };
}

describe('Math Rendering Adapter (src/adapters/parsers/math.js)', () => {
  describe('extractMath', () => {
    it('extracts inline math formulas', () => {
      const text = 'Einstein said $E = mc^2$ in 1905.';
      const matches = extractMath(text);

      assert.strictEqual(matches.length, 1);
      assert.strictEqual(matches[0].type, 'inline');
      assert.strictEqual(matches[0].latex, 'E = mc^2');
      assert.strictEqual(matches[0].raw, '$E = mc^2$');
    });

    it('extracts display math formulas', () => {
      const text = 'Maxwell equation:\n$$\\nabla \\times \\mathbf{B} = \\mu_0 \\mathbf{J}$$\nEnd.';
      const matches = extractMath(text);

      assert.strictEqual(matches.length, 1);
      assert.strictEqual(matches[0].type, 'display');
      assert.strictEqual(matches[0].latex, '\\nabla \\times \\mathbf{B} = \\mu_0 \\mathbf{J}');
      assert.strictEqual(matches[0].raw, '$$\\nabla \\times \\mathbf{B} = \\mu_0 \\mathbf{J}$$');
    });

    it('extracts both inline and display math in the same document', () => {
      const text = 'Formula $a^2 + b^2 = c^2$ followed by display: $$\\int_0^1 x dx = \\frac{1}{2}$$ and $x > 0$.';
      const matches = extractMath(text);

      assert.strictEqual(matches.length, 3);
      assert.strictEqual(matches[0].type, 'inline');
      assert.strictEqual(matches[0].latex, 'a^2 + b^2 = c^2');
      assert.strictEqual(matches[1].type, 'display');
      assert.strictEqual(matches[1].latex, '\\int_0^1 x dx = \\frac{1}{2}');
      assert.strictEqual(matches[2].type, 'inline');
      assert.strictEqual(matches[2].latex, 'x > 0');
    });

    it('ignores escaped dollar signs and returns empty on non-string inputs', () => {
      const text = 'Item price is \\$50 and tax is \\$5.';
      const matches = extractMath(text);
      assert.strictEqual(matches.length, 0);

      assert.deepStrictEqual(extractMath(null), []);
      assert.deepStrictEqual(extractMath(123), []);
    });

    it('handles unclosed $$ by advancing past both $ without matching inline $', () => {
      const unclosedOnly = 'Start $$x + y without closing';
      assert.deepStrictEqual(extractMath(unclosedOnly), []);

      const unclosedThenInline = 'Unclosed $$ here, then $a + b$ valid.';
      const matches = extractMath(unclosedThenInline);
      assert.strictEqual(matches.length, 1);
      assert.strictEqual(matches[0].type, 'inline');
      assert.strictEqual(matches[0].latex, 'a + b');
    });

    it('handles escaped \\$$ inside display math scanning', () => {
      const text = 'Display with escaped dollars: $$x + \\$$ + y$$ done.';
      const matches = extractMath(text);
      assert.strictEqual(matches.length, 1);
      assert.strictEqual(matches[0].type, 'display');
      assert.strictEqual(matches[0].latex, 'x + \\$$ + y');
    });

    it('rejects currency false positives like $50-$100 and $10/$20 while keeping real math', () => {
      assert.deepStrictEqual(extractMath('Budget is $50-$100 per user.'), []);
      assert.deepStrictEqual(extractMath('Rates: $10/$20 tiers.'), []);
      assert.deepStrictEqual(extractMath('Price from $50 to $100.'), []);
      assert.deepStrictEqual(extractMath('Spaces $ x + y $ ignored.'), []);

      const mixed = 'Costs $50-$100, formula $x + 1 = 2$.';
      const matches = extractMath(mixed);
      assert.strictEqual(matches.length, 1);
      assert.strictEqual(matches[0].latex, 'x + 1 = 2');

      // Double backslash before $ starts real math; currency before $$ does not swallow $$
      const doubleSlash = extractMath('Line break \\\\$x + y$');
      assert.strictEqual(doubleSlash.length, 1);
      assert.strictEqual(doubleSlash[0].latex, 'x + y');

      const currencyBeforeDisplay = extractMath('Cost is $5.00 ($$E=mc^2$$)');
      assert.strictEqual(currencyBeforeDisplay.length, 1);
      assert.strictEqual(currencyBeforeDisplay[0].type, 'display');
      assert.strictEqual(currencyBeforeDisplay[0].latex, 'E=mc^2');
    });
  });

  describe('defaultMathRenderer & renderMathInText', () => {
    it('renders fallback HTML tags with escaped data-latex attributes including single quotes', () => {
      const inline = defaultMathRenderer('E = mc^2', { displayMode: false });
      assert.ok(inline.includes('<span class="math-inline" data-latex="E = mc^2">'));
      assert.ok(inline.includes('\\( E = mc^2 \\)'));

      const display = defaultMathRenderer("f'(x) < g(x)", { displayMode: true });
      assert.ok(display.includes('<div class="math-display" data-latex="f&#39;(x) &lt; g(x)">'));
      assert.ok(display.includes('\\[ f&#39;(x) &lt; g(x) \\]'));
    });

    it('replaces math blocks in text using default renderer', () => {
      const text = 'Given $f(x) = x^2$, then $$f\'(x) = 2x$$.';
      const result = renderMathInText(text);

      assert.ok(result.includes('<span class="math-inline" data-latex="f(x) = x^2">'));
      assert.ok(result.includes('<div class="math-display" data-latex="f&#39;(x) = 2x">'));
    });

    it('supports custom pluggable renderer functions (e.g. KaTeX simulation)', () => {
      const customRenderer = (latex, { displayMode }) => {
        return `<katex mode="${displayMode ? 'block' : 'inline'}">${latex}</katex>`;
      };

      const text = 'Pythagoras: $a^2 + b^2 = c^2$';
      const result = renderMathInText(text, { renderer: customRenderer });

      assert.strictEqual(result, 'Pythagoras: <katex mode="inline">a^2 + b^2 = c^2</katex>');
    });

    it('returns original text unchanged when no math is present', () => {
      const text = 'Plain text without any dollar signs.';
      assert.strictEqual(renderMathInText(text), text);
      assert.strictEqual(renderMathInText(''), '');
    });
  });

  describe('attachMathToDOM', () => {
    it('splits TextNodes cleanly without parsing non-math HTML or corrupting < and >', () => {
      const { makeTextNode, makeElement, mockDoc, parsedFragments } = createMathTestDOM();
      const deck = makeElement('main');
      const slide = makeElement('article', { className: 'slide' });
      const p = makeElement('p');
      p.appendChild(makeTextNode('Check <img src=x onerror=alert(1)> and a < b with $x < y$ and c > d'));
      slide.appendChild(p);
      deck.appendChild(slide);

      attachMathToDOM(deck, { document: mockDoc });

      // Only the math fragment itself was parsed as HTML — NEVER the surrounding text!
      assert.strictEqual(parsedFragments.length, 1);
      assert.ok(!parsedFragments[0].includes('<img'));
      assert.ok(parsedFragments[0].includes('data-latex="x &lt; y"'));

      // Resulting children of <p>: TextNode, math span, TextNode
      assert.strictEqual(p.childNodes.length, 3);
      assert.strictEqual(p.childNodes[0].nodeType, 3);
      assert.strictEqual(p.childNodes[0].nodeValue, 'Check <img src=x onerror=alert(1)> and a < b with ');
      assert.strictEqual(p.childNodes[1].nodeType, 1);
      assert.ok(p.childNodes[1].classList.contains('math-inline'));
      assert.strictEqual(p.childNodes[2].nodeType, 3);
      assert.strictEqual(p.childNodes[2].nodeValue, ' and c > d');
    });

    it('skips nested <code><span>$x$</span></code> both with and without .closest() and is idempotent', () => {
      for (const withClosest of [true, false]) {
        const { makeTextNode, makeElement, mockDoc, parsedFragments } = createMathTestDOM();
        const deck = makeElement('main', { withClosest });
        const slide = makeElement('article', { className: 'slide', withClosest });

        // Nested inside <code><span>$x$</span></code> -> must be skipped
        const code = makeElement('code', { withClosest });
        const innerSpan = makeElement('span', { withClosest });
        innerSpan.appendChild(makeTextNode('$x$'));
        code.appendChild(innerSpan);
        slide.appendChild(code);

        // Normal paragraph with math -> rendered once
        const p = makeElement('p', { withClosest });
        p.appendChild(makeTextNode('Value: $y = 2$'));
        slide.appendChild(p);
        deck.appendChild(slide);

        attachMathToDOM(deck, { document: mockDoc });
        assert.strictEqual(innerSpan.childNodes[0].nodeValue, '$x$');
        assert.strictEqual(parsedFragments.length, 1);

        // Calling a second time must be a complete no-op (idempotent)
        attachMathToDOM(deck, { document: mockDoc });
        assert.strictEqual(parsedFragments.length, 1);
      }
    });

    it('does not fall back to unsafe slide.innerHTML replacement when document lacks DOM APIs', () => {
      const slide = {
        tagName: 'ARTICLE',
        innerHTML: '<img src=x onerror=alert(1)> $x$'
      };
      const deck = {
        querySelectorAll: () => [slide]
      };
      attachMathToDOM(deck, { document: null });
      assert.strictEqual(slide.innerHTML, '<img src=x onerror=alert(1)> $x$');
    });
  });
});
