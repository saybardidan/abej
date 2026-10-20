#!/usr/bin/env node
/**
 * Reversible Markdown corpus migration CLI.
 *
 * Usage:
 *   node scripts/migrate-content.mjs <migrate|verify|rollback|plan> [options]
 *
 * Options:
 *   -r, --root <dir>       Corpus root (default: repository root)
 *   -t, --taxonomy <file>  Category taxonomy JSON (default: config/content-categories.json)
 *   -d, --corpus-dir <dir> Migrated corpus directory relative to root (default: content/corpus)
 *   -m, --manifest <file>  Manifest JSON path relative to root (default: content/manifest.json)
 *   --active               Mark archived: false in generated frontmatter
 *   -j, --json             Emit machine-readable result
 *   -q, --quiet            Suppress human-readable summary
 *   -h, --help             Show usage
 *
 * Exit codes: 0 success, 1 verification/drift error, 2 invalid arguments.
 */

import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_CORPUS_DIR,
  DEFAULT_MANIFEST_PATH,
  migrateContent,
  planMigration,
  rollbackContent,
  validateManifest,
  verifyMigration
} from '../src/migration.mjs';
import { DEFAULT_TAXONOMY_PATH } from '../src/taxonomy.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(SCRIPT_DIR, '..');
const COMMANDS = new Set(['migrate', 'verify', 'rollback', 'plan']);

