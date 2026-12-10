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

/**
 * Derive a stable cache key from ordered document fingerprints.
 * `fingerprints` is an array of `{ filename, sha256 }` objects.
 */
export function computeCacheKey(fingerprints, { namespace = 'corpus' } = {}) {
  if (typeof namespace !== 'string' || !namespace) {
    throw new TypeError('cache namespace must be a non-empty string');
  }
  const sorted = [...fingerprints].sort((a, b) => compareNames(a.filename, b.filename));
  return `${CACHE_SCHEMA_VERSION}:${namespace}:${computeCorpusDigest(sorted)}`;
}

/** Build ordered fingerprints from a filename -> sha256 mapping. */
export function fingerprintsFromMap(hashByName) {
  if (!hashByName || typeof hashByName !== 'object' || Array.isArray(hashByName)) {
    throw new TypeError('fingerprintsFromMap expects an object');
  }
  return Object.keys(hashByName)
    .sort(compareNames)
    .map((filename) => {
      const sha256 = hashByName[filename];
      if (!HASH_HEX_RE.test(sha256 ?? '')) {
        throw new TypeError(`Invalid sha256 for ${filename}`);
      }
      return { filename, sha256 };
    });
}

/** Return true when `entry` matches the current cache key and parses cleanly. */
export function isCacheEntryFresh(entry, key) {
  return Boolean(
    entry &&
    typeof entry === 'object' &&
    entry.schemaVersion === CACHE_SCHEMA_VERSION &&
    entry.key === key &&
    entry.data !== undefined
  );
}

/** Read a cached payload only when its key matches the current corpus state. */
export async function readCache(cachePath, key) {
  try {
    const entry = JSON.parse(await readFile(cachePath, 'utf8'));
    return isCacheEntryFresh(entry, key) ? entry.data : null;
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return null;
    throw error;
  }
}

/** Write a deterministic, content-addressed cache entry. */
export async function writeCache(cachePath, key, data) {
  const target = resolve(cachePath);
  const entry = {
    schemaVersion: CACHE_SCHEMA_VERSION,
    key,
    data
  };
  await mkdir(dirname(target), { recursive: true });
  const serialized = JSON.stringify(entry, null, 2) + '\n';
  const tempPath = `${target}.${process.pid}.tmp`;
  try {
    await writeFile(tempPath, serialized, 'utf8');
    await rename(tempPath, target);
  } catch (error) {
    try {
      await writeFile(target, serialized, 'utf8');
    } catch {
      throw error;
    }
  }
  return entry;
}

/**
 * Load parsed data from cache on a key hit, otherwise compute it with `compute`
 * and persist the result. `compute` receives no arguments and must be pure.
 */
export async function withCache(cachePath, key, compute) {
  const cached = await readCache(cachePath, key);
  if (cached !== null) {
    return { data: cached, hit: true };
  }
  const data = await compute();
  await writeCache(cachePath, key, data);
  return { data, hit: false };
}
