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
export function summarizeMetadata(inventory) {
  const documents = inventory?.documents ?? [];
  const duplicates = inventory?.duplicates ?? {
    identicalContent: [],
    duplicateHeadlines: [],
    duplicateStems: []
  };
  const flags = { duplicateContent: 0, duplicateHeadline: 0, duplicateStem: 0 };
  for (const doc of documents) {
    for (const key of Object.keys(flags)) {
      if (doc.flags?.[key]) flags[key] += 1;
    }
  }
  return {
    uniqueHeadlines: inventory?.summary?.uniqueHeadlines ??
      new Set(documents.map((doc) => doc.title?.headlineKey).filter(Boolean)).size,
    uniqueSources: inventory?.summary?.uniqueSources ??
      new Set(documents.map((doc) => doc.title?.source).filter(Boolean)).size,
    duplicateContentGroups: duplicates.identicalContent.length,
    duplicateHeadlineGroups: duplicates.duplicateHeadlines.length,
    duplicateStemGroups: duplicates.duplicateStems.length,
    flaggedDocuments: flags
  };
}

/** Aggregate structured diagnostics from records into counts + bounded issue entries. */
export function summarizeDiagnostics(diagnosticsByFile = [], { maxIssues = 500 } = {}) {
  if (!Number.isInteger(maxIssues) || maxIssues < 0) {
    throw new RangeError('maxIssues must be a non-negative integer');
  }
  const bySeverity = Object.create(null);
  const byCode = Object.create(null);
  const byCategory = Object.create(null);
  const affectedFiles = new Set();
  const issues = [];

  for (const entry of diagnosticsByFile) {
    const filename = typeof entry === 'string' ? entry : entry.filename;
    const diagnostics = typeof entry === 'string' ? [] : (entry.diagnostics ?? []);
    for (const diagnostic of diagnostics) {
      const severity = diagnostic.severity ?? SEVERITIES.WARNING;
      const code = diagnostic.code ?? 'UNKNOWN';
      const category = diagnostic.category ?? 'content';
      bySeverity[severity] = (bySeverity[severity] ?? 0) + 1;
      byCode[code] = (byCode[code] ?? 0) + 1;
      byCategory[category] = (byCategory[category] ?? 0) + 1;
      if (severity !== SEVERITIES.INFO) affectedFiles.add(filename);
      if (issues.length < maxIssues) {
        issues.push({
          file: filename,
          code,
          severity,
          category,
          message: diagnostic.message ?? '',
          ...(diagnostic.location ? { location: diagnostic.location } : {})
        });
      }
    }
  }

  issues.sort((a, b) =>
    (SEVERITY_ORDER[b.severity] ?? -1) - (SEVERITY_ORDER[a.severity] ?? -1) ||
    compareNames(a.file ?? '', b.file ?? '') ||
    compareNames(a.code, b.code) ||
    compareNames(a.message, b.message)
  );

  return {
    total: Object.values(bySeverity).reduce((sum, count) => sum + count, 0),
    bySeverity,
    byCode,
    byCategory,
    affectedFileCount: affectedFiles.size,
    issues
  };
}

/** Build issues for duplicate groups present in an inventory. */
export function duplicateIssues(inventory) {
  const duplicates = inventory?.duplicates ?? {};
  const issues = [];
  for (const group of duplicates.identicalContent ?? []) {
    issues.push({
      code: 'DUPLICATE_CONTENT',
      severity: SEVERITIES.ERROR,
      category: 'identity',
      message: `Identical content shared by ${group.filenames.length} file(s): ${group.filenames.join(', ')}`,
      files: group.filenames
    });
  }
  for (const group of duplicates.duplicateHeadlines ?? []) {
    issues.push({
      code: 'DUPLICATE_HEADLINE',
      severity: SEVERITIES.WARNING,
      category: 'identity',
      message: `Duplicate normalized headline shared by ${group.filenames.length} file(s): ${group.filenames.join(', ')}`,
      files: group.filenames
    });
  }
  for (const group of duplicates.duplicateStems ?? []) {
    issues.push({
      code: 'DUPLICATE_STEM',
      severity: SEVERITIES.WARNING,
      category: 'identity',
      message: `Duplicate normalized stem shared by ${group.filenames.length} file(s): ${group.filenames.join(', ')}`,
      files: group.filenames
    });
  }
  return issues;
}

