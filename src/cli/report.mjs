/**
 * `report` command: generate a corpus diagnostic report (text or JSON),
 * optionally writing it to disk and/or comparing against a baseline manifest
 * or inventory for incremental drift detection.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildInventory } from '../inventory.mjs';
import { collectDiagnostics, readJsonSnapshot } from './check.mjs';
import {
  buildReport,
  formatJsonReport,
  formatTextReport
} from '../reporting/summary.mjs';
import { EXIT_CODES, formatCliError, parseCliArguments } from './args.mjs';

export const REPORT_USAGE = [
  'Usage: node scripts/check-content.mjs report [options]',
  '',
  '  -r, --root <dir>       Corpus directory (default: repository root)',
  '  -o, --out <file>       Write report (JSON or text) to this file',
  '  -b, --baseline <file>  Baseline inventory JSON for incremental comparison',
  '  -m, --manifest <file>  Baseline migration manifest JSON for delta comparison',
  '  --format <text|json>   Output format (default: text)',
  '  -q, --quiet            Suppress stdout report',
  '  -h, --help             Show this help'
].join('\n');
