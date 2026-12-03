# Architecture Overview

The repository is a zero-dependency Node.js (>= 22) engineering scaffold for
auditing, validating, normalizing, and reversibly migrating an inherited
Markdown corpus. It has no npm dependencies; all CLIs are ESM `.mjs` files and
tests run via built-in `node --test`.

## Guiding invariants

1. **Read-only by default.** Inventory, `check`, `normalize`, and `report` never
   modify a Markdown source file. Only the explicit `migrate` and `rollback`
   commands write corpus data, and both are driven by a checksummed manifest.
2. **Byte fidelity.** Source hashes (`sha256`) are computed over exact on-disk
   bytes, including UTF-8 BOM and CRLF endings. Any normalization is recorded
   in a `normalization` report attached to the in-memory `ContentRecord`, never
   applied to the source file.
3. **Deterministic output.** Filenames are ordered with code-point comparison
   (`compareNames`), JSON is serialized with stable 2-space indentation, and
   diagnostics and issues are sorted by severity, file/key, and code.
4. **Stable public identifiers.** Schema versions (`1.0.0`), error codes,
   CLI exit codes, and manifest fields are versioned contracts; human-readable
   messages may change without a version bump.

## Layered module map

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ CLI entrypoints                                                         │
│   scripts/inventory-content.mjs    inventory generate / --check         │
│   scripts/migrate-content.mjs      plan | migrate | verify | rollback    │
│   src/cli/{args,check,normalize,report}.mjs  shared programmatic runners │
└───────────────┬─────────────────────────────────────────┬───────────────┘
                │                                         │
