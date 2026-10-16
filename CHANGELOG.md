# Changelog

All notable changes to this project are documented here. Dates follow the
Asia/Shanghai local calendar.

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

### Notes

- No Markdown document body or filename was modified in this milestone.
