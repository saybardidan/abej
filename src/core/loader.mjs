/**
 * Content loader: turns raw Markdown bytes / strings / files into typed
 * ContentRecords with source locations and structured diagnostics.
 *
 * Loading is strictly read-only. The original bytes are never modified; the
 * `source.sha256` checksum always covers the exact original input.
 */

import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { assertValidUtf8, hasUtf8Bom, detectInvisibleCharacters } from '../encoding.mjs';
import { normalizeText, resolveNormalizationOptions } from './normalizer.mjs';
import { parseFrontmatter } from './parser.mjs';
import {
  DIAGNOSTIC_CODES,
  RECORD_TYPES,
  SCHEMA_VERSION,
  SEVERITIES,
  SOURCE_KINDS,
  createDiagnostic,
  locationAt,
  spanAt,
  validateContentRecord
} from './types.mjs';

export const DEFAULT_MAX_CONTENT_BYTES = 5 * 1024 * 1024;
export const DEFAULT_MAX_DIAGNOSTICS = 100;

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function lineCount(text) {
  if (text === '') return 0;
  return (text.match(/\r\n|\r|\n/g) ?? []).length + (/(?:\r\n|\r|\n)$/.test(text) ? 0 : 1);
}

function findFirstHeading(text, baseOffset = 0) {
  const match = /^[ \t]{0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*(?:\r\n|\r|\n|$)/m.exec(text);
  if (!match) return null;
  const title = match[2].replace(/[ \t]+/g, ' ').trim();
  const start = baseOffset + match.index + match[0].indexOf(match[2]);
  const end = start + match[2].length;
  return {
    text: title,
    level: match[1].length,
    location: locationAt(text, start, end)
  };
}
