/**
 * Shared typed constants, source-location math, diagnostic constructors, and
 * structural validation for normalized content records.
 *
 * This module is dependency-free and side-effect-free so that it can be reused
 * by loaders, normalizers, and downstream diagnostics alike.
 */

export const SCHEMA_VERSION = '1.0.0';

export const RECORD_TYPES = Object.freeze({
  CONTENT: 'content'
});

export const SOURCE_KINDS = Object.freeze({
  BUFFER: 'buffer',
  STRING: 'string',
  FILE: 'file'
});

export const FRONTMATTER_FORMATS = Object.freeze({
  YAML: 'yaml',
  TOML: 'toml',
  NONE: 'none'
});

export const FIELD_VALUE_TYPES = Object.freeze({
  SCALAR: 'scalar',
  LIST: 'list',
  MULTILINE: 'multiline',
  EMPTY: 'empty'
});

export const SEVERITIES = Object.freeze({
  INFO: 'info',
  WARNING: 'warning',
  ERROR: 'error'
});

export const DIAGNOSTIC_CODES = Object.freeze({
  INVALID_UTF8: 'INVALID_UTF8',
  LEADING_BOM: 'LEADING_BOM',
  INVISIBLE_CHARACTER: 'INVISIBLE_CHARACTER',
  MALFORMED_FRONTMATTER: 'MALFORMED_FRONTMATTER',
  UNCLOSED_FRONTMATTER: 'UNCLOSED_FRONTMATTER',
  MALFORMED_FRONTMATTER_LINE: 'MALFORMED_FRONTMATTER_LINE',
  DUPLICATE_FRONTMATTER_KEY: 'DUPLICATE_FRONTMATTER_KEY',
  CONTENT_TOO_LARGE: 'CONTENT_TOO_LARGE',
  SCHEMA_VIOLATION: 'SCHEMA_VIOLATION'
});

export const NORMALIZATION_RULES = Object.freeze({
  STRIP_BOM: 'strip-bom',
  STRIP_ZERO_WIDTH: 'strip-zero-width',
  NORMALIZE_LINE_ENDINGS: 'normalize-line-endings',
  EXPAND_TABS: 'expand-tabs',
  COLLAPSE_WHITESPACE: 'collapse-whitespace',
  TRIM_TRAILING_WHITESPACE: 'trim-trailing-whitespace',
  COLLAPSE_BLANK_LINES: 'collapse-blank-lines',
  UNICODE_NORMALIZE: 'unicode-normalize'
});

export const DEFAULT_NORMALIZATION_OPTIONS = Object.freeze({
  stripBom: true,
  stripZeroWidth: true,
  lineEnding: 'LF',
  collapseWhitespace: true,
  maxBlankLines: 2,
  unicodeNormalization: 'NFC',
  maxChangeLocations: 25
});

/**
 * @typedef {object} SourceLocation
 * @property {number} offset 0-based UTF-16 code-unit offset.
 * @property {number} line 1-based line number.
 * @property {number} column 1-based UTF-16 code-unit column.
 * @property {number} [endOffset]
 * @property {number} [endLine]
 * @property {number} [endColumn]
 */

/**
 * @typedef {object} LocationSpan
 * @property {SourceLocation} start
 * @property {SourceLocation} end
 */

/**
 * @typedef {object} Diagnostic
 * @property {string} code
 * @property {string} severity
 * @property {string} message
 * @property {SourceLocation} location
 * @property {Record<string, unknown>} [details]
 */

/**
 * @typedef {object} FrontmatterField
 * @property {string} key
 * @property {unknown} value
 * @property {string} valueType
 * @property {string} raw
 * @property {SourceLocation} location
 * @property {SourceLocation} keyLocation
 * @property {SourceLocation} valueLocation
 */

/**
 * @typedef {object} ContentRecord
 * @property {'content'} type
 * @property {string} schemaVersion
 * @property {{kind: string, filename: string, encoding: 'utf-8', byteLength: number, hadBom: boolean, sha256: string}} source
 * @property {{document: LocationSpan, frontmatter: LocationSpan|null, body: LocationSpan}} location
 * @property {{format: string, raw: string, fields: FrontmatterField[], data: Record<string, unknown>}} frontmatter
 * @property {{text: string, rawText: string, lineCount: number, heading: object|null, location: LocationSpan}} body
 * @property {{changed: boolean, options: object, stats: object, changes: Array<object>}} normalization
 * @property {Diagnostic[]} diagnostics
 */

