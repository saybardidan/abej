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

test('buildInventory detects duplicate content and duplicate headlines across BOM variants', async () => {
  const body = Buffer.from('2026第一解码：快\uFEFF3计划--甲财经.md body\r\n', 'utf8');
  await withCorpus(
    {
      '2026第一解码：快\uFEFF3计划--甲财经.md': body,
      '2026第一解码：快3计划--乙财经.md': body,
      '2027科普盘点：快\uFEFF3计划--丙财经.md': Buffer.from('different\r\n', 'utf8')
    },
    async (root) => {
      const inventory = await buildInventory(root, { corpusLabel: 'fixture' });
      assert.equal(inventory.schemaVersion, INVENTORY_SCHEMA_VERSION);
      assert.equal(inventory.summary.documentCount, 3);
      assert.equal(inventory.summary.bomCount, 0);
      assert.equal(inventory.summary.zeroWidthFileCount, 2);
      assert.equal(inventory.duplicates.identicalContent.length, 1);
      assert.equal(inventory.duplicates.duplicateHeadlines.length, 1);
      assert.equal(inventory.duplicates.duplicateHeadlines[0].filenames.length, 3);
      const actual = await buildInventory(root, { corpusLabel: 'fixture' });
      assert.equal(
        JSON.stringify(inventory),
        JSON.stringify(actual),
        'inventory generation must be deterministic'
      );
    }
  );
});

test('compareInventories reports checksum, size, BOM, and filename drift', () => {
  const baseline = {
    schemaVersion: INVENTORY_SCHEMA_VERSION,
    corpusDigest: 'a',
    summary: { documentCount: 1 },
    documents: [
      { filename: 'a.md', sha256: 'h1', sizeBytes: 10, bom: false, zeroWidth: {} }
    ]
  };
  assert.deepEqual(compareInventories(baseline, baseline), []);

  const drifted = {
    schemaVersion: INVENTORY_SCHEMA_VERSION,
    corpusDigest: 'b',
    summary: { documentCount: 1 },
    documents: [
      { filename: 'a.md', sha256: 'h2', sizeBytes: 12, bom: true, zeroWidth: { FEFF: 1 } }
    ]
  };
  const differences = compareInventories(baseline, drifted);
  assert.ok(differences.includes('corpusDigest mismatch: expected a, actual b'));
  assert.ok(differences.includes('checksum changed: a.md'));
  assert.ok(differences.includes('size changed: a.md'));
  assert.ok(differences.includes('BOM state changed: a.md'));
  assert.ok(differences.includes('zero-width counts changed: a.md'));
});

test('computeCorpusDigest changes when filename or checksum changes', () => {
  const a = [{ filename: 'a.md', sha256: 'x' }];
  const b = [{ filename: 'b.md', sha256: 'x' }];
  const c = [{ filename: 'a.md', sha256: 'y' }];
  assert.notEqual(computeCorpusDigest(a), computeCorpusDigest(b));
  assert.notEqual(computeCorpusDigest(a), computeCorpusDigest(c));
});

test('CLI --check passes on clean corpus and exits 1 on content drift without writing', async () => {
  await withCorpus({ 'a.md': 'original\r\n' }, async (root) => {
    const out = join(root, 'content', 'inventory.json');
    const { stdout: gen } = await execFileAsync(process.execPath, [CLI, '--root', root, '--out', out, '--json']);
    assert.equal(JSON.parse(gen).summary.documentCount, 1);
    const before = await readFile(out, 'utf8');

    await execFileAsync(process.execPath, [CLI, '--root', root, '--out', out, '--check']);
    assert.equal(await readFile(out, 'utf8'), before);

    await writeFile(join(root, 'a.md'), 'modified\r\n', 'utf8');
    await assert.rejects(
      execFileAsync(process.execPath, [CLI, '--root', root, '--out', out, '--check']),
      (error) => error.code === 1 && /checksum changed: a\.md/.test(error.stderr)
    );
    assert.equal(await readFile(out, 'utf8'), before, '--check must never modify the inventory');
  });
});

test('CLI validates unknown options and missing option values', async () => {
  await assert.rejects(
    execFileAsync(process.execPath, [CLI, '--unknown']),
    (error) => error.code === 2 && /Unknown option/.test(error.stderr)
  );
  await assert.rejects(
    execFileAsync(process.execPath, [CLI, '--root']),
    (error) => error.code === 2 && /Missing value/.test(error.stderr)
  );
});
