/**
 * @file markdown.js
 * @description Markdown Inbound & Outbound Adapter for paraslides.
 *
 * Implements lightweight, dependency-free Markdown parsing into the Core Deck Topology
 * and semantic HTML schema conforming to docs/HTML_SCHEMA.md.
 *
 * Delimiters:
 * - `# Section Title`: Splits thematic sections (Y-axis)
 * - `---`: Splits pages within a section (X-axis)
 * - `+++`: Splits attached detour slides (Z-axis, z >= 1)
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
 * Validates a Markdown link URL against a safe protocol/path allowlist.
 * Allows: http:, https:, mailto:, #, ./, ../, and single-leading-slash relative paths (/).
 * Rejects javascript:, data:, vbscript:, protocol-relative //, and unknown schemes.
 *
 * @private
 * @param {string} rawUrl
 * @returns {string|null} Sanitized URL string, or null if disallowed.
 */
function sanitizeLinkUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Reject embedded control characters or backslashes (which browsers normalize to `/` on http(s) origins)
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('mailto:')
  ) {
    return trimmed;
  }

  if (
    trimmed.startsWith('#') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../') ||
    (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\'))
  ) {
    return trimmed;
  }

  return null;
}

/**
 * Checks whether a line opens a fenced code block (``` or ~~~).
 *
 * @private
 * @param {string} line
 * @returns {{ char: string, length: number, info: string }|null}
 */
function matchOpeningFence(line) {
  const match = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
  if (!match) return null;
  const marker = match[1];
  const char = marker[0];
  const info = match[2].trim();
  // CommonMark: backtick fence info strings cannot contain backticks
  if (char === '`' && info.includes('`')) return null;
  return { char, length: marker.length, info };
}

/**
 * Checks whether a line closes the active fenced code block.
 *
 * @private
 * @param {string} line
 * @param {{ char: string, length: number }} fence
 * @returns {boolean}
 */
function isClosingFence(line, fence) {
  const trimmed = line.trim();
  if (trimmed.length < fence.length) return false;
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] !== fence.char) return false;
  }
  return true;
}

/**
 * Strips optional leading YAML frontmatter (`--- ... ---`) from Markdown text.
 * Only strips when line 0 is `---`, a closing `---` follows, and the block contains
 * valid `key: value` frontmatter lines before slide content.
 *
 * @private
 * @param {string} text
 * @returns {string}
 */
function stripYamlFrontmatter(text) {
  const normalized = text.replace(/^\uFEFF/, '');
  const lines = normalized.split(/\r?\n/);
  if (lines.length < 3 || !/^---\s*$/.test(lines[0])) {
    return normalized;
  }

  let closeIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (/^---\s*$/.test(lines[i])) {
      closeIdx = i;
      break;
    }
  }

  if (closeIdx === -1) {
    return normalized;
  }

  const frontmatterLines = lines.slice(1, closeIdx);
  let hasKeyValue = false;
  for (const fmLine of frontmatterLines) {
    const trimmed = fmLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (/^[A-Za-z0-9_-]+\s*:/.test(fmLine)) {
      hasKeyValue = true;
    } else if (hasKeyValue && (/^\s+\S/.test(fmLine) || /^-\s+\S/.test(fmLine))) {
      // Indented continuation or YAML list item under a key
      continue;
    } else {
      // Not valid YAML frontmatter (e.g. slide content between --- delimiters)
      return normalized;
    }
  }

  if (!hasKeyValue) {
    return normalized;
  }

  return lines.slice(closeIdx + 1).join('\n').trim();
}

/**
 * Splits an array of lines on a delimiter line predicate, ignoring lines inside
 * fenced code blocks (``` or ~~~).
 *
 * @private
 * @param {string[]} lines
 * @param {(line: string) => boolean} isDelimiter
 * @returns {string[]} Non-empty trimmed blocks
 */
