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
