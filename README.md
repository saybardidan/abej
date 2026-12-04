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
```

Direct CLI options:

```bash
node scripts/inventory-content.mjs [--root <dir>] [--out <file>] [--check] [--json] [--quiet]
```

- `--root` / `-r`: directory to scan (default: repository root).
- `--out` / `-o`: inventory JSON path (default: `content/inventory.json`).
- `--check` / `-c`: compare against existing JSON and exit non-zero on drift;
  never writes.
- `--json` / `-j`: emit machine-readable summary to stdout.
- `--quiet` / `-q`: suppress human-readable summary.
- `--help` / `-h`: show usage.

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
