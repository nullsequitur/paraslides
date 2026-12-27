/**
 * @file markdown.test.js
 * @description Unit tests for Markdown Inbound & Outbound Adapter (src/adapters/parsers/markdown.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  parseMarkdownToTopology,
  parseMarkdownToHTML,
  serializeTopologyToMarkdown,
  renderInlineMarkdown,
  renderSlideBodyHTML,
  registerMarkdownSerializer
} from '../../src/adapters/parsers/markdown.js';

import { parseLatexToTopology } from '../../src/adapters/parsers/latex.js';
import { createSerializerRegistry } from '../../src/ports/serialization.js';
import { getYMax, getXMax, getZMax, createDeckTopology } from '../../src/core/model.js';
import { createMockDeck } from '../fixtures/deck-fixture.js';

describe('Markdown Adapter (src/adapters/parsers/markdown.js)', () => {
  const sampleMarkdown = `
# Section 1: Intro
## Welcome Slide
Welcome to paraslides presentation.

---

## Architecture Overview
Main track slide 2.

+++

## Detour: Hexagonal In-Depth
Supplementary detour content at z=1.

+++

## Detour: State Machine
Supplementary detour content at z=2.

# Section 2: Deep Dive
## Core Domain
Section 2 page 1.

---

## Outbound Ports
Section 2 page 2.
`;

  describe('parseMarkdownToTopology', () => {
    it('parses multi-section, multi-page, multi-detour Markdown into a valid Deck Topology', () => {
      const topology = parseMarkdownToTopology(sampleMarkdown);

      // Section count: 2
      assert.strictEqual(getYMax(topology), 1);
      assert.strictEqual(topology.sections[0].title, 'Section 1: Intro');
      assert.strictEqual(topology.sections[1].title, 'Section 2: Deep Dive');

      // Section 0: 2 pages
      assert.strictEqual(getXMax(topology, 0), 1);
      assert.strictEqual(topology.sections[0].pages[0].title, 'Welcome Slide');
      assert.strictEqual(getZMax(topology, 0, 0), 0);

      // Section 0, Page 1: 2 detours
      assert.strictEqual(topology.sections[0].pages[1].title, 'Architecture Overview');
      assert.strictEqual(getZMax(topology, 0, 1), 2);
      assert.strictEqual(topology.sections[0].pages[1].detours[0].title, 'Detour: Hexagonal In-Depth');
      assert.strictEqual(topology.sections[0].pages[1].detours[1].title, 'Detour: State Machine');

      // Section 1: 2 pages, 0 detours
      assert.strictEqual(getXMax(topology, 1), 1);
      assert.strictEqual(getZMax(topology, 1, 0), 0);
      assert.strictEqual(getZMax(topology, 1, 1), 0);
    });

    it('handles markdown without an explicit section heading by providing a default section', () => {
      const singleSectionMd = `
## Slide 1
Content 1
---
## Slide 2
Content 2
`;
      const topology = parseMarkdownToTopology(singleSectionMd);
      assert.strictEqual(getYMax(topology), 0);
      assert.strictEqual(getXMax(topology, 0), 1);
    });

    it('strips optional leading YAML frontmatter before parsing sections', () => {
      const withFrontmatter = `---
title: My Deck
author: Alice
theme: umbra
---

# First Section
## First Slide
Hello world
`;
      const topology = parseMarkdownToTopology(withFrontmatter);
      assert.strictEqual(getYMax(topology), 0);
      assert.strictEqual(topology.sections[0].title, 'First Section');
      assert.strictEqual(topology.sections[0].pages[0].title, 'First Slide');
    });

    it('does not strip non-YAML blocks starting with ---', () => {
      const notFrontmatter = `---
## Slide A
Hello
---
## Slide B
World
`;
      const topology = parseMarkdownToTopology(notFrontmatter);
      assert.strictEqual(getXMax(topology, 0), 1);
      assert.strictEqual(topology.sections[0].pages[0].title, 'Slide A');
      assert.strictEqual(topology.sections[0].pages[1].title, 'Slide B');
    });

    it('never splits sections, pages, or detours inside backtick or tilde fenced code blocks', () => {
      const mdWithCode = `
# Code Section
## Code Demo
\`\`\`python
# This is a Python comment, not a section
---
+++
if a < b:
    print("ok")
\`\`\`

~~~bash
# Another comment
---
+++
echo "tilde fence"
~~~

---

## Second Slide
After code fences.
`;
      const topology = parseMarkdownToTopology(mdWithCode);

      assert.strictEqual(getYMax(topology), 0);
      assert.strictEqual(topology.sections[0].title, 'Code Section');
      assert.strictEqual(getXMax(topology, 0), 1);
      assert.strictEqual(getZMax(topology, 0, 0), 0);
      assert.strictEqual(topology.sections[0].pages[0].title, 'Code Demo');
      assert.strictEqual(topology.sections[0].pages[1].title, 'Second Slide');

      const html = topology.sections[0].pages[0].slide.html;
      assert.ok(html.includes('<pre><code>'));
      assert.ok(html.includes('# This is a Python comment, not a section'));
      assert.ok(html.includes('if a &lt; b:'));
      assert.ok(html.includes('echo &quot;tilde fence&quot;'));
    });

    it('throws errors on empty or invalid markdown input', () => {
      assert.throws(() => parseMarkdownToTopology(''), RangeError);
      assert.throws(() => parseMarkdownToTopology('   '), RangeError);
      assert.throws(() => parseMarkdownToTopology(null), TypeError);
      assert.throws(() => parseMarkdownToTopology(123), TypeError);
    });
  });

  describe('parseMarkdownToHTML', () => {
    it('generates HTML conforming to docs/HTML_SCHEMA.md', () => {
      const html = parseMarkdownToHTML(sampleMarkdown);

      assert.ok(html.includes('<main id="deck">'));
      assert.ok(html.includes('<section class="deck-section" data-section-title="Section 1: Intro">'));
      assert.ok(html.includes('<div class="deck-page" data-page-title="Welcome Slide">'));
      assert.ok(html.includes('<article class="slide slide-main'));
      assert.ok(html.includes('<article class="slide slide-detour"'));
      assert.ok(html.includes('data-has-detour="true"'));
      assert.ok(html.includes('has-detour'));
      assert.ok(html.includes('</main>'));
    });

    it('escapes options.deckId to prevent attribute injection', () => {
      const html = parseMarkdownToHTML('# Sec\n## Slide\nHi', {
        deckId: 'deck" onload="alert(1)'
      });
      assert.ok(html.includes('<main id="deck&quot; onload=&quot;alert(1)">'));
      assert.ok(!html.includes('onload="alert(1)"'));
    });
  });

  describe('Inline and Block Rendering Helpers & XSS Protection', () => {
    it('renders inline markdown styles and preserves safe <kbd>', () => {
      const text = 'This is **bold**, *italic*, `code`, <kbd>j</kbd>, and [link](https://paraslides.org)';
      const rendered = renderInlineMarkdown(text);
      assert.ok(rendered.includes('<strong>bold</strong>'));
      assert.ok(rendered.includes('<em>italic</em>'));
      assert.ok(rendered.includes('<code>code</code>'));
      assert.ok(rendered.includes('<kbd>j</kbd>'));
      assert.ok(rendered.includes('<a href="https://paraslides.org">link</a>'));
    });

    it('escapes HTML entities in text, inline code spans, and attribute-bearing <kbd>', () => {
      const text = 'Check <script>alert(1)</script>, `<img src=x onerror=alert(1)>`, and <kbd onclick="evil()">k</kbd>';
      const rendered = renderInlineMarkdown(text);

      assert.ok(!rendered.includes('<script>'));
      assert.ok(!rendered.includes('<img'));
      assert.ok(!rendered.includes('onclick="evil()"'));
      assert.ok(rendered.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
      assert.ok(rendered.includes('<code>&lt;img src=x onerror=alert(1)&gt;</code>'));
      assert.ok(rendered.includes('&lt;kbd onclick=&quot;evil()&quot;&gt;k&lt;/kbd&gt;'));
    });

    it('neutralizes javascript:, data:, and vbscript: links while allowing safe protocols and escaping href', () => {
      const dangerous = [
        '[a](javascript:alert(1))',
        '[b](JaVaScRiPt:alert(1))',
        '[c](  javascript:alert(1))',
        '[d](data:text/html,<script>alert(1)</script>)',
        '[e](vbscript:msgbox(1))'
      ].join(' ');
      const renderedDangerous = renderInlineMarkdown(dangerous);
      assert.ok(!renderedDangerous.includes('<a '));
      assert.ok(!renderedDangerous.toLowerCase().includes('javascript:'));
      assert.ok(!renderedDangerous.toLowerCase().includes('data:'));
      assert.ok(!renderedDangerous.toLowerCase().includes('vbscript:'));

      const safe = [
        '[http](http://example.com/?a=1&b="2")',
        '[https](https://example.com/a_(b))',
        '[mail](mailto:hi@example.com)',
        '[hash](#anchor)',
        '[rel1](./local.html)',
        '[rel2](../up.html)',
        '[root](/root/path)'
      ].join(' ');
      const renderedSafe = renderInlineMarkdown(safe);
      assert.ok(renderedSafe.includes('<a href="http://example.com/?a=1&amp;b=&quot;2&quot;">http</a>'));
      assert.ok(renderedSafe.includes('<a href="https://example.com/a_(b)">https</a>'));
      assert.ok(renderedSafe.includes('<a href="mailto:hi@example.com">mail</a>'));
      assert.ok(renderedSafe.includes('<a href="#anchor">hash</a>'));
      assert.ok(renderedSafe.includes('<a href="./local.html">rel1</a>'));
      assert.ok(renderedSafe.includes('<a href="../up.html">rel2</a>'));
      assert.ok(renderedSafe.includes('<a href="/root/path">root</a>'));
    });

    it('escapes raw HTML tags in slide body by default and allows opt-in via allowUnsafeHtml', () => {
      const body = `
## Security
<script>alert(1)</script>
<iframe src="https://evil.test"></iframe>
<svg onload="alert(1)"></svg>
<kbd>i</kbd>
`;
      const safeHtml = renderSlideBodyHTML(body);
      assert.ok(!safeHtml.includes('<script>'));
      assert.ok(!safeHtml.includes('<iframe'));
      assert.ok(!safeHtml.includes('<svg'));
      assert.ok(safeHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
      assert.ok(safeHtml.includes('<kbd>i</kbd>'));

      const optInHtml = renderSlideBodyHTML('<div class="custom">trusted</div>', { allowUnsafeHtml: true });
      assert.ok(optInHtml.includes('<div class="custom">trusted</div>'));
    });

    it('renders slide body lists, blockquotes, fenced code blocks, and paragraphs', () => {
      const body = `
## Heading
> Note this quote
- Item 1
- Item 2

\`\`\`js
const x = 1 < 2;
\`\`\`

A normal paragraph.
`;
      const html = renderSlideBodyHTML(body);
      assert.ok(html.includes('<h2>Heading</h2>'));
      assert.ok(html.includes('<blockquote><p>Note this quote</p></blockquote>'));
      assert.ok(html.includes('<ul>'));
      assert.ok(html.includes('<li>Item 1</li>'));
      assert.ok(html.includes('<li>Item 2</li>'));
      assert.ok(html.includes('<pre><code>const x = 1 &lt; 2;</code></pre>'));
      assert.ok(html.includes('<p>A normal paragraph.</p>'));
    });
  });

  describe('serializeTopologyToMarkdown & Registry Helper', () => {
    it('serializes a standard deck topology into Markdown string with sections, pages, and detours', () => {
      const standardDeck = createMockDeck();
      const topology = createDeckTopology(standardDeck.sections);

      const markdown = serializeTopologyToMarkdown(topology);
      assert.ok(markdown.includes('# Section 0: Introduction'));
      assert.ok(markdown.includes('# Section 1: Architecture Deep Dive'));
      assert.ok(markdown.includes('---'));
      assert.ok(markdown.includes('+++'));

      // Re-parse serialized markdown and verify structure preserved
      const roundTripTopology = parseMarkdownToTopology(markdown);
      assert.strictEqual(getYMax(roundTripTopology), getYMax(topology));
      assert.strictEqual(getXMax(roundTripTopology, 1), getXMax(topology, 1));
      assert.strictEqual(getZMax(roundTripTopology, 1, 1), getZMax(topology, 1, 1));
    });

    it('preserves slide and detour titles on LaTeX -> Topology -> Markdown -> Topology round-trip', () => {
      const tex = `
\\begin{document}
\\section{Geometry}
\\begin{frame}{Spatial Coordinates}
Plain body without markdown heading.
\\end{frame}
\\begin{depthframe}{Proof Details}
Detour body without markdown heading.
\\end{depthframe}
\\end{document}
`;
      const latexTopology = parseLatexToTopology(tex);
      const md = serializeTopologyToMarkdown(latexTopology);
      assert.ok(md.includes('## Spatial Coordinates'));
      assert.ok(md.includes('## Proof Details'));

      const mdTopology = parseMarkdownToTopology(md);
      assert.strictEqual(mdTopology.sections[0].pages[0].title, 'Spatial Coordinates');
      assert.strictEqual(mdTopology.sections[0].pages[0].detours[0].title, 'Proof Details');
    });

    it('registers markdown and md formats on a custom serializer registry via registerMarkdownSerializer', () => {
      const customReg = createSerializerRegistry();
      registerMarkdownSerializer(customReg);
      assert.strictEqual(customReg.has('markdown'), true);
      assert.strictEqual(customReg.has('md'), true);
    });

    it('preserves multi-line pre/code indentation, rejects /\\ redirect URLs, and protects math from emphasis', () => {
      const md = '# Code\n## Snippet\n```js\nline1\n  line2\nline3\n```\n\n[bad](/\\evil.com) and $a * b * c$';
      const html = parseMarkdownToHTML(md);
      assert.ok(html.includes('<pre><code>line1\n  line2\nline3</code></pre>'));
      assert.ok(!html.includes('href="/\\evil.com"'));
      assert.ok(html.includes('$a * b * c$'));
      assert.ok(!html.includes('<em> b </em>'));
    });
  });
});
