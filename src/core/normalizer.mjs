/**
 * Deterministic text normalization for inherited Markdown content.
 *
 * The normalizer works purely on decoded UTF-8 text and returns both the
 * normalized text and a bounded, location-annotated change report. It never
 * touches files on disk. All reported offsets are UTF-16 code-unit offsets in
 * the original decoded text so diagnostics can be mapped back to the source.
 */

import { ZERO_WIDTH_SET } from '../../src/encoding.mjs';
import {
  DEFAULT_NORMALIZATION_OPTIONS,
  NORMALIZATION_RULES,
  locationAt
} from './types.mjs';

const NON_CHARACTER_RE = /[\uFDD0-\uFDEF\uFFFE\uFFFF]/u;
const TAB_RE = /\t/g;
const LINE_BREAK_RE = /\r\n|\r|\n/g;

/** Throw on invalid option combinations before any transformation. */
export function resolveNormalizationOptions(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('normalization options must be an object');
  }
  const resolved = { ...DEFAULT_NORMALIZATION_OPTIONS, ...options };
  for (const key of ['stripBom', 'stripZeroWidth', 'collapseWhitespace']) {
    if (typeof resolved[key] !== 'boolean') {
      throw new TypeError(`normalization option "${key}" must be a boolean`);
    }
  }
  if (!['LF', 'CRLF', 'preserve'].includes(resolved.lineEnding)) {
    throw new RangeError('normalization option "lineEnding" must be LF, CRLF, or preserve');
  }
  if (!Number.isInteger(resolved.maxBlankLines) || resolved.maxBlankLines < 0 || resolved.maxBlankLines > 10) {
    throw new RangeError('normalization option "maxBlankLines" must be an integer in [0, 10]');
  }
  if (!['NFC', 'none'].includes(resolved.unicodeNormalization)) {
    throw new RangeError('normalization option "unicodeNormalization" must be NFC or none');
  }
  if (!Number.isInteger(resolved.maxChangeLocations) || resolved.maxChangeLocations < 0 || resolved.maxChangeLocations > 1000) {
    throw new RangeError('normalization option "maxChangeLocations" must be an integer in [0, 1000]');
  }
  return resolved;
}

/** Strip leading UTF-8 BOM code point (U+FEFF) from decoded text. */
export function stripLeadingBom(text) {
  return text.startsWith('\uFEFF') ? text.slice(1) : text;
}

/** Remove all zero-width and Unicode noncharacter code points from decoded text. */
export function stripInvisibleCharacters(text) {
  let cleaned = '';
  let removed = 0;
  for (const char of text) {
    const codePoint = char.codePointAt(0);
    if (ZERO_WIDTH_SET.has(codePoint) || NON_CHARACTER_RE.test(char)) {
      removed += 1;
    } else {
      cleaned += char;
    }
  }
  return { text: cleaned, removed };
}
