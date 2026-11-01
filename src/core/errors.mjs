/**
 * Structured validation errors, severity/category definitions, and
 * strict/lenient error policy shared by the core validator and loaders.
 *
 * Error codes are stable public identifiers; messages may evolve, codes do not.
 */

export const ERROR_SEVERITIES = Object.freeze({
  INFO: 'info',
  WARNING: 'warning',
  ERROR: 'error'
});

export const ERROR_CATEGORIES = Object.freeze({
  CONTENT: 'content',
  FRONTMATTER: 'frontmatter',
  METADATA: 'metadata',
  IDENTITY: 'identity',
  PATH: 'path',
  LIMIT: 'limit',
  SCHEMA: 'schema'
});

export const ERROR_MODES = Object.freeze({
  STRICT: 'strict',
  LENIENT: 'lenient'
});

export const RECOVERY_ACTIONS = Object.freeze({
  NONE: 'none',
  TREAT_AS_BODY: 'treat-as-body',
  DEFAULT_FIELD: 'default-field',
  TRUNCATE: 'truncate',
  SANITIZE: 'sanitize',
  SKIP_RECORD: 'skip-record'
});

/** Stable error code -> { severity, category, recoverable, recovery, description }. */
