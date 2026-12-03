# Changelog

All notable changes to this project are documented here. Dates follow the
Asia/Shanghai local calendar. Schema versions (`1.0.0`) and diagnostic codes
are stable public identifiers; breaking changes include migration notes.

## [Unreleased] - 2026-12-10

### Added

- `docs/architecture.md`: layered architecture diagram, module responsibility
  map (CLI, core content pipeline, inventory/migration, reporting, config),
  five-stage content lifecycle, data-flow/error-handling contract, and
  extension points for new rules, categories, and commands.
- `docs/content-schema.md`: full field reference for the `1.0.0` core
  `ContentRecord`, location model (1-based line/column, 0-based UTF-16
  offsets), frontmatter/body/normalization/diagnostic structures,
  `config/validation-rules.json`, ordered taxonomy rules, inventory JSON,
  migration manifest, report JSON, normalization preview JSON, and schema
  evolution rules.
- `docs/error-codes.md`: complete 20-code diagnostic catalog with severity,
  category, recoverability, recovery action, and description; core-loader
  `DIAGNOSTIC_CODES` mapping; CLI exit-code contract (`0`/`1`/`2`);
  diagnostic formatting example; and protocol for adding a new code.
- `CONTRIBUTING.md`: local setup, repository conventions (determinism, byte
  fidelity, stable codes, read-only default), corpus and fixture policy,
  change workflow, testing guidance, and review checklist.
- `README.md`: expanded with architecture overview, content lifecycle, full
  command reference (both standalone scripts and programmatic `src/cli/`
  runners), configuration guide, error-code catalog, migration notes, and a
  documentation index.
- `CHANGELOG.md`: consolidated dated history and migration notes for every
  schema and CLI behavior change.

### Changed

- `README.md`: replaced the 0.1.0-only snapshot summary with a complete
  developer-facing guide while preserving the 2026-10-21 baseline metrics,
  inventory JSON shape, and script options.
- `docs/migration-policy.md` remains the authoritative invariant reference for
  the inherited corpus; its scope and duplicate rules are now cross-linked
  from `README.md`, `docs/architecture.md`, and `docs/content-schema.md`.

### Notes

- No Markdown document body, filename, schema version, error code, or CLI
  exit code changed in this milestone.

## [0.5.0] - 2026-12-10

### Added

- `src/reporting/summary.mjs`: `summarizeEncoding`, `summarizeMetadata`,
  `summarizeDiagnostics`, `duplicateIssues`, `compareManifests`, `buildReport`,
  `formatTextReport`, and `formatJsonReport` with `REPORT_SCHEMA_VERSION:
  "1.0.0"`, deterministic issue sorting, and `maxIssues` cap (default 500).
- `src/cli/report.mjs`: `report` runner with `--format text|json`, `--out`,
  `--baseline`, `--manifest`, `--root`, `--quiet`; JSON output is selected
  automatically when `--out` ends with `.json`.
- Regression fixtures for BOM, zero-width characters, CRLF/LF, empty and
  blank-line documents, malformed and valid YAML/TOML frontmatter, duplicate
  slugs, and invalid categories under `test/fixtures/`, documented in
  `test/fixtures/README.md`.

### Changed

- Diagnostic entries standardized across loaders and reporting with stable
  `code`, `severity`, `category`, `message`, `location`, and `details` fields,
  plus normalized file paths and line/column information.
- Missing frontmatter/config fields receive deterministic fallback defaults.
- Report output paths are created recursively and errors map to exit code `1`.

### Migration notes

- Report JSON consumers gate on `schemaVersion: "1.0.0"` and `status`
  (`pass` / `warn` / `fail`). `exitCode` is `1` only on `fail` (or when
  `check --strict` promotes a non-pass status); regenerate any saved reports
  with `node scripts/check-content.mjs report --format json`.

## [0.4.0] - 2026-12-10

### Added

- `src/cli/args.mjs`: shared `parseCliArguments`, `CliUsageError`,
  `EXIT_CODES` (`0` ok, `1` failure, `2` usage), option aliases, defaults,
  and duplicate/missing-value guards.
- `src/cli/check.mjs`, `src/cli/normalize.mjs`: programmatic `check` and
  read-only `normalize` preview runners with `--baseline`, `--manifest`,
  `--strict`, `--out`, `--json`, `--quiet`.

### Changed

- CLI argument handling rejects unknown commands, unknown options, missing
  option values, duplicate assignments, and invalid `--format` with exit code
  `2` (previously a generic runtime error or exit code `1`).
- `check` supports `--strict` to treat non-pass status as exit code `1`.

### Migration notes

- Scripts wrapping `src/cli/` should catch `CliUsageError` (or use the
  returned `exitCode`) to emit exit code `2` on usage errors. Existing valid
  invocations of `inventory-content.mjs` and `migrate-content.mjs` keep their
  previous exit-code meanings.

## [0.3.0] - 2026-12-10

### Added

