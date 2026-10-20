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

async function main() {
  let options;
  try {
    options = parseArguments(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    printUsage();
    return;
  }

  const root = resolve(options.root);
  let result;
  try {
    if (options.command === 'plan') {
      const { manifest } = await planMigration(root, {
        taxonomyPath: options.taxonomy,
        corpusDir: options.corpusDir,
        archived: options.archived
      });
      result = { command: 'plan', manifest };
    } else if (options.command === 'migrate') {
      const { manifest } = await migrateContent(root, {
        taxonomyPath: options.taxonomy,
        corpusDir: options.corpusDir,
        manifestPath: options.manifest,
        archived: options.archived
      });
      result = { command: 'migrate', manifest };
    } else if (options.command === 'verify') {
      const problems = await verifyMigration(root, { manifestPath: options.manifest });
      let manifest = null;
      try {
        manifest = validateManifest(JSON.parse(
          await readFile(resolve(root, options.manifest), 'utf8')
        ));
      } catch {
        // Problems already describe the unreadable manifest.
      }
      result = { command: 'verify', ok: problems.length === 0, problems, manifest };
    } else if (options.command === 'rollback') {
      const { restored } = await rollbackContent(root, { manifestPath: options.manifest });
      result = { command: 'rollback', restored };
    }
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = 1;
    return;
  }

  if (options.json) {
    const payload = result.command === 'verify'
      ? { command: result.command, ok: result.ok, problems: result.problems, summary: result.manifest?.summary ?? null }
      : { command: result.command, summary: result.manifest.summary, corpusDigest: result.manifest.corpusDigest, restored: result.restored ?? null };
    process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
  } else if (!options.quiet) {
    if (result.command === 'verify') {
      process.stdout.write(
        result.ok
          ? 'Migration verification OK\n'
          : `Migration verification FAILED (${result.problems.length} problem(s))\n` +
            result.problems.map((p) => `  - ${p}`).join('\n') + '\n'
      );
    } else if (result.command === 'rollback') {
      process.stdout.write(`Rollback complete: ${result.restored} document(s) restored\n`);
    } else {
      const { summary, corpusDigest } = result.manifest;
      process.stdout.write(
        [
          `Migration ${result.command}: ${summary.documentCount} document(s), ${summary.totalBytes} bytes`,
          `  categories: ${JSON.stringify(summary.categoryCounts)}`,
          `  corpus digest: ${corpusDigest}`
        ].join('\n') + '\n'
      );
    }
  }

  if (result.command === 'verify' && !result.ok) {
    process.exitCode = 1;
  }
}

await main();
