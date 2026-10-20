# Markdown Corpus Inventory & Migration Scaffold

A zero-dependency Node.js scaffold for auditing and safely migrating the
inherited Markdown corpus in this repository. The baseline snapshot records
every document's size, UTF-8 validity, BOM/zero-width characters, line endings,
duplicate-title groupings, and SHA-256 checksum **without modifying any
document body**.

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

