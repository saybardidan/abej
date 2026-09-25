/**
 * Byte-level encoding, BOM, and invisible-character inspection utilities.
 * All offsets are expressed in UTF-16 code units of the decoded text, while
 * sizes and checksums are always computed on the untouched original bytes.
 */

import { createHash } from 'node:crypto';

export const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);

export const ZERO_WIDTH_CHARACTERS = Object.freeze({
  FEFF: { codePoint: 0xfeff, label: 'ZERO WIDTH NO-BREAK SPACE / BOM' },
  '200B': { codePoint: 0x200b, label: 'ZERO WIDTH SPACE' },
  '200C': { codePoint: 0x200c, label: 'ZERO WIDTH NON-JOINER' },
  '200D': { codePoint: 0x200d, label: 'ZERO WIDTH JOINER' },
  '2060': { codePoint: 0x2060, label: 'WORD JOINER' },
  '180E': { codePoint: 0x180e, label: 'MONGOLIAN VOWEL SEPARATOR' }
});

export const ZERO_WIDTH_SET = new Set(
  Object.values(ZERO_WIDTH_CHARACTERS).map((entry) => entry.codePoint)
);

const NON_CHARACTER_RE = /[\uFDD0-\uFDEF\uFFFE\uFFFF]/u;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

/**
 * Validate strict UTF-8 without mutating or normalizing any bytes.
 * Throws a descriptive Error when the buffer contains malformed UTF-8.
 */
export function assertValidUtf8(bytes, filename = '<buffer>') {
  if (!Buffer.isBuffer(bytes)) {
    throw new TypeError(`assertValidUtf8 expects a Buffer for ${filename}`);
  }
  try {
    UTF8_DECODER.decode(bytes);
  } catch (cause) {
    throw new Error(`Invalid UTF-8 in ${filename}: ${cause.message}`, { cause });
  }
  return true;
}

/** Return true when the buffer starts with the UTF-8 BOM (EF BB BF). */
