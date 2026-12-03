# Contributing

This project is a zero-dependency Node.js (>= 22) ESM codebase. Contributions
must preserve its invariants: deterministic output, byte fidelity for the
inherited Markdown corpus, stable error codes/versions, and no npm
dependencies.

## Local setup

No install step is required. From the repository root:

```bash
npm test
npm run inventory:check
```

All commands run with Node.js 22 or newer (`node --test`, native ESM). Do not
add runtime or dev npm dependencies without an explicit design decision and a
corresponding `package.json`, `README.md`, and `CHANGELOG.md` update.

## Repository conventions

- **ESM `.mjs` only** for runtime and test code; erasable type syntax is fine
  in `.ts`, but the current codebase uses plain `.mjs` with JSDoc typedefs.
- **Sort deterministically** with `compareNames` (code-point order), never with
  locale-dependent `Array.prototype.sort()` defaults for filenames.
- **Use frozen constants** for vocabularies and version strings; keep
  `schemaVersion` values in sync across `src/`, `config/`, and docs.
- **Stable error codes:** reuse a catalog code from `src/core/errors.mjs` or
  add a new one per [docs/error-codes.md](docs/error-codes.md). Never repurpose
  an existing code or change its severity without a migration note.
- **Read-only by default:** new commands must not alter top-level `*.md` files.
  Any write to corpus data must be guarded by a checksummed manifest and
  support verification and rollback.
- **Location math:** offsets are 0-based UTF-16 code units; lines and columns
  are 1-based. Use `assertOffset`, `locationAt`, and `spanAt` from
  `src/core/types.mjs`.

## Corpus and fixtures

- The 500 top-level `*.md` files are the **inherited baseline**. Do not edit,
  rename, re-encode, or delete them as part of routine feature work.
- Put new regression cases in `test/fixtures/` and add a row to
  `test/fixtures/README.md`. Fixtures are isolated from the top-level corpus.
- After any intentional corpus or config change, regenerate or verify the
  snapshot with `npm run inventory` / `npm run inventory:check`.

## Change workflow

1. Create a focused branch/change set for one logical concern (config/types,
   core logic, tests, or docs).
2. Add or update unit tests in `test/*.test.mjs` for every new boundary check,
   error path, or CLI exit code.
3. Run `npm test` and `npm run inventory:check` before finalizing.
4. Update documentation in the same change set:
   - `README.md` for command/usage or baseline changes.
   - `docs/architecture.md` for module/flow changes.
   - `docs/content-schema.md` for schema, config, or manifest changes.
   - `docs/error-codes.md` for any diagnostic or exit-code change.
   - `CHANGELOG.md` with a dated entry under the Asia/Shanghai calendar.
5. For schema or CLI behavior changes, include **Migration notes** in
   `CHANGELOG.md`: required regeneration commands, affected snapshots, and
   backward-incompatible behavior.

## Testing guidance

- Use `node:test` (`test`, `describe`) and `node:assert/strict`.
- Test happy paths plus boundaries: empty input, BOM/zero-width characters,
  CRLF/LF mixes, malformed YAML/TOML frontmatter, duplicate keys/ids/slugs,
  byte/field limits, unsafe paths, invalid UTF-8, and CLI exit codes `0/1/2`.
- Keep tests fast and independent of working-directory state; use temporary
  directories for any generated output.

## Commit and review checklist

- [ ] `npm test` passes.
- [ ] `npm run inventory:check` passes (or inventory regenerated deliberately).
- [ ] No inherited `*.md` document body was modified unintentionally.
- [ ] Public constants, error codes, and exit codes remain backward compatible
      or are documented as breaking in `CHANGELOG.md`.
- [ ] Docs (`README.md`, `docs/`, `CONTRIBUTING.md`) match the implementation.
