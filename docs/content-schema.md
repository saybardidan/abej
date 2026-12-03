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

### Top-level fields

| Field | Type | Notes |
| --- | --- | --- |
| `type` | `"content"` | Constant discriminant (`RECORD_TYPES.CONTENT`). |
| `schemaVersion` | `"1.0.0"` | Constant (`SCHEMA_VERSION`). |
| `source` | `sourceInfo` | Exact source bytes metadata; `kind` is `buffer` \| `string` \| `file`. |
| `location` | `recordLocation` | `document` and `body` spans; `frontmatter` is `null` when absent. |
| `frontmatter` | `frontmatter` | `format` is `yaml` \| `toml` \| `none`; see below. |
| `body` | `body` | Normalized `text`, untouched `rawText`, `lineCount`, optional `heading`, `location`. |
| `normalization` | `normalizationReport` | Full audit trail of in-memory transforms. |
| `diagnostics` | `diagnostic[]` | Structured diagnostics with stable codes. |

### `frontmatter` and `frontmatterField`

`frontmatter.data` values are restricted to `string`, `number`, `boolean`,
`null`, or `string[]`. Each parsed entry appears in `frontmatter.fields` with:

- `key`, `value`, `valueType` (`scalar` \| `list` \| `multiline` \| `empty`),
  `raw` (original line text),
- `location`, `keyLocation`, `valueLocation` (all `sourceLocation`).

YAML frontmatter is delimited by `---`; TOML frontmatter by `+++`. Repeated keys
emit `DUPLICATE_FRONTMATTER_KEY` (last value wins). Malformed lines emit
`MALFORMED_FRONTMATTER_LINE`; unclosed or malformed fences emit
`UNCLOSED_FRONTMATTER` / `MALFORMED_FRONTMATTER` with recovery `treat-as-body`.

### `body.heading`

The first ATX heading (`#{1,6}`) yields `{ text, level, location }` with
`1 <= level <= 6`; otherwise `heading` is `null`.

