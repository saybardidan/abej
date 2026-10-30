/**
 * Markdown frontmatter parser with deterministic scalar/coercion rules and
 * source-location tracking for every field.
 *
 * Supports a leading YAML (`---`) or TOML (`+++`) fence. Unsupported or
 * malformed frontmatter is reported as diagnostics rather than throwing so
 * that downstream batch loading can continue with complete source locations.
 */

import {
  DIAGNOSTIC_CODES,
  FIELD_VALUE_TYPES,
  FRONTMATTER_FORMATS,
  SEVERITIES,
  createDiagnostic,
  locationAt
} from './types.mjs';

const FENCE_RE = /^(\uFEFF?)(---|\+\+\+)[ \t]*(\r\n|\r|\n)/;
const YAML_CLOSE_RE = /^(---|\.\.\.)[ \t]*(?:\r\n|\r|\n|$)/;
const TOML_CLOSE_RE = /^\+\+\+[ \t]*(?:\r\n|\r|\n|$)/;
const YAML_KEY_RE = /^([ \t]*)([A-Za-z0-9_.\-\u0080-\uFFFF]+)[ \t]*:[ \t]*(.*)$/u;
const TOML_KEY_RE = /^([ \t]*)([A-Za-z0-9_.\-\u0080-\uFFFF]+)[ \t]*=[ \t]*(.*)$/u;

function findLineBreak(text, from) {
  let index = from;
  while (index < text.length) {
    if (text[index] === '\r') return text[index + 1] === '\n' ? index + 2 : index + 1;
    if (text[index] === '\n') return index + 1;
    index += 1;
  }
  return text.length;
}

function lineText(text, start, end) {
  return text.slice(start, end).replace(/(\r\n|\r|\n)$/, '');
}

/** Parse a scalar string into a typed JSON-safe value deterministically. */
export function parseScalar(rawValue) {
  const value = rawValue.trim();
  if (value === '') return { value: null, coerced: 'null' };
  if ((value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)) {
    const quote = value[0];
    let inner = value.slice(1, -1);
    if (quote === '"') {
      try {
        inner = JSON.parse(value);
      } catch {
        inner = inner.replace(/\\(["\\nrt])/g, (_, char) =>
          ({ '"': '"', '\\': '\\', n: '\n', r: '\r', t: '\t' })[char]
        );
      }
    } else {
      inner = inner.replace(/''/g, "'");
    }
    return { value: inner, coerced: 'string' };
  }
  if (value === 'true' || value === 'True' || value === 'TRUE') return { value: true, coerced: 'boolean' };
  if (value === 'false' || value === 'False' || value === 'FALSE') return { value: false, coerced: 'boolean' };
  if (value === 'null' || value === '~') return { value: null, coerced: 'null' };
  if (/^[+-]?\d+$/.test(value)) {
    const num = Number(value);
    if (Number.isSafeInteger(num)) return { value: num, coerced: 'integer' };
  }
  if (/^[+-]?(?:\d+\.\d+|\d+(?:\.\d+)?[eE][+-]?\d+)$/.test(value)) {
    const num = Number(value);
    if (Number.isFinite(num)) return { value: num, coerced: 'float' };
  }
  return { value, coerced: 'string' };
}

/**
 * Parse a frontmatter block starting at `startOffset` of normalized `text`.
 *
 * @returns {{
 *   hasFrontmatter: boolean,
 *   format: string,
 *   raw: string,
 *   fields: Array<object>,
 *   data: Record<string, unknown>,
 *   frontmatterSpan: object|null,
 *   bodyOffset: number,
 *   diagnostics: Array<object>
 * }}
 */
