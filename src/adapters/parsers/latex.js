/**
 * @file latex.js
 * @description Bidirectional LaTeX Beamer Adapter for paraslides.
 *
 * Implements:
 * 1. LaTeX Beamer -> Deck Topology parser (parsing \section, \begin{frame}, \begin{depthframe})
 * 2. LaTeX Beamer -> Semantic HTML DOM tree (conforming to docs/HTML_SCHEMA.md)
 * 3. Deck Topology -> LaTeX Beamer .tex serializer (including \newenvironment{depthframe} macro)
 *
 * Pure JavaScript ES module with zero runtime dependencies.
 */

import { createDeckTopology } from '../../core/model.js';
import { assertValidTopology, getDefaultSerializerRegistry } from '../../ports/serialization.js';

/**
 * Escapes HTML characters for safe text and attribute insertion.
 * @private
 * @param {string} str
 * @returns {string}
 */
function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escapes special LaTeX characters (`&`, `%`, `#`, `_`, `{`, `}`) for safe
 * insertion into titles, authors, and section headers while avoiding
 * double-escaping already-escaped sequences.
 *
 * @param {string} str
 * @returns {string}
 */
export function escapeLatexText(str) {
  if (typeof str !== 'string') return '';
  const specials = new Set(['&', '%', '#', '_', '{', '}']);
  let out = '';
  let backslashCount = 0;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '\\') {
      backslashCount++;
      out += ch;
      continue;
    }
    if (specials.has(ch) && backslashCount % 2 === 0) {
      out += '\\' + ch;
    } else if (ch === '^' && backslashCount % 2 === 0) {
      out += '\\^{}';
    } else if (ch === '~' && backslashCount % 2 === 0) {
      out += '\\~{}';
    } else {
      out += ch;
    }
    backslashCount = 0;
  }

  // Trailing odd backslash would escape a closing brace in `\section{foo\}`
  if (backslashCount % 2 === 1) {
    out = out.slice(0, -1) + '\\textbackslash{}';
  }

  return out;
}

function hasOddPrecedingBackslashes(text, index) {
  let count = 0;
  for (let k = index - 1; k >= 0 && text[k] === '\\'; k--) {
    count++;
  }
  return count % 2 === 1;
}

/**
 * Strips comments from LaTeX code (% ...), preserving escaped \%.
 *
 * @param {string} text
 * @returns {string}
 */
export function stripLatexComments(text) {
  if (typeof text !== 'string') return '';
  const lines = text.split(/\r?\n/);
  const cleanLines = lines.map((line) => {
    let result = '';
    let inEscape = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '\\') {
        inEscape = !inEscape;
        result += char;
        continue;
      }
      if (char === '%' && !inEscape) {
        // Comment begins
        break;
      }
      inEscape = false;
      result += char;
    }
    return result;
  });
  return cleanLines.join('\n');
}

/**
 * Extracts balanced delimited content (`{...}` or `[...]`) starting at a given index.
 * Returns { content, endIndex } or null if unbalanced.
 *
 * @private
 * @param {string} text
 * @param {number} startIndex - Index of opening delimiter
 * @param {string} openChar
 * @param {string} closeChar
 * @returns {{ content: string, endIndex: number }|null}
 */
function extractDelimitedContent(text, startIndex, openChar, closeChar) {
  if (text[startIndex] !== openChar) return null;
  let depth = 0;
  const contentStart = startIndex + 1;
  let inEscape = false;

  for (let i = startIndex; i < text.length; i++) {
    const char = text[i];
    if (char === '\\') {
      inEscape = !inEscape;
      continue;
    }
    if (!inEscape) {
      if (char === openChar) {
        depth++;
      } else if (char === closeChar) {
        depth--;
        if (depth === 0) {
          return {
            content: text.substring(contentStart, i),
            endIndex: i
          };
        }
      }
    }
    inEscape = false;
  }
  return null;
}

/**
 * Extracts balanced curly braces content starting at a given index.
 *
 * @private
 * @param {string} text
 * @param {number} startIndex - Index of opening brace '{'
 * @returns {{ content: string, endIndex: number }|null}
 */
function extractBraceContent(text, startIndex) {
  return extractDelimitedContent(text, startIndex, '{', '}');
}

/**
 * Extracts balanced square bracket content starting at a given index.
 *
 * @private
 * @param {string} text
 * @param {number} startIndex - Index of opening bracket '['
 * @returns {{ content: string, endIndex: number }|null}
 */
