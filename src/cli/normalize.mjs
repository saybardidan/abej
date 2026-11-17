/**
 * `normalize` command: preview deterministic normalization results for the
 * corpus without writing to disk. Reports per-file change counts and emits a
 * JSON or text change manifest with optional output file.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { listMarkdownFiles, compareNames } from '../inventory.mjs';
import { loadContent } from '../core/loader.mjs';
import { EXIT_CODES, formatCliError, parseCliArguments } from './args.mjs';

export const NORMALIZE_USAGE = [
  'Usage: node scripts/check-content.mjs normalize [options]',
  '',
  '  -r, --root <dir>       Corpus directory (default: repository root)',
  '  -o, --out <file>       Write normalization preview JSON to this file',
  '  -j, --json             Emit machine-readable preview to stdout',
  '  -q, --quiet            Suppress human-readable output',
  '  -h, --help             Show this help'
].join('\n');

/** Parse arguments for the normalize command. */
export function parseNormalizeArguments(argv) {
  return parseCliArguments(argv, {
    commands: ['normalize'],
    usage: NORMALIZE_USAGE,
    options: {
      root: { alias: '-r', type: 'string', default: null },
      out: { alias: '-o', type: 'string', default: null },
      json: { alias: '-j', type: 'boolean', default: false },
      quiet: { alias: '-q', type: 'boolean', default: false }
    }
  });
}

/** Build the normalization preview for every Markdown file in `root`. */
