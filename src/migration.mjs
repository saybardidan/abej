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

/** Split frontmatter and exact body bytes from a migrated Markdown buffer. */
export function splitFrontmatter(bytes) {
  const prefix = bytes.subarray(0, 64).toString('utf8');
  const match = FRONTMATTER_RE.exec(prefix);
  if (!match) {
    return { frontmatter: null, bodyBytes: bytes };
  }
  const headerLength = Buffer.byteLength(match[0], 'utf8');
  return {
    frontmatter: match[1],
    bodyBytes: bytes.subarray(headerLength)
  };
}

/** Parse migrated YAML frontmatter into a flat key/value object. */
export function parseFrontmatter(frontmatter) {
  const result = Object.create(null);
  for (const line of String(frontmatter).split(/\r?\n/)) {
    const match = /^([A-Za-z][A-Za-z0-9_]*):\s*(.+)$/.exec(line);
    if (!match) continue;
    const [, key, rawValue] = match;
    const value = rawValue.trim();
    if (value === 'true') result[key] = true;
    else if (value === 'false') result[key] = false;
    else if (value.startsWith('"') && value.endsWith('"')) {
      result[key] = JSON.parse(value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Collect migration records for every top-level Markdown file in `root`.
 * Read-only: returns the plan and manifest without writing anything.
 */
export async function planMigration(root, {
  taxonomyPath = DEFAULT_TAXONOMY_PATH,
  corpusDir = DEFAULT_CORPUS_DIR,
  archived = true
} = {}) {
  const absoluteRoot = resolve(root);
  const taxonomy = await loadTaxonomy(taxonomyPath);
  const filenames = await listMarkdownFiles(absoluteRoot);
  const seenIds = new Set();
  const documents = [];

  for (const filename of filenames) {
    const bytes = await readFile(join(absoluteRoot, filename));
    assertValidUtf8(bytes, filename);
    const parsedTitle = parseDocumentFilename(filename);
    if (!parsedTitle) {
      throw new Error(`Cannot parse Markdown filename: ${filename}`);
    }
    const id = documentId(parsedTitle);
    if (seenIds.has(id)) {
      throw new Error(`Stable document id collision: ${id} (${filename})`);
    }
    seenIds.add(id);

    const checksum = sha256Hex(bytes);
    const category = classifyTitle(parsedTitle, taxonomy, { source: parsedTitle.source });
    const title = documentTitle(parsedTitle);
    const targetPath = `${corpusDir.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')}/${id}.md`;

    documents.push({
      id,
      sourceFilename: filename,
      targetPath,
      title,
      category,
      checksum,
      archived,
      sizeBytes: bytes.length
    });
  }

  documents.sort((a, b) => compareNames(a.id, b.id));
  const categoryCounts = summarizeCategories(documents);
  const corpusDigest = createHash('sha256')
    .update(documents.map((doc) => `${doc.checksum}  ${doc.sourceFilename}\n`).join(''), 'utf8')
    .digest('hex');

  const manifest = {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    policyVersion: MIGRATION_POLICY_VERSION,
    inventorySchemaVersion: INVENTORY_SCHEMA_VERSION,
    taxonomySchemaVersion: taxonomy.schemaVersion,
    corpusDir: corpusDir.replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''),
    corpusDigest,
    archived,
    summary: {
      documentCount: documents.length,
      totalBytes: documents.reduce((sum, doc) => sum + doc.sizeBytes, 0),
      categoryCounts
    },
    documents
  };
  return { manifest, taxonomy };
}

/** Validate that a manifest has no duplicate ids or paths and well-formed fields. */
export function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') {
    throw new Error('Manifest must be an object');
  }
  if (manifest.schemaVersion !== MANIFEST_SCHEMA_VERSION) {
    throw new Error(`Unsupported manifest schemaVersion: ${manifest.schemaVersion}`);
  }
  if (!Array.isArray(manifest.documents)) {
    throw new Error('Manifest documents must be an array');
  }
  const ids = new Set();
  const paths = new Set();
  const sources = new Set();
  for (const doc of manifest.documents) {
    if (!/^doc-[0-9a-f]{12}$/.test(doc.id ?? '')) {
      throw new Error(`Invalid document id in manifest: ${doc.id}`);
    }
    if (ids.has(doc.id)) throw new Error(`Duplicate id in manifest: ${doc.id}`);
    if (paths.has(doc.targetPath)) throw new Error(`Duplicate targetPath in manifest: ${doc.targetPath}`);
    if (sources.has(doc.sourceFilename)) throw new Error(`Duplicate sourceFilename in manifest: ${doc.sourceFilename}`);
    if (!/^[0-9a-f]{64}$/.test(doc.checksum ?? '')) {
      throw new Error(`Invalid checksum in manifest for ${doc.id}`);
    }
    if (typeof doc.title !== 'string' || !doc.title) {
      throw new Error(`Missing title in manifest for ${doc.id}`);
    }
    if (typeof doc.category !== 'string' || !doc.category) {
      throw new Error(`Missing category in manifest for ${doc.id}`);
    }
    ids.add(doc.id);
    paths.add(doc.targetPath);
    sources.add(doc.sourceFilename);
  }
  return manifest;
}

/**
 * Execute the migration: write frontmatter-bearing files under content/corpus,
 * remove the original top-level Markdown files, and write content/manifest.json.
 * Existing checked-in manifest is checksum-verified before any mutation.
 */
export async function migrateContent(root, {
  taxonomyPath = DEFAULT_TAXONOMY_PATH,
  corpusDir = DEFAULT_CORPUS_DIR,
  manifestPath = DEFAULT_MANIFEST_PATH,
  archived = true
} = {}) {
  const absoluteRoot = resolve(root);
  const absoluteManifest = resolve(absoluteRoot, manifestPath);
  const relativeCorpusDir = corpusDir.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');

  let previousManifest = null;
  try {
    previousManifest = validateManifest(
      JSON.parse(await readFile(absoluteManifest, 'utf8'))
    );
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const { manifest } = await planMigration(absoluteRoot, {
    taxonomyPath,
    corpusDir: relativeCorpusDir,
    archived
  });

  if (previousManifest) {
    const byId = new Map(previousManifest.documents.map((doc) => [doc.id, doc]));
    for (const doc of manifest.documents) {
      const prior = byId.get(doc.id);
      if (!prior) continue;
      if (prior.sourceFilename !== doc.sourceFilename) {
        throw new Error(`Source filename drift for ${doc.id}: expected ${prior.sourceFilename}, got ${doc.sourceFilename}`);
      }
      if (prior.checksum !== doc.checksum) {
        throw new Error(`Checksum drift for ${doc.sourceFilename}: expected ${prior.checksum}, got ${doc.checksum}`);
      }
      if (prior.category !== doc.category) {
        throw new Error(`Category drift for ${doc.id}: expected ${prior.category}, got ${doc.category}`);
      }
    }
    for (const prior of previousManifest.documents) {
      if (!manifest.documents.some((doc) => doc.id === prior.id)) {
        throw new Error(`Missing source document since last migration: ${prior.sourceFilename}`);
      }
    }
  }

  for (const doc of manifest.documents) {
    if (doc.targetPath.startsWith('..') || doc.targetPath.includes('\\')) {
      throw new Error(`Unsafe targetPath in migration plan: ${doc.targetPath}`);
    }
    const current = await readFile(join(absoluteRoot, doc.sourceFilename));
    if (sha256Hex(current) !== doc.checksum) {
      throw new Error(`Checksum changed during migration for ${doc.sourceFilename}`);
    }
    const frontmatter = buildFrontmatter(doc);
    const target = join(absoluteRoot, doc.targetPath);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, Buffer.concat([Buffer.from(frontmatter, 'utf8'), current]));
  }

  for (const doc of manifest.documents) {
    await unlink(join(absoluteRoot, doc.sourceFilename));
  }

  await mkdir(dirname(absoluteManifest), { recursive: true });
  await writeFile(absoluteManifest, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return { manifest, previousManifest };
}

/**
 * Verify every migrated document's frontmatter, body checksum, and top-level
 * cleanliness. Returns a list of problem strings (empty when clean).
 */
export async function verifyMigration(root, {
  manifestPath = DEFAULT_MANIFEST_PATH
} = {}) {
  const absoluteRoot = resolve(root);
  let manifest;
  try {
    manifest = validateManifest(JSON.parse(await readFile(resolve(absoluteRoot, manifestPath), 'utf8')));
  } catch (error) {
    if (error.code === 'ENOENT') return ['manifest missing'];
    return [`manifest invalid: ${error.message}`];
  }

  const problems = [];
  const topLevel = await readdir(absoluteRoot, { withFileTypes: true });
  for (const entry of topLevel) {
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      problems.push(`unmigrated top-level Markdown file: ${entry.name}`);
    }
  }

  for (const doc of manifest.documents) {
    const target = join(absoluteRoot, doc.targetPath);
    let bytes;
    try {
      bytes = await readFile(target);
    } catch (error) {
      problems.push(`missing migrated file: ${doc.targetPath}`);
      continue;
    }
    assertValidUtf8(bytes, doc.targetPath);
    const { frontmatter, bodyBytes } = splitFrontmatter(bytes);
    if (!frontmatter) {
      problems.push(`missing frontmatter: ${doc.targetPath}`);
      continue;
    }
    const meta = parseFrontmatter(frontmatter);
    if (meta.id !== doc.id) problems.push(`id mismatch: ${doc.targetPath}`);
    if (meta.sourceFilename !== doc.sourceFilename) problems.push(`sourceFilename mismatch: ${doc.targetPath}`);
    if (meta.title !== doc.title) problems.push(`title mismatch: ${doc.targetPath}`);
    if (meta.category !== doc.category) problems.push(`category mismatch: ${doc.targetPath}`);
    if (meta.checksum !== doc.checksum) problems.push(`checksum metadata mismatch: ${doc.targetPath}`);
    if (meta.archived !== doc.archived) problems.push(`archived mismatch: ${doc.targetPath}`);
    const bodyHash = sha256Hex(bodyBytes);
    if (bodyHash !== doc.checksum) {
      problems.push(`body checksum drift: ${doc.targetPath} (expected ${doc.checksum}, got ${bodyHash})`);
    }
  }
  return problems;
}

/**
 * Roll back the migration: restore exact original bytes to their original
 * filenames, delete the generated corpus files (and corpus dir if empty), and
 * remove the manifest. Verifies every body checksum before restoring.
 */
export async function rollbackContent(root, {
  manifestPath = DEFAULT_MANIFEST_PATH
} = {}) {
  const absoluteRoot = resolve(root);
  const absoluteManifest = resolve(absoluteRoot, manifestPath);
  const manifest = validateManifest(
    JSON.parse(await readFile(absoluteManifest, 'utf8'))
  );

  const bodies = [];
  for (const doc of manifest.documents) {
    const bytes = await readFile(join(absoluteRoot, doc.targetPath));
    assertValidUtf8(bytes, doc.targetPath);
    const { frontmatter, bodyBytes } = splitFrontmatter(bytes);
    if (!frontmatter) {
      throw new Error(`Missing frontmatter during rollback: ${doc.targetPath}`);
    }
    const meta = parseFrontmatter(frontmatter);
    if (meta.id !== doc.id || meta.sourceFilename !== doc.sourceFilename) {
      throw new Error(`Frontmatter identity mismatch during rollback: ${doc.targetPath}`);
    }
    const hash = sha256Hex(bodyBytes);
    if (hash !== doc.checksum) {
      throw new Error(`Body checksum mismatch during rollback: ${doc.targetPath} (expected ${doc.checksum}, got ${hash})`);
    }
    bodies.push({ doc, bodyBytes });
  }

  for (const { doc, bodyBytes } of bodies) {
    await writeFile(join(absoluteRoot, doc.sourceFilename), bodyBytes);
  }
  for (const doc of manifest.documents) {
    await unlink(join(absoluteRoot, doc.targetPath));
  }
  const corpusDir = join(absoluteRoot, manifest.corpusDir);
  try {
    const remaining = await readdir(corpusDir);
    if (remaining.length === 0) await rm(corpusDir, { recursive: true, force: true });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await unlink(absoluteManifest);
  return { restored: bodies.length, manifest };
}

export { relative, stat };
