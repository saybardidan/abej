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
