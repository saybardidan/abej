/**
 * Filename / title parsing and duplicate detection for the inherited corpus.
 *
 * Filenames follow loose editorial patterns such as:
 *   "2026 抖音趋势展望快<FEFF>3稳赚回血计划攻略--信息人财经.md"
 *   "2026第一解码：快<FEFF>3玩的最厉害的导师--万象财经.md"
 *   "2026官方呈阅快<FEFF>3系统平台系列--宜黄财经.md"
 *
 * Parsing is deliberately conservative: nothing about the original name is
 * discarded, and normalized forms are used only for grouping/reporting.
 */

import { ZERO_WIDTH_SET } from './encoding.mjs';
import { compareNames } from './core/cache.mjs';

const MARKDOWN_EXTENSION_RE = /\.md$/i;
const SEPARATOR_RE = /[：:｜|]/;

/** Remove all zero-width code points and collapse whitespace for comparison. */
export function normalizeTitle(value) {
  let cleaned = '';
  for (const char of String(value)) {
    if (!ZERO_WIDTH_SET.has(char.codePointAt(0))) cleaned += char;
  }
  return cleaned.replace(/\s+/gu, ' ').trim();
}

/** Stable lowercase grouping key derived from a normalized title. */
export function titleKey(value) {
  return normalizeTitle(value).toLocaleLowerCase('en-US');
}

/**
 * Parse a Markdown filename into structural components without altering it.
 * Returns null when the filename has no .md extension.
 */
export function parseDocumentFilename(filename) {
  if (!MARKDOWN_EXTENSION_RE.test(filename)) return null;

  const stem = filename.replace(MARKDOWN_EXTENSION_RE, '');
  const sourceDelimiter = stem.lastIndexOf('--');
  const headlinePart = sourceDelimiter >= 0 ? stem.slice(0, sourceDelimiter) : stem;
  const source = sourceDelimiter >= 0 ? stem.slice(sourceDelimiter + 2) : '';

  const separatorMatch = SEPARATOR_RE.exec(headlinePart);
  const sectionPrefix = separatorMatch ? headlinePart.slice(0, separatorMatch.index) : '';
  const headline = separatorMatch
    ? headlinePart.slice(separatorMatch.index + 1)
    : headlinePart;

  return {
    filename,
    stem,
    source,
    sectionPrefix,
    headline,
    normalizedHeadline: normalizeTitle(headline),
    normalizedStem: normalizeTitle(stem),
    headlineKey: titleKey(headline),
    stemKey: titleKey(stem)
  };
}

/**
 * Group inventory records by duplicate criteria.
 * Returns exact byte duplicates (sha256), normalized headline duplicates, and
 * normalized stem duplicates. Every array contains sorted filenames.
 */
export function findDuplicates(records) {
  const byHash = new Map();
  const byHeadline = new Map();
  const byStem = new Map();

  for (const record of records) {
    const title = record.title ?? record.parsedTitle;
    if (!title) {
      throw new Error(`Missing parsed title for record: ${record.filename}`);
    }
    const push = (map, key) => {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(record.filename);
    };
    push(byHash, record.sha256);
    push(byHeadline, title.headlineKey);
    push(byStem, title.stemKey);
  }

  const collect = (map, extra = () => true) =>
    [...map.entries()]
      .filter(([, names]) => names.length > 1 && extra(names))
      .map(([key, names]) => ({ key, filenames: [...names].sort() }))
      .sort((a, b) => a.key.localeCompare(b.key));

  return {
    identicalContent: collect(byHash),
    duplicateHeadlines: collect(byHeadline),
    duplicateStems: collect(byStem)
  };
}
