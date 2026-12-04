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

### `normalizationReport`

`options` (`normalizationOptions`) contains `stripBom`, `stripZeroWidth`,
`lineEnding` (`LF` \| `CRLF` \| `preserve`), `collapseWhitespace`,
`maxBlankLines` (`0..10`), `unicodeNormalization` (`NFC` \| `none`), and
`maxChangeLocations` (`0..1000`). Defaults in `DEFAULT_NORMALIZATION_OPTIONS`
are `true, true, 'LF', true, 2, 'NFC', 25`.

`stats` contains non-negative integer counts: `bomRemoved`,
`zeroWidthRemoved`, `lineEndingsConverted`, `tabsExpanded`,
`whitespaceRunsCollapsed`, `trailingWhitespaceTrimmed`,
`blankLinesCollapsed`, `invisibleRemaining`.

`changes` is an array of `{ rule, count, locations }` where `count >= 1` and
`rule` is one of `strip-bom`, `strip-zero-width`, `normalize-line-endings`,
`expand-tabs`, `collapse-whitespace`, `trim-trailing-whitespace`,
`collapse-blank-lines`, `unicode-normalize`. `locations` is bounded by
`maxChangeLocations`.

### `diagnostic`

Required: `code`, `severity` (`info` \| `warning` \| `error`), `message`,
`location`. Optional: `details` (object). See [error-codes.md](error-codes.md)
for the full code catalog. `formatDiagnostic` renders
`line:column [SEVERITY][CODE] message`.

## Validation configuration (`config/validation-rules.json`)

| Section | Purpose |
| --- | --- |
| `modes.strict` | `failOn: ["error"]`, `recover: false`; any error diagnostic aborts collection. |
| `modes.lenient` | `failOn: []`, `recover: true`; collect all diagnostics and apply recovery defaults. |
| `limits` | `minTitleLength: 1`, `maxTitleLength: 240`, `maxFrontmatterBytes: 65536`, `maxFieldCount: 100`, `maxFields: 100`, `maxIdLength: 128`, `maxSlugLength: 200`, `maxFilenameLength: 255`, `maxPathDepth: 1`, `maxDiagnostics: 200`. |
| `identifiers` | `idPattern`, `slugPattern`, `categoryPattern` regular expressions. |
| `requiredFields` | `id`, `title`, `category`. |
| `optionalFields` | `slug`, `sourceFilename`, `checksum`, `archived`, `date`, `tags`, `description`. |
| `categories` | `allowed`: `official`, `rankings`, `education`, `analysis`, `community`, `general`; `fallback`: `general`. |
| `unsafePathSegments` | Traversal, `.`/`~`, and Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1..9`, `LPT1..9`). |
| `rules` | Ordered rule descriptors `{ id, code, severity, enabled, description }`. |

## Taxonomy (`config/content-categories.json`)

`fallbackCategory` is `general`. `rules` are evaluated **in order, first match
wins**, using regex `prefixPatterns` over the parsed filename prefix:

| Order | Category id | Label |
| --- | --- | --- |
| 1 | `official` | Official & Announcements |
| 2 | `rankings` | Rankings & Lists |
| 3 | `education` | Education & Guides |
| 4 | `analysis` | Analysis & Insight |
| 5 | `community` | Community & Social |

Because rules are ordered, adding a rule above an existing one changes
classification for overlapping filenames. Record the affected categories in
`CHANGELOG.md` whenever the taxonomy is edited.

## Inventory JSON (`content/inventory.json`)

```json
{
  "schemaVersion": "1.0.0",
  "policyVersion": "1.0.0",
  "corpusLabel": ".",
  "corpusDigest": "<sha256 over ordered 'sha256  filename\\n' lines>",
  "summary": {
    "documentCount": 500,
    "totalBytes": 1913407,
    "validUtf8Count": 500,
    "bomCount": 0,
    "zeroWidthFileCount": 226,
    "totalInvisibleCharacters": 281,
    "lineEndingDistribution": {},
    "duplicateGroupCount": {}
  },
  "duplicates": {
    "identicalContent": [],
    "duplicateHeadlines": [],
    "duplicateStems": []
  },
  "documents": [
    {
      "filename": "...",
      "sizeBytes": 3815,
      "diskSizeBytes": 3815,
      "sha256": "<64 lowercase hex digits>",
      "encoding": "utf-8",
      "validUtf8": true,
      "bom": false,
      "zeroWidth": { "FEFF": 1 },
      "zeroWidthLabels": { "FEFF": "ZERO WIDTH NO-BREAK SPACE / BOM" },
      "zeroWidthPositions": { "FEFF": [12] },
      "invisibleTotal": 1,
      "lineEndings": { "crlf": 34, "lfOnly": 0, "crOnly": 0, "dominant": "CRLF" },
      "title": {},
      "category": "general",
      "flags": {
        "duplicateContent": false,
        "duplicateHeadline": false,
        "duplicateStem": false
      }
    }
  ]
}
```

`inspection` is corpus-driven: `listMarkdownFiles` reads top-level `*.md` files
at run time. `compareInventories(expected, actual)` reports added, removed, and
checksum-changed files as sorted human-readable drift lines.

## Migration manifest (`content/manifest.json`)

Produced by `planMigration` / `migrateContent` and consumed by `verifyMigration`
and `rollbackContent`; schema version `1.0.0`. Default output directory is
`content/corpus` with default manifest path `content/manifest.json`. Each
document entry maps the original `sourceFilename` and its `checksum` to a
generated `id`, category, frontmatter fields, and migrated path. `summary`
contains `documentCount`, `totalBytes`, and `categoryCounts`; `corpusDigest`
tracks the whole corpus. `validateManifest` enforces the schema before reads;
`verifyMigration` checks each migrated file's checksum and `archived` flag.

## Report JSON (`src/reporting/summary.mjs`)

`REPORT_SCHEMA_VERSION` is `1.0.0`. `buildReport` returns `status` (`pass`,
`warn`, `fail`), `exitCode`, `summary` (`encoding`, `metadata`, `validation`),
`inventoryDrift`, `manifestComparison`, and sorted `issues` capped by
`maxIssues` (default 500). `formatJsonReport` serializes this object;
`formatTextReport` renders the same fields for terminals.

## Normalization preview JSON (`normalize`)

`schemaVersion: "1.0.0"`, `readOnly: true`, `summary` (`documentCount`,
`changedFiles`, `unchangedFiles`, `totalChanges`, `rules`), and `files` sorted
by filename with `sha256`, `byteLength`, `normalizedByteLength`, `changed`,
`changeCount`, and per-rule `rules` counts.

## Schema evolution rules

1. Bump `schemaVersion` for any breaking field addition, removal, or semantic
   change; additive optional fields without semantic change may keep `1.0.0`
   but must be documented in `CHANGELOG.md`.
2. Update `config/content-schema.json`, `src/core/types.mjs` constants, and
   `test/` assertions in the same change set.
3. Add migration notes to `CHANGELOG.md` describing how to regenerate affected
   snapshots and which commands change behavior.
