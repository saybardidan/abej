/**
 * Incremental, content-addressed cache for parsed manifest / inventory data.
 *
 * The cache key is the exact ordered `(filename, sha256)` pair set plus a
 * format version. It is validated on read against the current corpus state so
 * stale, truncated, or tampered entries are never reused. Cache files are
 * written deterministically (sorted keys, stable JSON) and atomically where
 * supported.
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { computeCorpusDigest, HASH_HEX_RE } from './hash.mjs';

export const CACHE_SCHEMA_VERSION = '1.0.0';

/** Deterministic code-point ordering, independent of OS locale. */
export function compareNames(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
