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
