/**
 * @file latex.test.js
 * @description Unit tests for Bidirectional LaTeX Beamer Adapter (src/adapters/parsers/latex.js).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  parseLatexToTopology,
  parseLatexToHTML,
  serializeTopologyToLatex,
  stripLatexComments,
  renderLatexBodyHTML,
  escapeLatexText,
  registerLatexSerializer
} from '../../src/adapters/parsers/latex.js';

import { getYMax, getXMax, getZMax, createDeckTopology } from '../../src/core/model.js';
import { createMockDeck } from '../fixtures/deck-fixture.js';
import { serializeDeck, createSerializerRegistry } from '../../src/ports/serialization.js';

describe('LaTeX Beamer Adapter (src/adapters/parsers/latex.js)', () => {
  const sampleLatex = `
\\documentclass{beamer}
\\begin{document}

% Preamble comment
\\section{Architecture}

\\begin{frame}{Spatial Geometry}
Introduction to 3-axis coordinates.
\\end{frame}

\\begin{frame}{Hexagonal Isolation}
Core domain has zero dependencies.
\\end{frame}

\\begin{depthframe}{Coordinate Proofs}
Mathematical proof of cursor memory determinism.
\\end{depthframe}

\\begin{depthframe}{Transform Matrices}
Detailed 3D matrix operations.
\\end{depthframe}

\\section{Extensibility}

\\begin{frame}{Format Compilers}
Supports Markdown and LaTeX Beamer.
\\end{frame}

\\end{document}
`;

  describe('stripLatexComments', () => {
    it('removes comments while preserving escaped percent signs', () => {
      const tex = 'Value is 100\\% % this is comment\nNext line';
      const clean = stripLatexComments(tex);
      assert.strictEqual(clean, 'Value is 100\\% \nNext line');
    });
  });

  describe('renderLatexBodyHTML', () => {
    it('converts basic and nested LaTeX styling macros to HTML', () => {
      const body = '\\textbf{Bold \\textit{and italic} text} and \\texttt{code} and \\emph{emphasis}';
      const html = renderLatexBodyHTML(body);
      assert.ok(html.includes('<strong>Bold <em>and italic</em> text</strong>'));
      assert.ok(html.includes('<code>code</code>'));
      assert.ok(html.includes('<em>emphasis</em>'));
    });

    it('converts itemize, item[label], enumerate, and block environments to HTML', () => {
      const body = `
\\begin{block}{Note}
Important information
\\end{block}

\\begin{itemize}
\\item Point A
\\item[Key] Point B
\\end{itemize}
`;
      const html = renderLatexBodyHTML(body);
      assert.ok(html.includes('<div class="card"><h3>Note</h3><p>Important information</p></div>'));
      assert.ok(html.includes('<ul>\n<li>Point A</li>\n<li><strong>Key</strong> Point B</li>\n</ul>'));
    });

    it('escapes raw HTML / XSS payloads and math < > across body, macros, blocks, and items', () => {
      const body = `
<script>alert(1)</script> and $a < b$

\\textbf{<img src=x onerror=alert(1)>}

\\begin{block}{<b>Danger</b>}
<svg onload=alert(1)>
\\end{block}

\\begin{itemize}
\\item[<script>k</script>] <iframe>evil</iframe>
\\end{itemize}
`;
      const html = renderLatexBodyHTML(body);
      assert.ok(!html.includes('<script>'));
      assert.ok(!html.includes('<img'));
      assert.ok(!html.includes('<svg'));
      assert.ok(!html.includes('<iframe>'));
      assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
      assert.ok(html.includes('$a &lt; b$'));
      assert.ok(html.includes('<strong>&lt;img src=x onerror=alert(1)&gt;</strong>'));
      assert.ok(html.includes('<h3>&lt;b&gt;Danger&lt;/b&gt;</h3><p>&lt;svg onload=alert(1)&gt;</p>'));
      assert.ok(html.includes('<li><strong>&lt;script&gt;k&lt;/script&gt;</strong> &lt;iframe&gt;evil&lt;/iframe&gt;</li>'));
    });
  });

  describe('parseLatexToTopology', () => {
    it('parses Beamer document into correct 3-axis Deck Topology', () => {
      const topology = parseLatexToTopology(sampleLatex);

      // 2 sections
      assert.strictEqual(getYMax(topology), 1);
      assert.strictEqual(topology.sections[0].title, 'Architecture');
      assert.strictEqual(topology.sections[1].title, 'Extensibility');

      // Section 0: 2 pages
      assert.strictEqual(getXMax(topology, 0), 1);
      assert.strictEqual(topology.sections[0].pages[0].title, 'Spatial Geometry');
      assert.strictEqual(getZMax(topology, 0, 0), 0);

      // Section 0, Page 1: 2 detours from \begin{depthframe}
      assert.strictEqual(topology.sections[0].pages[1].title, 'Hexagonal Isolation');
      assert.strictEqual(getZMax(topology, 0, 1), 2);
      assert.strictEqual(topology.sections[0].pages[1].detours[0].title, 'Coordinate Proofs');
      assert.strictEqual(topology.sections[0].pages[1].detours[1].title, 'Transform Matrices');

      // Section 1: 1 page, 0 detours
      assert.strictEqual(getXMax(topology, 1), 0);
      assert.strictEqual(getZMax(topology, 1, 0), 0);
    });

    it('supports optional [...] arguments on \\section, \\begin{frame}, \\begin{depthframe} and strips \\frametitle', () => {
      const beamer = `
\\begin{document}
\\section[Short Sec]{Full Section Title}

\\begin{frame}[fragile]{Code Frame Title}
Body of fragile frame.
\\end{frame}

\\begin{depthframe}[fragile]{Detour Fragile}
Detour body.
\\end{depthframe}

\\begin{frame}[t]
\\frametitle{Title with \\textbf{Nested} Braces}
Clean body content.
\\end{frame}
\\end{document}
`;
      const topology = parseLatexToTopology(beamer);
      assert.strictEqual(topology.sections[0].title, 'Full Section Title');
      assert.strictEqual(topology.sections[0].pages[0].title, 'Code Frame Title');
      assert.strictEqual(topology.sections[0].pages[0].detours[0].title, 'Detour Fragile');

      const secondPage = topology.sections[0].pages[1];
      assert.strictEqual(secondPage.title, 'Title with \\textbf{Nested} Braces');
      assert.strictEqual(secondPage.slide.content, 'Clean body content.');
      assert.ok(!secondPage.slide.html.includes('\\frametitle'));
    });

    it('throws errors on invalid or empty LaTeX documents', () => {
      assert.throws(() => parseLatexToTopology(''), RangeError);
      assert.throws(() => parseLatexToTopology('% Only comments'), RangeError);
      assert.throws(() => parseLatexToTopology(null), TypeError);
    });
  });

  describe('parseLatexToHTML', () => {
    it('generates HTML conforming to docs/HTML_SCHEMA.md', () => {
      const html = parseLatexToHTML(sampleLatex);
      assert.ok(html.includes('<main id="deck">'));
      assert.ok(html.includes('<section class="deck-section" data-section-title="Architecture">'));
      assert.ok(html.includes('<div class="deck-page" data-page-title="Hexagonal Isolation">'));
      assert.ok(html.includes('data-has-detour="true"'));
      assert.ok(html.includes('has-detour'));
      assert.ok(html.includes('<article class="slide slide-detour"'));
      assert.ok(html.includes('Coordinate Proofs'));
    });

    it('escapes options.deckId to prevent HTML attribute injection', () => {
      const html = parseLatexToHTML(sampleLatex, { deckId: 'id"><script>x</script>' });
      assert.ok(html.includes('<main id="id&quot;&gt;&lt;script&gt;x&lt;/script&gt;">'));
      assert.ok(!html.includes('<script>x</script>'));
    });
  });

  describe('escapeLatexText, serializeTopologyToLatex & Serialization Port Integration', () => {
    it('escapes LaTeX special characters without double-escaping already-escaped sequences', () => {
      assert.strictEqual(
        escapeLatexText('A & B 100% #1 foo_bar {x}'),
        'A \\& B 100\\% \\#1 foo\\_bar \\{x\\}'
      );
      // Idempotent on already-escaped text
      const once = escapeLatexText('Spatial Coordinates & Detours 50% #2');
      assert.strictEqual(escapeLatexText(once), once);
    });

    it('serializes a Deck Topology to compilable LaTeX Beamer code with depthframe macro and escaped headers', () => {
      const standardDeck = createMockDeck();
      const topology = createDeckTopology(standardDeck.sections);

      const latex = serializeTopologyToLatex(topology, {
        title: 'Paraslides & Friends 100%',
        author: 'Architect_1'
      });

      assert.ok(latex.includes('\\documentclass{beamer}'));
      assert.ok(latex.includes('\\newenvironment{depthframe}'));
      assert.ok(latex.includes('\\title{Paraslides \\& Friends 100\\%}'));
      assert.ok(latex.includes('\\author{Architect\\_1}'));
      assert.ok(latex.includes('\\section{Section 0: Introduction}'));
      assert.ok(latex.includes('\\section{Section 1: Architecture Deep Dive}'));
      assert.ok(latex.includes('\\begin{frame}{Spatial Coordinates \\& Detours}'));
      assert.ok(latex.includes('\\begin{depthframe}{Detour: Mathematical Coordinate Formulations}'));
      assert.ok(latex.includes('\\end{document}'));
      // Must NOT inject synthetic \framesubtitle on empty slides
      assert.ok(!latex.includes('\\framesubtitle'));
    });

    it('works seamlessly through serializeDeck via SerializationPort and registerLatexSerializer', () => {
      const standardDeck = createMockDeck();
      const topology = createDeckTopology(standardDeck.sections);

      const latexFromPort = serializeDeck(topology, 'latex');
      assert.ok(latexFromPort.includes('\\documentclass{beamer}'));
      assert.ok(latexFromPort.includes('\\begin{depthframe}'));

      const customReg = createSerializerRegistry();
      registerLatexSerializer(customReg);
      assert.strictEqual(customReg.has('latex'), true);
      assert.strictEqual(customReg.has('beamer'), true);
    });

    it('completes bidirectional round-trip: LaTeX -> Topology -> LaTeX -> Topology', () => {
      const topology1 = parseLatexToTopology(sampleLatex);
      const generatedTex = serializeTopologyToLatex(topology1);
      const topology2 = parseLatexToTopology(generatedTex);

      assert.strictEqual(getYMax(topology2), getYMax(topology1));
      assert.strictEqual(getXMax(topology2, 0), getXMax(topology1, 0));
      assert.strictEqual(getZMax(topology2, 0, 1), getZMax(topology1, 0, 1));
      assert.strictEqual(topology2.sections[0].title, topology1.sections[0].title);
    });

    it('parses nested itemize lists, lists inside Beamer blocks, overlay specs, and escapes trailing backslashes', () => {
      const nestedLatex = `
\\begin{document}
\\begin{frame}<1-2>{Nested Test}{Subtitle}
\\begin{block}{Summary}
\\begin{itemize}
  \\item<1-> Outer A
  \\begin{itemize}
    \\item Inner 1
  \\end{itemize}
  \\item Outer B
\\end{itemize}
\\end{block}
\\end{frame}
\\end{document}
`;
      const html = parseLatexToHTML(nestedLatex);
      assert.ok(!html.includes('\\begin{itemize}'));
      assert.ok(!html.includes('<1-2>'));
      assert.ok(!html.includes('{Subtitle}'));
      assert.ok(html.includes('<li>Outer A'));
      assert.ok(html.includes('<li>Inner 1</li>'));
      assert.ok(html.includes('<li>Outer B</li>'));
      assert.ok(html.includes('<div class="card"><h3>Summary</h3><ul>'));
    });
  });
});
