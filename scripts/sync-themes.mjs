#!/usr/bin/env node
/**
 * @file sync-themes.mjs
 * @description Build-time GitHub theme sync & vendored Albedo manifest verifier.
 *
 * Zero npm dependencies — uses native Node.js ESM, `fetch`, `node:fs/promises`,
 * and `node:path`. Fetches `albedo.css` and `manifest.json` from GitHub Releases
 * (defaulting to `nullsequitur/albedo@latest`), validates them against the pure
 * Core Theme parser (`parseAlbedoManifest`), and updates `src/themes/albedo/`.
 *
 * Usage:
 *   node scripts/sync-themes.mjs [--repo owner/repo] [--ref latest|v1.0.0] [--out dir] [--allow-fallback] [--check]
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  DEFAULT_ALBEDO_REPO,
  parseAlbedoManifest,
  resolveGitHubThemeSpec
} from '../src/core/theme.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
export const DEFAULT_ALBEDO_OUT_DIR = path.join(REPO_ROOT, 'src', 'themes', 'albedo');

/**
 * Parses CLI flags into an options object for `syncAlbedoThemes()`.
 *
 * @param {string[]} argv - CLI argument list (typically `process.argv.slice(2)`).
 * @returns {{
 *   repo: string,
 *   ref: string,
 *   outDir: string,
 *   allowFallback: boolean,
 *   checkOnly: boolean,
 *   help: boolean
 * }}
 */
export function parseCliArgs(argv = []) {
  const opts = {
    repo: process.env.ALBEDO_REPO || DEFAULT_ALBEDO_REPO,
    ref: process.env.ALBEDO_REF || 'latest',
    outDir: DEFAULT_ALBEDO_OUT_DIR,
    allowFallback: false,
    checkOnly: false,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--allow-fallback') {
      opts.allowFallback = true;
    } else if (arg === '--check') {
      opts.checkOnly = true;
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--repo' && argv[i + 1]) {
      opts.repo = argv[++i];
    } else if (arg.startsWith('--repo=')) {
      opts.repo = arg.slice('--repo='.length);
    } else if (arg === '--ref' && argv[i + 1]) {
      opts.ref = argv[++i];
    } else if (arg.startsWith('--ref=')) {
      opts.ref = arg.slice('--ref='.length);
    } else if (arg === '--out' && argv[i + 1]) {
      opts.outDir = path.resolve(argv[++i]);
    } else if (arg.startsWith('--out=')) {
      opts.outDir = path.resolve(arg.slice('--out='.length));
    }
  }

  return opts;
}

/**
 * Validates downloaded or vendored Albedo CSS and manifest JSON assets.
 *
 * @param {{ cssText: string, manifestJson: string|object, source?: string }} assets
 * @returns {{ flavors: ReadonlyArray<Readonly<object>>, manifestObj: object }}
 * @throws {Error} If CSS is missing `--albedo-base` or manifest fails `parseAlbedoManifest()`.
 */
export function validateAlbedoAssets({ cssText, manifestJson, source = 'albedo' }) {
  if (typeof cssText !== 'string' || !cssText.includes('--albedo-base')) {
    throw new Error('Invalid albedo.css: expected stylesheet to define "--albedo-base".');
  }

  let manifestObj = manifestJson;
  if (typeof manifestJson === 'string') {
    try {
      manifestObj = JSON.parse(manifestJson);
    } catch (err) {
      throw new Error(`Invalid manifest.json: failed to parse JSON (${err.message}).`);
    }
  }

  const flavors = parseAlbedoManifest(manifestObj, source);
  if (!Array.isArray(flavors) || flavors.length === 0) {
    throw new Error('Invalid manifest.json: parsed flavor list is empty.');
  }

  return { flavors, manifestObj };
}

/**
 * Reads and validates the vendored Albedo snapshot directory on disk.
 *
 * @param {string} [outDir=DEFAULT_ALBEDO_OUT_DIR]
 * @returns {Promise<{ ok: true, outDir: string, flavorCount: number, flavorIds: string[] }>}
 */
export async function validateVendoredSnapshot(outDir = DEFAULT_ALBEDO_OUT_DIR) {
  const cssPath = path.join(outDir, 'albedo.css');
  const manifestPath = path.join(outDir, 'manifest.json');

  const [cssText, manifestText] = await Promise.all([
    fs.readFile(cssPath, 'utf8'),
    fs.readFile(manifestPath, 'utf8')
  ]);

  const { flavors } = validateAlbedoAssets({
    cssText,
    manifestJson: manifestText,
    source: 'vendored'
  });

  return {
    ok: true,
    outDir,
    flavorCount: flavors.length,
    flavorIds: flavors.map((f) => f.id)
  };
}

