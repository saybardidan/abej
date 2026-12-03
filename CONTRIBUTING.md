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