function extractBracketContent(text, startIndex) {
  return extractDelimitedContent(text, startIndex, '[', ']');
}

/**
 * Renders inline LaTeX styling macros (`\textbf`, `\textit`, `\texttt`, `\emph`)
 * with support for arbitrarily nested braces while HTML-escaping all plain text.
 *
 * @private
 * @param {string} text
 * @returns {string}
 */
function renderInlineLatex(text) {
  if (!text) return '';

  const macroMap = [
    { prefix: '\\textbf{', tag: 'strong' },
    { prefix: '\\textit{', tag: 'em' },
    { prefix: '\\texttt{', tag: 'code' },
    { prefix: '\\emph{', tag: 'em' }
  ];

  let out = '';
  let plainStart = 0;
  let i = 0;
  const len = text.length;

  while (i < len) {
    let matchedMacro = null;
    if (text[i] === '\\' && !hasOddPrecedingBackslashes(text, i)) {
      for (const macro of macroMap) {
        if (text.startsWith(macro.prefix, i)) {
          matchedMacro = macro;
          break;
        }
      }
    }

    if (matchedMacro) {
      const braceIdx = i + matchedMacro.prefix.length - 1;
      const braceResult = extractBraceContent(text, braceIdx);
      if (braceResult) {
        if (i > plainStart) {
          out += escapeHTML(text.substring(plainStart, i));
        }
        const innerHtml = renderInlineLatex(braceResult.content);
        out += `<${matchedMacro.tag}>${innerHtml}</${matchedMacro.tag}>`;
        i = braceResult.endIndex + 1;
        plainStart = i;
        continue;
      }
    }

    i++;
  }

  if (plainStart < len) {
    out += escapeHTML(text.substring(plainStart));
  }

  return out;
}

/**
 * Replaces balanced `\begin{envName}...\end{envName}` environments (handling arbitrary nesting).
 *
 * @private
 * @param {string} text
 * @param {string} envName
 * @param {(innerBody: string) => string} replacer
 * @returns {string}
 */
function replaceBalancedEnvironment(text, envName, replacer) {
  const openToken = `\\begin{${envName}}`;
  const closeToken = `\\end{${envName}}`;
  let out = '';
  let pos = 0;

  while (pos < text.length) {
    const idx = text.indexOf(openToken, pos);
    if (idx === -1) {
      out += text.substring(pos);
      break;
    }
    if (hasOddPrecedingBackslashes(text, idx)) {
      out += text.substring(pos, idx + openToken.length);
      pos = idx + openToken.length;
      continue;
    }

    let depth = 1;
    let scan = idx + openToken.length;
    let matchEnd = -1;
    while (scan < text.length && depth > 0) {
      const nextOpen = text.indexOf(openToken, scan);
      const nextClose = text.indexOf(closeToken, scan);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        if (!hasOddPrecedingBackslashes(text, nextOpen)) depth++;
        scan = nextOpen + openToken.length;
      } else {
        if (!hasOddPrecedingBackslashes(text, nextClose)) depth--;
        if (depth === 0) {
          matchEnd = nextClose;
          break;
        }
        scan = nextClose + closeToken.length;
      }
    }

    if (matchEnd === -1) {
      out += text.substring(pos, idx + openToken.length);
      pos = idx + openToken.length;
      continue;
    }

    out += text.substring(pos, idx);
    const innerBody = text.substring(idx + openToken.length, matchEnd);
    out += replacer(innerBody);
    pos = matchEnd + closeToken.length;
  }

  return out;
}

/**
 * Parses `\item`, `\item<overlay>`, and `\item[label]` entries inside an itemize/enumerate body,
 * preserving nested sublists cleanly.
 *
 * @private
 * @param {string} listBody
 * @param {(body: string) => string} [renderNestedListBody]
 * @returns {string}
 */
