# Error Code Catalog

Error codes are stable public identifiers defined in `src/core/errors.mjs`
(`ERROR_CATALOG`) and mirrored by `DIAGNOSTIC_CODES` in
`src/core/types.mjs`. **Messages may evolve; codes do not.** A diagnostic
serialized by `ValidationError.toDiagnostic()` contains `code`, `severity`,
`category`, `recovery`, `message`, `location`, and optional `details`.

## Severity, category, and recovery vocabularies

- **Severities** (`ERROR_SEVERITIES` / `SEVERITIES`): `info`, `warning`, `error`.
  `severityRank` orders them `0 < 1 < 2`; `severityFor(code, overrides)` allows
  per-code overrides from `config/validation-rules.json`.
- **Categories** (`ERROR_CATEGORIES`): `content`, `frontmatter`, `metadata`,
  `identity`, `path`, `limit`, `schema`.
- **Recovery actions** (`RECOVERY_ACTIONS`): `none`, `treat-as-body`,
  `default-field`, `truncate`, `sanitize`, `skip-record`.
- **Modes** (`ERROR_MODES`): `strict` (default; fail on `error`) and `lenient`
  (collect all diagnostics and apply deterministic recovery). `shouldFail`
  accepts an explicit `failOn` severity list override.

## Catalog (20 codes)

| Code | Severity | Category | Recoverable | Recovery | Description |
| --- | --- | --- | --- | --- | --- |
| `EMPTY_CONTENT` | error | content | no | `skip-record` | Document has no body content and no frontmatter. |
| `MALFORMED_FRONTMATTER` | error | frontmatter | yes | `treat-as-body` | Frontmatter fence or TOML table header is malformed. |
| `UNCLOSED_FRONTMATTER` | error | frontmatter | yes | `treat-as-body` | Frontmatter opening fence has no closing delimiter. |
| `MALFORMED_FRONTMATTER_LINE` | warning | frontmatter | yes | `skip-record` | A frontmatter line does not match `key: value` syntax. |
| `DUPLICATE_FRONTMATTER_KEY` | warning | frontmatter | yes | `none` | A frontmatter key appears more than once; last value wins. |
| `FRONTMATTER_TOO_LARGE` | error | limit | no | `skip-record` | Frontmatter exceeds configured byte or field limits (`maxFrontmatterBytes: 65536`, `maxFieldCount: 100`). |
| `MISSING_REQUIRED_FIELD` | error | metadata | yes | `default-field` | A required frontmatter field (`id`, `title`, `category`) is missing or blank. |
| `INVALID_IDENTIFIER` | error | identity | yes | `sanitize` | An `id`, `slug`, or filename violates syntax or length rules. |
| `TITLE_TOO_LONG` | error | limit | yes | `truncate` | Title exceeds `maxTitleLength` (240 characters). |
| `INVALID_CATEGORY` | error | metadata | yes | `default-field` | Category is not in the allowed taxonomy (falls back to `general`). |
| `DUPLICATE_ID` | error | identity | yes | `sanitize` | Document `id` is already used by another record in this batch. |
| `DUPLICATE_SLUG` | error | identity | yes | `sanitize` | Document `slug` is already used by another record in this batch. |
| `UNSAFE_PATH_SEGMENT` | error | path | no | `skip-record` | Path contains a traversal, absolute, drive, or reserved device segment. |
| `INVALID_UTF8` | error | content | yes | `sanitize` | Input bytes are not valid UTF-8 (fatal decoder). |
| `CONTENT_TOO_LARGE` | error | limit | no | `skip-record` | Input exceeds `maxContentBytes` (default 5 MiB). |
| `LEADING_BOM` | info | content | yes | `none` | Leading UTF-8 BOM detected; source bytes are preserved. |
| `INVISIBLE_CHARACTER` | info | content | yes | `none` | Invisible code point (`U+FEFF`, zero-width, noncharacter) detected. |
| `SCHEMA_VIOLATION` | error | schema | no | `skip-record` | Generated record violates `config/content-schema.json`. |
| `UNCLOSED_FRONTMATTER` / parser diagnostics | — | — | — | — | See parser notes below. |
| `DUPLICATE_FRONTMATTER_KEY` / parser diagnostics | — | — | — | — | See parser notes below. |

### Core-loader diagnostic codes (`DIAGNOSTIC_CODES`)

`src/core/types.mjs` exposes nine codes emitted by the loader, normalizer, and
parser. All nine are present in `ERROR_CATALOG` above with identical severities:

| Code | Severity | Emitted by |
| --- | --- | --- |
| `INVALID_UTF8` | error | `loadContent` / `buildContentRecord` UTF-8 validation |
| `LEADING_BOM` | info | BOM detection (`src/encoding.mjs`, `src/core/normalizer.mjs`) |
| `INVISIBLE_CHARACTER` | info | invisible-character detection (`src/encoding.mjs`) |
| `MALFORMED_FRONTMATTER` | error | `src/core/parser.mjs` fence/header check |
| `UNCLOSED_FRONTMATTER` | error | `src/core/parser.mjs` closing-delimiter check |
| `MALFORMED_FRONTMATTER_LINE` | warning | `src/core/parser.mjs` `key: value` parsing |
| `DUPLICATE_FRONTMATTER_KEY` | warning | `src/core/parser.mjs` duplicate key detection |
| `CONTENT_TOO_LARGE` | error | `src/core/loader.mjs` byte-limit check |
| `SCHEMA_VIOLATION` | error | `validateContentRecord` (`src/core/types.mjs`) |

## Reading diagnostics

`ValidationError` is a throwable `Error` subclass carrying `code`, `severity`,
`category`, `recoverable`, `recovery`, `location`, and optional `details`:

```js
import { createValidationError, formatValidationError } from './src/core/errors.mjs';

const error = createValidationError('INVALID_CATEGORY', 'Unknown category: spam', {
  offset: 42, line: 3, column: 9
});
console.log(formatValidationError(error.toDiagnostic()));
// 3:9 [ERROR][INVALID_CATEGORY] Unknown category: spam
```

If `location.line` is absent, `formatValidationError` uses `diagnostic.source`
or `<document>` as the prefix. `createDiagnostic` in `src/core/types.mjs`
produces plain diagnostic objects with the shape required by
`config/content-schema.json`.

## CLI exit codes

Shared by `src/cli/args.mjs` and the standalone scripts:

| Code | Meaning |
| --- | --- |
| `0` | Success (`pass` or `warn` report status; `--help`). |
| `1` | Validation/drift/I/O failure, or `--strict` promotion of a non-pass report. |
| `2` | Invalid CLI usage: unknown command or option, missing option value, duplicate option, unexpected positional argument, invalid `--format`. |

Notes:

- `inventory-content.mjs --check` exits `1` on drift or unreadable inventory.
- `migrate-content.mjs verify` exits `1` when any problem is reported.
- `check` returns `1` on `fail` status or when `--strict` is set and status is
  not `pass`; `report` returns `1` only on `fail` status.

## Adding a code

1. Add an entry to `ERROR_CATALOG` in `src/core/errors.mjs` with severity,
   category, `recoverable`, `recovery`, and description.
2. If emitted by the core pipeline, add it to `DIAGNOSTIC_CODES` in
   `src/core/types.mjs` and to the diagnostic `code` enum in
   `config/content-schema.json`.
3. Add a rule descriptor to `config/validation-rules.json` if validated by the
   rule engine, plus unit tests for emit and formatting.
4. Document the code here and add an entry to `CHANGELOG.md`; never reuse or
   rename an existing code.
