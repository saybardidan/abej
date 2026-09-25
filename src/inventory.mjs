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
