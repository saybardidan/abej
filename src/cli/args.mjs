/**
 * Shared argument parsing for content CLI entrypoints.
 *
 * Command dispatch is explicit and deterministic: unknown commands, unknown
 * options, missing values, and duplicate option assignments are rejected with
 * a dedicated error class so callers can map them to exit code 2.
 */

export const EXIT_CODES = Object.freeze({
  OK: 0,
  FAILURE: 1,
  USAGE: 2
});

export class CliUsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CliUsageError';
  }
}
