#!/usr/bin/env node
/**
 * @file build-pages.mjs
 * @description Zero-dependency static site assembler for GitHub Pages deployment.
 *
 * Packages the interactive paraslides manual (`index.html`, or any custom `--deck` file)
 * together with `src/` and `.nojekyll` into a subpath-safe static bundle (`_site/`)
 * ready for `actions/upload-pages-artifact` or any static web host.
 *
 * Usage:
 *   node scripts/build-pages.mjs [--deck index.html] [--out _site]
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
export const DEFAULT_OUT_DIR = path.join(REPO_ROOT, '_site');
export const DEFAULT_DECK_FILE = path.join(REPO_ROOT, 'index.html');

/**
 * Parses CLI flags for `buildPagesSite()`.
 *
 * @param {string[]} [argv=[]]
 * @returns {{ deckFile: string, outDir: string, help: boolean }}
 */
export function parsePagesCliArgs(argv = []) {
  const opts = {
    deckFile: DEFAULT_DECK_FILE,
    outDir: DEFAULT_OUT_DIR,
    help: false
  };

  const requireVal = (flag, value) => {
    if (typeof value !== 'string' || !value.trim() || value.startsWith('--')) {
      throw new TypeError(`Flag "${flag}" requires a non-empty value.`);
    }
    return value.trim();
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--deck') {
      opts.deckFile = path.resolve(REPO_ROOT, requireVal('--deck', argv[++i]));
    } else if (arg.startsWith('--deck=')) {
      opts.deckFile = path.resolve(REPO_ROOT, requireVal('--deck', arg.slice('--deck='.length)));
    } else if (arg === '--out') {
      opts.outDir = path.resolve(REPO_ROOT, requireVal('--out', argv[++i]));
    } else if (arg.startsWith('--out=')) {
      opts.outDir = path.resolve(REPO_ROOT, requireVal('--out', arg.slice('--out='.length)));
    }
  }

  return opts;
}

/**
 * Verifies that local `./src/...` references inside the assembled HTML exist in `outDir`
 * and rejects root-absolute `/src/...` paths that break on GitHub Pages project subpaths.
 *
 * @param {string} htmlText
 * @param {string} outDir
 * @returns {Promise<{ checkedAssets: string[] }>}
 */
export async function verifyPagesBundle(htmlText, outDir) {
  if (/["']\/src\//.test(htmlText)) {
    throw new Error(
      'Found root-absolute "/src/" asset reference in HTML. Use relative "./src/" paths for GitHub Pages subpath compatibility.'
    );
  }
  if (/["']\.\.\/src\//.test(htmlText)) {
    throw new Error(
      'Found parent-relative "../src/" asset reference in HTML. Use relative "./src/" paths so decks assemble cleanly at the site root.'
    );
  }

  const assetRegex = /["'](\.\/src\/[^"'\s?#]+)["']/g;
  const assetPaths = new Set();
  let match;
  while ((match = assetRegex.exec(htmlText)) !== null) {
    assetPaths.add(match[1]);
  }

  const checkedAssets = [];
  for (const relPath of assetPaths) {
    const resolved = path.resolve(outDir, relPath);
    const relativeToOut = path.relative(outDir, resolved);
    if (relativeToOut.startsWith('..') || path.isAbsolute(relativeToOut)) {
      throw new Error(`Asset reference escapes site directory: ${relPath}`);
    }
    try {
      await fs.access(resolved);
    } catch {
      throw new Error(`Referenced asset missing from Pages bundle: ${relPath}`);
    }
    checkedAssets.push(relPath);
  }

  return { checkedAssets };
}

/**
 * Assembles the GitHub Pages static site directory (`outDir`).
 *
 * @param {object} [options={}]
 * @param {string} [options.deckFile=DEFAULT_DECK_FILE] - Source presentation HTML file.
 * @param {string} [options.srcDir] - Source `src/` directory (defaults to `<repo>/src`).
 * @param {string} [options.outDir=DEFAULT_OUT_DIR] - Output site directory.
 * @param {object} [options.logger=console] - Logger (`log`).
 * @returns {Promise<{ ok: true, outDir: string, deckFile: string, checkedAssets: string[] }>}
 */
export async function buildPagesSite(options = {}) {
  const deckFile = options.deckFile ? path.resolve(options.deckFile) : DEFAULT_DECK_FILE;
  const srcDir = options.srcDir ? path.resolve(options.srcDir) : path.join(REPO_ROOT, 'src');
  const outDir = options.outDir ? path.resolve(options.outDir) : DEFAULT_OUT_DIR;
  const logger = options.logger || console;

  if (outDir === REPO_ROOT || outDir === path.dirname(REPO_ROOT)) {
    throw new Error(`Refusing to overwrite repository root as output directory: ${outDir}`);
  }

  const htmlText = await fs.readFile(deckFile, 'utf8');

  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(outDir, { recursive: true });

  await Promise.all([
    fs.writeFile(path.join(outDir, 'index.html'), htmlText, 'utf8'),
    fs.cp(srcDir, path.join(outDir, 'src'), { recursive: true }),
    fs.writeFile(path.join(outDir, '.nojekyll'), '', 'utf8')
  ]);

  const { checkedAssets } = await verifyPagesBundle(htmlText, outDir);

  logger.log?.(
    `[build-pages] Assembled static site at ${outDir} from ${path.basename(deckFile)} (verified ${checkedAssets.length} ./src/ assets).`
  );

  return {
    ok: true,
    outDir,
    deckFile,
    checkedAssets
  };
}

const isDirectExecution = process.argv[1]
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  const opts = parsePagesCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: node scripts/build-pages.mjs [--deck index.html] [--out _site]');
    process.exit(0);
  }
  buildPagesSite(opts).catch((err) => {
    console.error(`[build-pages] Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
