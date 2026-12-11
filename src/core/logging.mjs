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

export const REDACTED = '[REDACTED]';

const SENSITIVE_KEY_RE = /(?:pass(?:word|phrase)?|secret|token|api[_-]?key|auth(?:orization)?|credential|cookie|session|private[_-]?key|qq|email|phone|mobile|wechat|wxid)/i;
const SECRET_VALUE_RE = /(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{16,}|Bearer\s+[A-Za-z0-9._~+/-]+=*|(?:^|[?&])(?:token|key|secret|password)=[^\s&]+)/i;
const WINDOWS_DRIVE_RE = /^[A-Za-z]:[\\/]/;
const HOME_PATH_RE = /^(?:\/Users\/|\/home\/|[A-Za-z]:\\Users\\)[^\\/\s]+/;

/** Redact a single log value, preserving benign data verbatim. */
export function redactValue(value, { key = '' } = {}) {
  if (key && SENSITIVE_KEY_RE.test(key)) return REDACTED;
  if (value === null || value === undefined) return String(value);
  if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean') {
    return String(value);
  }
  if (typeof value !== 'string') {
    return redactValue(JSON.stringify(value));
  }
  let text = value.replace(SECRET_VALUE_RE, REDACTED);
  if (WINDOWS_DRIVE_RE.test(text) || text.startsWith('/') || text.startsWith('~')) {
    text = text.replace(HOME_PATH_RE, REDACTED);
  }
  return text;
}

/** Format a deterministic log line with sorted, redacted fields. */
