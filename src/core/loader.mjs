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

/**
 * Build a ContentRecord from already-read UTF-8 bytes.
 * Shared by both `loadContent` (async, file-aware) and `loadContentSync`.
 */
export function buildContentRecord(bytes, options = {}) {
  if (!Buffer.isBuffer(bytes)) {
    throw new TypeError('buildContentRecord expects a Buffer');
  }
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('loadContent options must be an object');
  }

  const maxContentBytes = options.maxContentBytes ?? DEFAULT_MAX_CONTENT_BYTES;
  if (!Number.isInteger(maxContentBytes) || maxContentBytes < 1) {
    throw new RangeError('maxContentBytes must be a positive integer');
  }
  const maxDiagnostics = options.maxDiagnostics ?? DEFAULT_MAX_DIAGNOSTICS;
  if (!Number.isInteger(maxDiagnostics) || maxDiagnostics < 0) {
    throw new RangeError('maxDiagnostics must be a non-negative integer');
  }
  const normalizationOptions = resolveNormalizationOptions(options.normalization);
  const from = options.from ?? SOURCE_KINDS.BUFFER;
  if (!Object.values(SOURCE_KINDS).includes(from)) {
    throw new RangeError(`options.from must be one of ${Object.values(SOURCE_KINDS).join(', ')}`);
  }
  const filename = options.filename ?? '<buffer>';
  if (typeof filename !== 'string' || filename.length === 0) {
    throw new TypeError('options.filename must be a non-empty string');
  }

  const byteLength = bytes.length;
  const diagnostics = [];
  const rootLocation = locationAt('', 0);

  if (byteLength > maxContentBytes) {
    diagnostics.push(createDiagnostic(
      DIAGNOSTIC_CODES.CONTENT_TOO_LARGE,
      `Content size ${byteLength} bytes exceeds limit ${maxContentBytes}`,
      rootLocation,
      SEVERITIES.ERROR,
      { byteLength, maxContentBytes }
    ));
  }

  let decoded;
  try {
    assertValidUtf8(bytes, filename);
    decoded = bytes.toString('utf8');
  } catch (cause) {
    diagnostics.push(createDiagnostic(
      DIAGNOSTIC_CODES.INVALID_UTF8,
      cause.message,
      rootLocation,
      SEVERITIES.ERROR
    ));
    decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }

  const hadBom = hasUtf8Bom(bytes);
  if (hadBom) {
    diagnostics.push(createDiagnostic(
      DIAGNOSTIC_CODES.LEADING_BOM,
      'Leading UTF-8 BOM (EF BB BF) detected at offset 0',
      locationAt(decoded, 0),
      SEVERITIES.INFO
    ));
  }

  const invisible = detectInvisibleCharacters(bytes, {
    maxPositions: Math.min(maxDiagnostics, 25)
  });
  if (invisible.totalInvisible > 0) {
    for (const [code, positions] of Object.entries(invisible.positions)) {
      for (const offset of positions) {
        if (diagnostics.length >= maxDiagnostics) break;
        diagnostics.push(createDiagnostic(
          DIAGNOSTIC_CODES.INVISIBLE_CHARACTER,
          `Invisible character U+${code} (${invisible.labels[code]})`,
          locationAt(decoded, offset),
          SEVERITIES.INFO,
          { code, label: invisible.labels[code], count: invisible.counts[code] }
        ));
      }
    }
  }

  const normalized = normalizeText(decoded, normalizationOptions);
  const parsed = parseFrontmatter(normalized.text);
  diagnostics.push(...parsed.diagnostics);

  const rawBody = normalized.text.slice(parsed.bodyOffset);
  const bodyLocation = spanAt(normalized.text, parsed.bodyOffset, normalized.text.length);
  const documentSpan = spanAt(normalized.text, 0, normalized.text.length);
  const normalizedHeading = findFirstHeading(rawBody, parsed.bodyOffset);

  const record = {
    type: RECORD_TYPES.CONTENT,
    schemaVersion: SCHEMA_VERSION,
    source: {
      kind: from,
      filename,
      encoding: 'utf-8',
      byteLength,
      hadBom,
      sha256: sha256Hex(bytes)
    },
    location: {
      document: documentSpan,
      frontmatter: parsed.frontmatterSpan,
      body: bodyLocation
    },
    frontmatter: {
      format: parsed.format,
      raw: parsed.raw,
      fields: parsed.fields,
      data: { ...parsed.data }
    },
    body: {
      text: rawBody.replace(/^(\r\n|\r|\n)+/, '').replace(/(\r\n|\r|\n)+$/, ''),
      rawText: rawBody,
      lineCount: lineCount(rawBody),
      heading: normalizedHeading,
      location: bodyLocation
    },
    normalization: {
      changed: normalized.changed,
      options: normalized.options,
      stats: normalized.stats,
      changes: normalized.changes
    },
    diagnostics
  };

  if (options.validate !== false) {
    const violations = validateContentRecord(record, normalized.text);
    if (violations.length > 0) {
      throw new Error(`Generated invalid content record for ${filename}: ${violations[0].message}`);
    }
  }

  return record;
}

