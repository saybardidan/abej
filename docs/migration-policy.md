# Migration Policy (Baseline — 2026-10-21)

This document records the non-destructive migration policy for the inherited
Markdown corpus. It is the authoritative reference for all subsequent
refactoring milestones.

## 1. Scope and invariants

- The corpus consists of every top-level `*.md` file in the repository root.
  The inventory is **corpus-driven**: it discovers files at run time rather than
  hard-coding an assumed document count.
- **Document bodies are immutable during Milestone 1.** No Markdown file is
  edited, renamed, re-encoded, BOM-stripped, newline-normalized, or deleted.
- Filenames are preserved verbatim (including zero-width characters such as
  `U+FEFF` inside `快﻿3`) because they are part of the observed baseline.
- Every inventory record stores the SHA-256 checksum of the exact on-disk bytes,
  including any UTF-8 BOM and CRLF line endings.

## 2. Encoding and invisible-character policy

- All corpus files are validated as strict UTF-8 using a fatal decoder.
- Detection is separate from remediation: BOM (`EF BB BF`), `U+FEFF`, `U+200B`,
  `U+200C`, `U+200D`, `U+2060`, `U+180E`, and Unicode noncharacters are recorded
  with counts and bounded UTF-16 offsets.
- Normalization helpers (`normalizeTitle`, `titleKey`) are used **only** for
  duplicate-title grouping and reporting; they never alter source files.

## 3. Duplicate policy

Three independent duplicate dimensions are reported:

1. `identicalContent` — exact SHA-256 byte equality.
2. `duplicateHeadlines` — normalized headline (text between the first `：`/`｜`
   separator and the `--source` suffix) equality.
3. `duplicateStems` — normalized full filename stem equality.

Duplicate groups are advisory. Deduplication, renaming, or merging is deferred
to later milestones and must be preceded by an explicit checksum-checked plan.

## 4. Determinism and verification

- Inventories are sorted by code point and serialized with stable 2-space JSON.
- `corpusDigest` is SHA-256 over the ordered `sha256  filename\n` lines and
  detects both content drift and filename changes.
- `npm run inventory:check` compares the checked-in `content/inventory.json`
  against a live scan and exits non-zero on any difference, without writing.

## 5. Target layout

```text
scripts/inventory-content.mjs   CLI inventory generator / verifier
src/                            reusable, dependency-free inventory modules
content/inventory.json          checked-in baseline snapshot
docs/migration-policy.md        this policy
test/                           unit and integration tests
README.md                       usage documentation
CHANGELOG.md                    dated change log
```

## 6. Future milestones

Any future cleanup (canonical naming, BOM/zero-width removal, content
restructuring, deduplication) must:

1. Run `npm run inventory:check` to confirm a clean baseline.
2. Perform transforms through versioned scripts under `scripts/`.
3. Produce a mapping of old to new filenames with before/after checksums.
4. Update `content/inventory.json`, `README.md`, and `CHANGELOG.md` in the same
   change set.
