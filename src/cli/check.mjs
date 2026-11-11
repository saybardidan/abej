/**
 * `check` command: read-only corpus diagnostics using the core loader and
 * reporting layer. Emits deterministic text or JSON and returns structured
 * exit codes (0 pass, 1 validation/drift failure, 2 usage error).
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildInventory, listMarkdownFiles } from '../inventory.mjs';
import { loadContent } from '../core/loader.mjs';
import { buildReport, formatJsonReport, formatTextReport } from '../reporting/summary.mjs';
import { EXIT_CODES, formatCliError, parseCliArguments } from './args.mjs';

export const CHECK_USAGE = [
  'Usage: node scripts/check-content.mjs check [options]',
  '',
  '  -r, --root <dir>       Corpus directory (default: repository root)',
  '  -b, --baseline <file>  Baseline inventory JSON for incremental comparison',
  '  -m, --manifest <file>  Baseline migration manifest JSON for delta comparison',
  '  -j, --json             Emit machine-readable report',
  '  -q, --quiet            Suppress human-readable output',
  '      --strict           Treat info/warning diagnostics as failures',
  '  -h, --help             Show this help'
].join('\n');

/** Parse arguments for the check command. */
export function parseCheckArguments(argv) {
  return parseCliArguments(argv, {
    commands: ['check'],
    usage: CHECK_USAGE,
    options: {
      root: { alias: '-r', type: 'string', default: null },
      baseline: { alias: '-b', type: 'string', default: null },
      manifest: { alias: '-m', type: 'string', default: null },
      json: { alias: '-j', type: 'boolean', default: false },
      quiet: { alias: '-q', type: 'boolean', default: false },
      strict: { type: 'boolean', default: false }
    }
  });
}

/** Read and validate a JSON snapshot file; throws on malformed input. */
export async function readJsonSnapshot(path, label) {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('expected a JSON object');
    }
    if (!Array.isArray(parsed.documents)) {
      throw new Error('missing documents array');
    }
    return parsed;
  } catch (error) {
    throw new Error(`Cannot read ${label} ${path}: ${error.message}`);
  }
}

/** Collect per-document core loader diagnostics in deterministic order. */
export async function collectDiagnostics(root, filenames) {
  const results = [];
  for (const filename of filenames) {
    const record = await loadContent(root === '.' ? filename : resolve(root, filename), {
      from: 'file',
      filename,
      maxDiagnostics: 25
    });
    results.push({ filename, diagnostics: record.diagnostics });
  }
  return results;
}

/**
 * Run the check command programmatically.
 * @returns {Promise<{report: object, exitCode: number, stdout: string}>}
 */
export async function runCheck(argv, { defaultRoot } = {}) {
  let parsed;
  try {
    parsed = parseCheckArguments(argv);
  } catch (error) {
    return {
      report: null,
      exitCode: EXIT_CODES.USAGE,
      stdout: formatCliError(error.message)
    };
  }
  if (parsed.help) {
    return { report: null, exitCode: EXIT_CODES.OK, stdout: CHECK_USAGE + '\n' };
  }

  const root = parsed.values.root ? resolve(parsed.values.root) : resolve(defaultRoot ?? '.');
  let baselineInventory = null;
  let baselineManifest = null;
  let currentManifest = null;

  try {
    const inventory = await buildInventory(root);
    if (parsed.values.baseline) {
      baselineInventory = await readJsonSnapshot(resolve(parsed.values.baseline), 'baseline inventory');
    }
    if (parsed.values.manifest) {
      baselineManifest = await readJsonSnapshot(resolve(parsed.values.manifest), 'baseline manifest');
      currentManifest = {
        corpusDigest: inventory.corpusDigest,
        documents: inventory.documents.map((doc) => ({
          sourceFilename: doc.filename,
          checksum: doc.sha256,
          sizeBytes: doc.sizeBytes,
          title: doc.title.headline,
          category: doc.category
        }))
      };
    }
    const filenames = await listMarkdownFiles(root);
    const diagnosticsByFile = await collectDiagnostics(root, filenames);
    const report = buildReport({
      inventory,
      diagnosticsByFile,
      baselineInventory,
      baselineManifest,
      currentManifest,
      maxIssues: 500
    });
    if (parsed.values.strict && report.status !== 'pass') {
      report.exitCode = EXIT_CODES.FAILURE;
    }
    const stdout = parsed.values.json
      ? formatJsonReport(report)
      : parsed.values.quiet ? '' : formatTextReport(report);
    return { report, exitCode: report.exitCode, stdout };
  } catch (error) {
    return {
      report: null,
      exitCode: EXIT_CODES.FAILURE,
      stdout: formatCliError(error.message)
    };
  }
}