/**
 * Build a ContentRecord from a Buffer, decoded string, or file path.
 *
 * @param {Buffer|string} input Raw UTF-8 bytes, decoded text, or a filesystem path (with `from: 'file'`).
 * @param {object} [options]
 * @param {string} [options.filename] Logical filename for source attribution.
 * @param {'buffer'|'string'|'file'} [options.from] Input kind; inferred when omitted.
 * @param {object} [options.normalization] Normalization options.
 * @param {number} [options.maxContentBytes] Maximum allowed original byte length.
 * @param {number} [options.maxDiagnostics] Cap on diagnostics emitted for invisible characters.
 * @param {boolean} [options.validate] Run schema validation on the produced record (default true).
 * @returns {Promise<object>} Typed ContentRecord.
 */
export async function loadContent(input, options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('loadContent options must be an object');
  }
  const from = options.from ?? (Buffer.isBuffer(input) ? SOURCE_KINDS.BUFFER : SOURCE_KINDS.STRING);
  if (!Object.values(SOURCE_KINDS).includes(from)) {
    throw new RangeError(`options.from must be one of ${Object.values(SOURCE_KINDS).join(', ')}`);
  }

  if (from === SOURCE_KINDS.FILE) {
    if (typeof input !== 'string' || input.length === 0) {
      throw new TypeError('loadContent with from="file" expects a non-empty path string');
    }
    const bytes = await readFile(input);
    return buildContentRecord(bytes, {
      ...options,
      from: SOURCE_KINDS.FILE,
      filename: options.filename ?? input
    });
  }
  if (from === SOURCE_KINDS.BUFFER) {
    if (!Buffer.isBuffer(input)) {
      throw new TypeError('loadContent with from="buffer" expects a Buffer');
    }
    return buildContentRecord(input, { ...options, from: SOURCE_KINDS.BUFFER });
  }
  if (typeof input !== 'string') {
    throw new TypeError('loadContent with from="string" expects a string');
  }
  return buildContentRecord(Buffer.from(input, 'utf8'), {
    ...options,
    from: SOURCE_KINDS.STRING
  });
}

/** Synchronous convenience wrapper for Buffer / string inputs. */
export function loadContentSync(input, options = {}) {
  if (options?.from === SOURCE_KINDS.FILE) {
    throw new TypeError('loadContentSync does not support from="file"; use await loadContent()');
  }
  if (Buffer.isBuffer(input)) {
    return buildContentRecord(input, { ...options, from: SOURCE_KINDS.BUFFER });
  }
  if (typeof input === 'string') {
    return buildContentRecord(Buffer.from(input, 'utf8'), { ...options, from: SOURCE_KINDS.STRING });
  }
  throw new TypeError('loadContentSync expects a Buffer or string');
}
