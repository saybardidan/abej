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