/** Normalize a manifest or inventory document list to a comparable shape. */
function normalizeEntries(snapshot) {
  const documents = snapshot?.documents ?? [];
  return documents.map((doc) => ({
    key: doc.sourceFilename ?? doc.filename,
    checksum: doc.checksum ?? doc.sha256,
    sizeBytes: doc.sizeBytes ?? 0,
    title: doc.title ?? (typeof doc.title === 'object' ? doc.title.headline : undefined),
    category: doc.category,
    archived: doc.archived
  }));
}

/**
 * Incrementally compare a baseline manifest/inventory against a current one.
 * Returns added, removed, modified, unchanged counts plus sorted detail lists.
 */
export function compareManifests(baseline, current) {
  const before = new Map(normalizeEntries(baseline).map((doc) => [doc.key, doc]));
  const after = new Map(normalizeEntries(current).map((doc) => [doc.key, doc]));
  const added = [];
  const removed = [];
  const modified = [];
  let unchanged = 0;
  const fields = ['checksum', 'sizeBytes', 'title', 'category', 'archived'];

  for (const key of before.keys()) {
    if (!after.has(key)) removed.push(key);
  }
  for (const key of after.keys()) {
    if (!before.has(key)) added.push(key);
  }
  for (const [key, previous] of before) {
    const next = after.get(key);
    if (!next) continue;
    const changes = [];
    for (const field of fields) {
      if (previous[field] !== undefined && next[field] !== undefined && previous[field] !== next[field]) {
        changes.push({ field, from: previous[field], to: next[field] });
      }
    }
    if (changes.length > 0) modified.push({ key, changes });
    else unchanged += 1;
  }

  added.sort(compareNames);
  removed.sort(compareNames);
  modified.sort((a, b) => compareNames(a.key, b.key));

  return {
    baselineDigest: baseline?.corpusDigest ?? null,
    currentDigest: current?.corpusDigest ?? null,
    digestChanged: Boolean(baseline?.corpusDigest && current?.corpusDigest &&
      baseline.corpusDigest !== current.corpusDigest),
    baselineCount: before.size,
    currentCount: after.size,
    added,
    removed,
    modified,
    unchanged,
    hasChanges: added.length > 0 || removed.length > 0 || modified.length > 0,
    issues: [
      ...added.map((key) => `added: ${key}`),
      ...removed.map((key) => `removed: ${key}`),
      ...modified.map((entry) =>
        `modified: ${entry.key} (${entry.changes.map((change) => change.field).join(', ')})`)
    ]
  };
}

/**
 * Assemble a complete, deterministic diagnostic report.
 *
 * @param {object} input
 * @param {object} input.inventory Freshly built inventory snapshot.
 * @param {Array<{filename: string, diagnostics: object[]}>} [input.diagnosticsByFile] Loader diagnostics.
 * @param {object} [input.baselineInventory] Previous inventory for drift comparison.
 * @param {object} [input.baselineManifest] Previous manifest for incremental comparison.
 * @param {object} [input.currentManifest] Current migration plan manifest.
 * @param {number} [input.maxIssues]
 */
