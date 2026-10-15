import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  INVENTORY_SCHEMA_VERSION,
  buildInventory,
  compareInventories,
  computeCorpusDigest,
  inspectDocument,
  listMarkdownFiles
} from '../src/inventory.mjs';

const execFileAsync = promisify(execFile);
const CLI = new URL('../scripts/inventory-content.mjs', import.meta.url).pathname;

async function withCorpus(files, callback) {
  const root = await mkdtemp(join(tmpdir(), 'corpus-inventory-'));
  try {
    for (const [name, content] of Object.entries(files)) {
      if (name.includes('/')) {
        await mkdir(join(root, name.slice(0, name.lastIndexOf('/'))), { recursive: true });
      }
      await writeFile(join(root, name), content);
    }
    return await callback(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('listMarkdownFiles returns only top-level .md files in deterministic order', async () => {
  await withCorpus(
    {
      'b.md': 'b',
      'a.md': 'a',
      'C.MD': 'c',
      'ignored.txt': 'x',
      'sub/nested.md': 'n'
    },
    async (root) => {
      assert.deepEqual(await listMarkdownFiles(root), ['C.MD', 'a.md', 'b.md']);
    }
  );
});

test('inspectDocument preserves exact byte size, checksum, BOM, and zero-width counts', async () => {
  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  const body = Buffer.from('2026第一解码：快\uFEFF3计划--甲财经.md body\r\n', 'utf8');
  await withCorpus(
    { '2026第一解码：快\uFEFF3计划--甲财经.md': Buffer.concat([bom, body]) },
    async (root) => {
      const record = await inspectDocument(root, '2026第一解码：快\uFEFF3计划--甲财经.md');
      assert.equal(record.sizeBytes, bom.length + body.length);
      assert.equal(record.sha256.length, 64);
      assert.equal(record.bom, true);
      assert.equal(record.zeroWidth.FEFF, 2);
      assert.equal(record.lineEndings.dominant, 'CRLF');
      assert.equal(record.title.source, '甲财经');
    }
  );
});