/**
 * Synchronizes `albedo.css` and `manifest.json` from a GitHub Release into `outDir`.
 * Supports `--check` validation mode and `--allow-fallback` offline/unpublished fallback.
 *
 * @param {object} [options={}]
 * @param {string} [options.repo='nullsequitur/albedo'] - GitHub `owner/repo` slug.
 * @param {string} [options.ref='latest'] - Release tag or `'latest'`.
 * @param {string} [options.outDir=DEFAULT_ALBEDO_OUT_DIR] - Destination directory.
 * @param {boolean} [options.allowFallback=false] - Fall back to validating vendored snapshot on fetch failure.
 * @param {boolean} [options.checkOnly=false] - Skip network fetch and only validate vendored files.
 * @param {Function} [options.fetchImpl=globalThis.fetch] - Fetch implementation (injectable for tests).
 * @param {object} [options.logger=console] - Logger (`log`, `warn`).
 * @returns {Promise<object>} Result summary (`status: 'valid' | 'synced' | 'fallback'`).
 */
export async function syncAlbedoThemes(options = {}) {
  const repo = typeof options.repo === 'string' && options.repo.trim()
    ? options.repo.trim()
    : (process.env.ALBEDO_REPO || DEFAULT_ALBEDO_REPO);
  const ref = typeof options.ref === 'string' && options.ref.trim()
    ? options.ref.trim()
    : (process.env.ALBEDO_REF || 'latest');
  const outDir = options.outDir ? path.resolve(options.outDir) : DEFAULT_ALBEDO_OUT_DIR;
  const allowFallback = Boolean(options.allowFallback);
  const checkOnly = Boolean(options.checkOnly);
  const fetchFn = typeof options.fetchImpl === 'function' ? options.fetchImpl : globalThis.fetch;
  const logger = options.logger || console;

  if (checkOnly) {
    const validated = await validateVendoredSnapshot(outDir);
    logger.log?.(
      `[sync-themes] Vendored Albedo snapshot valid (${validated.flavorCount} flavors: ${validated.flavorIds.join(', ')}).`
    );
    return {
      status: 'valid',
      repo,
      ref,
      ...validated
    };
  }

  const resolved = resolveGitHubThemeSpec({
    type: 'github',
    repo,
    ref,
    strategy: 'release',
    css: 'albedo.css',
    manifest: 'manifest.json'
  });

  async function downloadAssets() {
    if (typeof fetchFn !== 'function') {
      throw new Error('No fetch implementation available.');
    }

    const [cssRes, manifestRes] = await Promise.all([
      fetchFn(resolved.cssUrl),
      fetchFn(resolved.manifestUrl)
    ]);

    if (!cssRes || !cssRes.ok) {
      const status = cssRes && typeof cssRes.status === 'number' ? cssRes.status : 'unknown';
      throw new Error(`Failed to fetch ${resolved.cssUrl} (HTTP ${status}).`);
    }
    if (!manifestRes || !manifestRes.ok) {
      const status = manifestRes && typeof manifestRes.status === 'number' ? manifestRes.status : 'unknown';
      throw new Error(`Failed to fetch ${resolved.manifestUrl} (HTTP ${status}).`);
    }

    const [cssText, manifestText] = await Promise.all([
      cssRes.text(),
      manifestRes.text()
    ]);

    return { cssText, manifestText };
  }

  let downloaded;
  try {
    downloaded = await downloadAssets();
  } catch (err) {
    if (allowFallback) {
      const reason = err instanceof Error ? err.message : String(err);
      logger.warn?.(
        `[sync-themes] Upstream release unavailable for ${repo}@${ref} (${reason}). Falling back to vendored snapshot in ${outDir}.`
      );
      const validated = await validateVendoredSnapshot(outDir);
      logger.log?.(
        `[sync-themes] Vendored fallback verified (${validated.flavorCount} flavors: ${validated.flavorIds.join(', ')}).`
      );
      return {
        status: 'fallback',
        repo,
        ref,
        reason,
        ...validated
      };
    }
    throw err;
  }

  const { flavors } = validateAlbedoAssets({
    cssText: downloaded.cssText,
    manifestJson: downloaded.manifestText,
    source: `github:${repo}@${ref}`
  });

  await fs.mkdir(outDir, { recursive: true });
  await Promise.all([
    fs.writeFile(path.join(outDir, 'albedo.css'), downloaded.cssText, 'utf8'),
    fs.writeFile(path.join(outDir, 'manifest.json'), downloaded.manifestText, 'utf8')
  ]);

  const flavorIds = flavors.map((f) => f.id);
  logger.log?.(
    `[sync-themes] Synced ${flavors.length} Albedo flavors from ${repo}@${ref} -> ${outDir} (${flavorIds.join(', ')}).`
  );

  return {
    status: 'synced',
    ok: true,
    repo,
    ref,
    outDir,
    flavorCount: flavors.length,
    flavorIds
  };
}

// Run CLI entrypoint when executed directly
const isDirectExecution = process.argv[1]
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      'Usage: node scripts/sync-themes.mjs [--repo owner/repo] [--ref latest|tag] [--out dir] [--allow-fallback] [--check]'
    );
    process.exit(0);
  }

  syncAlbedoThemes(opts).catch((err) => {
    console.error(`[sync-themes] Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
