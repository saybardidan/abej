# Content Schema Reference

All schemas in `config/` and the runtime record produced by `src/core/loader.mjs`
share `schemaVersion: "1.0.0"`. Consumers should gate on this version before
reading fields. No field marked as required may be omitted; `additionalProperties:
false` applies to the core record and its nested objects.

## Location model

Every position in a `ContentRecord` refers to the **normalized** text unless
explicitly marked as original:

- `offset` / `endOffset`: 0-based UTF-16 code-unit offsets.
- `line` / `endLine`: 1-based line numbers.
- `column` / `endColumn`: 1-based UTF-16 code-unit columns.
- `locationSpan`: `{ start: sourceLocation, end: sourceLocation }`.

`assertOffset(text, offset, label)` enforces integer offsets in `[0, text.length]`;
`locationAt` and `spanAt` compute line/column pairs deterministically.

## Core `ContentRecord` (`config/content-schema.json`)

```json
{
  "type": "content",
  "schemaVersion": "1.0.0",
  "source": {
    "kind": "file",
    "filename": "2026 ... --财经.md",
    "encoding": "utf-8",
    "byteLength": 3815,
    "hadBom": false,
    "sha256": "<64 lowercase hex digits>"
  },
  "location": {
    "document": { "start": {}, "end": {} },
    "frontmatter": null,
    "body": { "start": {}, "end": {} }
  },
  "frontmatter": {
    "format": "none",
    "raw": "",
    "fields": [],
    "data": {}
  },
  "body": {
    "text": "",
    "rawText": "",
    "lineCount": 0,
    "heading": null,
    "location": { "start": {}, "end": {} }
  },
  "normalization": {
    "changed": false,
    "options": {},
    "stats": {},
    "changes": []
  },
  "diagnostics": []
}
```

