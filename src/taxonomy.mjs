/**
 * Filename-driven category taxonomy for the Markdown corpus.
 *
 * Categories are derived from observed filename patterns (editorial prefix
 * and source suffix), not from document bodies. Rule order is significant:
 * the first matching rule wins, and an unmatched document is assigned the
 * configured fallback category.
 */

import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeTitle } from './titles.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_TAXONOMY_PATH = resolve(
  SCRIPT_DIR,
  '..',
  'config',
  'content-categories.json'
);

/** Compile and validate the raw taxonomy JSON object. */
