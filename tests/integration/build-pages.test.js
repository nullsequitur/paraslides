/**
 * @file build-pages.test.js
 * @description Integration tests for GitHub Pages static site assembler (scripts/build-pages.mjs).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  buildPagesSite,
  verifyPagesBundle,
  parsePagesCliArgs
} from '../../scripts/build-pages.mjs';

describe('GitHub Pages Site Assembler (scripts/build-pages.mjs)', () => {
  it('assembles subpath-safe _site bundle with index.html, src/, and .nojekyll', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'paraslides-pages-'));
    const outDir = path.join(tmpDir, '_site');
    try {
      const result = await buildPagesSite({
        outDir,
        logger: { log() {} }
      });

      assert.strictEqual(result.ok, true);
      assert.ok(result.checkedAssets.includes('./src/styles/paraslides.css'));
      assert.ok(result.checkedAssets.includes('./src/runtime/bootstrap.js'));
      assert.ok(result.checkedAssets.includes('./src/themes/albedo/manifest.json'));

      // Verify essential files exist in assembled output
      await fs.access(path.join(outDir, 'index.html'));
      await fs.access(path.join(outDir, '.nojekyll'));
      await fs.access(path.join(outDir, 'src', 'runtime', 'bootstrap.js'));
      await fs.access(path.join(outDir, 'src', 'styles', 'paraslides.css'));
      await fs.access(path.join(outDir, 'src', 'themes', 'albedo', 'manifest.json'));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects root-absolute /src/, parent-relative ../src/, and missing assets in verifyPagesBundle', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'paraslides-pages-bad-'));
    try {
      await assert.rejects(
        () => verifyPagesBundle('<link href="/src/styles/paraslides.css">', tmpDir),
        /root-absolute/
      );
      await assert.rejects(
        () => verifyPagesBundle('<link href="../src/styles/paraslides.css">', tmpDir),
        /parent-relative/
      );
      await assert.rejects(
        () => verifyPagesBundle('<script src="./src/does-not-exist.js"></script>', tmpDir),
        /missing from Pages bundle/
      );
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('parses CLI flags safely and rejects empty flag values', () => {
    const parsed = parsePagesCliArgs(['--deck', 'index.html', '--out=custom-site']);
    assert.ok(parsed.deckFile.endsWith('index.html'));
    assert.ok(parsed.outDir.endsWith('custom-site'));

    assert.throws(() => parsePagesCliArgs(['--out=']), TypeError);
    assert.throws(() => parsePagesCliArgs(['--deck', '--out']), TypeError);
  });
});
