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

