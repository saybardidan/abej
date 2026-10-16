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

