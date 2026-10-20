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

function parseArguments(argv) {
  const options = {
    command: null,
    root: DEFAULT_ROOT,
    taxonomy: DEFAULT_TAXONOMY_PATH,
    corpusDir: DEFAULT_CORPUS_DIR,
    manifest: DEFAULT_MANIFEST_PATH,
    archived: true,
    json: false,
    quiet: false,
    help: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!options.command && !arg.startsWith('-')) {
      if (!COMMANDS.has(arg)) {
        throw new Error(`Unknown command: ${arg}`);
      }
      options.command = arg;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--json' || arg === '-j') {
      options.json = true;
    } else if (arg === '--quiet' || arg === '-q') {
      options.quiet = true;
    } else if (arg === '--active') {
      options.archived = false;
    } else if (['--root', '-r', '--taxonomy', '-t', '--corpus-dir', '-d', '--manifest', '-m'].includes(arg)) {
      const value = argv[index + 1];
      if (!value || value.startsWith('-')) {
        throw new Error(`Missing value for ${arg}`);
      }
      const key = arg === '--root' || arg === '-r' ? 'root'
        : arg === '--taxonomy' || arg === '-t' ? 'taxonomy'
        : arg === '--corpus-dir' || arg === '-d' ? 'corpusDir' : 'manifest';
      options[key] = key === 'taxonomy' ? resolve(value) : value;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (!options.help && !options.command) {
    throw new Error('Missing command (migrate|verify|rollback|plan)');
  }
  return options;
}

function printUsage() {
  process.stdout.write(
    [
      'Usage: node scripts/migrate-content.mjs <migrate|verify|rollback|plan> [options]',
      '',
      '  -r, --root <dir>        Corpus root (default: repository root)',
      '  -t, --taxonomy <file>   Category taxonomy JSON',
      '  -d, --corpus-dir <dir>  Migrated corpus directory (default: content/corpus)',
      '  -m, --manifest <file>   Manifest JSON path (default: content/manifest.json)',
      '      --active           Set archived: false in generated frontmatter',
      '  -j, --json             Emit machine-readable result',
      '  -q, --quiet            Suppress human-readable summary',
      '  -h, --help             Show this help'
    ].join('\n') + '\n'
  );
}

