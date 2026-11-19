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

/** Parse arguments for the report command. */
export function parseReportArguments(argv) {
  return parseCliArguments(argv, {
    commands: ['report'],
    usage: REPORT_USAGE,
    options: {
      root: { alias: '-r', type: 'string', default: null },
      out: { alias: '-o', type: 'string', default: null },
      baseline: { alias: '-b', type: 'string', default: null },
      manifest: { alias: '-m', type: 'string', default: null },
      format: { type: 'string', default: 'text' },
      quiet: { alias: '-q', type: 'boolean', default: false }
    }
  });
}

/** Run the report command programmatically. */
export async function runReport(argv, { defaultRoot } = {}) {
  let parsed;
  try {
    const result = parseReportArguments(argv);
    if (!result.help && !['text', 'json'].includes(result.values.format)) {
      throw new Error(`--format must be text or json, received: ${result.values.format}`);
    }
    parsed = result;
  } catch (error) {
    return { report: null, exitCode: EXIT_CODES.USAGE, stdout: formatCliError(error.message) };
  }
  if (parsed.help) {
    return { report: null, exitCode: EXIT_CODES.OK, stdout: REPORT_USAGE + '\n' };
  }

  const root = parsed.values.root ? resolve(parsed.values.root) : resolve(defaultRoot ?? '.');
  const asJson = parsed.values.format === 'json' ||
    (parsed.values.out !== null && parsed.values.out.endsWith('.json'));

  try {
    const inventory = await buildInventory(root);
    let baselineInventory = null;
    let baselineManifest = null;
    let currentManifest = null;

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
    const diagnosticsByFile = await collectDiagnostics(root, await (async () => {
      const { listMarkdownFiles } = await import('../inventory.mjs');
      return listMarkdownFiles(root);
    })());
    const report = buildReport({
      inventory,
      diagnosticsByFile,
      baselineInventory,
      baselineManifest,
      currentManifest
    });
    const rendered = asJson ? formatJsonReport(report) : formatTextReport(report);
    if (parsed.values.out) {
      const outPath = resolve(parsed.values.out);
      await mkdir(resolve(outPath, '..'), { recursive: true });
      await writeFile(outPath, rendered, 'utf8');
    }
    return {
      report,
      exitCode: report.exitCode,
      stdout: parsed.values.quiet ? '' : rendered
    };
  } catch (error) {
    return {
      report: null,
      exitCode: EXIT_CODES.FAILURE,
      stdout: formatCliError(error.message)
    };
  }
}