export function buildReport({
  inventory,
  diagnosticsByFile = [],
  baselineInventory = null,
  baselineManifest = null,
  currentManifest = null,
  maxIssues = 500
} = {}) {
  if (!inventory || typeof inventory !== 'object') {
    throw new TypeError('buildReport requires an inventory object');
  }
  const encoding = summarizeEncoding(inventory);
  const metadata = summarizeMetadata(inventory);
  const validation = summarizeDiagnostics(diagnosticsByFile, { maxIssues });
  const duplicateEntries = duplicateIssues(inventory);
  const issues = [...validation.issues, ...duplicateEntries]
    .sort((a, b) =>
      (SEVERITY_ORDER[b.severity] ?? -1) - (SEVERITY_ORDER[a.severity] ?? -1) ||
      compareNames(a.file ?? (a.files ?? []).join(',') , b.file ?? (b.files ?? []).join(',')) ||
      compareNames(a.code, b.code)
    )
    .slice(0, maxIssues);

  let inventoryDrift = null;
  if (baselineInventory) {
    const before = new Map((baselineInventory.documents ?? []).map((doc) => [doc.filename, doc]));
    const after = new Map((inventory.documents ?? []).map((doc) => [doc.filename, doc]));
    const differences = [];
    for (const name of before.keys()) if (!after.has(name)) differences.push(`removed: ${name}`);
    for (const name of after.keys()) if (!before.has(name)) differences.push(`added: ${name}`);
    for (const [name, previous] of before) {
      const next = after.get(name);
      if (next && previous.sha256 !== next.sha256) differences.push(`checksum changed: ${name}`);
    }
    differences.sort(compareNames);
    inventoryDrift = {
      baselineDigest: baselineInventory.corpusDigest ?? null,
      currentDigest: inventory.corpusDigest,
      differences,
      hasChanges: differences.length > 0
    };
  }

  const manifestComparison = baselineManifest && currentManifest
    ? compareManifests(baselineManifest, currentManifest)
    : null;

  const errorCount = (validation.bySeverity.error ?? 0) +
    duplicateEntries.filter((issue) => issue.severity === SEVERITIES.ERROR).length;
  const warningCount = (validation.bySeverity.warning ?? 0) +
    duplicateEntries.filter((issue) => issue.severity === SEVERITIES.WARNING).length +
    (inventoryDrift?.hasChanges ? 1 : 0) +
    (manifestComparison?.hasChanges ? 1 : 0);

  const status = errorCount > 0 ? REPORT_STATUS.FAIL
    : warningCount > 0 ? REPORT_STATUS.WARN
    : REPORT_STATUS.PASS;

  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    status,
    exitCode: status === REPORT_STATUS.FAIL ? 1 : 0,
    summary: {
      encoding,
      metadata,
      validation: {
        total: validation.total,
        bySeverity: validation.bySeverity,
        byCode: validation.byCode,
        byCategory: validation.byCategory,
        affectedFileCount: validation.affectedFileCount,
        duplicateIssueCount: duplicateEntries.length,
        errorCount,
        warningCount
      }
    },
    inventoryDrift,
    manifestComparison,
    issues
  };
}

/** Render a report as a stable, human-readable text block. */
export function formatTextReport(report) {
  const { encoding, metadata, validation } = report.summary;
  const lines = [
    `Corpus diagnostics: ${report.status.toUpperCase()}`,
    `  documents:          ${encoding.documentCount}`,
    `  total bytes:        ${encoding.totalBytes}`,
    `  valid UTF-8:        ${encoding.validUtf8Files}`,
    `  BOM files:          ${encoding.bomFiles}`,
    `  zero-width files:   ${encoding.zeroWidthFiles}`,
    `  invisible chars:    ${encoding.totalInvisibleCharacters}`,
    `  line endings:       ${encoding.dominantLineEnding} (${JSON.stringify(encoding.lineEndingDistribution)})`,
    `  unique headlines:   ${metadata.uniqueHeadlines}`,
    `  unique sources:     ${metadata.uniqueSources}`,
    `  duplicate content:  ${metadata.duplicateContentGroups} group(s)`,
    `  duplicate headlines:${metadata.duplicateHeadlineGroups} group(s)`,
    `  duplicate stems:    ${metadata.duplicateStemGroups} group(s)`,
    `  diagnostics:        ${validation.total} (errors: ${validation.errorCount}, warnings: ${validation.warningCount})`,
    `  diagnostic codes:   ${JSON.stringify(validation.byCode)}`
  ];
  if (report.inventoryDrift) {
    lines.push(`  inventory drift:    ${report.inventoryDrift.hasChanges ? 'YES' : 'NO'} (${report.inventoryDrift.differences.length} difference(s))`);
    for (const difference of report.inventoryDrift.differences.slice(0, 20)) {
      lines.push(`    - ${difference}`);
    }
  }
  if (report.manifestComparison) {
    const cmp = report.manifestComparison;
    lines.push(
      `  manifest delta:     +${cmp.added.length} added, -${cmp.removed.length} removed, ~${cmp.modified.length} modified, ${cmp.unchanged} unchanged`
    );
    for (const issue of cmp.issues.slice(0, 20)) lines.push(`    - ${issue}`);
  }
  for (const issue of report.issues.slice(0, 20)) {
    const where = issue.file ?? (issue.files ?? []).join(', ') ?? '<corpus>';
    lines.push(`  [${issue.severity.toUpperCase()}][${issue.code}] ${where}: ${issue.message}`);
  }
  return lines.join('\n') + '\n';
}

/** Render a report as stable JSON text with a trailing newline. */
export function formatJsonReport(report) {
  return JSON.stringify(report, null, 2) + '\n';
}

export { DIAGNOSTIC_CODES };
