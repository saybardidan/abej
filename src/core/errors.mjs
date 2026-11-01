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
export const ERROR_CATALOG = Object.freeze({
  EMPTY_CONTENT: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.CONTENT,
    recoverable: false,
    recovery: RECOVERY_ACTIONS.SKIP_RECORD,
    description: 'Document has no body content and no frontmatter.'
  },
  MALFORMED_FRONTMATTER: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.FRONTMATTER,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.TREAT_AS_BODY,
    description: 'Frontmatter fence or TOML table header is malformed.'
  },
  UNCLOSED_FRONTMATTER: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.FRONTMATTER,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.TREAT_AS_BODY,
    description: 'Frontmatter opening fence has no closing delimiter.'
  },
  MALFORMED_FRONTMATTER_LINE: {
    severity: ERROR_SEVERITIES.WARNING,
    category: ERROR_CATEGORIES.FRONTMATTER,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.SKIP_RECORD,
    description: 'A frontmatter line does not match key: value syntax.'
  },
  DUPLICATE_FRONTMATTER_KEY: {
    severity: ERROR_SEVERITIES.WARNING,
    category: ERROR_CATEGORIES.FRONTMATTER,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.NONE,
    description: 'A frontmatter key appears more than once; last value wins.'
  },
  FRONTMATTER_TOO_LARGE: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.LIMIT,
    recoverable: false,
    recovery: RECOVERY_ACTIONS.SKIP_RECORD,
    description: 'Frontmatter exceeds configured byte or field limits.'
  },
  MISSING_REQUIRED_FIELD: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.METADATA,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.DEFAULT_FIELD,
    description: 'A required frontmatter field is missing or blank.'
  },
  INVALID_IDENTIFIER: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.IDENTITY,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.SANITIZE,
    description: 'An id, slug, or filename violates syntax or length rules.'
  },
  TITLE_TOO_LONG: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.LIMIT,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.TRUNCATE,
    description: 'Title exceeds the configured maximum length.'
  },
  INVALID_CATEGORY: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.METADATA,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.DEFAULT_FIELD,
    description: 'Category is not in the allowed taxonomy.'
  },
  DUPLICATE_ID: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.IDENTITY,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.SANITIZE,
    description: 'Document id is already used by another record in this batch.'
  },
  DUPLICATE_SLUG: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.IDENTITY,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.SANITIZE,
    description: 'Document slug is already used by another record in this batch.'
  },
  UNSAFE_PATH_SEGMENT: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.PATH,
    recoverable: false,
    recovery: RECOVERY_ACTIONS.SKIP_RECORD,
    description: 'Path contains a traversal, absolute, drive, or reserved device segment.'
  },
  INVALID_UTF8: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.CONTENT,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.SANITIZE,
    description: 'Input bytes are not valid UTF-8.'
  },
  CONTENT_TOO_LARGE: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.LIMIT,
    recoverable: false,
    recovery: RECOVERY_ACTIONS.SKIP_RECORD,
    description: 'Input exceeds the configured maximum byte length.'
  },
  LEADING_BOM: {
    severity: ERROR_SEVERITIES.INFO,
    category: ERROR_CATEGORIES.CONTENT,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.NONE,
    description: 'Leading UTF-8 BOM detected; source bytes are preserved.'
  },
  INVISIBLE_CHARACTER: {
    severity: ERROR_SEVERITIES.INFO,
    category: ERROR_CATEGORIES.CONTENT,
    recoverable: true,
    recovery: RECOVERY_ACTIONS.NONE,
    description: 'Invisible Unicode code point detected in source.'
  },
  SCHEMA_VIOLATION: {
    severity: ERROR_SEVERITIES.ERROR,
    category: ERROR_CATEGORIES.SCHEMA,
    recoverable: false,
    recovery: RECOVERY_ACTIONS.SKIP_RECORD,
    description: 'Generated record violates the content schema.'
  }
});

/** Check whether a code is a recognized catalog entry. */
export function isKnownErrorCode(code) {
  return Object.hasOwn(ERROR_CATALOG, code);
}

/** Look up the catalog metadata for a code; throws on unknown codes. */
export function describeErrorCode(code) {
  const entry = ERROR_CATALOG[code];
  if (!entry) throw new Error(`Unknown validation error code: ${code}`);
  return entry;
}

/** Resolve severity, allowing explicit rule overrides from config. */
export function severityFor(code, overrides = {}) {
  const entry = describeErrorCode(code);
  const override = overrides[code];
  if (override !== undefined && !Object.values(ERROR_SEVERITIES).includes(override)) {
    throw new RangeError(`Invalid severity override for ${code}: ${override}`);
  }
  return override ?? entry.severity;
}

/** Numeric ordering for sorting diagnostics deterministically. */
export function severityRank(severity) {
  if (!Object.values(ERROR_SEVERITIES).includes(severity)) {
    throw new RangeError(`Unknown severity: ${severity}`);
  }
  return { info: 0, warning: 1, error: 2 }[severity];
}

/**
 * A structured, throwable validation error carrying a stable code, severity,
 * category, recovery hint, and source location.
 */
