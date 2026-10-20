/**
 * Reversible content migration: top-level Markdown corpus ->
 * content/corpus/<id>.md with YAML frontmatter and a checked-in manifest.
 *
 * Invariants:
 *  - Original bytes are preserved verbatim after the frontmatter block;
 *    no BOM, zero-width character, CRLF, or title is rewritten.
 *  - Stable IDs are SHA-256 over the zero-width-normalized filename stem
 *    (first 12 hex chars), so migration/rollback is deterministic and
 *    independent of file content edits.
 *  - Migration and rollback checksum-verify the manifest before mutating
 *    anything and are idempotent.
 */

import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir, mkdir, stat, unlink, rm } from 'node:fs/promises';
import { join, relative, resolve, dirname } from 'node:path';
import { assertValidUtf8, sha256Hex } from './encoding.mjs';
import {
  INVENTORY_SCHEMA_VERSION,
  MIGRATION_POLICY_VERSION,
  compareNames,
  listMarkdownFiles
} from './inventory.mjs';
import { parseDocumentFilename, normalizeTitle } from './titles.mjs';
import {
  DEFAULT_TAXONOMY_PATH,
  classifyTitle,
  loadTaxonomy,
  summarizeCategories
} from './taxonomy.mjs';

export const MANIFEST_SCHEMA_VERSION = '1.0.0';
export const DEFAULT_CORPUS_DIR = 'content/corpus';
export const DEFAULT_MANIFEST_PATH = 'content/manifest.json';
export const FRONTMATTER_FILENAME = 'sourceFilename';
export const FRONTMATTER_TITLE = 'title';

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/;
const KIND_MARKERS = ['文档', '文章', '稿件', '资料', '手册', '指南', '白皮书', '榜单', '通报', '公告', '简报'];

/** Derive a stable 12-hex-character document id from the normalized stem. */
export function documentId(parsedTitle) {
  const stemKey = normalizeTitle(parsedTitle.stem).toLocaleLowerCase('en-US');
  return `doc-${createHash('sha256').update(stemKey, 'utf8').digest('hex').slice(0, 12)}`;
}

/** Extract a human-readable title from a parsed filename. */
export function documentTitle(parsedTitle) {
  const headline = normalizeTitle(parsedTitle.headline);
  const source = normalizeTitle(parsedTitle.source);
  const marker = KIND_MARKERS.find((word) => headline.endsWith(word));
  let cleanHeadline = headline;
  if (marker) cleanHeadline = headline.slice(0, -marker.length).trim();
  if (source && !cleanHeadline.includes(source)) {
    return cleanHeadline ? `${cleanHeadline}（${source}）` : source;
  }
  return cleanHeadline || normalizeTitle(parsedTitle.stem);
}

/** Escape a string for unquoted-but-safe YAML double-quoted scalars. */
export function yamlQuote(value) {
  return JSON.stringify(String(value));
}

/** Build deterministic YAML frontmatter for one document. */
export function buildFrontmatter({ id, filename, title, category, checksum, archived = true }) {
  return [
    '---',
    `id: ${yamlQuote(id)}`,
    `${FRONTMATTER_FILENAME}: ${yamlQuote(filename)}`,
    `${FRONTMATTER_TITLE}: ${yamlQuote(title)}`,
    `category: ${yamlQuote(category)}`,
    `checksum: ${yamlQuote(checksum)}`,
    `archived: ${archived ? 'true' : 'false'}`,
    '---',
    ''
  ].join('\n');
}