function splitOutsideFences(lines, isDelimiter) {
  const blocks = [];
  let current = [];
  let activeFence = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (activeFence) {
      current.push(line);
      if (isClosingFence(line, activeFence)) {
        activeFence = null;
      }
      continue;
    }

    const opened = matchOpeningFence(line);
    if (opened) {
      activeFence = opened;
      current.push(line);
      continue;
    }

    if (isDelimiter(line)) {
      const joined = current.join('\n').trim();
      if (joined.length > 0) {
        blocks.push(joined);
      }
      current = [];
    } else {
      current.push(line);
    }
  }

  const remaining = current.join('\n').trim();
  if (remaining.length > 0) {
    blocks.push(remaining);
  }

  return blocks;
}

/**
 * Replaces Markdown links `[label](url)` with tokenized safe HTML or neutralized label,
 * handling balanced parentheses inside URLs (e.g. `javascript:alert(1)` or Wikipedia URLs).
 *
 * @private
 * @param {string} text
 * @param {(label: string, rawUrl: string) => string} replacer
 * @returns {string}
 */
function replaceMarkdownLinks(text, replacer) {
  let out = '';
  let i = 0;
  const len = text.length;

  while (i < len) {
    const isImage = text[i] === '!' && i + 1 < len && text[i + 1] === '[';
    if (text[i] === '[' || isImage) {
      const bracketStart = isImage ? i + 1 : i;
      // Find matching closing ']' with balanced inner brackets
      let bDepth = 1;
      let closeBracket = -1;
      for (let k = bracketStart + 1; k < len; k++) {
        if (text[k] === '[') bDepth++;
        else if (text[k] === ']') {
          bDepth--;
          if (bDepth === 0) {
            closeBracket = k;
            break;
          }
        }
      }

      if (closeBracket !== -1 && closeBracket + 1 < len && text[closeBracket + 1] === '(') {
        const label = text.substring(bracketStart + 1, closeBracket);
        // Scan balanced parentheses for the URL
        let depth = 1;
        let j = closeBracket + 2;
        while (j < len && depth > 0) {
          if (text[j] === '(') {
            depth++;
          } else if (text[j] === ')') {
            depth--;
          }
          if (depth > 0) j++;
        }
        if (depth === 0) {
          const rawUrl = text.substring(closeBracket + 2, j);
          out += replacer(label, rawUrl, isImage);
          i = j + 1;
          continue;
        }
      }
    }
    out += text[i];
    i++;
  }

  return out;
}

/**
 * Applies HTML escaping and inline emphasis (**bold**, *italic*) to plain text
 * (which may already contain token placeholders).
 *
 * @private
 * @param {string} text
 * @returns {string}
 */
function renderEscapedEmphasis(text) {
  let out = escapeHTML(text);
  // Bold
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Italic
  out = out.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  return out;
}

/**
 * Lightweight inline markdown to HTML converter with XSS protection.
 * Converts:
 * - `code` -> <code>code</code> (HTML-escaped, no nested markdown)
 * - <kbd>key</kbd> -> <kbd>key</kbd> (safe attribute-free inline kbd preserved)
 * - **bold** -> <strong>bold</strong>
 * - *italic* -> <em>italic</em>
 * - [text](url) -> <a href="url">text</a> (allowlisted protocols only; href escaped)
 *
 * @param {string} text
 * @returns {string}
 */
