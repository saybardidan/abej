#!/usr/bin/env node
/**
 * Inventory importer / verifier for the inherited Markdown corpus.
 *
 * Usage:
 *   node scripts/inventory-content.mjs [--root <dir>] [--out <file>] [--check] [--json] [--quiet]
 *
 * Default root is the repository root (the parent of scripts/).
 * Default output is content/inventory.json.
 *
 * --check verifies the checked-in inventory against the current corpus without
 * writing anything, exiting non-zero on any drift or validation failure.
 * This tool is strictly read-only with respect to Markdown document bodies.
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInventory, compareInventories } from '../src/inventory.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(SCRIPT_DIR, '..');
const DEFAULT_OUT = join(DEFAULT_ROOT, 'content', 'inventory.json');

function parseArguments(argv) {
  const options = {
    root: DEFAULT_ROOT,
    out: DEFAULT_OUT,
    check: false,
    json: false,
    quiet: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--check' || arg === '-c') {
      options.check = true;
    } else if (arg === '--json' || arg === '-j') {
      options.json = true;
    } else if (arg === '--quiet' || arg === '-q') {
      options.quiet = true;
    } else if (arg === '--root' || arg === '-r' || arg === '--out' || arg === '-o') {
      const value = argv[index + 1];
      if (!value || value.startsWith('-')) {
        throw new Error(`Missing value for ${arg}`);
      }
      options[arg === '--root' || arg === '-r' ? 'root' : 'out'] = resolve(value);
      index += 1;
    } else if (arg === '--help' || arg === '-h') {
      return { help: true };
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}

function printUsage() {
  process.stdout.write(
    [
      'Usage: node scripts/inventory-content.mjs [options]',
      '',
      '  -r, --root <dir>   Corpus directory (default: repository root)',
      '  -o, --out <file>   Inventory JSON output (default: content/inventory.json)',
      '  -c, --check        Verify existing inventory without writing',
      '  -j, --json         Emit machine-readable summary',
      '  -q, --quiet        Suppress human-readable summary',
      '  -h, --help         Show this help'
    ].join('\n') + '\n'
  );
}

function formatReport(inventory, differences) {
  const { summary, duplicates, corpusDigest } = inventory;
  const lines = [
    `Corpus inventory ${differences ? '(check)' : '(generated)'}`,
    `  documents:          ${summary.documentCount}`,
    `  total bytes:        ${summary.totalBytes}`,
    `  valid UTF-8:        ${summary.validUtf8Count}`,
    `  BOM files:          ${summary.bomCount}`,
    `  zero-width files:   ${summary.zeroWidthFileCount}`,
    `  invisible chars:    ${summary.totalInvisibleCharacters}`,
    `  line endings:       ${JSON.stringify(summary.lineEndingDistribution)}`,
    `  identical groups:   ${duplicates.identicalContent.length}`,
    `  duplicate headlines:${duplicates.duplicateHeadlines.length}`,
    `  duplicate stems:    ${duplicates.duplicateStems.length}`,
    `  corpus digest:      ${corpusDigest}`
  ];
  if (differences) {
    lines.push(`  status:             ${differences.length === 0 ? 'OK' : 'DRIFT'}`);
    for (const difference of differences) lines.push(`    - ${difference}`);
  }
  return lines.join('\n') + '\n';
}
