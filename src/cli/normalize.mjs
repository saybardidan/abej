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
export async function buildNormalizationPreview(root) {
  const filenames = await listMarkdownFiles(root);
  const files = [];
  let changedFiles = 0;
  let totalChanges = 0;
  const rules = Object.create(null);

  for (const filename of filenames) {
    const record = await loadContent(resolve(root, filename), {
      from: 'file',
      filename,
      maxDiagnostics: 0
    });
    const rulesForFile = Object.create(null);
    let fileChanges = 0;
    for (const change of record.normalization.changes) {
      fileChanges += change.count;
      rulesForFile[change.rule] = (rulesForFile[change.rule] ?? 0) + change.count;
      rules[change.rule] = (rules[change.rule] ?? 0) + change.count;
    }
    totalChanges += fileChanges;
    if (record.normalization.changed) changedFiles += 1;
    files.push({
      filename,
      sha256: record.source.sha256,
      changed: record.normalization.changed,
      byteLength: record.source.byteLength,
      normalizedByteLength: Buffer.byteLength(record.body.rawText + record.frontmatter.raw, 'utf8'),
      changeCount: fileChanges,
      rules: rulesForFile
    });
  }

  files.sort((a, b) => compareNames(a.filename, b.filename));
  return {
    schemaVersion: '1.0.0',
    readOnly: true,
    summary: {
      documentCount: files.length,
      changedFiles,
      unchangedFiles: files.length - changedFiles,
      totalChanges,
      rules
    },
    files
  };
}

/** Format a normalization preview as a concise text summary. */
export function formatNormalizationText(preview) {
  const { summary } = preview;
  return [
    'Normalization preview (read-only)',
    `  documents:       ${summary.documentCount}`,
    `  changed files:   ${summary.changedFiles}`,
    `  unchanged files: ${summary.unchangedFiles}`,
    `  total changes:   ${summary.totalChanges}`,
    `  rules:           ${JSON.stringify(summary.rules)}`
  ].join('\n') + '\n';
}

/** Run the normalize command programmatically. */
export async function runNormalize(argv, { defaultRoot } = {}) {
  let parsed;
  try {
    parsed = parseNormalizeArguments(argv);
  } catch (error) {
    return { preview: null, exitCode: EXIT_CODES.USAGE, stdout: formatCliError(error.message) };
  }
  if (parsed.help) {
    return { preview: null, exitCode: EXIT_CODES.OK, stdout: NORMALIZE_USAGE + '\n' };
  }

  const root = parsed.values.root ? resolve(parsed.values.root) : resolve(defaultRoot ?? '.');
  try {
    const preview = await buildNormalizationPreview(root);
    if (parsed.values.out) {
      const outPath = resolve(parsed.values.out);
      await mkdir(resolve(outPath, '..'), { recursive: true });
      await writeFile(outPath, JSON.stringify(preview, null, 2) + '\n', 'utf8');
    }
    const stdout = parsed.values.json
      ? JSON.stringify(preview, null, 2) + '\n'
      : parsed.values.quiet ? '' : formatNormalizationText(preview);
    return { preview, exitCode: EXIT_CODES.OK, stdout };
  } catch (error) {
    return {
      preview: null,
      exitCode: EXIT_CODES.FAILURE,
      stdout: formatCliError(error.message)
    };
  }
}
