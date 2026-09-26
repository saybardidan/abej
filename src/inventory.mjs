/**
 * Core inventory builder for the Markdown corpus.
 *
 * Guarantees:
 *  - Documents are read as raw Buffer instances; no file body is ever rewritten.
 *  - Filenames are sorted with a deterministic code-point comparison so that
 *    repeated runs produce byte-identical JSON.
 *  - Checksums are SHA-256 over the exact on-disk bytes (including BOM/CRLF).
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import {
  assertValidUtf8,
  detectInvisibleCharacters,
  detectLineEndings,
  sha256Hex
} from './encoding.mjs';
import { findDuplicates, parseDocumentFilename } from './titles.mjs';

export const INVENTORY_SCHEMA_VERSION = '1.0.0';
export const MIGRATION_POLICY_VERSION = '1.0.0';

/** Deterministic code-point ordering independent of OS locale. */
export function compareNames(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * List top-level Markdown filenames in `root`, sorted deterministically.
 * Rejects directories and non-.md files.
 */
export async function listMarkdownFiles(root) {
  const entries = await readdir(root, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
    .map((entry) => entry.name)
    .sort(compareNames);
}

/** Inspect one Markdown file without modifying its bytes. */
export async function inspectDocument(root, filename) {
  const path = join(root, filename);
  const [bytes, info] = await Promise.all([readFile(path), stat(path)]);
  assertValidUtf8(bytes, filename);

  const invisible = detectInvisibleCharacters(bytes, { maxPositions: 10 });
  const decoded = bytes.toString('utf8');
  const lineEndings = detectLineEndings(decoded);
  const parsedTitle = parseDocumentFilename(filename);

  if (!parsedTitle) {
    throw new Error(`Cannot parse Markdown filename: ${filename}`);
  }

  return {
    filename,
    sizeBytes: bytes.length,
    diskSizeBytes: info.size,
    sha256: sha256Hex(bytes),
    encoding: 'utf-8',
    validUtf8: true,
    bom: invisible.hasBom,
    zeroWidth: invisible.counts,
    zeroWidthLabels: invisible.labels,
    zeroWidthPositions: invisible.positions,
    invisibleTotal: invisible.totalInvisible,
    lineEndings,
    title: {
      source: parsedTitle.source,
      sectionPrefix: parsedTitle.sectionPrefix,
      headline: parsedTitle.headline,
      normalizedHeadline: parsedTitle.normalizedHeadline,
      normalizedStem: parsedTitle.normalizedStem,
      headlineKey: parsedTitle.headlineKey,
      stemKey: parsedTitle.stemKey
    }
  };
}

/** Compute a single corpus-level digest from the ordered filename/checksum pairs. */
export function computeCorpusDigest(records) {
  const hash = createHash('sha256');
  for (const record of records) {
    hash.update(`${record.sha256}  ${record.filename}\n`);
  }
  return hash.digest('hex');
}

/** Build the complete inventory object for a corpus root directory. */
export async function buildInventory(root, { corpusLabel = '.' } = {}) {
  const absoluteRoot = resolve(root);
  const filenames = await listMarkdownFiles(absoluteRoot);
  const documents = [];
  for (const filename of filenames) {
    documents.push(await inspectDocument(absoluteRoot, filename));
  }

  const duplicates = findDuplicates(documents);
  const duplicateHeadlineKeys = new Set(
    duplicates.duplicateHeadlines.map((group) => group.key)
  );
  const duplicateStemKeys = new Set(duplicates.duplicateStems.map((group) => group.key));
  const identicalHashes = new Set(duplicates.identicalContent.map((group) => group.key));

  const lineEndingDistribution = Object.create(null);
  let totalBytes = 0;
  let bomCount = 0;
  let zeroWidthFileCount = 0;
  let totalInvisibleCharacters = 0;
  const zeroWidthTotals = Object.create(null);

  for (const doc of documents) {
    totalBytes += doc.sizeBytes;
    if (doc.bom) bomCount += 1;
    if (doc.invisibleTotal > 0) zeroWidthFileCount += 1;
    totalInvisibleCharacters += doc.invisibleTotal;
    for (const [code, count] of Object.entries(doc.zeroWidth)) {
      zeroWidthTotals[code] = (zeroWidthTotals[code] ?? 0) + count;
    }
    const dominant = doc.lineEndings.dominant;
    lineEndingDistribution[dominant] = (lineEndingDistribution[dominant] ?? 0) + 1;
  }

  const summary = {
    documentCount: documents.length,
    totalBytes,
    validUtf8Count: documents.length,
    bomCount,
    zeroWidthFileCount,
    totalInvisibleCharacters,
    zeroWidthTotals,
    lineEndingDistribution,
    uniqueHeadlines: new Set(documents.map((doc) => doc.title.headlineKey)).size,
    uniqueSources: new Set(
      documents.map((doc) => doc.title.source).filter(Boolean)
    ).size,
    duplicateContentGroups: duplicates.identicalContent.length,
    duplicateHeadlineGroups: duplicates.duplicateHeadlines.length,
    duplicateStemGroups: duplicates.duplicateStems.length
  };

  return {
    schemaVersion: INVENTORY_SCHEMA_VERSION,
    policyVersion: MIGRATION_POLICY_VERSION,
    corpusLabel,
    corpusDigest: computeCorpusDigest(documents),
    summary,
    duplicates,
    documents: documents.map((doc) => ({
      ...doc,
      flags: {
        duplicateContent: identicalHashes.has(doc.sha256),
        duplicateHeadline: duplicateHeadlineKeys.has(doc.title.headlineKey),
        duplicateStem: duplicateStemKeys.has(doc.title.stemKey)
      }
    }))
  };
}

/**
 * Compare an inventory file against a freshly generated one.
 * Returns a structured list of differences (empty when identical).
 */
export function compareInventories(expected, actual) {
  const differences = [];
  if (expected.schemaVersion !== actual.schemaVersion) {
    differences.push('schemaVersion mismatch');
  }
  if (expected.corpusDigest !== actual.corpusDigest) {
    differences.push(
      `corpusDigest mismatch: expected ${expected.corpusDigest}, actual ${actual.corpusDigest}`
    );
  }
  if (expected.summary?.documentCount !== actual.summary.documentCount) {
    differences.push(
      `documentCount mismatch: expected ${expected.summary?.documentCount}, actual ${actual.summary.documentCount}`
    );
  }

  const expectedByName = new Map(
    (expected.documents ?? []).map((doc) => [doc.filename, doc])
  );
  const actualByName = new Map(actual.documents.map((doc) => [doc.filename, doc]));

  for (const name of expectedByName.keys()) {
    if (!actualByName.has(name)) differences.push(`missing document: ${name}`);
  }
  for (const name of actualByName.keys()) {
    if (!expectedByName.has(name)) differences.push(`unexpected document: ${name}`);
  }
  for (const [name, before] of expectedByName) {
    const after = actualByName.get(name);
    if (!after) continue;
    if (before.sha256 !== after.sha256) {
      differences.push(`checksum changed: ${name}`);
    }
    if (before.sizeBytes !== after.sizeBytes) {
      differences.push(`size changed: ${name}`);
    }
    if (before.bom !== after.bom) {
      differences.push(`BOM state changed: ${name}`);
    }
    if (JSON.stringify(before.zeroWidth) !== JSON.stringify(after.zeroWidth)) {
      differences.push(`zero-width counts changed: ${name}`);
    }
  }
  return differences;
}

export { relative };