function renderListItems(listBody, renderNestedListBody = null) {
  const items = [];
  const positions = [];
  const tokenRegex = /\\(?:begin\{(itemize|enumerate)\}|end\{(itemize|enumerate)\}|item\b)/g;
  let nestDepth = 0;
  let m;

  while ((m = tokenRegex.exec(listBody)) !== null) {
    if (hasOddPrecedingBackslashes(listBody, m.index)) continue;
    if (m[1]) {
      nestDepth++;
    } else if (m[2]) {
      nestDepth = Math.max(0, nestDepth - 1);
    } else if (nestDepth === 0) {
      positions.push({ start: m.index, after: m.index + m[0].length });
    }
  }

  for (let idx = 0; idx < positions.length; idx++) {
    const startAfter = positions[idx].after;
    const end = idx + 1 < positions.length ? positions[idx + 1].start : listBody.length;
    let slice = listBody.substring(startAfter, end);

    // Strip optional Beamer overlay specification `<1->`
    const overlayMatch = slice.match(/^\s*<[^>]*>/);
    if (overlayMatch) {
      slice = slice.substring(overlayMatch[0].length);
    }

    let label = null;
    const leadingTrimmed = slice.trimStart();
    if (leadingTrimmed.startsWith('[')) {
      const bracketIdx = slice.indexOf('[');
      const bracketResult = extractBracketContent(slice, bracketIdx);
      if (bracketResult) {
        label = bracketResult.content.trim();
        slice = slice.substring(bracketResult.endIndex + 1);
      }
    }

    const bodyText = slice.trim();
    const hasNestedList = /\\begin\{(itemize|enumerate)\}/.test(bodyText);
    const renderBody = (txt) => {
      if (!txt) return '';
      if (hasNestedList && renderNestedListBody) {
        return renderNestedListBody(txt);
      }
      return renderInlineLatex(txt);
    };

    if (label !== null) {
      const renderedLabel = `<strong>${renderInlineLatex(label)}</strong>`;
      const renderedBody = bodyText ? ` ${renderBody(bodyText)}` : '';
      items.push(`<li>${renderedLabel}${renderedBody}</li>`);
    } else if (bodyText.length > 0) {
      items.push(`<li>${renderBody(bodyText)}</li>`);
    }
  }

  return items.join('\n');
}

/**
 * Replaces `\begin{block}{Title}...\end{block}` environments using balanced-brace
 * title extraction and recursive block-level rendering.
 *
 * @private
 * @param {string} text
 * @param {(html: string) => string} stash
 * @returns {string}
 */
function replaceBlockEnvironments(text, stash) {
  const openToken = '\\begin{block}';
  const closeToken = '\\end{block}';
  let out = '';
  let pos = 0;

  while (pos < text.length) {
    const idx = text.indexOf(openToken, pos);
    if (idx === -1) {
      out += text.substring(pos);
      break;
    }

    let scan = idx + openToken.length;
    while (scan < text.length && /\s/.test(text[scan])) scan++;

    const titleBrace = extractBraceContent(text, scan);
    const endIdx = titleBrace ? text.indexOf(closeToken, titleBrace.endIndex + 1) : -1;

    if (!titleBrace || endIdx === -1) {
      out += text.substring(pos, idx + openToken.length);
      pos = idx + openToken.length;
      continue;
    }

    out += text.substring(pos, idx);
    const title = titleBrace.content;
    const body = text.substring(titleBrace.endIndex + 1, endIdx).trim();
    const hasBlockEnv = /\\begin\{(itemize|enumerate|block)\}/.test(body);
    const renderedBody = hasBlockEnv
      ? renderLatexBodyHTML(body)
      : `<p>${renderInlineLatex(body)}</p>`;
    const blockHtml = `<div class="card"><h3>${escapeHTML(title)}</h3>${renderedBody}</div>`;
    out += `\n\n${stash(blockHtml)}\n\n`;
    pos = endIdx + closeToken.length;
  }

  return out;
}

/**
 * Parses basic LaTeX slide body commands into safe, HTML-escaped markup.
 * Converts:
 * - \textbf{...} -> <strong>...</strong> (supports nested braces)
 * - \textit{...} -> <em>...</em>
 * - \texttt{...} -> <code>...</code>
 * - \emph{...} -> <em>...</em>
 * - \begin{itemize} ... \item / \item[label] ... \end{itemize} -> <ul><li>...</li></ul>
 * - \begin{enumerate} ... \item / \item[label] ... \end{enumerate} -> <ol><li>...</li></ol>
 * - \begin{block}{Title} ... \end{block} -> <div class="card"><h3>Title</h3><p>...</p></div>
 * - Preserves math environments: \begin{equation} ... \end{equation}, \begin{align} ... \end{align}
 *
 * @param {string} latexBody
 * @returns {string} HTML snippet
 */
