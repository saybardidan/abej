# Markdown Corpus Inventory & Migration Scaffold

A zero-dependency Node.js (>= 22) scaffold for auditing, validating,
normalizing, and reversibly migrating the inherited Markdown corpus in this
repository. The baseline snapshot records every document's size, UTF-8
validity, BOM/zero-width characters, line endings, duplicate-title groupings,
and SHA-256 checksum **without modifying any document body**.

## Contents

- [Baseline](#baseline-2026-10-21)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Architecture overview](#architecture-overview)
- [Content lifecycle](#content-lifecycle)
- [Command reference](#command-reference)
- [Configuration guide](#configuration-guide)
- [Error-code catalog](#error-code-catalog)
- [Project layout](#project-layout)
- [Inventory JSON shape](#inventory-json-shape)
- [Migration notes](#migration-notes)
- [Documentation index](#documentation-index)

## Baseline (2026-10-21)

| Metric | Value |
| --- | --- |
| Markdown documents | 500 |
| Total bytes | 1,913,407 |
| Valid UTF-8 | 500 |
| Files with UTF-8 BOM | 0 |
| Files with zero-width characters | 226 |
| Total invisible characters | 281 (`U+FEFF` only) |
| Dominant line endings | CRLF (500) |
| Identical-content groups | 0 |
| Duplicate-headline groups | 6 |
| Duplicate full-stem groups | 0 |
| Corpus digest | `d0c560a916d7a99167252fadda30e176c6784f543c8ca2f3dd6c65ab9a51df95` |

The inventory is corpus-driven: it discovers top-level `*.md` files at run time
rather than assuming a fixed count. Re-run the generator after any corpus change.

## Requirements

- Node.js >= 22 (ESM, built-in `node --test`). No npm dependencies.
- Filesystem read access to the corpus root; write access only for explicit
  generation/migration commands.

## Quick start

```bash
npm run inventory          # regenerate content/inventory.json
npm run inventory:check    # verify checked-in inventory against disk (read-only)
npm test                   # run unit and CLI integration tests
node scripts/migrate-content.mjs plan
```

## Architecture overview

The codebase is organized into five layers with a strict dependency direction:

1. **CLI entrypoints** (`scripts/inventory-content.mjs`,
   `scripts/migrate-content.mjs`, `src/cli/*.mjs`) parse arguments and map them
   to exit codes `0` (success), `1` (failure/drift), and `2` (usage error).
2. **Core content pipeline** (`src/core/types.mjs`, `errors.mjs`,
   `normalizer.mjs`, `parser.mjs`, `loader.mjs`) converts raw UTF-8 bytes into a
   location-aware, schema-versioned `ContentRecord` with structured diagnostics.
3. **Inventory & migration layer** (`src/encoding.mjs`, `titles.mjs`,
   `inventory.mjs`, `taxonomy.mjs`, `migration.mjs`) handles byte-exact
   inspection, ordering, duplicate grouping, classification, and reversible
   manifest-driven migration.
4. **Reporting layer** (`src/reporting/summary.mjs`) aggregates encoding,
   metadata, duplicate, and validation summaries into deterministic text or
   JSON reports with baseline drift comparisons.
5. **Configuration & snapshots** (`config/*.json`, `content/inventory.json`,
   `test/fixtures/`) provide the versioned contracts and isolated fixtures.

Core guarantees: source bytes are never rewritten by read-only commands,
SHA-256 hashes cover exact on-disk bytes (BOM and CRLF included), filename
ordering uses code-point comparison, and error codes are stable public IDs.

See [docs/architecture.md](docs/architecture.md) for the full layer diagram,
module responsibilities, and extension points.

## Content lifecycle

```text
inherited top-level *.md corpus
  └─ inventory-content.mjs ──► content/inventory.json (baseline + corpusDigest)
       └─ loadContent (read-only): validate UTF-8 → normalize in memory → parse frontmatter → diagnostics
            ├─ check      : diagnostics + optional baseline/manifest delta
            ├─ normalize  : read-only change preview (counts per rule)
            ├─ report     : text/JSON corpus diagnostic report
            └─ migration  : plan → migrate → verify → rollback
                              └─ content/corpus/*.md + content/manifest.json
```

1. **Inventory:** `listMarkdownFiles` discovers top-level `*.md` files;
   `inspectDocument` records size, SHA-256, encoding, invisible characters,
   line endings, parsed title, category, and duplicate flags.
   `corpusDigest` hashes the ordered `sha256  filename\n` lines.
2. **Load & normalize:** `loadContent` enforces the 5 MiB byte limit, validates
   UTF-8 strictly, and records normalization changes (`strip-bom`,
   `strip-zero-width`, `normalize-line-endings`, `expand-tabs`,
   `collapse-whitespace`, `trim-trailing-whitespace`, `collapse-blank-lines`,
   `unicode-normalize`) in `normalization.stats` / `normalization.changes`.
3. **Diagnose:** `check`, `normalize`, and `report` consume the pipeline without
   writing to the corpus. `--baseline` and `--manifest` enable incremental
   drift checks.
4. **Migrate (optional):** `planMigration` previews the target manifest;
   `migrateContent` classifies documents using ordered taxonomy rules, adds
   YAML frontmatter (`id`, `title`, `sourceFilename`, `category`, `checksum`,
   `archived`), writes to `content/corpus/`, and writes
   `content/manifest.json`. `verifyMigration` checks checksums and frontmatter;
   `rollbackContent` restores originals from the manifest.

See [docs/migration-policy.md](docs/migration-policy.md) for invariants and
[docs/content-schema.md](docs/content-schema.md) for all record shapes.

## Command reference

### `npm run inventory` / `npm run inventory:check`

```bash
node scripts/inventory-content.mjs [--root <dir>] [--out <file>] [--check] [--json] [--quiet] [--help]
```

| Option | Alias | Default | Description |
| --- | --- | --- | --- |
| `--root <dir>` | `-r` | repository root | Directory to scan for top-level `*.md`. |
| `--out <file>` | `-o` | `content/inventory.json` | Inventory JSON path; also the file read by `--check`. |
| `--check` | `-c` | `false` | Compare checked-in JSON against live scan; never writes. |
| `--json` | `-j` | `false` | Emit machine-readable summary to stdout. |
| `--quiet` | `-q` | `false` | Suppress human-readable summary. |
| `--help` | `-h` | — | Print usage and exit `0`. |

Exit codes: `0` success, `1` drift or unreadable inventory in `--check`, `2`
invalid CLI arguments.

### `scripts/migrate-content.mjs`

```bash
node scripts/migrate-content.mjs <migrate|verify|rollback|plan> [options]
```

| Option | Alias | Default | Description |
| --- | --- | --- | --- |
| `--root <dir>` | `-r` | repository root | Corpus root directory. |
| `--taxonomy <file>` | `-t` | `config/content-categories.json` | Category taxonomy JSON. |
| `--corpus-dir <dir>` | `-d` | `content/corpus` | Migrated corpus directory relative to root. |
| `--manifest <file>` | `-m` | `content/manifest.json` | Manifest JSON path relative to root. |
| `--active` | — | off | Set `archived: false` in generated frontmatter (default `true`). |
| `--json` | `-j` | `false` | Emit machine-readable result. |
| `--quiet` | `-q` | `false` | Suppress human-readable summary. |
| `--help` | `-h` | — | Print usage and exit `0`. |

Commands: `plan` (no writes), `migrate` (writes corpus + manifest), `verify`
(read-only checksum/frontmatter check), `rollback` (restores from manifest).
Exit codes: `0` success, `1` verification/drift/runtime error, `2` invalid args.

### Programmatic CLI runners (`src/cli/`)

`parseCliArguments` (`src/cli/args.mjs`) enforces unknown-option/command,
missing-value, and duplicate-option rejection via `CliUsageError`. Three
runners expose `{ report | preview, exitCode, stdout }` for use from a thin
script or test harness:

| Runner | Arguments | Options |
| --- | --- | --- |
| `runCheck` (`src/cli/check.mjs`) | `check` | `-r/--root`, `-b/--baseline`, `-m/--manifest`, `-j/--json`, `-q/--quiet`, `--strict` |
| `runNormalize` (`src/cli/normalize.mjs`) | `normalize` | `-r/--root`, `-o/--out`, `-j/--json`, `-q/--quiet` |
| `runReport` (`src/cli/report.mjs`) | `report` | `-r/--root`, `-o/--out`, `-b/--baseline`, `-m/--manifest`, `--format text\|json`, `-q/--quiet` |

`--strict` promotes any non-pass `check` status to exit code `1`. `report`
exits `1` only on `fail` status. `--out` on `normalize` writes the preview
JSON, never the corpus.

### Tests

```bash
npm test                     # all node --test suites
node --test test/titles.test.mjs
```

Regression fixtures live in `test/fixtures/` and are isolated from the
top-level corpus (see `test/fixtures/README.md`).

## Configuration guide

| File | Schema | Purpose |
| --- | --- | --- |
| `config/content-schema.json` | `1.0.0` (JSON Schema 2020-12) | Typed `ContentRecord` contract: `source`, `location`, `frontmatter`, `body`, `normalization`, `diagnostics`. All locations are 1-based line/column plus 0-based UTF-16 offsets. |
| `config/validation-rules.json` | `1.0.0` | `strict`/`lenient` modes, numeric and regex limits, required/optional fields, allowed categories, unsafe path segments, and ordered rule descriptors referencing stable error codes. |
| `config/content-categories.json` | `1.0.0` | Ordered taxonomy rules (`first match wins`) with `fallbackCategory: "general"`: `official`, `rankings`, `education`, `analysis`, `community`. |

Key limits in `config/validation-rules.json`: `maxTitleLength: 240`,
`maxFrontmatterBytes: 65536`, `maxFieldCount: 100`, `maxIdLength: 128`,
`maxSlugLength: 200`, `maxFilenameLength: 255`, `maxPathDepth: 1`,
`maxDiagnostics: 200`. Core loader defaults: `DEFAULT_MAX_CONTENT_BYTES`
(5 MiB) and `DEFAULT_MAX_DIAGNOSTICS` (100).

When adding a category to `config/content-categories.json`, also add its id to
`categories.allowed` in `config/validation-rules.json` and record the
classification impact in `CHANGELOG.md`. See
[docs/content-schema.md](docs/content-schema.md) for complete field tables.

## Error-code catalog

Structured diagnostics use 20 stable codes from `ERROR_CATALOG`
(`src/core/errors.mjs`), grouped into severities `info`, `warning`, `error`
and categories `content`, `frontmatter`, `metadata`, `identity`, `path`,
`limit`, `schema`. Highlights:

| Code | Severity | Category | Recovery |
| --- | --- | --- | --- |
| `EMPTY_CONTENT` | error | content | `skip-record` |
| `MALFORMED_FRONTMATTER` | error | frontmatter | `treat-as-body` |
| `UNCLOSED_FRONTMATTER` | error | frontmatter | `treat-as-body` |
| `MALFORMED_FRONTMATTER_LINE` | warning | frontmatter | `skip-record` |
| `DUPLICATE_FRONTMATTER_KEY` | warning | frontmatter | `none` (last wins) |
| `FRONTMATTER_TOO_LARGE` | error | limit | `skip-record` |
| `MISSING_REQUIRED_FIELD` | error | metadata | `default-field` |
| `INVALID_IDENTIFIER` | error | identity | `sanitize` |
| `TITLE_TOO_LONG` | error | limit | `truncate` |
| `INVALID_CATEGORY` | error | metadata | `default-field` |
| `DUPLICATE_ID` / `DUPLICATE_SLUG` | error | identity | `sanitize` |
| `UNSAFE_PATH_SEGMENT` | error | path | `skip-record` |
| `INVALID_UTF8` | error | content | `sanitize` |
| `CONTENT_TOO_LARGE` | error | limit | `skip-record` |
| `LEADING_BOM` / `INVISIBLE_CHARACTER` | info | content | `none` |
| `SCHEMA_VIOLATION` | error | schema | `skip-record` |

CLI exit codes: `0` success, `1` validation/drift/I/O failure, `2` invalid CLI
arguments. `formatValidationError` renders
`line:column [SEVERITY][CODE] message`. For the complete catalog, recovery
semantics, and rules for adding codes, see
[docs/error-codes.md](docs/error-codes.md).

## Project layout

```text
scripts/inventory-content.mjs   CLI inventory generator / verifier
scripts/migrate-content.mjs     CLI plan/migrate/verify/rollback
src/cli/args.mjs                shared argument parser + EXIT_CODES
src/cli/check.mjs               read-only diagnostics runner
src/cli/normalize.mjs           read-only normalization preview runner
src/cli/report.mjs              text/JSON report runner
src/core/types.mjs              constants, location math, structural validation
src/core/errors.mjs             ERROR_CATALOG + ValidationError + strict/lenient
src/core/normalizer.mjs         ordered normalization rules + change report
src/core/parser.mjs             YAML/TOML frontmatter + heading parser
src/core/loader.mjs             buildContentRecord / loadContent / loadContentSync
src/encoding.mjs                UTF-8 validation, BOM & zero-width detection, SHA-256
src/titles.mjs                  filename parsing, normalization, duplicate grouping
src/inventory.mjs               corpus scanning, inventory building, drift comparison
src/taxonomy.mjs                ordered category rules + classification
src/migration.mjs               frontmatter generation + reversible migration
src/reporting/summary.mjs       diagnostic aggregation + report formatting
config/content-schema.json      ContentRecord JSON Schema (1.0.0)
config/validation-rules.json    limits, modes, rule descriptors (1.0.0)
config/content-categories.json  ordered category taxonomy (1.0.0)
content/inventory.json          checked-in baseline snapshot
docs/architecture.md            layer map + lifecycle + extension points
docs/content-schema.md          record, config, manifest & report schemas
docs/error-codes.md             diagnostic catalog + exit codes
docs/migration-policy.md        non-destructive migration rules
CONTRIBUTING.md                 development & review workflow
test/                           unit tests + isolated fixtures
```

## Inventory JSON shape

```json
{
  "schemaVersion": "1.0.0",
  "policyVersion": "1.0.0",
  "corpusLabel": ".",
  "corpusDigest": "<sha256 over ordered sha256 + filename lines>",
  "summary": { "...": "..." },
  "duplicates": {
    "identicalContent": [],
    "duplicateHeadlines": [],
    "duplicateStems": []
  },
  "documents": [
    {
      "filename": "...",
      "sizeBytes": 3815,
      "diskSizeBytes": 3815,
      "sha256": "...",
      "encoding": "utf-8",
      "validUtf8": true,
      "bom": false,
      "zeroWidth": { "FEFF": 1 },
      "zeroWidthLabels": { "FEFF": "ZERO WIDTH NO-BREAK SPACE / BOM" },
      "zeroWidthPositions": { "FEFF": [12] },
      "invisibleTotal": 1,
      "lineEndings": { "crlf": 34, "lfOnly": 0, "crOnly": 0, "dominant": "CRLF" },
      "title": { "...": "..." },
      "flags": {
        "duplicateContent": false,
        "duplicateHeadline": false,
        "duplicateStem": false
      }
    }
  ]
}
```

Normalization (`normalizeTitle`, `titleKey`) is used only for duplicate
detection and reporting; document bodies and filenames are never changed by
this tool.

## Migration notes

All published schemas and snapshot formats are version `1.0.0`; no breaking
schema or CLI behavior change has occurred yet. Versioned notes are kept in
`CHANGELOG.md` under `### Migration notes` and cover:

- **0.1.0 (2026-10-21):** baseline inventory snapshot (`content/inventory.json`),
  `scripts/inventory-content.mjs`, `docs/migration-policy.md`, and the initial
  test suites. No inherited Markdown file was modified.
- **0.2.0–0.5.0 (2026-12-10):** addition of `config/*.json`, the core
  `ContentRecord` pipeline (`src/core/`), taxonomy and migration modules,
  shared CLI argument handling, and reporting. Document these commands with
  their exact options and exit codes, and regenerate snapshots only when a
  corpus/config change deliberately alters `corpusDigest`.

Before any migration: run `npm run inventory:check` and `npm test`, then
`node scripts/migrate-content.mjs plan` to review the manifest without writes.

## Documentation index

- [docs/architecture.md](docs/architecture.md) — modules, layering, lifecycle,
  and extension points.
- [docs/content-schema.md](docs/content-schema.md) — record, config, inventory,
  manifest, preview, and report schemas.
- [docs/error-codes.md](docs/error-codes.md) — diagnostic catalog, recovery
  actions, and CLI exit codes.
- [docs/migration-policy.md](docs/migration-policy.md) — baseline invariants and
  non-destructive migration policy.
- [CONTRIBUTING.md](CONTRIBUTING.md) — workflow, conventions, and review
  checklist.
- [CHANGELOG.md](CHANGELOG.md) — dated history and migration notes.
