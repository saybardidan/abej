# Regression Fixtures

Small, deterministic Markdown fixtures used by the unit and integration suites
under `tests/unit/` and `tests/integration/`. They are isolated from the
inherited top-level corpus so no test ever mutates a checked-in document.

| Fixture | Purpose |
| --- | --- |
| `bom.md` | UTF-8 BOM at byte 0, CRLF line endings, frontmatter |
| `zero-width.md` | `U+FEFF`, `U+200B`, `U+200D`, `U+2060`, `U+00AD` inside title and body |
| `empty.md` | Zero-byte file |
| `blank-lines.md` | LF-only file with excessive blank lines and trailing whitespace |
| `crlf.md` / `lf.md` | Identical logical content with CRLF vs LF line endings |
| `malformed-frontmatter.md` | Unclosed YAML fence plus malformed lines |
| `duplicate-slug-a.md` / `duplicate-slug-b.md` | Two distinct bodies sharing a normalized stem |
| `invalid-category.md` | Category tag not present in `config/content-categories.json` |
| `valid-frontmatter.md` | Well-formed YAML frontmatter with scalar, list, and multiline values |
| `toml-frontmatter.md` | Well-formed TOML (`+++`) frontmatter |
