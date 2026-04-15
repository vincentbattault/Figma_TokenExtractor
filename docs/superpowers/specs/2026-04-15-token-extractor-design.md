# Token Extractor — Design Spec

- **Date:** 2026-04-15
- **Status:** Approved (pending user review of this doc)
- **Author:** Vincent Battault
- **Target:** Figma Community plugin (published after v1)

## 1. Goal

Figma plugin that exports **all Figma Variables** of a design system into a single **structured JSON file**, ready to be injected into AI-assisted coding workflows ("vibecoding") — prompts for Claude, Cursor, etc. — so the AI generates code faithful to the design system.

## 2. Scope

### In scope
- Read Figma **Variables** (modern tokens) — all 4 types: `COLOR`, `FLOAT`, `STRING`, `BOOLEAN`.
- Export **all collections** by default. Optional per-collection selection in an advanced panel.
- Support **multi-collection** and **multi-mode** files (multibrand, light/dark, etc.).
- Preserve **alias relationships** via `primitiveName` field.
- Three delivery modes in the UI: **preview**, **copy to clipboard**, **download `.json`**.
- Publish-ready polish: English UI, MIT license, cover/icon assets, README.

### Out of scope
- Legacy Figma **styles** (color/text/effect/grid styles) — Variables only.
- **Other output formats** (W3C Design Tokens, Style Dictionary, Tailwind config) — the format is custom, matching `multibrand_tokens.json`. Additional formats can be added later.
- **Diffing / versioning** between exports.
- **Analytics / telemetry** — plugin is 100% offline (`networkAccess: none`).
- **i18n** — English only for v1.

## 3. JSON Output Format

Custom format, matching the reference file at `/Users/vincent/Downloads/multibrand_tokens (1).json`.

### Top-level structure
```json
{
  "metadata": {
    "exportedAt": "2026-04-15T13:17:04.838Z",
    "timestamp": 1776259024838,
    "version": "1.0.0",
    "generator": "Token Extractor"
  },
  "tokens": [ /* array of Node */ ]
}
```

### Node types
```ts
type Node = GroupNode | TokenNode

type GroupNode = {
  name: string        // folder name derived from Figma variable path segment
  type: "group"
  children: Node[]
}

type TokenNode = {
  name: string        // last segment of Figma variable name
  type: "token"
  path: string        // full Figma variable name, e.g. "Colors/Background/bg-ai"
  modes: {
    [collectionName: string]: {
      [modeName: string]: TokenValue
    }
  }
}

type TokenValue =
  | { hex: string;    primitiveName?: string }   // COLOR
  | { value: number;  primitiveName?: string }   // FLOAT
  | { value: string;  primitiveName?: string }   // STRING
  | { value: boolean; primitiveName?: string }   // BOOLEAN
```

### Field rules
- **`hex`** (COLOR only): `#RRGGBB` if `alpha === 1`, else `#RRGGBBAA`. Uppercase. Arithmetic on 0–255 integers.
- **`value`** (FLOAT / STRING / BOOLEAN): the raw JS primitive.
- **`primitiveName`** (optional): **present** if the variable is an alias → target variable's full `name` (e.g., `"UI Colors/Violet/50"`). **Omitted** if the variable holds a literal value.
- **No `null` / `undefined`** fields in the output — absent fields are simply omitted.

### Merge policy
**Never merge**. One Figma variable = exactly one `TokenNode`. If two variables from different collections share the same path, both appear as separate entries in the tree (rare in practice, but tolerated).

## 4. Architecture

A Figma plugin runs as **two processes** communicating via `postMessage`:

```
┌─────────────────────────────┐      ┌──────────────────────────────┐
│   Plugin sandbox (code.ts)  │      │   UI iframe (ui.html + ui.ts) │
│                             │ <──> │                              │
│  - figma.variables.*        │      │  - Collections list + select │
│  - Transform → JSON tree    │      │  - Preview (<pre>)           │
│  - No DOM / clipboard       │      │  - Copy + Download buttons   │
└─────────────────────────────┘      └──────────────────────────────┘
```

### Messages (4 total)
| Direction | Type                | Payload                                                |
|-----------|---------------------|--------------------------------------------------------|
| UI → code | `list-collections`  | —                                                      |
| code → UI | `collections`       | `{ collections: [{id, name, modeCount, varCount}], fileName }` |
| UI → code | `export`            | `{ collectionIds: string[] }`                          |
| code → UI | `export-result`     | `{ json: string, stats: {…}, warnings: string[] } \| { error: string }` |

### File layout
```
TokenExtractor/
├── manifest.json
├── package.json
├── tsconfig.json
├── esbuild.config.mjs
├── README.md
├── LICENSE                # MIT
├── assets/
│   ├── icon.png           # 128×128
│   └── cover.png          # 1920×960
├── src/
│   ├── code.ts            # sandbox: reads figma.variables, orchestrates
│   ├── ui.html            # shell
│   ├── ui.ts              # UI state machine, messaging, copy/download
│   ├── ui.css
│   ├── transform.ts       # pure: Variable[] → tree JSON
│   ├── transform.test.ts  # node --test
│   └── types.ts           # shared types (messages, nodes)
├── dist/                  # build output (gitignored)
├── docs/
│   └── superpowers/specs/ # this file
└── .gitignore
```