export function renderInlineMarkdown(text) {
  if (text === null || text === undefined || text === '') return '';

  let out = String(text);

  const tokens = [];
  let sentinel = '\u0000MDTOK';
  while (out.includes(sentinel)) {
    sentinel += '_';
  }

  const stash = (html) => {
    const idx = tokens.length;
    tokens.push(html);
    return `${sentinel}${idx}\u0000`;
  };

  // 1. Inline code spans (escaped and isolated from emphasis/links)
  out = out.replace(/`([^`]+)`/g, (_, code) => stash(`<code>${escapeHTML(code)}</code>`));

  // 2. Preserve safe, attribute-free inline <kbd>...</kbd>
  out = out.replace(/<kbd>([^<>]*)<\/kbd>/gi, (_, keyText) => stash(`<kbd>${escapeHTML(keyText)}</kbd>`));

  // 3. Protect inline/display math spans ($...$ and $$...$$) from emphasis mangling (e.g. $a * b * c$)
  out = out.replace(/\$\$[\s\S]+?\$\$|\$(?!\s)(?:\\\$|[^$\n])+?(?<!\s)\$/g, (mathExpr) => stash(escapeHTML(mathExpr)));

  // 4. Links & images with protocol allowlist and escaped href/src
  out = replaceMarkdownLinks(out, (label, rawUrl, isImage) => {
    const safeUrl = sanitizeLinkUrl(rawUrl);
    if (isImage) {
      if (!safeUrl) {
        return stash(escapeHTML(label));
      }
      return stash(`<img src="${escapeHTML(safeUrl)}" alt="${escapeHTML(label)}">`);
    }
    const renderedLabel = renderEscapedEmphasis(label);
    if (!safeUrl) {
      // Neutralize unsafe protocol links (javascript:, data:, vbscript:, etc.)
      return stash(renderedLabel);
    }
    return stash(`<a href="${escapeHTML(safeUrl)}">${renderedLabel}</a>`);
  });

  // 5. Escape remaining HTML entities and apply bold/italic
  out = renderEscapedEmphasis(out);

  // 6. Restore tokens (in reverse order so nested tokens inside links expand cleanly)
  for (let idx = tokens.length - 1; idx >= 0; idx--) {
    const placeholder = `${sentinel}${idx}\u0000`;
    out = out.split(placeholder).join(tokens[idx]);
  }

  return out;
}

/**
 * Lightweight block markdown to HTML converter for slide body.
 *
 * @param {string} content
 * @param {object} [options={}]
 * @param {boolean} [options.allowUnsafeHtml=false] - Opt-in to pass through raw HTML lines.
 * @returns {string}
 */
export function renderSlideBodyHTML(content, options = {}) {
  const allowUnsafeHtml = Boolean(options && options.allowUnsafeHtml === true);
  const lines = String(content || '').trim().split(/\r?\n/);
  const htmlParts = [];
  let inList = false;
  let paragraphBuffer = [];
  let activeFence = null;
  let codeBuffer = [];

  function flushParagraph() {
    if (paragraphBuffer.length > 0) {
      const pText = paragraphBuffer.join(' ').trim();
      if (pText) {
        htmlParts.push(`<p>${renderInlineMarkdown(pText)}</p>`);
      }
      paragraphBuffer = [];
    }
  }

  function flushList() {
    if (inList) {
      htmlParts.push('</ul>');
      inList = false;
    }
  }

  function flushCodeBlock() {
    if (activeFence) {
      htmlParts.push(`<pre><code>${escapeHTML(codeBuffer.join('\n'))}</code></pre>`);
      activeFence = null;
      codeBuffer = [];
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    // Fenced code block tracking
    if (activeFence) {
      if (isClosingFence(rawLine, activeFence)) {
        flushCodeBlock();
      } else {
        codeBuffer.push(rawLine);
      }
      continue;
    }

    const openedFence = matchOpeningFence(rawLine);
    if (openedFence) {
      flushParagraph();
      flushList();
      activeFence = openedFence;
      codeBuffer = [];
      continue;
    }

    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

    // Headings h1..h6
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = headingMatch[1].length;
      htmlParts.push(`<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`);
      continue;
    }

    // Blockquote
    if (/^>\s+(.+)$/.test(line)) {
      flushParagraph();
      flushList();
      const text = line.replace(/^>\s+/, '');
      htmlParts.push(`<blockquote><p>${renderInlineMarkdown(text)}</p></blockquote>`);
      continue;
    }

    // Unordered List item
    if (/^[-*]\s+(.+)$/.test(line)) {
      flushParagraph();
      if (!inList) {
        htmlParts.push('<ul>');
        inList = true;
      }
      const itemText = line.replace(/^[-*]\s+/, '');
      htmlParts.push(`<li>${renderInlineMarkdown(itemText)}</li>`);
      continue;
    }

    // Raw HTML line pass-through ONLY when explicitly opted in via allowUnsafeHtml
    if (
      allowUnsafeHtml &&
      (/^<[a-z][a-z0-9]*[^>]*>.*<\/[a-z][a-z0-9]*>$/i.test(line) || /^<[a-z][a-z0-9]*[^>]*\/?>$/i.test(line))
    ) {
      flushParagraph();
      flushList();
      htmlParts.push(line);
      continue;
    }

    // Regular text line (accumulate in paragraph)
    paragraphBuffer.push(line);
  }

  flushCodeBlock();
  flushParagraph();
  flushList();

  return htmlParts.join('\n');
}

/**
 * Extracts the first heading text from raw slide markdown, ignoring fenced code blocks.
 *
 * @private
 * @param {string} slideText
 * @returns {string} Heading or empty string
 */
function extractSlideHeading(slideText) {
  const lines = String(slideText || '').split(/\r?\n/);
  let activeFence = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (activeFence) {
      if (isClosingFence(line, activeFence)) {
        activeFence = null;
      }
      continue;
    }
    const opened = matchOpeningFence(line);
    if (opened) {
      activeFence = opened;
      continue;
    }
    const match = line.trim().match(/^#{1,6}\s+(.+)$/);
    if (match) {
      return match[1].trim();
    }
  }
  return '';
}

/**
 * Parses raw paraslides markdown text into an intermediate structural representation:
 * Array of sections -> Array of pages -> Main slide + Array of detour slides.
 *
 * @private
 * @param {string} markdownText
 * @param {object} [options={}]
 * @returns {Array<object>} Normalized sections array
 */
function parseMarkdownStructure(markdownText, options = {}) {
  if (typeof markdownText !== 'string') {
    throw new TypeError('Markdown input must be a string.');
  }

  const trimmed = markdownText.trim();
  if (trimmed.length === 0) {
    throw new RangeError('Markdown input cannot be empty.');
  }

  const cleaned = stripYamlFrontmatter(trimmed);
  if (cleaned.length === 0) {
    throw new RangeError('Markdown input cannot be empty.');
  }

  // Split into raw section blocks by `# Section Title`, ignoring fenced code blocks
  const lines = cleaned.split(/\r?\n/);
  const rawSections = [];
  let currentSectionTitle = null;
  let currentSectionLines = [];
  let activeFence = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (activeFence) {
      currentSectionLines.push(line);
      if (isClosingFence(line, activeFence)) {
        activeFence = null;
      }
      continue;
    }

    const opened = matchOpeningFence(line);
    if (opened) {
      activeFence = opened;
      currentSectionLines.push(line);
      continue;
    }

    const sectionMatch = line.match(/^#\s+(.+)$/);

    if (sectionMatch && !line.startsWith('##')) {
      if (currentSectionTitle !== null || currentSectionLines.length > 0) {
        rawSections.push({
          title: currentSectionTitle || 'Section 1',
          content: currentSectionLines.join('\n')
        });
        currentSectionLines = [];
      }
      currentSectionTitle = sectionMatch[1].trim();
    } else {
      currentSectionLines.push(line);
    }
  }

  // Push last section
  if (currentSectionTitle !== null || currentSectionLines.length > 0) {
    rawSections.push({
      title: currentSectionTitle || `Section ${rawSections.length + 1}`,
      content: currentSectionLines.join('\n')
    });
  }

  if (rawSections.length === 0) {
    throw new RangeError('Markdown deck must contain at least one section.');
  }

  // Process pages and detours for each section
  const parsedSections = rawSections.map((sec, y) => {
    // Split section content into pages using `---` delimiter (outside fenced code blocks)
    const rawPages = splitOutsideFences(
      sec.content.split(/\r?\n/),
      (line) => /^---\s*$/.test(line)
    );

    // If section had no slides, create a fallback page with the section title
    const effectivePages = rawPages.length > 0 ? rawPages : [`## ${sec.title}`];

    const pages = effectivePages.map((pageText, x) => {
      // Split page into main slide (z=0) and detours (z>=1) using `+++` delimiter (outside fences)
      const rawSlides = splitOutsideFences(
        pageText.split(/\r?\n/),
        (line) => /^\+\+\+\s*$/.test(line)
      );

      const mainSlideText = rawSlides[0] || '';
      const detourSlideTexts = rawSlides.slice(1);

      const mainTitle = extractSlideHeading(mainSlideText) || `Page ${x + 1}`;
      const pageId = `page-${y}-${x}`;
      const mainSlideId = `${pageId}-main`;

      const detours = detourSlideTexts.map((detourText, dIdx) => {
        const z = dIdx + 1;
        const detourTitle = extractSlideHeading(detourText) || `Detour ${z}`;
        return {
          id: `detour-${y}-${x}-${z}`,
          title: detourTitle,
          content: detourText,
          html: renderSlideBodyHTML(detourText, options)
        };
      });

      return {
        id: pageId,
        title: mainTitle,
        content: mainSlideText,
        slide: {
          id: mainSlideId,
          title: mainTitle,
          content: mainSlideText,
          html: renderSlideBodyHTML(mainSlideText, options)
        },
        detours
      };
    });

    return {
      id: `section-${y}`,
      title: sec.title,
      pages
    };
  });

  return parsedSections;
}