- `src/core/types.mjs`: `SCHEMA_VERSION: "1.0.0"`, vocabulary constants,
  `DEFAULT_NORMALIZATION_OPTIONS`, JSDoc typedefs, `assertOffset`,
  `locationAt`, `spanAt`, `createDiagnostic`, `formatDiagnostic`, and
  `validateContentRecord`.
- `src/core/errors.mjs`: `ERROR_SEVERITIES`, `ERROR_CATEGORIES`,
  `ERROR_MODES`, `RECOVERY_ACTIONS`, 20-entry `ERROR_CATALOG`,
  `ValidationError`, `createValidationError`, `formatValidationError`,
  `severityFor`, `severityRank`, `resolveValidationMode`, `shouldFail`.
- `src/core/normalizer.mjs`: `resolveNormalizationOptions` and `normalizeText`
  with eight ordered rules and bounded change-location reporting.
- `src/core/parser.mjs`: YAML (`---`) and TOML (`+++`) frontmatter parsing,
  scalar/list/multiline/empty field typing, per-field source locations, and
  first ATX heading detection.
- `src/core/loader.mjs`: `buildContentRecord`, `loadContent`,
  `loadContentSync` with `DEFAULT_MAX_CONTENT_BYTES` (5 MiB) and
  `DEFAULT_MAX_DIAGNOSTICS` (100).
- `config/content-schema.json` and `config/validation-rules.json`: JSON Schema
  2020-12 record contract and strict/lenient boundary validation rules.

### Changed

- Content inputs are normalized in memory only; `source.sha256` and
  `source.byteLength` always reflect the exact original bytes.
- Invalid API options throw `TypeError` or `RangeError`; content defects emit
  structured diagnostics with stable codes from `ERROR_CATALOG`.

### Migration notes

- Consumers of `buildContentRecord` must provide a `Buffer` and numeric
  `maxContentBytes >= 1`, `maxDiagnostics >= 0`. Diagnostic codes listed in
  `docs/error-codes.md` are stable; string messages are not.

## [0.2.0] - 2026-12-10

### Added

- `config/content-categories.json`: ordered, first-match-wins category
  taxonomy (`official`, `rankings`, `education`, `analysis`, `community`,
  fallback `general`).
- `src/taxonomy.mjs`: `compileTaxonomy`, `loadTaxonomy`, `classificationPrefix`,
  `classifyTitle`, `summarizeCategories`.
- `src/migration.mjs`: `planMigration`, `migrateContent`, `validateManifest`,
  `verifyMigration`, `rollbackContent`, frontmatter generation, and checksum
  verification; defaults `content/corpus` and `content/manifest.json`.
- `scripts/migrate-content.mjs`: `plan`, `migrate`, `verify`, `rollback` CLI
  with `--root`, `--taxonomy`, `--corpus-dir`, `--manifest`, `--active`,
  `--json`, `--quiet`, `--help`.

### Changed

- Migrated documents are written with YAML frontmatter (`id`, `title`,
  `sourceFilename`, `category`, `checksum`, `archived`) and `archived: true`
  unless `--active` is passed.

### Migration notes

- Migration outputs are paired with `content/manifest.json`
  (`MANIFEST_SCHEMA_VERSION: "1.0.0"`). Run `plan` before `migrate`, then
  `verify` before `rollback`; manifest validation rejects malformed JSON or
  missing document entries with exit code `1`.

## [0.1.0] - 2026-10-21

### Added

- `scripts/inventory-content.mjs`: deterministic, zero-dependency CLI to
  generate or verify the Markdown corpus inventory (`--check`, `--json`,
  `--root`, `--out`, `--quiet`), with distinct exit codes for drift and bad
  arguments.
- `src/encoding.mjs`: strict UTF-8 validation, UTF-8 BOM detection/stripping,
  zero-width and noncharacter detection with bounded offsets, line-ending
  statistics, and SHA-256 checksums over untouched bytes.
- `src/titles.mjs`: conservative filename/title parsing, zero-width-aware
  normalization, and duplicate grouping by exact content, normalized headline,
  and normalized stem.
- `src/inventory.mjs`: corpus scanning, per-document metadata records,
  corpus-level digest, and structured drift comparison.
- `content/inventory.json`: checked-in baseline snapshot of all 500 Markdown
  documents (1,913,407 bytes; 226 files with `U+FEFF`; 6 duplicate-headline
  groups; 0 identical-content groups).
- `docs/migration-policy.md`: non-destructive migration policy and invariants.
- `test/encoding.test.mjs`, `test/titles.test.mjs`, `test/inventory.test.mjs`:
  unit and CLI integration tests covering encoding edge cases, normalization,
  duplicate detection, determinism, and drift detection.
- `package.json`, `README.md`: project scripts, documentation, and baseline
  metrics.

### Migration notes

- Initial baseline: `corpusDigest`
  `d0c560a916d7a99167252fadda30e176c6784f543c8ca2f3dd6c65ab9a51df95`.
  No Markdown document body or filename was modified in this milestone.
