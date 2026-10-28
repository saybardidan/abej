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

/** Convert CRLF / lone CR / LF to the requested line ending (or preserve). */
export function normalizeLineEndings(text, lineEnding = 'LF') {
  if (lineEnding === 'preserve') return text;
  const target = lineEnding === 'CRLF' ? '\r\n' : '\n';
  return text.replace(/\r\n|\r|\n/g, target);
}

/** Replace horizontal tabs with spaces using a fixed tab stop of 4. */
export function expandTabs(text, tabWidth = 4) {
  if (!text.includes('\t')) return text;
  return text.replace(/[^\r\n]*|[\r\n]+/g, (segment) => {
    if (segment === '\r' || segment === '\n' || segment === '\r\n') return segment;
    let result = '';
    let column = 0;
    for (const char of segment) {
      if (char === '\t') {
        const spaces = tabWidth - (column % tabWidth);
        result += ' '.repeat(spaces);
        column += spaces;
      } else {
        result += char;
        column += 1;
      }
    }
    return result;
  });
}

/**
 * Collapse runs of horizontal spaces inside a single line to one space while
 * preserving leading indentation (significant for fenced code and lists).
 */
export function collapseInlineWhitespace(text) {
  return text.replace(/^([ \u00A0]+)|([ \u00A0]{2,})/gmu, (match, indent, run) => indent ?? ' ');
}

/** Trim trailing horizontal whitespace (spaces, tabs, NBSP) from each line. */
export function trimTrailingWhitespace(text) {
  return text.replace(/[ \t\u00A0]+(?=\r?\n|$)/gu, '');
}

/**
 * Collapse runs of blank lines to at most `maxBlankLines` consecutive blank
 * lines. Leading and trailing blank lines are removed entirely.
 */
export function collapseBlankLines(text, maxBlankLines = 2, lineEnding = 'LF') {
  const lines = text.split(/\r\n|\r|\n/);
  const output = [];
  let blankRun = 0;
  for (const line of lines) {
    if (line === '') {
      blankRun += 1;
      if (output.length > 0 && blankRun <= maxBlankLines) output.push('');
    } else {
      blankRun = 0;
      output.push(line);
    }
  }
  while (output.length > 0 && output[output.length - 1] === '') output.pop();
  const eol = lineEnding === 'CRLF' ? '\r\n' : lineEnding === 'preserve' ? ((text.match(/\r\n/g) ?? []).length > 0 ? '\r\n' : '\n') : '\n';
  return output.join(eol);
}

/**
 * Compute the first `limit` UTF-16 offsets of code points matching `predicate`.
 * Used for deterministic, bounded change-location reporting.
 */
function collectOffsets(text, predicate, limit) {
  if (limit <= 0) return [];
  const offsets = [];
  for (let index = 0; index < text.length; index += 1) {
    const codePoint = text.codePointAt(index);
    if (predicate(text[index], codePoint, index)) {
      offsets.push(index);
      if (offsets.length >= limit) break;
    }
  }
  return offsets;
}

function locationsFor(text, offsets) {
  return offsets.map((offset) => locationAt(text, offset));
}

/**
 * Normalize decoded Markdown text and return a rich, deterministic report.
 *
 * @param {string} text Decoded UTF-8 content.
 * @param {object} [options] See DEFAULT_NORMALIZATION_OPTIONS.
 * @returns {{text: string, changed: boolean, options: object, stats: object, changes: Array<object>, transform: (offset: number) => number}}
 */