export function renderLatexBodyHTML(latexBody) {
  if (!latexBody) return '';

  let out = String(latexBody).trim();
  if (!out) return '';

  const blockTokens = [];
  let sentinel = '\u0000TEXBLK';
  while (out.includes(sentinel)) {
    sentinel += '_';
  }

  const stashBlock = (html) => {
    const idx = blockTokens.length;
    blockTokens.push(html);
    return `${sentinel}${idx}\u0000`;
  };

  // 1. Beamer blocks
  out = replaceBlockEnvironments(out, stashBlock);

  // 2. Balanced Itemize & Enumerate environments (supports nested lists)
  const renderNestedItemBody = (nestedRaw) => {
    let nested = replaceBalancedEnvironment(nestedRaw, 'itemize', (sub) => (
      `<ul>\n${renderListItems(sub, renderNestedItemBody)}\n</ul>`
    ));
    nested = replaceBalancedEnvironment(nested, 'enumerate', (sub) => (
      `<ol>\n${renderListItems(sub, renderNestedItemBody)}\n</ol>`
    ));
    const parts = nested.split(/(<(?:ul|ol)>[\s\S]*?<\/(?:ul|ol)>)/);
    return parts.map((part) => (
      /^<(?:ul|ol)>/.test(part) ? part : renderInlineLatex(part.trim())
    )).filter(Boolean).join('\n');
  };

  out = replaceBalancedEnvironment(out, 'itemize', (items) => {
    const liList = renderListItems(items, renderNestedItemBody);
    return `\n\n${stashBlock(`<ul>\n${liList}\n</ul>`)}\n\n`;
  });

  out = replaceBalancedEnvironment(out, 'enumerate', (items) => {
    const liList = renderListItems(items, renderNestedItemBody);
    return `\n\n${stashBlock(`<ol>\n${liList}\n</ol>`)}\n\n`;
  });

  // 4. Wrap standalone text paragraphs and restore block placeholders
  const tokenExactRegex = new RegExp(`^${sentinel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)\u0000$`);

  const paragraphs = out
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .map((p) => {
      const exactToken = p.match(tokenExactRegex);
      if (exactToken) {
        return blockTokens[Number(exactToken[1])];
      }
      if (p.startsWith('\\begin{')) {
        // Preserve math/other LaTeX environments unwrapped while escaping HTML entities
        return escapeHTML(p);
      }
      return `<p>${renderInlineLatex(p)}</p>`;
    });

  let finalHtml = paragraphs.join('\n');
  for (let idx = 0; idx < blockTokens.length; idx++) {
    const placeholder = `${sentinel}${idx}\u0000`;
    finalHtml = finalHtml.split(placeholder).join(blockTokens[idx]);
  }

  return finalHtml;
}

/**
 * Extracts and strips `\frametitle{...}` (supporting balanced braces and optional `[short]`)
 * from a frame body.
 *
 * @private
 * @param {string} rawBody
 * @returns {{ title: string, body: string }}
 */
function extractAndStripFrametitle(rawBody) {
  let body = rawBody;
  let title = '';
  const regex = /\\frametitle\b/g;
  let match;

  while ((match = regex.exec(body)) !== null) {
    if (hasOddPrecedingBackslashes(body, match.index)) continue;
    let scan = match.index + match[0].length;
    while (scan < body.length && /\s/.test(body[scan])) scan++;

    // Optional overlay specification \frametitle<1>{Title}
    if (body[scan] === '<') {
      const closeOverlay = body.indexOf('>', scan + 1);
      if (closeOverlay !== -1) {
        scan = closeOverlay + 1;
        while (scan < body.length && /\s/.test(body[scan])) scan++;
      }
    }

    // Optional short title \frametitle[Short]{Long}
    if (body[scan] === '[') {
      const bracketResult = extractBracketContent(body, scan);
      if (bracketResult) {
        scan = bracketResult.endIndex + 1;
        while (scan < body.length && /\s/.test(body[scan])) scan++;
      }
    }

    if (body[scan] === '{') {
      const braceResult = extractBraceContent(body, scan);
      if (braceResult) {
        if (!title) {
          title = braceResult.content.trim();
        }
        body = (body.substring(0, match.index) + body.substring(braceResult.endIndex + 1)).trim();
        regex.lastIndex = 0;
        continue;
      }
    }
  }

  return { title, body };
}

/**
 * Parses LaTeX Beamer source into an array of sections, pages, and detours.
 *
 * @private
 * @param {string} latexText
 * @returns {Array<object>}
 */
