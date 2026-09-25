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