┌───────────────▼───────────────┐         ┌───────────────▼───────────────┐
│ Inventory & migration layer   │         │ Core content pipeline         │
│   src/inventory.mjs           │         │   src/core/types.mjs          │
│   src/encoding.mjs            │         │   src/core/errors.mjs         │
│   src/titles.mjs              │         │   src/core/normalizer.mjs     │
│   src/taxonomy.mjs            │         │   src/core/parser.mjs         │
│   src/migration.mjs           │         │   src/core/loader.mjs         │
└───────────────┬───────────────┘         └───────────────┬───────────────┘
                │                                         │
                └────────────────────┬────────────────────┘
                                     ▼
                     ┌───────────────────────────────────┐
                     │ Reporting layer                   │
                     │   src/reporting/summary.mjs       │
                     │   config/*.json                   │
                     │   content/inventory.json          │
                     │   test/ + test/fixtures/          │
                     └───────────────────────────────────┘
```

### CLI entrypoints

| Module | Responsibility |
| --- | --- |
| `scripts/inventory-content.mjs` | Scans the root directory and writes or verifies `content/inventory.json`. |
| `scripts/migrate-content.mjs` | Dispatches `plan`, `migrate`, `verify`, `rollback` with taxonomy, corpus-dir, and manifest options. |
| `src/cli/args.mjs` | Shared `parseCliArguments`, `CliUsageError`, `EXIT_CODES` (`0` ok, `1` failure, `2` usage). Rejects unknown commands/options, missing values, and duplicate assignments. |
| `src/cli/check.mjs` | `check` runner: builds an inventory, loads each document, aggregates diagnostics, compares baselines, and returns `{ report, exitCode, stdout }`. |
| `src/cli/normalize.mjs` | `normalize` runner: preview-only per-file change counts and JSON/text change manifest; optional `--out` writes the preview, never the corpus. |
| `src/cli/report.mjs` | `report` runner: text or JSON corpus diagnostic report with optional `--out`, `--baseline`, and `--manifest`. |

### Core content pipeline

The pipeline turns raw UTF-8 bytes into a typed, source-mapped `ContentRecord`
(see [content-schema.md](content-schema.md)):

1. **`src/core/types.mjs`** — frozen constants (`SCHEMA_VERSION`, `SEVERITIES`,
   `DIAGNOSTIC_CODES`, `NORMALIZATION_RULES`, `DEFAULT_NORMALIZATION_OPTIONS`),
   JSDoc typedefs, 0-based UTF-16 offset validation (`assertOffset`), location
   and span construction (`locationAt`, `spanAt`), diagnostic creation and
   formatting, and structural `validateContentRecord` checks.
2. **`src/core/errors.mjs`** — the stable `ERROR_CATALOG` with severity,
   category, recoverability, recovery action, and description for every code;
   `ValidationError` / `createValidationError` / `formatValidationError`; and
   strict/lenient policy helpers (`resolveValidationMode`, `shouldFail`).
3. **`src/core/normalizer.mjs`** — resolves normalization options and applies
   ordered rules: `strip-bom`, `strip-zero-width`, `normalize-line-endings`,
   `expand-tabs`, `collapse-whitespace`, `trim-trailing-whitespace`,
   `collapse-blank-lines`, `unicode-normalize`. Each rule returns a change
   count and bounded `sourceLocation` list; `normalizeText` returns the text
   plus a full `normalizationReport`.
4. **`src/core/parser.mjs`** — parses YAML (`---`) and TOML (`+++`) frontmatter
   into typed `frontmatterField` records (`scalar`, `list`, `multiline`,
   `empty`) with per-field key/value locations, plus the first Markdown heading
   and body text.
5. **`src/core/loader.mjs`** — `buildContentRecord`, `loadContent`, and
   `loadContentSync`. Enforces `DEFAULT_MAX_CONTENT_BYTES` (5 MiB) and
   `DEFAULT_MAX_DIAGNOSTICS` (100), records `source` metadata (`kind`,
   `filename`, `encoding`, `byteLength`, `hadBom`, `sha256`), and attaches
   diagnostics from every pipeline stage.

### Inventory and migration layer

| Module | Responsibility |
| --- | --- |
| `src/encoding.mjs` | Fatal UTF-8 validation (`assertValidUtf8`), BOM detection/stripping, invisible-character detection with bounded offsets, line-ending statistics, SHA-256. |
| `src/titles.mjs` | `normalizeTitle`, `titleKey`, `parseDocumentFilename` (year prefix, headline, `--source` suffix), and `findDuplicates` across exact content, headline, and stem. |
| `src/inventory.mjs` | `listMarkdownFiles`, `inspectDocument`, `buildInventory`, `computeCorpusDigest` (SHA-256 over ordered `sha256  filename\n` lines), and `compareInventories` drift detection. |
| `src/taxonomy.mjs` | Compiles ordered regex rules from `config/content-categories.json`, classifies parsed titles (first match wins), falls back to `general`, and summarizes category counts. |
| `src/migration.mjs` | Frontmatter generation/YAML quoting, `planMigration`, `migrateContent`, `validateManifest`, `verifyMigration`, `rollbackContent`; defaults to `content/corpus` and `content/manifest.json`. |

### Reporting layer

`src/reporting/summary.mjs` aggregates encoding statistics, metadata coverage,
diagnostics (`summarizeDiagnostics` with `maxIssues`), duplicate issues
(`duplicateIssues`), and baseline drift (`compareManifests` and inventory
diffs). `buildReport` computes `status` (`pass` / `warn` / `fail`) and
`exitCode` (`1` only on `fail`, or when `--strict` promotes non-pass status),
then `formatTextReport` / `formatJsonReport` render deterministic output.
Configuration lives in `config/content-schema.json`,
`config/validation-rules.json`, and `config/content-categories.json`.

## Content lifecycle

```text
1. Inherit top-level *.md corpus (500 files, CRLF, 226 files with U+FEFF)
        │
        ▼
2. inventory-content.mjs  ──► content/inventory.json (baseline snapshot)
        │                     corpusDigest + per-file sha256
        ▼
3. Core pipeline           ──► ContentRecord (in-memory only)
   loadContent → normalizeText → parseFrontmatter → diagnostics
        │
        ├── check           (read-only diagnostics + baseline delta)
        ├── normalize       (read-only change preview)
        ├── report          (read-only text/JSON report)
        ▼
4. migration pipeline      ──► plan → migrate → verify → rollback
   classifyTitle + buildFrontmatter → content/corpus/*.md
                                    → content/manifest.json
```

### Stage 1 — Inventory (baseline)

`listMarkdownFiles` discovers top-level `*.md` files at run time; no document
count is hard-coded. `inspectDocument` reads raw bytes, asserts strict UTF-8,
collects BOM/zero-width/noncharacter counts and bounded positions, line-ending
distribution, filename title fields, duplicate flags, and SHA-256.
`buildInventory` adds `schemaVersion`, `policyVersion`, `corpusLabel`,
`corpusDigest`, `summary`, and `duplicates`. `npm run inventory:check`
compares the checked-in JSON to a live scan without writing.

### Stage 2 — Load and normalize

`loadContent` accepts a file path, Buffer, or string (`source.kind`: `file` |
`buffer` | `string`). It checks byte limits, validates UTF-8, strips the BOM
and invisible code points in memory, resolves line endings to `LF` by default,
and parses frontmatter and headings. `normalization.stats` and
`normalization.changes` make every transformation auditable; diagnostics use
stable codes from [error-codes.md](error-codes.md).

### Stage 3 — Diagnose and report

`check`, `normalize`, and `report` are read-only consumers of the inventory and
core pipeline. `check --strict` fails on warnings/info as well as errors;
`report` fails on error-severity issues and exits `0` for clean or warning-only
runs. `--baseline` compares against a previous inventory; `--manifest`
compares against a previous migration manifest.

### Stage 4 — Reversible migration

`planMigration` produces a manifest without writing corpus files.
`migrateContent` classifies each document via `config/content-categories.json`,
generates YAML frontmatter (`id`, `title`, `sourceFilename`, `category`,
`checksum`, `archived`), writes to `content/corpus/<id>.md` (resolving name
conflicts), and writes `content/manifest.json` with a `corpusDigest`. By
default migrated documents are marked `archived: true`; `--active` sets
`archived: false`. `verifyMigration` checks every migrated file's checksum and
frontmatter against the manifest; `rollbackContent` restores original files
from the manifest mapping.

### Stage 5 — Verification and CI order

A typical verification pass:

```bash
npm run inventory:check
npm test
node scripts/check-content.mjs check --baseline content/inventory.json
node scripts/check-content.mjs normalize --out /tmp/normalization-preview.json
node scripts/migrate-content.mjs plan
```

## Data flow and error handling

- Every CLI maps argument errors to exit code `2` via `CliUsageError` or an
  equivalent parse guard, runtime/I/O/drift failures to `1`, and success to `0`.
- Core modules throw `TypeError` / `RangeError` for invalid API arguments and
  return `ValidationError`-derived diagnostics for content problems; strict
  vs lenient behavior is selected with `resolveValidationMode` and
  `shouldFail`.
- `summary.mjs` caps stored diagnostics (`maxDiagnostics` per document,
  `maxIssues` per report) so a corrupt corpus cannot produce unbounded output.

## Extension points

- **New validation rules:** add a catalog entry in `src/core/errors.mjs`, a
  rule entry in `config/validation-rules.json`, and allow the code in
  `DIAGNOSTIC_CODES` (`src/core/types.mjs`) and `config/content-schema.json`.
- **New categories:** append an ordered rule to
  `config/content-categories.json`, add the id to
  `config/validation-rules.json` (`categories.allowed`), and document the
  migration impact in `CHANGELOG.md`.
- **New CLI command:** add a parser/runner under `src/cli/` using
  `parseCliArguments` and `EXIT_CODES`, then wire it into a script under
  `scripts/` and document it in `README.md`.

See [migration-policy.md](migration-policy.md) for invariant enforcement rules,
[content-schema.md](content-schema.md) for record and JSON shapes, and
[error-codes.md](error-codes.md) for the diagnostic catalog.
