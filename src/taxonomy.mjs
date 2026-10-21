/**
 * Filename-driven category taxonomy for the Markdown corpus.
 *
 * Categories are derived from observed filename patterns (editorial prefix
 * and source suffix), not from document bodies. Rule order is significant:
 * the first matching rule wins, and an unmatched document is assigned the
 * configured fallback category.
 */

import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeTitle } from './titles.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_TAXONOMY_PATH = resolve(
  SCRIPT_DIR,
  '..',
  'config',
  'content-categories.json'
);

/** Compile and validate the raw taxonomy JSON object. */
export function compileTaxonomy(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Taxonomy must be a JSON object');
  }
  if (typeof raw.schemaVersion !== 'string' || !raw.schemaVersion) {
    throw new Error('Taxonomy is missing schemaVersion');
  }
  if (!Array.isArray(raw.rules) || raw.rules.length === 0) {
    throw new Error('Taxonomy must declare a non-empty rules array');
  }

  const seen = new Set();
  const rules = raw.rules.map((rule, index) => {
    if (!rule || typeof rule !== 'object') {
      throw new Error(`Taxonomy rule ${index} must be an object`);
    }
    if (typeof rule.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(rule.id)) {
      throw new Error(`Taxonomy rule ${index} has an invalid id`);
    }
    if (seen.has(rule.id)) {
      throw new Error(`Duplicate taxonomy category id: ${rule.id}`);
    }
    seen.add(rule.id);
    if (typeof rule.label !== 'string' || !rule.label) {
      throw new Error(`Taxonomy rule ${index} is missing a label`);
    }
    if (!Array.isArray(rule.prefixPatterns) || rule.prefixPatterns.length === 0) {
      throw new Error(`Taxonomy rule ${index} has no prefixPatterns`);
    }
    const patterns = rule.prefixPatterns.map((pattern) => {
      if (typeof pattern !== 'string' || !pattern) {
        throw new Error(`Taxonomy rule ${index} contains an invalid pattern`);
      }
      try {
        return new RegExp(pattern, 'u');
      } catch (error) {
        throw new Error(`Invalid regex in taxonomy rule ${rule.id}: ${pattern}: ${error.message}`);
      }
    });
    return {
      id: rule.id,
      label: rule.label,
      description: typeof rule.description === 'string' ? rule.description : '',
      patterns
    };
  });

  const fallbackCategory = typeof raw.fallbackCategory === 'string' && raw.fallbackCategory
    ? raw.fallbackCategory
    : 'general';
  if (!seen.has(fallbackCategory)) {
    throw new Error(`Fallback category "${fallbackCategory}" is not a declared rule`);
  }

  return {
    schemaVersion: raw.schemaVersion,
    description: typeof raw.description === 'string' ? raw.description : '',
    fallbackCategory,
    rules
  };
}

/** Load and compile the taxonomy from a JSON file. */
export async function loadTaxonomy(path = DEFAULT_TAXONOMY_PATH) {
  const raw = JSON.parse(await readFile(path, 'utf8'));
  return compileTaxonomy(raw);
}

/**
 * Build the searchable prefix string for a parsed filename.
 * When an explicit section prefix exists (before `：`/`｜`), it is used;
 * otherwise the opening portion of the headline before the topic marker is
 * used so separator-less names still classify meaningfully.
 */
export function classificationPrefix(parsedTitle) {
  if (!parsedTitle) return '';
  if (parsedTitle.sectionPrefix) {
    return normalizeTitle(parsedTitle.sectionPrefix);
  }
  const headline = normalizeTitle(parsedTitle.headline);
  const topicMatch = /快3|投注|计划|玩法|下载|官网|购彩/i.exec(headline);
  return topicMatch ? headline.slice(0, topicMatch.index).trim() : headline;
}

/** Classify a parsed title (or raw filename) into a taxonomy category id. */
export function classifyTitle(parsedTitle, taxonomy, { source = '' } = {}) {
  const prefix = typeof parsedTitle === 'string'
    ? normalizeTitle(parsedTitle)
    : classificationPrefix(parsedTitle);
  const sourceText = normalizeTitle(source || (typeof parsedTitle === 'object' ? parsedTitle.source : '') || '');
  const haystack = `${prefix} ${sourceText}`.trim();

  for (const rule of taxonomy.rules) {
    if (rule.patterns.some((pattern) => pattern.test(haystack))) {
      return rule.id;
    }
  }
  return taxonomy.fallbackCategory;
}

/** Count documents per category id in deterministic order. */
export function summarizeCategories(records) {
  const counts = Object.create(null);
  for (const record of records) {
    const category = record.category ?? record.categoryId;
    if (!category) {
      throw new Error(`Missing category for record: ${record.filename ?? record.id}`);
    }
    counts[category] = (counts[category] ?? 0) + 1;
  }
  return Object.fromEntries(Object.keys(counts).sort().map((key) => [key, counts[key]]));
}
