/**
 * Corpus diagnostics aggregation and reporting.
 *
 * Produces deterministic, JSON-serializable summaries of encoding, metadata,
 * duplicate, and validation issues across the Markdown corpus, plus an
 * incremental comparison between two manifests / inventories.
 *
 * No file bodies are modified; all inputs are read-only snapshots.
 */

import { compareNames } from '../inventory.mjs';
import { DIAGNOSTIC_CODES, SEVERITIES } from '../core/types.mjs';

export const REPORT_SCHEMA_VERSION = '1.0.0';

export const REPORT_STATUS = Object.freeze({
  PASS: 'pass',
  WARN: 'warn',
  FAIL: 'fail'
});

const SEVERITY_ORDER = Object.freeze({ info: 0, warning: 1, error: 2 });

/** Count encoding properties across inventory document records. */
export function summarizeEncoding(inventory) {
  const documents = inventory?.documents ?? [];
  const summary = inventory?.summary ?? {};
  const zeroWidthTotals = Object.create(null);
  const lineEndings = Object.create(null);
  let bomFiles = 0;
  let zeroWidthFiles = 0;
  let totalInvisibleCharacters = 0;
  let invalidUtf8Files = 0;
  let mixedLineEndingFiles = 0;

  for (const doc of documents) {
    if (doc.validUtf8 === false) invalidUtf8Files += 1;
    if (doc.bom) bomFiles += 1;
    const invisible = doc.invisibleTotal ?? 0;
    if (invisible > 0) zeroWidthFiles += 1;
    totalInvisibleCharacters += invisible;
    for (const [code, count] of Object.entries(doc.zeroWidth ?? {})) {
      zeroWidthTotals[code] = (zeroWidthTotals[code] ?? 0) + count;
    }
    const dominant = doc.lineEndings?.dominant ?? 'none';
    lineEndings[dominant] = (lineEndings[dominant] ?? 0) + 1;
    const endings = doc.lineEndings ?? {};
    const styles = [endings.crlf, endings.lfOnly, endings.crOnly].filter((n) => n > 0);
    if (styles.length > 1) mixedLineEndingFiles += 1;
  }

  const dominantLineEnding = Object.entries(lineEndings)
    .sort((a, b) => b[1] - a[1] || compareNames(a[0], b[0]))[0]?.[0] ?? 'none';

  return {
    documentCount: documents.length,
    totalBytes: summary.totalBytes ?? documents.reduce((sum, doc) => sum + (doc.sizeBytes ?? 0), 0),
    validUtf8Files: summary.validUtf8Count ?? documents.length - invalidUtf8Files,
    invalidUtf8Files,
    bomFiles,
    zeroWidthFiles,
    totalInvisibleCharacters,
    zeroWidthTotals,
    lineEndingDistribution: lineEndings,
    dominantLineEnding,
    mixedLineEndingFiles
  };
}

/** Summarize duplicate groups and metadata diversity. */
