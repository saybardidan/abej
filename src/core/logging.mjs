/**
 * Structured, deterministic logging with redaction of sensitive values.
 *
 * Log lines have a fixed, parseable shape:
 *   `[<level>] <message> | <key>=<value> ...`
 * Keys are sorted in code-point order so repeated runs are byte-identical.
 * Values containing paths, tokens, secrets, or credentials are redacted
 * unless explicitly marked as safe.
 */

import { compareNames } from './cache.mjs';

export const LOG_LEVELS = Object.freeze({
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100
});