export function normalizeText(text, options = {}) {
  if (typeof text !== 'string') {
    throw new TypeError('normalizeText expects a string');
  }
  const resolved = resolveNormalizationOptions(options);
  const original = text;
  const stats = {
    bomRemoved: 0,
    zeroWidthRemoved: 0,
    lineEndingsConverted: 0,
    tabsExpanded: 0,
    whitespaceRunsCollapsed: 0,
    trailingWhitespaceTrimmed: 0,
    blankLinesCollapsed: 0,
    invisibleRemaining: 0
  };
  const changes = [];
  const limit = resolved.maxChangeLocations;
  const addChange = (rule, count, locations = []) => {
    if (count > 0) changes.push({ rule, count, locations });
  };

  let working = original;

  if (resolved.stripBom && working.startsWith('\uFEFF')) {
    stats.bomRemoved = 1;
    addChange(NORMALIZATION_RULES.STRIP_BOM, 1, [locationAt(original, 0)]);
    working = working.slice(1);
  }

  if (resolved.stripZeroWidth) {
    const invisibleOffsets = collectOffsets(
      working,
      (char, codePoint) => ZERO_WIDTH_SET.has(codePoint) || NON_CHARACTER_RE.test(char),
      limit
    );
    const { text: stripped, removed } = stripInvisibleCharacters(working);
    stats.zeroWidthRemoved = removed;
    addChange(NORMALIZATION_RULES.STRIP_ZERO_WIDTH, removed, locationsFor(working, invisibleOffsets));
    working = stripped;
  }

  const breakOffsets = collectOffsets(working, (char) => char === '\r', limit);
  const converted = (working.match(/\r\n|\r/g) ?? []).length;
  if (resolved.lineEnding !== 'preserve') {
    stats.lineEndingsConverted = converted;
    addChange(NORMALIZATION_RULES.NORMALIZE_LINE_ENDINGS, converted, locationsFor(working, breakOffsets));
    working = normalizeLineEndings(working, resolved.lineEnding);
  } else if (converted > 0) {
    stats.lineEndingsConverted = 0;
  }

  const tabOffsets = collectOffsets(working, (char) => char === '\t', limit);
  stats.tabsExpanded = (working.match(/\t/g) ?? []).length;
  addChange(NORMALIZATION_RULES.EXPAND_TABS, stats.tabsExpanded, locationsFor(working, tabOffsets));
  working = expandTabs(working);

  if (resolved.collapseWhitespace) {
    const runOffsets = [];
    const runPattern = /[ \u00A0]{2,}/gu;
    let match;
    while ((match = runPattern.exec(working)) !== null && runOffsets.length < limit) {
      if (working[match.index - 1] !== '\n' && working[match.index - 1] !== '\r') {
        runOffsets.push(match.index);
      }
    }
    let runCount = 0;
    for (const line of working.split(/\r\n|\r|\n/)) {
      runCount += (line.replace(/^[ \u00A0]+/, '').match(/[ \u00A0]{2,}/gu) ?? []).length;
    }
    stats.whitespaceRunsCollapsed = runCount;
    addChange(NORMALIZATION_RULES.COLLAPSE_WHITESPACE, runCount, locationsFor(working, runOffsets));
    working = collapseInlineWhitespace(working);
  }

  const trailingLines = working.split('\n');
  const trailingOffsets = [];
  let trailingCount = 0;
  let cursor = 0;
  for (const line of trailingLines) {
    const trailing = /[ \u00A0]+$/.exec(line);
    if (trailing) {
      trailingCount += 1;
      if (trailingOffsets.length < limit) trailingOffsets.push(cursor + trailing.index);
    }
    cursor += line.length + 1;
  }
  stats.trailingWhitespaceTrimmed = trailingCount;
  addChange(NORMALIZATION_RULES.TRIM_TRAILING_WHITESPACE, trailingCount, locationsFor(working, trailingOffsets));
  working = trimTrailingWhitespace(working);

  const blankCount = countCollapsedBlankLines(working, resolved.maxBlankLines);
  stats.blankLinesCollapsed = blankCount;
  addChange(NORMALIZATION_RULES.COLLAPSE_BLANK_LINES, blankCount, []);
  working = collapseBlankLines(working, resolved.maxBlankLines, resolved.lineEnding);

  if (resolved.unicodeNormalization === 'NFC') {
    const normalized = working.normalize('NFC');
    if (normalized !== working) {
      stats.invisibleRemaining = countInvisible(normalized);
      addChange(NORMALIZATION_RULES.UNICODE_NORMALIZE, 1, []);
      working = normalized;
    }
  }

  stats.invisibleRemaining = countInvisible(working);
  const changed = working !== original;

  return {
    text: working,
    changed,
    options: resolved,
    stats,
    changes,
    /** Best-effort mapping of an original offset into normalized coordinates. */
    transform: createOffsetMapper(original, working, resolved)
  };
}

function countInvisible(text) {
  let total = 0;
  for (const char of text) {
    if (ZERO_WIDTH_SET.has(char.codePointAt(0)) || NON_CHARACTER_RE.test(char)) total += 1;
  }
  return total;
}

function countCollapsedBlankLines(text, maxBlankLines) {
  const lines = text.split(/\r\n|\r|\n/);
  let collapsed = 0;
  let blankRun = 0;
  let seenContent = false;
  for (const line of lines) {
    if (line === '') {
      blankRun += 1;
      if (!seenContent || blankRun > maxBlankLines) collapsed += 1;
    } else {
      seenContent = true;
      blankRun = 0;
    }
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') collapsed += 1;
  return collapsed;
}

/**
 * Build a monotonic offset mapper using common prefix / suffix anchors.
 * Deletions inside the edited middle map to the nearest preceding anchor.
 */
function createOffsetMapper(original, normalized, options) {
  if (original === normalized) return (offset) => offset;
  let prefix = 0;
  const maxPrefix = Math.min(original.length, normalized.length);
  while (prefix < maxPrefix && original[prefix] === normalized[prefix]) prefix += 1;
  let suffix = 0;
  const maxSuffix = Math.min(original.length - prefix, normalized.length - prefix);
  while (suffix < maxSuffix && original[original.length - 1 - suffix] === normalized[normalized.length - 1 - suffix]) {
    suffix += 1;
  }
  const originalEnd = original.length - suffix;
  const normalizedEnd = normalized.length - suffix;
  const ratio = originalEnd > prefix ? (normalizedEnd - prefix) / (originalEnd - prefix) : 1;
  return (offset) => {
    if (offset <= prefix) return offset;
    if (offset >= originalEnd) return normalized.length - (original.length - offset);
    return Math.min(normalized.length, Math.max(0, Math.round(prefix + (offset - prefix) * ratio)));
  };
}