function parseLatexStructure(latexText) {
  if (typeof latexText !== 'string') {
    throw new TypeError('LaTeX input must be a string.');
  }

  let clean = stripLatexComments(latexText).trim();
  if (clean.length === 0) {
    throw new RangeError('LaTeX document is empty.');
  }

  // Only parse inside \begin{document} ... \end{document} if present
  const docStart = clean.indexOf('\\begin{document}');
  if (docStart !== -1) {
    clean = clean.substring(docStart + '\\begin{document}'.length);
  }
  const docEnd = clean.indexOf('\\end{document}');
  if (docEnd !== -1) {
    clean = clean.substring(0, docEnd);
  }

  clean = clean.trim();
  if (clean.length === 0) {
    throw new RangeError('No document content found in LaTeX input.');
  }

  // Regex matching \section[short]{Long}, \section*{Title}, \begin{frame}, \begin{depthframe}
  const tokenRegex = /(\\section\*?(?:\s*\[|\s*\{))|(\\begin\{(frame|depthframe)\})/g;

  let currentSection = {
    title: 'Presentation',
    pages: []
  };
  const sections = [];
  let currentPage = null;
  let match;

  while ((match = tokenRegex.exec(clean)) !== null) {
    const tokenStart = match.index;
    const token = match[0];

    // Case 1: \section[short]{Long} or \section*{Title}
    if (token.startsWith('\\section')) {
      let scanPos = tokenStart + '\\section'.length;
      if (clean[scanPos] === '*') scanPos++;
      while (scanPos < clean.length && /\s/.test(clean[scanPos])) scanPos++;

      // Skip optional [Short] argument
      if (clean[scanPos] === '[') {
        const bracketResult = extractBracketContent(clean, scanPos);
        if (bracketResult) {
          scanPos = bracketResult.endIndex + 1;
          while (scanPos < clean.length && /\s/.test(clean[scanPos])) scanPos++;
        }
      }

      if (clean[scanPos] === '{') {
        const braceResult = extractBraceContent(clean, scanPos);
        if (braceResult) {
          if (currentSection.pages.length > 0) {
            sections.push(currentSection);
          }
          currentSection = {
            title: braceResult.content.trim() || `Section ${sections.length + 1}`,
            pages: []
          };
          currentPage = null;
          tokenRegex.lastIndex = braceResult.endIndex + 1;
        }
      }
      continue;
    }

    // Case 2: \begin{frame} or \begin{depthframe}
    const envType = match[3]; // 'frame' or 'depthframe'
    const envEndToken = `\\end{${envType}}`;
    const envEndIndex = clean.indexOf(envEndToken, tokenRegex.lastIndex);

    if (envEndIndex === -1) {
      continue;
    }

    // Extract optional overlay <...>, frame options [...], frame title {Title}, and optional {Subtitle}
    let frameTitle = '';
    let bodyStartIndex = tokenRegex.lastIndex;
    let scanPos = bodyStartIndex;

    while (scanPos < envEndIndex && /\s/.test(clean[scanPos])) scanPos++;

    // Optional Beamer overlay spec <1-2>
    if (clean[scanPos] === '<') {
      const closeOverlay = clean.indexOf('>', scanPos + 1);
      if (closeOverlay !== -1 && closeOverlay < envEndIndex) {
        scanPos = closeOverlay + 1;
        bodyStartIndex = scanPos;
        while (scanPos < envEndIndex && /\s/.test(clean[scanPos])) scanPos++;
      }
    }

    // Optional Beamer frame options, e.g. [fragile], [t], [allowframebreaks]
    if (clean[scanPos] === '[') {
      const bracketResult = extractBracketContent(clean, scanPos);
      if (bracketResult && bracketResult.endIndex < envEndIndex) {
        scanPos = bracketResult.endIndex + 1;
        bodyStartIndex = scanPos;
        while (scanPos < envEndIndex && /\s/.test(clean[scanPos])) scanPos++;
      }
    }

    // Optional frame title: \begin{frame}[fragile]{Title} or \begin{frame}{Title}{Subtitle}
    if (clean[scanPos] === '{') {
      const braceResult = extractBraceContent(clean, scanPos);
      if (braceResult && braceResult.endIndex < envEndIndex) {
        frameTitle = braceResult.content.trim();
        bodyStartIndex = braceResult.endIndex + 1;
        scanPos = bodyStartIndex;
        while (scanPos < envEndIndex && /\s/.test(clean[scanPos])) scanPos++;
        // Optional second brace argument {Subtitle}
        if (clean[scanPos] === '{') {
          const subtitleResult = extractBraceContent(clean, scanPos);
          if (subtitleResult && subtitleResult.endIndex < envEndIndex) {
            bodyStartIndex = subtitleResult.endIndex + 1;
          }
        }
      }
    }

    const rawSlice = clean.substring(bodyStartIndex, envEndIndex).trim();

    // Extract & strip \frametitle{...} using balanced-brace helper
    const extractedTitle = extractAndStripFrametitle(rawSlice);
    if (!frameTitle && extractedTitle.title) {
      frameTitle = extractedTitle.title;
    }
    const rawBody = extractedTitle.body;

    if (envType === 'frame') {
      // Primary slide (z = 0)
      const pageIndex = currentSection.pages.length;
      const effectiveTitle = frameTitle || `Slide ${pageIndex + 1}`;
      currentPage = {
        title: effectiveTitle,
        slide: {
          title: effectiveTitle,
          content: rawBody,
          html: renderLatexBodyHTML(rawBody)
        },
        detours: []
      };
      currentSection.pages.push(currentPage);
    } else if (envType === 'depthframe') {
      // Detour slide (z > 0) attached to currentPage
      if (!currentPage) {
        // If no preceding primary frame, initialize one
        currentPage = {
          title: frameTitle || 'Slide 1',
          slide: {
            title: frameTitle || 'Slide 1',
            content: '',
            html: ''
          },
          detours: []
        };
        currentSection.pages.push(currentPage);
      }
      const detourIndex = currentPage.detours.length + 1;
      const effectiveDetourTitle = frameTitle || `Detour ${detourIndex}`;
      currentPage.detours.push({
        title: effectiveDetourTitle,
        content: rawBody,
        html: renderLatexBodyHTML(rawBody)
      });
    }

    tokenRegex.lastIndex = envEndIndex + envEndToken.length;
  }

  if (currentSection.pages.length > 0) {
    sections.push(currentSection);
  }

  if (sections.length === 0) {
    throw new RangeError('No Beamer frames found in LaTeX input.');
  }

  return sections;
}

/**
 * Parses a LaTeX Beamer source string into an immutable Deck Topology.
 *
 * @param {string} latexText - Beamer .tex document text.
 * @param {object} [options={}] - Parser options.
 * @returns {Readonly<object>} Immutable Deck Topology.
 */
export function parseLatexToTopology(latexText, options = {}) {
  const sections = parseLatexStructure(latexText);
  return createDeckTopology(sections);
}

/**
 * Parses a LaTeX Beamer source string into semantic paraslides HTML.
 *
 * @param {string} latexText - Beamer .tex document text.
 * @param {object} [options={}] - Options.
 * @returns {string} Semantic HTML markup.
 */
function indentLatexHtml(html, indent) {
  const lines = String(html || '').split('\n');
  let insidePre = false;
  return lines.map((line) => {
    const wasInsidePre = insidePre;
    const opensPre = /<pre\b[^>]*>/i.test(line);
    const closesPre = /<\/pre>/i.test(line);
    if (opensPre && !closesPre) insidePre = true;
    else if (closesPre) insidePre = false;
    return wasInsidePre ? line : (indent + line);
  }).join('\n');
}

export function parseLatexToHTML(latexText, options = {}) {
  const sections = parseLatexStructure(latexText);
  const deckId = escapeHTML(options.deckId || 'deck');

  const sectionHtmls = sections.map((sec) => {
    const pageHtmls = sec.pages.map((page) => {
      const hasDetours = page.detours && page.detours.length > 0;
      const detourAttr = hasDetours ? ' data-has-detour="true"' : '';
      const detourClass = hasDetours ? ' has-detour' : '';

      const mainSlideHtml = `          <article class="slide slide-main${detourClass}" data-slide-title="${escapeHTML(page.slide.title)}"${detourAttr}>
            <div class="slide-content">
              <h2>${escapeHTML(page.slide.title)}</h2>
${indentLatexHtml(page.slide.html, '              ')}
            </div>
          </article>`;

      const detourHtmls = (page.detours || []).map((detour, dIdx) => {
        const z = dIdx + 1;
        return `          <article class="slide slide-detour" data-slide-title="${escapeHTML(detour.title)}" data-z="${z}">
            <div class="slide-content">
              <h2>${escapeHTML(detour.title)}</h2>
${indentLatexHtml(detour.html, '              ')}
            </div>
          </article>`;
      });

      return `        <div class="deck-page" data-page-title="${escapeHTML(page.title)}">
${[mainSlideHtml, ...detourHtmls].join('\n\n')}
        </div>`;
    });

    return `      <section class="deck-section" data-section-title="${escapeHTML(sec.title)}">
${pageHtmls.join('\n\n')}
      </section>`;
  });

  return `<main id="${deckId}">
${sectionHtmls.join('\n\n')}
</main>`;
}

/**
 * Serializes an immutable Deck Topology into a valid, standalone
 * LaTeX Beamer (.tex) document with depthframe compatibility macro.
 *
 * @param {object} topology - Valid Deck Topology.
 * @param {object} [options={}] - Serialization options (theme, title, author).
 * @returns {string} Compilable Beamer .tex string.
 */
export function serializeTopologyToLatex(topology, options = {}) {
  assertValidTopology(topology);

  const theme = options.theme || 'Madrid';
  const title = escapeLatexText(options.title || 'paraslides Presentation');
  const author = escapeLatexText(options.author || 'Author');
  const date = options.date || '\\today';

  const texParts = [];

  // Preamble
  texParts.push(`\\documentclass{beamer}`);
  texParts.push(`\\usetheme{${theme}}`);
  texParts.push(`\\usepackage[utf8]{inputenc}`);
  texParts.push(`\\usepackage{amsmath,amssymb}`);
  texParts.push(``);
  texParts.push(`% paraslides compatibility macro for Z-axis detour/backup frames`);
  texParts.push(`\\newenvironment{depthframe}[1]{%`);
  texParts.push(`  \\begin{frame}{#1 [Detour]}%`);
  texParts.push(`}{%`);
  texParts.push(`  \\end{frame}%`);
  texParts.push(`}`);
  texParts.push(``);
  texParts.push(`\\title{${title}}`);
  texParts.push(`\\author{${author}}`);
  texParts.push(`\\date{${date}}`);
  texParts.push(``);
  texParts.push(`\\begin{document}`);
  texParts.push(``);
  if (options.includeTitlePage) {
    texParts.push(`\\frame{\\titlepage}`);
    texParts.push(``);
  }

  for (let y = 0; y < topology.sections.length; y++) {
    const sec = topology.sections[y];
    const secTitle = escapeLatexText(sec.title || `Section ${y + 1}`);
    texParts.push(`\\section{${secTitle}}`);
    texParts.push(``);

    for (let x = 0; x < sec.pages.length; x++) {
      const page = sec.pages[x];
      const pageTitle = escapeLatexText(page.title || (page.slide && page.slide.title) || `Page ${x + 1}`);
      const pageContent = ((page.slide && page.slide.content) || page.content || '').trim();

      texParts.push(`\\begin{frame}{${pageTitle}}`);
      if (pageContent.length > 0) {
        texParts.push(pageContent);
      }
      texParts.push(`\\end{frame}`);
      texParts.push(``);

      // Detours
      if (Array.isArray(page.detours)) {
        for (let d = 0; d < page.detours.length; d++) {
          const detour = page.detours[d];
          const detourTitle = escapeLatexText(detour.title || `Detour ${d + 1}`);
          const detourContent = (detour.content || '').trim();

          texParts.push(`\\begin{depthframe}{${detourTitle}}`);
          if (detourContent.length > 0) {
            texParts.push(detourContent);
          }
          texParts.push(`\\end{depthframe}`);
          texParts.push(``);
        }
      }
    }
  }

  texParts.push(`\\end{document}`);

  return texParts.join('\n');
}

/**
 * Registers the LaTeX / Beamer serializer on a SerializationPort registry.
 *
 * @param {object} [registry=getDefaultSerializerRegistry()]
 * @returns {object} The registry instance.
 */
export function registerLatexSerializer(registry = getDefaultSerializerRegistry()) {
  registry.register('latex', serializeTopologyToLatex);
  registry.register('beamer', serializeTopologyToLatex);
  return registry;
}

// Automatically register LaTeX and Beamer serializers with the global registry
registerLatexSerializer(getDefaultSerializerRegistry());

export default {
  parseLatexToTopology,
  parseLatexToHTML,
  serializeTopologyToLatex,
  stripLatexComments,
  renderLatexBodyHTML,
  escapeLatexText,
  registerLatexSerializer
};
