# Error Code Catalog

Error codes are stable public identifiers defined in `src/core/errors.mjs`
(`ERROR_CATALOG`) and mirrored by `DIAGNOSTIC_CODES` in
`src/core/types.mjs`. **Messages may evolve; codes do not.** A diagnostic
serialized by `ValidationError.toDiagnostic()` contains `code`, `severity`,
`category`, `recovery`, `message`, `location`, and optional `details`.

## Severity, category, and recovery vocabularies

- **Severities** (`ERROR_SEVERITIES` / `SEVERITIES`): `info`, `warning`, `error`.
  `severityRank` orders them `0 < 1 < 2`; `severityFor(code, overrides)` allows
  per-code overrides from `config/validation-rules.json`.
- **Categories** (`ERROR_CATEGORIES`): `content`, `frontmatter`, `metadata`,
  `identity`, `path`, `limit`, `schema`.
- **Recovery actions** (`RECOVERY_ACTIONS`): `none`, `treat-as-body`,
  `default-field`, `truncate`, `sanitize`, `skip-record`.
- **Modes** (`ERROR_MODES`): `strict` (default; fail on `error`) and `lenient`
  (collect all diagnostics and apply deterministic recovery). `shouldFail`
  accepts an explicit `failOn` severity list override.

