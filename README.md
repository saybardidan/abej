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

## Project layout

```text
scripts/inventory-content.mjs   CLI inventory generator / verifier
src/encoding.mjs                UTF-8 validation, BOM & zero-width detection, SHA-256
src/titles.mjs                  filename parsing, normalization, duplicate grouping
src/inventory.mjs               corpus scanning, inventory building, drift comparison
content/inventory.json          checked-in baseline snapshot
docs/migration-policy.md        non-destructive migration rules
test/                           unit + CLI integration tests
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
this tool. See [docs/migration-policy.md](docs/migration-policy.md) for the
full migration policy.
