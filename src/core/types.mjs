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
