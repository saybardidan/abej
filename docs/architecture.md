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