/**
 * Parses paraslides Markdown text into a validated immutable Deck Topology.
 *
 * @param {string} markdownText - Raw markdown text.
 * @param {object} [options={}] - Parser options.
 * @returns {Readonly<object>} Immutable Deck Topology.
 */
export function parseMarkdownToTopology(markdownText, options = {}) {
  const sections = parseMarkdownStructure(markdownText, options);
  return createDeckTopology(sections);
}

/**
 * Parses paraslides Markdown text into a semantic HTML string
 * conforming to docs/HTML_SCHEMA.md (<main id="deck">...).
 *
 * @param {string} markdownText - Raw markdown text.
 * @param {object} [options={}] - Options.
 * @returns {string} HTML markup string.
 */
function indentHtmlPreservingPre(html, indent) {
  const lines = String(html || '').split('\n');
  let insidePre = false;
  return lines.map((line) => {
    const wasInsidePre = insidePre;
    const opensPre = /<pre\b[^>]*>/i.test(line);
    const closesPre = /<\/pre>/i.test(line);
    if (opensPre && !closesPre) {
      insidePre = true;
    } else if (closesPre) {
      insidePre = false;
    }
    return wasInsidePre ? line : (indent + line);
  }).join('\n');
}

export function parseMarkdownToHTML(markdownText, options = {}) {
  const sections = parseMarkdownStructure(markdownText, options);
  const deckId = escapeHTML(options.deckId || 'deck');

  const sectionHtmls = sections.map((sec) => {
    const pageHtmls = sec.pages.map((page) => {
      const hasDetours = page.detours && page.detours.length > 0;
      const detourAttr = hasDetours ? ' data-has-detour="true"' : '';
      const detourClass = hasDetours ? ' has-detour' : '';

      const mainSlideHtml = `          <article class="slide slide-main${detourClass}" data-slide-title="${escapeHTML(page.slide.title)}"${detourAttr}>
            <div class="slide-content">
${indentHtmlPreservingPre(page.slide.html, '              ')}
            </div>
          </article>`;

      const detourHtmls = (page.detours || []).map((detour, dIdx) => {
        const z = dIdx + 1;
        return `          <article class="slide slide-detour" data-slide-title="${escapeHTML(detour.title)}" data-z="${z}">
            <div class="slide-content">
${indentHtmlPreservingPre(detour.html, '              ')}
            </div>
          </article>`;
      });

      const allSlidesHtml = [mainSlideHtml, ...detourHtmls].join('\n\n');

      return `        <div class="deck-page" data-page-title="${escapeHTML(page.title)}">
${allSlidesHtml}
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
 * Serializes an internal Deck Topology into paraslides Markdown format.
 * Preserves slide titles when slide content does not already start with a Markdown heading.
 *
 * @param {object} topology - Valid deck topology.
 * @param {object} [options={}] - Serialization options.
 * @returns {string} Formatted Markdown string.
 */
export function serializeTopologyToMarkdown(topology, options = {}) {
  assertValidTopology(topology);

  const markdownParts = [];

  for (let y = 0; y < topology.sections.length; y++) {
    const sec = topology.sections[y];
    markdownParts.push(`# ${sec.title || `Section ${y + 1}`}`);
    markdownParts.push('');

    const pageBlocks = [];

    for (let x = 0; x < sec.pages.length; x++) {
      const page = sec.pages[x];
      const slideParts = [];

      // Demote bare `# Heading` outside fences to `## Heading` so round-tripping doesn't split sections
      const demoteH1 = (text) => {
        const lines = text.split(/\r?\n/);
        let activeFence = null;
        return lines.map((l) => {
          if (activeFence) {
            if (isClosingFence(l, activeFence)) activeFence = null;
            return l;
          }
          const opened = matchOpeningFence(l);
          if (opened) {
            activeFence = opened;
            return l;
          }
          return /^#\s+/.test(l) ? `#${l}` : l;
        }).join('\n');
      };

      // Main Slide (z = 0)
      const mainTitle = page.title || (page.slide && page.slide.title) || `Page ${x + 1}`;
      const mainContent = demoteH1(((page.slide && page.slide.content) || page.content || '').trim());
      if (mainContent.length > 0) {
        if (/^#{1,6}\s+/.test(mainContent)) {
          slideParts.push(mainContent);
        } else {
          slideParts.push(`## ${mainTitle}\n${mainContent}`);
        }
      } else {
        slideParts.push(`## ${mainTitle}`);
      }

      // Detour Slides (z >= 1)
      if (Array.isArray(page.detours) && page.detours.length > 0) {
        for (let d = 0; d < page.detours.length; d++) {
          const detour = page.detours[d];
          const detourTitle = detour.title || `Detour ${d + 1}`;
          const detourContent = demoteH1((detour.content || '').trim());
          let formattedDetour;
          if (detourContent.length > 0) {
            formattedDetour = /^#{1,6}\s+/.test(detourContent)
              ? detourContent
              : `## ${detourTitle}\n${detourContent}`;
          } else {
            formattedDetour = `## ${detourTitle}`;
          }
          slideParts.push(`+++\n${formattedDetour}`);
        }
      }

      pageBlocks.push(slideParts.join('\n\n'));
    }

    markdownParts.push(pageBlocks.join('\n\n---\n\n'));
    markdownParts.push('');
  }

  return markdownParts.join('\n').trim();
}

/**
 * Registers the Markdown serializer (`markdown`, `md`) on a SerializationPort registry.
 *
 * @param {object} [registry=getDefaultSerializerRegistry()]
 * @returns {object} The registry instance.
 */
export function registerMarkdownSerializer(registry = getDefaultSerializerRegistry()) {
  registry.register('markdown', serializeTopologyToMarkdown);
  registry.register('md', serializeTopologyToMarkdown);
  return registry;
}

// Automatically register Markdown serializer with the global serialization registry
registerMarkdownSerializer(getDefaultSerializerRegistry());

export default {
  parseMarkdownToTopology,
  parseMarkdownToHTML,
  serializeTopologyToMarkdown,
  renderInlineMarkdown,
  renderSlideBodyHTML,
  registerMarkdownSerializer
};