## 5. Data Model & Transformation Pipeline

`transform.ts` is a **pure function** (no Figma API calls inside). It takes plain data in, returns plain data out — fully unit-testable.

### Inputs
```ts
function transform(input: {
  collections: CollectionInput[]   // id, name, modes:[{modeId,name}], variableIds
  variables: VariableInput[]        // id, name, collectionId, resolvedType, valuesByMode, variableIdLookup for alias resolution
  selectedCollectionIds: string[]
  fileName: string
}): { tree: Node[], stats: ExportStats, warnings: string[] }
```

`code.ts` is responsible for calling the Figma API and converting results to `CollectionInput` / `VariableInput` shape before handing to `transform()`.

### Pipeline (6 steps)
1. **Filter** — keep only variables whose `collectionId` is in `selectedCollectionIds`.
2. **Build alias index** — `Map<variableId, VariableInput>` over the full variable set (not just selected), so aliases pointing to non-selected collections still resolve their `primitiveName`.
3. **For each variable**:
   - Split `name` by `/` → `segments[]`.
   - For each mode in its collection:
     - Read `valuesByMode[modeId]`.
     - If alias → lookup target in index → `primitiveName = target.name`. Resolved value comes from Figma (passed in via `VariableInput.resolvedByMode` — see §5.1).
     - If literal `COLOR` → `rgbaToHex()`.
     - Else → raw value (number / string / boolean).
   - Produce `TokenNode { name, type:'token', path, modes: { [collName]: { [modeName]: value } } }`.
4. **Never merge** — each variable becomes exactly one `TokenNode`. No path collision detection.
5. **Assemble tree** — for each `TokenNode`, walk `segments[0..n-2]` as folders, creating/reusing `GroupNode` containers. Leaf = `TokenNode` named `segments[n-1]`.
6. **Sort** — groups and tokens alphabetically within each level, for stable diffs.

### 5.1 Alias resolution responsibility split

- **`code.ts`** resolves values per mode by calling `figma.variables.getVariableByIdAsync()` on alias targets and recursing until a literal is found (with max depth 10 safety break). The final literal goes into `VariableInput.resolvedByMode[modeId]`. The direct alias target name (one-hop) also goes into `VariableInput.aliasTargetNameByMode[modeId]`. If resolution fails (target deleted, external lib not loaded, max depth exceeded), the corresponding entry is **omitted** from both maps and a warning is pushed into `VariableInput.warnings[]`.
- **`transform.ts`** consumes these pre-resolved values. If `resolvedByMode[modeId]` is missing for a mode, that mode is skipped in the output. If all modes are missing, the whole `TokenNode` is skipped. Warnings are aggregated into the returned `warnings[]` list. `transform.ts` never calls any Figma API.

This keeps `transform` pure and testable, and isolates all Figma-specific logic in `code.ts`.

### 5.2 Utility: `rgbaToHex`
```ts
// Input: { r, g, b, a } with values 0–1
// Output: "#RRGGBB" (alpha===1) or "#RRGGBBAA"
// Rounding: Math.round(channel * 255), clamped to 0–255, uppercase hex.
```

## 6. UI & User Flow

Single-window plugin, 3 visual states managed by a tiny state machine in `ui.ts`.

### States

**State 1 — Home**
- Summary: `Found {N} collections, {M} variables`.
- Collapsible "Select collections" panel (advanced; all checked by default when opened).
- Primary button: `Export all` (or `Export selected (N)` when panel open).

**State 2 — Result**
- Success banner: `✓ Exported {N} tokens · {M} collections · {K} modes · {size} KB`.
- Optional warnings line: `⚠ {N} warnings ▸` (click reveals list).
- `<pre>` with pretty-printed JSON (2-space indent). Scrollable.
- Buttons: `Copy`, `Download .json`, `← Back`.

**State 3 — Error**
- Short message, e.g. `No variables found in this file`.
- `Close` button.

### Interactions
| Action    | Implementation |
|-----------|----------------|
| Copy      | `navigator.clipboard.writeText(json)`; button flashes "Copied ✓" for 2s. On failure: "Copy failed — use Download" for 3s. |
| Download  | `Blob([json], {type:'application/json'})` → `URL.createObjectURL` → programmatic `<a download="{fileName}-tokens.json">`. |
| Preview   | `<pre>` with `JSON.stringify(tree, null, 2)`. No syntax highlighting (saves ~20 KB). |
| Back      | Returns to State 1 without re-fetching collections. |

### Window
- Initial: `figma.showUI(__html__, { width: 360, height: 480 })`.
- Resizable by user; size persisted via `figma.clientStorage`.

## 7. Error Handling & Edge Cases