/** Validate a 0-based UTF-16 offset against text bounds. */
export function assertOffset(text, offset, label = 'offset') {
  if (!Number.isInteger(offset) || offset < 0 || offset > text.length) {
    throw new RangeError(`${label} must be an integer within [0, ${text.length}]`);
  }
  return offset;
}

/**
 * Convert a UTF-16 code-unit offset into a 1-based line/column location.
 * Recognizes CRLF, LF, and lone CR as line breaks so legacy line endings are
 * reported accurately.
 */
export function locationAt(text, offset, endOffset) {
  assertOffset(text, offset);
  if (endOffset !== undefined) assertOffset(text, endOffset, 'endOffset');

  let line = 1;
  let lineStart = 0;
  for (let index = 0; index < offset; index += 1) {
    const char = text[index];
    if (char === '\r') {
      if (text[index + 1] === '\n') index += 1;
      line += 1;
      lineStart = index + 1;
    } else if (char === '\n') {
      line += 1;
      lineStart = index + 1;
    }
  }
  const location = { offset, line, column: offset - lineStart + 1 };
  if (endOffset !== undefined) {
    if (endOffset < offset) {
      throw new RangeError('endOffset must not precede offset');
    }
    let endLine = line;
    let endLineStart = lineStart;
    for (let index = offset; index < endOffset; index += 1) {
      const char = text[index];
      if (char === '\r') {
        if (text[index + 1] === '\n') index += 1;
        endLine += 1;
        endLineStart = index + 1;
      } else if (char === '\n') {
        endLine += 1;
        endLineStart = index + 1;
      }
    }
    location.endOffset = endOffset;
    location.endLine = endLine;
    location.endColumn = endOffset - endLineStart + 1;
  }
  return location;
}

/** Create a location span covering [startOffset, endOffset). */
export function spanAt(text, startOffset, endOffset) {
  return {
    start: locationAt(text, startOffset),
    end: locationAt(text, endOffset)
  };
}

/** Build a normalized diagnostic object with a source location. */
export function createDiagnostic(code, message, location, severity = SEVERITIES.WARNING, details) {
  if (!DIAGNOSTIC_CODES[code]) {
    throw new Error(`Unknown diagnostic code: ${code}`);
  }
  if (!SEVERITIES[severity]) {
    throw new Error(`Unknown diagnostic severity: ${severity}`);
  }
  if (!location || !Number.isInteger(location.offset) || !Number.isInteger(location.line) || !Number.isInteger(location.column)) {
    throw new TypeError('Diagnostic requires a valid SourceLocation');
  }
  const diagnostic = { code, severity, message, location };
  if (details !== undefined) diagnostic.details = details;
  return diagnostic;
}

/** Deterministic human-readable diagnostic label: `line:column [CODE] message`. */
export function formatDiagnostic(diagnostic) {
  return `${diagnostic.location.line}:${diagnostic.location.column} [${diagnostic.code}] ${diagnostic.message}`;
}

const PLAIN_VALUE_TYPES = new Set(['string', 'number', 'boolean']);

function isPlainScalar(value) {
  if (value === null) return true;
  if (!PLAIN_VALUE_TYPES.has(typeof value)) return false;
  return typeof value !== 'number' || Number.isFinite(value);
}

function isPlainValue(value) {
  return isPlainScalar(value) || (Array.isArray(value) && value.every((item) => typeof item === 'string'));
}

function isLocation(value) {
  return Boolean(
    value && typeof value === 'object' &&
    Number.isInteger(value.offset) && value.offset >= 0 &&
    Number.isInteger(value.line) && value.line >= 1 &&
    Number.isInteger(value.column) && value.column >= 1
  );
}

function isSpan(value) {
  return Boolean(value && typeof value === 'object' && isLocation(value.start) && isLocation(value.end));
}

/**
 * Validate the structural invariants of a ContentRecord.
 * Returns an array of SCHEMA_VIOLATION diagnostics (empty when valid).
 */
