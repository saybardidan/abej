/**
 * Deterministic hashing primitives shared across inventory, migration, and
 * incremental cache validation.
 *
 * Hashing is always performed on exact, unmodified UTF-8 bytes. All digest
 * helpers use lowercase hexadecimal SHA-256 so repeated runs are byte-stable
 * across platforms and Node.js versions.
 */

import { createHash } from 'node:crypto';

export const HASH_ALGORITHM = 'sha256';
export const HASH_HEX_RE = /^[0-9a-f]{64}$/;

/** Create a fresh SHA-256 Hash instance. */
export function createSha256() {
  return createHash(HASH_ALGORITHM);
}

/** SHA-256 of exact bytes (or string interpreted as UTF-8), lowercase hex. */
export function sha256Hex(input) {
  return createSha256().update(input).digest('hex');
}

/**
 * Compute a corpus-level digest from ordered `{ sha256, filename }` records.
 * Rejects duplicate filenames and malformed checksums so the digest cannot
 * silently depend on map insertion order or invalid input.
 */
export function computeCorpusDigest(records) {
  if (!Array.isArray(records)) {
    throw new TypeError('computeCorpusDigest expects an array of records');
  }
  const hash = createSha256();
  const seen = new Set();
  for (const record of records) {
    if (!record || typeof record.filename !== 'string' || !HASH_HEX_RE.test(record.sha256 ?? '')) {
      throw new TypeError('computeCorpusDigest records need filename and 64-hex sha256');
    }
    if (seen.has(record.filename)) {
      throw new Error(`Duplicate filename in corpus digest input: ${record.filename}`);
    }
    seen.add(record.filename);
    hash.update(`${record.sha256}  ${record.filename}\n`, 'utf8');
  }
  return hash.digest('hex');
}

/**
 * Compute a manifest corpus digest from ordered manifest documents keyed by
 * `{ checksum, sourceFilename }` using the same format as inventory digests.
 */
export function computeManifestDigest(documents) {
  if (!Array.isArray(documents)) {
    throw new TypeError('computeManifestDigest expects an array of documents');
  }
  const records = documents.map((doc) => {
    if (!doc || typeof doc.sourceFilename !== 'string' || !HASH_HEX_RE.test(doc.checksum ?? '')) {
      throw new TypeError('computeManifestDigest documents need sourceFilename and 64-hex checksum');
    }
    return { filename: doc.sourceFilename, sha256: doc.checksum };
  });
  return computeCorpusDigest(records);
}
