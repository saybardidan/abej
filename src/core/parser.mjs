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
export function parseFrontmatter(text) {
  if (typeof text !== 'string') throw new TypeError('parseFrontmatter expects a string');

  const empty = () => ({
    hasFrontmatter: false,
    format: FRONTMATTER_FORMATS.NONE,
    raw: '',
    fields: [],
    data: {},
    frontmatterSpan: null,
    bodyOffset: 0,
    diagnostics: []
  });

  const match = FENCE_RE.exec(text);
  if (!match) return empty();

  const bomPrefixLength = match[1].length;
  const fenceOffset = bomPrefixLength;
  const delimiter = match[2];
  const format = delimiter === '---' ? FRONTMATTER_FORMATS.YAML : FRONTMATTER_FORMATS.TOML;
  const contentStart = match[0].length;
  const closeRe = format === FRONTMATTER_FORMATS.YAML ? YAML_CLOSE_RE : TOML_CLOSE_RE;
  const diagnostics = [];

  let cursor = contentStart;
  let closeOffset = -1;
  let closeEnd = -1;
  while (cursor < text.length) {
    const next = findLineBreak(text, cursor);
    const line = lineText(text, cursor, next);
    if (closeRe.test(line)) {
      closeOffset = cursor;
      closeEnd = next;
      break;
    }
    cursor = next;
  }

  if (closeOffset < 0) {
    diagnostics.push(createDiagnostic(
      DIAGNOSTIC_CODES.UNCLOSED_FRONTMATTER,
      `Unclosed ${format.toUpperCase()} frontmatter fence; treated as body content`,
      locationAt(text, fenceOffset),
      SEVERITIES.ERROR,
      { delimiter }
    ));
    return { ...empty(), diagnostics };
  }

  const raw = text.slice(contentStart, closeOffset);
  const fields = [];
  const data = Object.create(null);
  const keyRe = format === FRONTMATTER_FORMATS.YAML ? YAML_KEY_RE : TOML_KEY_RE;
  const assignment = format === FRONTMATTER_FORMATS.YAML ? ':' : '=';

  let lineCursor = contentStart;
  while (lineCursor < closeOffset) {
    const lineEnd = findLineBreak(text, lineCursor);
    const fullLine = lineText(text, lineCursor, lineEnd);
    const lineMatch = keyRe.exec(fullLine);

    if (fullLine.trim() === '' || fullLine.trimStart().startsWith('#')) {
      lineCursor = lineEnd;
      continue;
    }

    if (format === FRONTMATTER_FORMATS.TOML && /^\[[^\]]+\]$/.test(fullLine.trim())) {
      diagnostics.push(createDiagnostic(
        DIAGNOSTIC_CODES.MALFORMED_FRONTMATTER,
        'TOML table headers are not supported by the flat frontmatter parser',
        locationAt(text, lineCursor),
        SEVERITIES.WARNING
      ));
      lineCursor = lineEnd;
      continue;
    }

    if (!lineMatch) {
      diagnostics.push(createDiagnostic(
        DIAGNOSTIC_CODES.MALFORMED_FRONTMATTER_LINE,
        `Malformed ${format.toUpperCase()} frontmatter line; expected "key${assignment} value"`,
        locationAt(text, lineCursor),
        SEVERITIES.WARNING,
        { raw: fullLine }
      ));
      lineCursor = lineEnd;
      continue;
    }

    const key = lineMatch[2].trim();
    const valueStart = lineCursor + lineMatch[1].length + lineMatch[2].length + lineMatch[0].slice(lineMatch[1].length + lineMatch[2].length).indexOf(assignment) + 1;
    const rawValuePart = lineMatch[3];
    const valueStartOffset = valueStart + (rawValuePart.length - rawValuePart.trimStart().length);
    const valueEndOffset = lineCursor + lineMatch[0].length;
    const valueLocation = locationAt(text, valueStartOffset, valueEndOffset);

    let value;
    let valueType;
    let rawValue = rawValuePart.trim();
    let nextLineCursor = lineEnd;

    if (rawValue === '' && format === FRONTMATTER_FORMATS.YAML) {
      // YAML indented list continuation lines.
      const items = [];
      let nestedCursor = lineEnd;
      let lastContentEnd = valueEndOffset;
      while (nestedCursor < closeOffset) {
        const nestedEnd = findLineBreak(text, nestedCursor);
        const nestedLine = lineText(text, nestedCursor, nestedEnd);
        if (nestedLine.trim() === '') {
          nestedCursor = nestedEnd;
          continue;
        }
        const itemMatch = /^[ \t]+-[ \t]+(.*)$/.exec(nestedLine);
        if (!itemMatch) break;
        const parsedItem = parseScalar(itemMatch[1]);
        if (typeof parsedItem.value === 'string') items.push(parsedItem.value);
        lastContentEnd = nestedCursor + nestedLine.length;
        nestedCursor = nestedEnd;
      }
      if (items.length > 0) {
        value = items;
        valueType = FIELD_VALUE_TYPES.LIST;
        rawValue = text.slice(valueStartOffset, lastContentEnd).trim();
        setSpanEnd(valueLocation, text, lastContentEnd);
        nextLineCursor = nestedCursor;
      } else {
        value = null;
        valueType = FIELD_VALUE_TYPES.EMPTY;
      }
    } else if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
      const inner = rawValue.slice(1, -1).trim();
      value = inner === '' ? [] : inner.split(',').map((part) => parseScalar(part).value).filter((item) => typeof item === 'string');
      valueType = FIELD_VALUE_TYPES.LIST;
    } else if (rawValue.startsWith('|') || rawValue.startsWith('>')) {
      const blockLines = [];
      let nestedCursor = lineEnd;
      let lastContentEnd = valueEndOffset;
      while (nestedCursor < closeOffset) {
        const nestedEnd = findLineBreak(text, nestedCursor);
        const nestedLine = lineText(text, nestedCursor, nestedEnd);
        if (nestedLine.trim() === '' || /^[ \t]+/.test(nestedLine)) {
          blockLines.push(nestedLine.trim());
          lastContentEnd = nestedCursor + nestedLine.length;
          nestedCursor = nestedEnd;
        } else {
          break;
        }
      }
      value = blockLines.join(rawValue.startsWith('>') ? ' ' : '\n').trim();
      valueType = FIELD_VALUE_TYPES.MULTILINE;
      rawValue = text.slice(valueStartOffset, lastContentEnd).trim();
      setSpanEnd(valueLocation, text, lastContentEnd);
      nextLineCursor = nestedCursor;
    } else {
      const parsed = parseScalar(rawValue);
      value = parsed.value;
      valueType = parsed.coerced === 'null' ? FIELD_VALUE_TYPES.EMPTY : FIELD_VALUE_TYPES.SCALAR;
    }

    if (Object.hasOwn(data, key)) {
      diagnostics.push(createDiagnostic(
        DIAGNOSTIC_CODES.DUPLICATE_FRONTMATTER_KEY,
        `Duplicate frontmatter key "${key}"; last value wins`,
        locationAt(text, lineCursor),
        SEVERITIES.WARNING,
        { key }
      ));
    }

    const keyStartOffset = lineCursor + lineMatch[1].length;
    const fieldSpanEnd = Math.max(lineCursor + fullLine.length, valueLocation.endOffset ?? lineCursor + fullLine.length);
    const field = {
      key,
      value,
      valueType,
      raw: rawValue,
      location: locationAt(text, lineCursor, fieldSpanEnd),
      keyLocation: locationAt(text, keyStartOffset, keyStartOffset + lineMatch[2].length),
      valueLocation
    };
    fields.push(field);
    data[key] = value;
    lineCursor = nextLineCursor;
  }

  return {
    hasFrontmatter: true,
    format,
    raw,
    fields,
    data,
    frontmatterSpan: {
      start: locationAt(text, fenceOffset),
      end: locationAt(text, closeEnd)
    },
    bodyOffset: closeEnd,
    diagnostics
  };
}

function setSpanEnd(location, text, endOffset) {
  const end = locationAt(text, endOffset);
  location.endOffset = end.offset;
  location.endLine = end.line;
  location.endColumn = end.column;
}
