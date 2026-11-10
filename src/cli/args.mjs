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

/**
 * Parse argv into a normalized options object.
 *
 * @param {string[]} argv Arguments excluding the executable and script name.
 * @param {object} spec Parser specification.
 * @param {Set<string>|string[]} [spec.commands] Allowed positional commands.
 * @param {object} spec.options Map of option name -> { alias, type: 'boolean'|'string', default }.
 * @param {string} [spec.usage] Usage line for --help output.
 * @returns {{command: string|null, values: object, help: boolean, usage: string}}
 */
export function parseCliArguments(argv, spec) {
  if (!Array.isArray(argv)) {
    throw new TypeError('argv must be an array');
  }
  const commands = spec.commands instanceof Set ? spec.commands : new Set(spec.commands ?? []);
  const optionSpecs = spec.options ?? {};
  const aliases = new Map();
  const defaults = {};

  for (const [name, definition] of Object.entries(optionSpecs)) {
    defaults[name] = definition.default;
    if (definition.alias) aliases.set(definition.alias, name);
  }

  const values = { ...defaults };
  const assigned = new Set();
  let command = null;
  let help = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg.startsWith('-')) {
      const name = aliases.get(arg) ?? (Object.hasOwn(optionSpecs, arg) ? arg : null);
      if (!name) throw new CliUsageError(`Unknown option: ${arg}`);
      const definition = optionSpecs[name];
      if (definition.type === 'boolean') {
        if (assigned.has(name)) throw new CliUsageError(`Duplicate option: ${arg}`);
        values[name] = true;
        assigned.add(name);
      } else {
        const next = argv[index + 1];
        if (next === undefined || next.startsWith('-')) {
          throw new CliUsageError(`Missing value for ${arg}`);
        }
        if (assigned.has(name)) throw new CliUsageError(`Duplicate option: ${arg}`);
        values[name] = next;
        assigned.add(name);
        index += 1;
      }
      continue;
    }
    if (commands.size > 0 && !command) {
      if (!commands.has(arg)) {
        throw new CliUsageError(`Unknown command: ${arg}`);
      }
      command = arg;
      continue;
    }
    throw new CliUsageError(`Unexpected argument: ${arg}`);
  }

  if (!help && commands.size > 0 && !command) {
    throw new CliUsageError(`Missing command (${[...commands].join('|')})`);
  }
  return { command, values, help, usage: spec.usage ?? '' };
}

/** Format a CLI error for stderr with a consistent prefix. */
export function formatCliError(message) {
  return `Error: ${message}\n`;
}