### Matrix
| Case | Detected | Behavior |
|------|----------|----------|
| No collections in file | `code.ts` startup | State 3: "No variables found" + Close |
| All collections unchecked | UI | Export button disabled |
| Alias target not found (deleted / external lib not fetched) | `code.ts` resolver | That specific mode entry is **omitted** from `modes.<coll>.<mode>`; warning collected. If all modes for a token are unresolvable, the token itself is omitted. |
| Alias chain > 10 | `code.ts` resolver | Break; `primitiveName` = last reached target; warning |
| Unknown variable type (future) | `transform.ts` | Variable skipped; warning |
| Malformed RGBA | `rgbaToHex()` | Fallback `#000000`; warning |
| Clipboard write fails | UI | Button → "Copy failed — use Download" 3s |
| Download (Blob/URL) fails | UI | Toast error; JSON remains in preview |
| Unhandled exception in `code.ts` | global try/catch | `postMessage('error', {message})` → State 3 |

### Warnings (non-blocking)
- Counted in `stats.warnings` and returned to UI.
- Displayed in State 2 as discrete line under success.
- **Never** injected into the output JSON — the exported file stays clean.

### Output guarantees (invariants)
1. **Valid JSON** — always via `JSON.stringify(tree, null, 2)`.
2. **Complete structure** — `metadata` + `tokens` always present, even if `tokens: []`.
3. **Determinism** — same file, same export → byte-identical JSON, except `metadata.exportedAt` + `metadata.timestamp`.
4. **No `null`/`undefined`** fields — absent fields are omitted.

### Performance
- ~500 variables × 3 modes ≈ 1500 resolutions → < 200ms.
- No streaming, no pagination (plugin has ample RAM).

## 8. Build, Install, Tests

### Toolchain
- **TypeScript 5.x** strict mode
- **esbuild 0.24.x** — 2 entry points, ~100ms full build
- **`@figma/plugin-typings`** dev dep
- **Zero runtime dependencies**

### `esbuild.config.mjs`
Two builds:
- `src/code.ts` → `dist/code.js` (IIFE, es2017, bundled)
- `src/ui.ts` → bundled JS, then post-build script inlines it into `dist/ui.html` as `<script>`.

### Scripts
```json
"build":  "node esbuild.config.mjs"
"watch":  "node esbuild.config.mjs --watch"
"test":   "node --test src/transform.test.ts"
```

### `manifest.json`
```json
{
  "name": "Token Extractor",
  "id": "token-extractor",
  "api": "1.0.0",
  "main": "dist/code.js",
  "ui": "dist/ui.html",
  "editorType": ["figma"],
  "documentAccess": "dynamic-page",
  "networkAccess": {
    "allowedDomains": ["none"],
    "reasoning": "This plugin runs fully offline. No data leaves your file."
  }
}
```
`documentAccess: "dynamic-page"` is required by `getLocalVariableCollectionsAsync()`.

### Dev install
1. `npm install`
2. `npm run watch`
3. Figma desktop → **Plugins → Development → Import plugin from manifest…** → select `manifest.json`
4. Run: **Plugins → Development → Token Extractor**

### Test strategy
All business logic in `transform.ts` (pure function). Tested with **`node --test`** (native, no Jest/Vitest). Fixtures = typed `CollectionInput` / `VariableInput` literals.

**Test cases (minimum):**
- 1 collection, 1 mode, literal COLOR → correct hex.
- 1 collection, 2 modes (light/dark) → correct `modes` structure.
- Alias variable → `primitiveName` present, resolved value correct.
- Literal variable → `primitiveName` absent.
- RGBA with alpha → `#RRGGBBAA`.
- Name without `/` → root-level leaf.
- All 4 types (COLOR/FLOAT/STRING/BOOLEAN) → correct value fields.
- Empty input → `tokens: []`, no crash.
- Unresolved alias for 1 of 2 modes → mode entry omitted, warning collected, other mode intact.
- Unresolved alias for all modes of a token → token omitted from tree, warning collected.

**Manual validation in Figma:**
- Simple DS (1 collection, 1 mode) → open output JSON, verify structure.
- Multibrand DS (multiple collections, light/dark) → compare shape to `multibrand_tokens.json`.
- Empty file → State 3 message.

## 9. Publication Readiness

### Required assets
| Item | Path / Spec |
|------|-------------|
| Cover image | `assets/cover.png` — 1920×960 |
| Plugin icon | `assets/icon.png` — 128×128 |
| Tagline | ~50 chars (in README frontmatter) |
| Description | ~1000 chars (in README) |
| `LICENSE` | MIT |
| `README.md` | Install link + usage + GIF demo |

### Manifest final `id`
Placeholder `"token-extractor"` in dev. Figma Community assigns a real `id` on first publish — update manifest once known.

### Not included (future)
- GitHub Actions CI (build + test on push)
- Automated changelog
- i18n

## 10. Open Questions

None at time of approval. All design decisions confirmed by user during brainstorming session 2026-04-15.

## 11. References
- Reference output format: `/Users/vincent/Downloads/multibrand_tokens (1).json` (360 tokens, 1 collection "Primitives", 2 modes light/dark)
- Sibling project (unrelated): `/Users/vincent/Documents/ClaudeDocs/TokensTree/` — visualizes variables as a node graph (different purpose)
