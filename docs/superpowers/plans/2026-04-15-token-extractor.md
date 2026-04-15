# Token Extractor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Figma plugin that exports all Figma Variables of a file into a single structured JSON file (custom format), with preview / copy / download in the UI, ready for AI-assisted coding workflows.

**Architecture:** Two-process Figma plugin (sandbox `code.ts` + UI iframe `ui.html`+`ui.ts`) communicating via `postMessage`. All pure business logic (transform pipeline, color conversion) lives in isolated TS modules and is unit-tested with `node --test` via `tsx`. UI is vanilla TypeScript (no framework) with a tiny 3-state machine.

**Tech Stack:** TypeScript 5.x (strict), esbuild 0.24.x (bundler), `@figma/plugin-typings`, `tsx` (for test TS support), `node --test` runtime. Zero runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-04-15-token-extractor-design.md`

**Reference output sample:** `/Users/vincent/Downloads/multibrand_tokens (1).json`

---

## File Structure

Planned layout (created across tasks):

```
TokenExtractor/
├── .gitignore                   # Task 1
├── package.json                 # Task 1
├── tsconfig.json                # Task 1
├── esbuild.config.mjs           # Task 1
├── manifest.json                # Task 1
├── LICENSE                      # Task 15 (MIT)
├── README.md                    # Task 15
├── assets/
│   ├── icon.png                 # Task 15 (placeholder, user provides real asset pre-publish)
│   └── cover.png                # Task 15 (placeholder)
├── src/
│   ├── types.ts                 # Task 2 — shared types
│   ├── color.ts                 # Task 3 — rgbaToHex
│   ├── color.test.ts            # Task 3
│   ├── transform.ts             # Tasks 4–8 — pure pipeline
│   ├── transform.test.ts        # Tasks 4–8
│   ├── code.ts                  # Tasks 9–11 — Figma sandbox
│   ├── ui.html                  # Task 11
│   ├── ui.css                   # Task 11
│   └── ui.ts                    # Tasks 13–15 — UI logic
├── dist/                        # built output, gitignored
└── docs/superpowers/            # specs + plans
```

**Responsibility split:**
- `types.ts` — all shared data shapes (messages, nodes, inputs)
- `color.ts` — color math only (rgba→hex). Pure.
- `transform.ts` — receives already-resolved variable data, produces the tree. Pure, no Figma calls.
- `code.ts` — Figma API wiring only (read collections, resolve aliases, message handlers). Delegates all tree logic to `transform.ts`.
- `ui.ts` — DOM + clipboard + download. No data transformation.

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `esbuild.config.mjs`, `manifest.json`, `.gitignore`

- [ ] **Step 1: Initialize git repo**

Run:
```bash
cd /Users/vincent/Documents/ClaudeDocs/TokenExtractor
git init
git branch -M main
```

- [ ] **Step 2: Create `.gitignore`**

```
node_modules/
dist/
.DS_Store
*.log
```

- [ ] **Step 3: Create `package.json`**

```json
{
  "name": "token-extractor",
  "version": "0.1.0",
  "description": "Export Figma Variables to a structured JSON file for AI-assisted coding.",
  "private": true,
  "scripts": {
    "build": "node esbuild.config.mjs",
    "watch": "node esbuild.config.mjs --watch",
    "test": "node --test --import tsx src/color.test.ts src/transform.test.ts",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "@figma/plugin-typings": "^1.106.0",
    "esbuild": "^0.24.0",
    "tsx": "^4.19.0",
    "typescript": "^5.7.0"
  }
}
```

- [ ] **Step 4: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "es2017",
    "module": "esnext",
    "moduleResolution": "bundler",
    "strict": true,
    "noImplicitAny": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "types": ["@figma/plugin-typings", "node"]
  },
  "include": ["src/**/*.ts"]
}
```

- [ ] **Step 5: Create `esbuild.config.mjs`**

```js
import * as esbuild from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const watch = process.argv.includes('--watch')

mkdirSync('dist', { recursive: true })

// 1. Bundle the sandbox plugin code
const codeConfig = {
  entryPoints: ['src/code.ts'],
  outfile: 'dist/code.js',
  bundle: true,
  target: 'es2017',
  format: 'iife',
  legalComments: 'none',
}

// 2. Bundle the UI script, then inline into HTML
const uiConfig = {
  entryPoints: ['src/ui.ts'],
  outfile: 'dist/ui.js',
  bundle: true,
  target: 'es2017',
  format: 'iife',
  legalComments: 'none',
}

async function inlineUI() {
  const html = readFileSync('src/ui.html', 'utf8')
  const css = readFileSync('src/ui.css', 'utf8')
  const js = readFileSync('dist/ui.js', 'utf8')
  const out = html
    .replace('/* INLINE_CSS */', css)
    .replace('/* INLINE_JS */', js)
  writeFileSync('dist/ui.html', out)
}

if (watch) {
  const codeCtx = await esbuild.context(codeConfig)
  const uiCtx = await esbuild.context({
    ...uiConfig,
    plugins: [{
      name: 'inline-ui',
      setup(build) {
        build.onEnd(() => inlineUI())
      },
    }],
  })
  await Promise.all([codeCtx.watch(), uiCtx.watch()])
  console.log('Watching for changes…')
} else {
  await esbuild.build(codeConfig)
  await esbuild.build(uiConfig)
  inlineUI()
  console.log('Build complete.')
}
```

- [ ] **Step 6: Create `manifest.json`**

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

- [ ] **Step 7: Install dependencies**

Run: `npm install`
Expected: `node_modules/` populated, no errors.

- [ ] **Step 8: Commit**

```bash
git add .gitignore package.json package-lock.json tsconfig.json esbuild.config.mjs manifest.json docs/
git commit -m "chore: scaffold plugin project with esbuild + typescript"
```

---

## Task 2: Shared types

**Files:**
- Create: `src/types.ts`

- [ ] **Step 1: Create `src/types.ts` with all shared types**

```ts
// === Inputs passed from code.ts into transform.ts ===

export type RGBA = { r: number; g: number; b: number; a: number }

export type ResolvedType = 'COLOR' | 'FLOAT' | 'STRING' | 'BOOLEAN'

export type ResolvedLiteral = RGBA | number | string | boolean

export type CollectionInput = {
  id: string
  name: string
  modes: Array<{ modeId: string; name: string }>
  defaultModeId: string
  variableIds: string[]
}

export type VariableInput = {
  id: string
  name: string
  collectionId: string
  resolvedType: ResolvedType
  /**
   * Literal value per mode, already fully resolved by code.ts (following aliases).
   * If alias resolution failed for a given mode, the key is absent.
   */
  resolvedByMode: Record<string, ResolvedLiteral>
  /**
   * One-hop alias target name per mode (only set for modes where the value is an alias).
   * Absent for literal values and unresolved aliases.
   */
  aliasTargetNameByMode: Record<string, string>
}

// === Output tree ===

export type Node = GroupNode | TokenNode

export type GroupNode = {
  name: string
  type: 'group'
  children: Node[]
}

export type TokenNode = {
  name: string
  type: 'token'
  path: string
  modes: {
    [collectionName: string]: {
      [modeName: string]: TokenValue
    }
  }
}

export type TokenValue =
  | { hex: string; primitiveName?: string }
  | { value: number; primitiveName?: string }
  | { value: string; primitiveName?: string }
  | { value: boolean; primitiveName?: string }

// === Transform I/O ===

export type TransformInput = {
  collections: CollectionInput[]
  variables: VariableInput[]
  selectedCollectionIds: string[]
  fileName: string
}

export type ExportMetadata = {
  exportedAt: string
  timestamp: number
  version: string
  generator: string
}

export type ExportStats = {
  tokenCount: number
  collectionCount: number
  modeCount: number
  sizeKB: number
}

export type TransformOutput = {
  metadata: ExportMetadata
  tokens: Node[]
  stats: ExportStats
  warnings: string[]
}

// === Messages: plugin sandbox ↔ UI iframe ===

export type CollectionSummary = {
  id: string
  name: string
  varCount: number
  modeCount: number
}

export type UIToPluginMessage =
  | { type: 'list-collections' }
  | { type: 'export'; collectionIds: string[] }

export type PluginToUIMessage =
  | { type: 'collections'; collections: CollectionSummary[]; fileName: string }
  | { type: 'export-result'; json: string; stats: ExportStats; warnings: string[]; fileName: string }
  | { type: 'error'; message: string }
```

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/types.ts
git commit -m "feat: add shared types for plugin messaging and tree output"
```

---

## Task 3: Color conversion utility (TDD)

**Files:**
- Create: `src/color.ts`, `src/color.test.ts`

- [ ] **Step 1: Write failing tests in `src/color.test.ts`**

```ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rgbaToHex } from './color.ts'

test('rgbaToHex: pure white opaque → #FFFFFF', () => {
  assert.equal(rgbaToHex({ r: 1, g: 1, b: 1, a: 1 }), '#FFFFFF')
})

test('rgbaToHex: pure black opaque → #000000', () => {
  assert.equal(rgbaToHex({ r: 0, g: 0, b: 0, a: 1 }), '#000000')
})

test('rgbaToHex: mid gray → rounded hex', () => {
  assert.equal(rgbaToHex({ r: 0.5, g: 0.5, b: 0.5, a: 1 }), '#808080')
})

test('rgbaToHex: half-transparent red → #FF000080', () => {
  assert.equal(rgbaToHex({ r: 1, g: 0, b: 0, a: 0.5 }), '#FF000080')
})

test('rgbaToHex: fully transparent → #00000000', () => {
  assert.equal(rgbaToHex({ r: 0, g: 0, b: 0, a: 0 }), '#00000000')
})

test('rgbaToHex: known Figma value {0.1, 0.2, 0.3, 1} → #1A334D', () => {
  assert.equal(rgbaToHex({ r: 0.1, g: 0.2, b: 0.3, a: 1 }), '#1A334D')
})

test('rgbaToHex: clamps over-range channels', () => {
  assert.equal(rgbaToHex({ r: 1.5, g: -0.1, b: 0.5, a: 2 }), '#FF0080')
})

test('rgbaToHex: returns #000000 when RGBA is malformed (NaN)', () => {
  assert.equal(rgbaToHex({ r: NaN, g: 0, b: 0, a: 1 }), '#000000')
})
```

- [ ] **Step 2: Run to verify tests fail**

Run: `npm test`
Expected: FAIL — `rgbaToHex` not found or module missing.

- [ ] **Step 3: Implement `src/color.ts`**

```ts
import type { RGBA } from './types.ts'

/**
 * Convert a Figma RGBA color (channels 0..1) to a hex string.
 * Returns "#RRGGBB" when alpha === 1, otherwise "#RRGGBBAA".
 * Returns "#000000" when any channel is NaN/Infinity (malformed input).
 */
export function rgbaToHex(color: RGBA): string {
  const channels = [color.r, color.g, color.b, color.a]
  if (channels.some((c) => !Number.isFinite(c))) return '#000000'

  const to255 = (c: number) => {
    const clamped = Math.max(0, Math.min(1, c))
    return Math.round(clamped * 255)
  }
  const hex2 = (n: number) => n.toString(16).padStart(2, '0').toUpperCase()

  const r = hex2(to255(color.r))
  const g = hex2(to255(color.g))
  const b = hex2(to255(color.b))

  if (color.a === 1) return `#${r}${g}${b}`
  const a = hex2(to255(color.a))
  return `#${r}${g}${b}${a}`
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `npm test`
Expected: all 8 color tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/color.ts src/color.test.ts
git commit -m "feat(color): add rgbaToHex with alpha and clamping support"
```

---

## Task 4: Transform module — skeleton + empty input (TDD)

**Files:**
- Create: `src/transform.ts`, `src/transform.test.ts`

- [ ] **Step 1: Create test file with first failing test + test fixtures helper**

```ts
// src/transform.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { transform } from './transform.ts'
import type { CollectionInput, VariableInput, TransformInput } from './types.ts'

// --- Fixture helpers (reused across tests) ---

export function makeCollection(
  overrides: Partial<CollectionInput> & { id: string; name: string; modes?: Array<{ modeId: string; name: string }> }
): CollectionInput {
  const modes = overrides.modes ?? [{ modeId: 'm1', name: 'Default' }]
  return {
    id: overrides.id,
    name: overrides.name,
    modes,
    defaultModeId: modes[0].modeId,
    variableIds: overrides.variableIds ?? [],
  }
}

export function makeVariable(
  overrides: Partial<VariableInput> & { id: string; name: string; collectionId: string }
): VariableInput {
  return {
    id: overrides.id,
    name: overrides.name,
    collectionId: overrides.collectionId,
    resolvedType: overrides.resolvedType ?? 'COLOR',
    resolvedByMode: overrides.resolvedByMode ?? {},
    aliasTargetNameByMode: overrides.aliasTargetNameByMode ?? {},
  }
}

function runTransform(input: Partial<TransformInput> & { collections: CollectionInput[]; variables: VariableInput[] }) {
  return transform({
    collections: input.collections,
    variables: input.variables,
    selectedCollectionIds: input.selectedCollectionIds ?? input.collections.map((c) => c.id),
    fileName: input.fileName ?? 'Test File',
  })
}

// --- Tests ---

test('transform: empty input → empty tokens array + valid metadata', () => {
  const out = runTransform({ collections: [], variables: [] })
  assert.equal(out.tokens.length, 0)
  assert.equal(out.stats.tokenCount, 0)
  assert.equal(out.stats.collectionCount, 0)
  assert.equal(out.warnings.length, 0)
  assert.equal(out.metadata.generator, 'Token Extractor')
  assert.equal(out.metadata.version, '1.0.0')
  assert.match(out.metadata.exportedAt, /^\d{4}-\d{2}-\d{2}T/)
  assert.equal(typeof out.metadata.timestamp, 'number')
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- --grep "transform:"`
Expected: FAIL — `transform` not defined.

- [ ] **Step 3: Implement skeleton `src/transform.ts`**

```ts
import type { TransformInput, TransformOutput, Node } from './types.ts'

const VERSION = '1.0.0'
const GENERATOR = 'Token Extractor'

export function transform(input: TransformInput): TransformOutput {
  const tokens: Node[] = []
  const warnings: string[] = []

  // Filtering, alias resolution, tree assembly, and sorting are implemented
  // incrementally in subsequent tasks. This skeleton only handles the
  // empty-input case and returns a well-formed TransformOutput.

  const json = JSON.stringify({ metadata: null, tokens }, null, 2)
  const sizeKB = Math.round((new TextEncoder().encode(json).length / 1024) * 10) / 10

  return {
    metadata: {
      exportedAt: new Date().toISOString(),
      timestamp: Date.now(),
      version: VERSION,
      generator: GENERATOR,
    },
    tokens,
    stats: {
      tokenCount: 0,
      collectionCount: input.selectedCollectionIds.length,
      modeCount: 0,
      sizeKB,
    },
    warnings,
  }
}
```

- [ ] **Step 4: Run tests, verify pass**

Run: `npm test`
Expected: empty-input test PASSES. Color tests still pass too.

- [ ] **Step 5: Commit**

```bash
git add src/transform.ts src/transform.test.ts
git commit -m "feat(transform): skeleton with empty-input handling"
```

---

## Task 5: Transform — single literal COLOR variable

**Files:**
- Modify: `src/transform.ts`, `src/transform.test.ts`

- [ ] **Step 1: Add test for single literal COLOR variable (no path separator)**

Append to `src/transform.test.ts`:

```ts
test('transform: single literal COLOR variable at root → TokenNode with hex', () => {
  const out = runTransform({
    collections: [makeCollection({ id: 'c1', name: 'Primitives', variableIds: ['v1'] })],
    variables: [
      makeVariable({
        id: 'v1',
        name: 'brand-primary',
        collectionId: 'c1',
        resolvedType: 'COLOR',
        resolvedByMode: { m1: { r: 1, g: 0, b: 0, a: 1 } },
      }),
    ],
  })
  assert.equal(out.tokens.length, 1)
  assert.deepEqual(out.tokens[0], {
    name: 'brand-primary',
    type: 'token',
    path: 'brand-primary',
    modes: {
      Primitives: {
        Default: { hex: '#FF0000' },
      },
    },
  })
  assert.equal(out.stats.tokenCount, 1)
  assert.equal(out.stats.modeCount, 1)
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `npm test`
Expected: new test FAILS (`tokens.length === 0` instead of 1).

- [ ] **Step 3: Implement the minimal pipeline for single literal color**

Replace `transform.ts` body with:

```ts
import type {
  CollectionInput,
  VariableInput,
  TransformInput,
  TransformOutput,
  Node,
  TokenNode,
  TokenValue,
} from './types.ts'
import { rgbaToHex } from './color.ts'

const VERSION = '1.0.0'
const GENERATOR = 'Token Extractor'

export function transform(input: TransformInput): TransformOutput {
  const { collections, variables, selectedCollectionIds, fileName: _fileName } = input
  const warnings: string[] = []

  const selectedSet = new Set(selectedCollectionIds)
  const collectionsById = new Map(collections.map((c) => [c.id, c]))

  const tokenNodes: TokenNode[] = []
  const allModeIds = new Set<string>()

  for (const v of variables) {
    if (!selectedSet.has(v.collectionId)) continue
    const coll = collectionsById.get(v.collectionId)
    if (!coll) continue

    const modesOut: TokenNode['modes'] = {}
    modesOut[coll.name] = {}

    for (const m of coll.modes) {
      const literal = v.resolvedByMode[m.modeId]
      if (literal === undefined) continue
      const aliasName = v.aliasTargetNameByMode[m.modeId]
      const value = toTokenValue(v.resolvedType, literal, aliasName)
      if (value === null) continue
      modesOut[coll.name][m.name] = value
      allModeIds.add(`${coll.id}:${m.modeId}`)
    }

    // Skip token if no modes resolved
    if (Object.keys(modesOut[coll.name]).length === 0) continue

    tokenNodes.push({
      name: lastSegment(v.name),
      type: 'token',
      path: v.name,
      modes: modesOut,
    })
  }

  const tokens: Node[] = tokenNodes // Tree assembly added in a later task

  const json = JSON.stringify({ tokens }, null, 2)
  const sizeKB = Math.round((new TextEncoder().encode(json).length / 1024) * 10) / 10

  return {
    metadata: {
      exportedAt: new Date().toISOString(),
      timestamp: Date.now(),
      version: VERSION,
      generator: GENERATOR,
    },
    tokens,
    stats: {
      tokenCount: tokenNodes.length,
      collectionCount: new Set(tokenNodes.flatMap((t) => Object.keys(t.modes))).size,
      modeCount: allModeIds.size,
      sizeKB,
    },
    warnings,
  }
}

function toTokenValue(
  type: VariableInput['resolvedType'],
  literal: unknown,
  aliasName: string | undefined,
): TokenValue | null {
  const base = aliasName ? { primitiveName: aliasName } : {}
  switch (type) {
    case 'COLOR':
      if (typeof literal !== 'object' || literal === null) return null
      return { hex: rgbaToHex(literal as any), ...base }
    case 'FLOAT':
      if (typeof literal !== 'number') return null
      return { value: literal, ...base }
    case 'STRING':
      if (typeof literal !== 'string') return null
      return { value: literal, ...base }
    case 'BOOLEAN':
      if (typeof literal !== 'boolean') return null
      return { value: literal, ...base }
    default:
      return null
  }
}

function lastSegment(name: string): string {
  const i = name.lastIndexOf('/')
  return i === -1 ? name : name.slice(i + 1)
}

function _unused(_: CollectionInput) {} // silence unused-warning for re-export
```

Note: remove the `_unused` helper — replace the import list so no unused imports remain. Final imports block:

```ts
import type {
  VariableInput,
  TransformInput,
  TransformOutput,
  Node,
  TokenNode,
  TokenValue,
} from './types.ts'
import { rgbaToHex } from './color.ts'
```

- [ ] **Step 4: Run tests, verify all pass**

Run: `npm test`
Expected: both transform tests + all color tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/transform.ts src/transform.test.ts
git commit -m "feat(transform): resolve single literal COLOR variable to TokenNode"
```

---

## Task 6: Transform — multi-mode + path splitting + tree assembly

**Files:**
- Modify: `src/transform.ts`, `src/transform.test.ts`

- [ ] **Step 1: Add tests for multi-mode and nested paths**

Append to `src/transform.test.ts`:

```ts
test('transform: single variable with 2 modes (light/dark) → both in modes object', () => {
  const out = runTransform({
    collections: [
      makeCollection({
        id: 'c1',
        name: 'Primitives',
        modes: [
          { modeId: 'm_light', name: 'light' },
          { modeId: 'm_dark', name: 'dark' },
        ],
        variableIds: ['v1'],
      }),
    ],
    variables: [
      makeVariable({
        id: 'v1',
        name: 'bg-app',
        collectionId: 'c1',
        resolvedType: 'COLOR',
        resolvedByMode: {
          m_light: { r: 1, g: 1, b: 1, a: 1 },
          m_dark: { r: 0, g: 0, b: 0, a: 1 },
        },
      }),
    ],
  })
  const t = out.tokens[0] as TokenNode
  assert.deepEqual(t.modes.Primitives, {
    light: { hex: '#FFFFFF' },
    dark: { hex: '#000000' },
  })
  assert.equal(out.stats.modeCount, 2)
})

test('transform: variable "Colors/Background/bg-app" → nested GroupNodes → TokenNode', () => {
  const out = runTransform({
    collections: [makeCollection({ id: 'c1', name: 'Primitives', variableIds: ['v1'] })],
    variables: [
      makeVariable({
        id: 'v1',
        name: 'Colors/Background/bg-app',
        collectionId: 'c1',
        resolvedType: 'COLOR',
        resolvedByMode: { m1: { r: 0, g: 0, b: 0, a: 1 } },
      }),
    ],
  })
  // tree: Colors > Background > bg-app
  assert.equal(out.tokens.length, 1)
  const lvl1 = out.tokens[0] as GroupNode
  assert.equal(lvl1.type, 'group')
  assert.equal(lvl1.name, 'Colors')
  const lvl2 = lvl1.children[0] as GroupNode
  assert.equal(lvl2.type, 'group')
  assert.equal(lvl2.name, 'Background')
  const leaf = lvl2.children[0] as TokenNode
  assert.equal(leaf.type, 'token')
  assert.equal(leaf.name, 'bg-app')
  assert.equal(leaf.path, 'Colors/Background/bg-app')
})

test('transform: two variables sharing same parent group are siblings under same GroupNode', () => {
  const out = runTransform({
    collections: [makeCollection({ id: 'c1', name: 'Primitives', variableIds: ['v1', 'v2'] })],
    variables: [
      makeVariable({
        id: 'v1',
        name: 'Colors/bg-app',
        collectionId: 'c1',
        resolvedType: 'COLOR',
        resolvedByMode: { m1: { r: 1, g: 1, b: 1, a: 1 } },
      }),
      makeVariable({
        id: 'v2',
        name: 'Colors/bg-card',
        collectionId: 'c1',
        resolvedType: 'COLOR',
        resolvedByMode: { m1: { r: 0.9, g: 0.9, b: 0.9, a: 1 } },
      }),
    ],
  })
  const colors = out.tokens[0] as GroupNode
  assert.equal(colors.children.length, 2)
  const names = colors.children.map((c) => c.name).sort()
  assert.deepEqual(names, ['bg-app', 'bg-card'])
})
```

Also add import:
```ts
import type { GroupNode, TokenNode } from './types.ts'
```

- [ ] **Step 2: Run to confirm failures**

Run: `npm test`
Expected: 3 new tests FAIL (multi-mode works already, but nested-path tests fail because tree isn't assembled).

- [ ] **Step 3: Add tree-assembly logic to `transform.ts`**

Replace the assignment `const tokens: Node[] = tokenNodes` with:

```ts
  const tokens: Node[] = assembleTree(tokenNodes)
```

Add the helper at the bottom of `transform.ts`:

```ts
function assembleTree(tokenNodes: TokenNode[]): Node[] {
  const root: GroupNode = { name: '__root__', type: 'group', children: [] }

  for (const tn of tokenNodes) {
    const segments = tn.path.split('/')
    const tokenName = segments.pop()! // last = token name
    let cursor = root

    for (const seg of segments) {
      let existing = cursor.children.find(
        (c) => c.type === 'group' && c.name === seg,
      ) as GroupNode | undefined
      if (!existing) {
        existing = { name: seg, type: 'group', children: [] }
        cursor.children.push(existing)
      }
      cursor = existing
    }
    // Ensure token name matches the last segment (it already does from lastSegment())
    cursor.children.push({ ...tn, name: tokenName })
  }

  return root.children
}
```

Add import at top:
```ts
import type { GroupNode } from './types.ts'
```

- [ ] **Step 4: Run tests, verify pass**

Run: `npm test`
Expected: all transform + color tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/transform.ts src/transform.test.ts
git commit -m "feat(transform): multi-mode support and nested tree assembly"
```

---

## Task 7: Transform — aliases + all 4 types

**Files:**
- Modify: `src/transform.ts`, `src/transform.test.ts`

- [ ] **Step 1: Add tests**

Append to `src/transform.test.ts`:

```ts
test('transform: aliased variable → primitiveName present', () => {
  const out = runTransform({
    collections: [makeCollection({ id: 'c1', name: 'Primitives', variableIds: ['v1'] })],
    variables: [
      makeVariable({
        id: 'v1',
        name: 'bg-ai',
        collectionId: 'c1',
        resolvedType: 'COLOR',
        resolvedByMode: { m1: { r: 0.913, g: 0.913, b: 1, a: 1 } },
        aliasTargetNameByMode: { m1: 'UI Colors/Violet/50' },
      }),
    ],
  })
  const t = out.tokens[0] as TokenNode
  assert.deepEqual(t.modes.Primitives.Default, {
    hex: '#E9E9FF',
    primitiveName: 'UI Colors/Violet/50',
  })
})

test('transform: literal variable → primitiveName absent (not null, not empty)', () => {
  const out = runTransform({
    collections: [makeCollection({ id: 'c1', name: 'Primitives', variableIds: ['v1'] })],
    variables: [
      makeVariable({
        id: 'v1',
        name: 'red',
        collectionId: 'c1',
        resolvedType: 'COLOR',
        resolvedByMode: { m1: { r: 1, g: 0, b: 0, a: 1 } },
      }),
    ],
  })
  const t = out.tokens[0] as TokenNode
  const v = t.modes.Primitives.Default
  assert.equal('primitiveName' in v, false)
})

test('transform: FLOAT variable → { value: number }', () => {
  const out = runTransform({
    collections: [makeCollection({ id: 'c1', name: 'Sizes', variableIds: ['v1'] })],
    variables: [
      makeVariable({
        id: 'v1',
        name: 'spacing/md',
        collectionId: 'c1',
        resolvedType: 'FLOAT',
        resolvedByMode: { m1: 16 },
      }),
    ],
  })
  const leaf = findLeaf(out.tokens, 'md') as TokenNode
  assert.deepEqual(leaf.modes.Sizes.Default, { value: 16 })
})

test('transform: STRING variable → { value: string }', () => {
  const out = runTransform({
    collections: [makeCollection({ id: 'c1', name: 'Typography', variableIds: ['v1'] })],
    variables: [
      makeVariable({
        id: 'v1',
        name: 'font/family',
        collectionId: 'c1',
        resolvedType: 'STRING',
        resolvedByMode: { m1: 'Inter' },
      }),
    ],
  })
  const leaf = findLeaf(out.tokens, 'family') as TokenNode
  assert.deepEqual(leaf.modes.Typography.Default, { value: 'Inter' })
})

test('transform: BOOLEAN variable → { value: boolean }', () => {
  const out = runTransform({
    collections: [makeCollection({ id: 'c1', name: 'Flags', variableIds: ['v1'] })],
    variables: [
      makeVariable({
        id: 'v1',
        name: 'features/experimental',
        collectionId: 'c1',
        resolvedType: 'BOOLEAN',
        resolvedByMode: { m1: true },
      }),
    ],
  })
  const leaf = findLeaf(out.tokens, 'experimental') as TokenNode
  assert.deepEqual(leaf.modes.Flags.Default, { value: true })
})

// helper: DFS find leaf by name
function findLeaf(nodes: Node[], name: string): Node | undefined {
  for (const n of nodes) {
    if (n.type === 'token' && n.name === name) return n
    if (n.type === 'group') {
      const hit = findLeaf(n.children, name)
      if (hit) return hit
    }
  }
  return undefined
}
```

Add imports:
```ts
import type { Node } from './types.ts'
```

- [ ] **Step 2: Run to confirm pass/fail**

Run: `npm test`
Expected: alias test likely passes (code already reads `aliasTargetNameByMode`), but verify all 5 new tests.

- [ ] **Step 3: Fix any failing test**

If the `primitiveName`-absent test fails, check `toTokenValue`: ensure spreading `{}` when no alias does not introduce a `primitiveName` key. Current impl uses `...base` where `base = {}` when no alias — this should produce an object without the key. Verify.

If FLOAT/STRING/BOOLEAN tests fail, confirm the `toTokenValue` switch already handles them (it does). These should pass without code changes.

- [ ] **Step 4: Run tests, verify all pass**

Run: `npm test`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/transform.ts src/transform.test.ts
git commit -m "test(transform): cover alias resolution and all 4 variable types"
```

---

## Task 8: Transform — sorting + unresolved mode handling + token skip

**Files:**
- Modify: `src/transform.ts`, `src/transform.test.ts`

- [ ] **Step 1: Add tests for sort, partial resolution, full skip**

Append:

```ts
test('transform: groups and tokens are sorted alphabetically per level (stable diffs)', () => {
  const out = runTransform({
    collections: [makeCollection({ id: 'c1', name: 'Primitives', variableIds: ['v1', 'v2', 'v3'] })],
    variables: [
      makeVariable({
        id: 'v1', name: 'Typography/size', collectionId: 'c1', resolvedType: 'FLOAT',
        resolvedByMode: { m1: 16 },
      }),
      makeVariable({
        id: 'v2', name: 'Colors/red', collectionId: 'c1', resolvedType: 'COLOR',
        resolvedByMode: { m1: { r: 1, g: 0, b: 0, a: 1 } },
      }),
      makeVariable({
        id: 'v3', name: 'Colors/blue', collectionId: 'c1', resolvedType: 'COLOR',
        resolvedByMode: { m1: { r: 0, g: 0, b: 1, a: 1 } },
      }),
    ],
  })
  assert.deepEqual(out.tokens.map((n) => n.name), ['Colors', 'Typography'])
  const colors = out.tokens[0] as GroupNode
  assert.deepEqual(colors.children.map((c) => c.name), ['blue', 'red'])
})

test('transform: unresolved mode → mode entry omitted, other modes preserved, warning collected', () => {
  const out = runTransform({
    collections: [
      makeCollection({
        id: 'c1', name: 'Primitives',
        modes: [
          { modeId: 'm_light', name: 'light' },
          { modeId: 'm_dark', name: 'dark' },
        ],
        variableIds: ['v1'],
      }),
    ],
    variables: [
      makeVariable({
        id: 'v1', name: 'bg', collectionId: 'c1', resolvedType: 'COLOR',
        resolvedByMode: { m_light: { r: 1, g: 1, b: 1, a: 1 } }, // dark missing
      }),
    ],
  })
  const t = out.tokens[0] as TokenNode
  assert.ok('light' in t.modes.Primitives)
  assert.ok(!('dark' in t.modes.Primitives))
  assert.ok(out.warnings.length >= 1)
  assert.match(out.warnings[0], /bg/)
  assert.match(out.warnings[0], /dark/)
})

test('transform: all modes unresolved → token omitted entirely, warning collected', () => {
  const out = runTransform({
    collections: [makeCollection({ id: 'c1', name: 'Primitives', variableIds: ['v1'] })],
    variables: [
      makeVariable({
        id: 'v1', name: 'broken', collectionId: 'c1', resolvedType: 'COLOR',
        resolvedByMode: {}, // nothing resolved
      }),
    ],
  })
  assert.equal(out.tokens.length, 0)
  assert.equal(out.stats.tokenCount, 0)
  assert.ok(out.warnings.some((w) => w.includes('broken')))
})
```

- [ ] **Step 2: Run to confirm failures**

Run: `npm test`
Expected: sort test FAILS (no sort yet); warning tests FAIL (no warnings collected).

- [ ] **Step 3: Implement sort + warning collection**

In `transform.ts`, **inside the `for (const v of variables)` loop** where modes are built, after the inner `for (const m of coll.modes)` loop, add warning collection. Replace the inner loop + skip-check block with:

```ts
    let skippedModes = 0
    for (const m of coll.modes) {
      const literal = v.resolvedByMode[m.modeId]
      if (literal === undefined) {
        warnings.push(`"${v.name}" mode "${m.name}" could not be resolved`)
        skippedModes++
        continue
      }
      const aliasName = v.aliasTargetNameByMode[m.modeId]
      const value = toTokenValue(v.resolvedType, literal, aliasName)
      if (value === null) {
        warnings.push(`"${v.name}" mode "${m.name}" has unsupported value for type ${v.resolvedType}`)
        skippedModes++
        continue
      }
      modesOut[coll.name][m.name] = value
      allModeIds.add(`${coll.id}:${m.modeId}`)
    }

    if (Object.keys(modesOut[coll.name]).length === 0) {
      // Token fully skipped — tag with a clearer warning
      warnings.push(`"${v.name}" skipped: no modes could be resolved`)
      continue
    }
    if (skippedModes > 0) {
      // Partial; warning already pushed per mode, nothing to add.
    }
```

Then add sorting. Replace the assembly call with:

```ts
  const tokens: Node[] = sortTree(assembleTree(tokenNodes))
```

And add the helper at the bottom:

```ts
function sortTree(nodes: Node[]): Node[] {
  const sorted = [...nodes].sort((a, b) => a.name.localeCompare(b.name))
  for (const n of sorted) {
    if (n.type === 'group') n.children = sortTree(n.children)
  }
  return sorted
}
```

- [ ] **Step 4: Run all tests**

Run: `npm test`
Expected: all tests PASS (all color, all transform).

- [ ] **Step 5: Commit**

```bash
git add src/transform.ts src/transform.test.ts
git commit -m "feat(transform): stable alphabetical sort and per-mode warning collection"
```

---

## Task 9: `code.ts` — read collections and send summary to UI

**Files:**
- Create: `src/code.ts`

*No unit tests for this file — it's thin glue to the Figma API. Manual validation is covered in Task 14.*

- [ ] **Step 1: Create `src/code.ts` with initial structure**

```ts
import type {
  UIToPluginMessage,
  PluginToUIMessage,
  CollectionSummary,
  CollectionInput,
  VariableInput,
  ResolvedLiteral,
} from './types.ts'
import { transform } from './transform.ts'

const WIN_WIDTH = 360
const WIN_HEIGHT = 480

figma.showUI(__html__, { width: WIN_WIDTH, height: WIN_HEIGHT, themeColors: true })

// Collections are fetched on demand when the UI sends "list-collections"
// (which it does as soon as it finishes loading — see ui.ts).

figma.ui.onmessage = async (msg: UIToPluginMessage) => {
  try {
    if (msg.type === 'list-collections') {
      await sendCollections()
    } else if (msg.type === 'export') {
      await runExport(msg.collectionIds)
    }
  } catch (err) {
    postError(err)
  }
}

figma.on('run', () => {
  // noop — placeholder if we later register menu commands
})

async function sendCollections() {
  const collections = await figma.variables.getLocalVariableCollectionsAsync()
  const summaries: CollectionSummary[] = collections.map((c) => ({
    id: c.id,
    name: c.name,
    varCount: c.variableIds.length,
    modeCount: c.modes.length,
  }))
  post({
    type: 'collections',
    collections: summaries,
    fileName: figma.root.name || 'Untitled',
  })
}

function post(msg: PluginToUIMessage) {
  figma.ui.postMessage(msg)
}

function postError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err)
  post({ type: 'error', message })
}

// Placeholder — implemented in Task 10
async function runExport(_collectionIds: string[]) {
  postError(new Error('runExport not yet implemented'))
}
```

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: no errors (this will reveal missing exports if any).

- [ ] **Step 3: Commit**

```bash
git add src/code.ts
git commit -m "feat(code): initial sandbox wiring with collection summary message"
```

---

## Task 10: `code.ts` — alias resolution + export handler

**Files:**
- Modify: `src/code.ts`

- [ ] **Step 1: Replace the `runExport` placeholder with the real implementation**

Replace the final `async function runExport(...)` block with:

```ts
async function runExport(selectedIds: string[]) {
  const collections = await figma.variables.getLocalVariableCollectionsAsync()
  const variables = await figma.variables.getLocalVariablesAsync()

  // Build id → Variable lookup for alias resolution
  const varById = new Map<string, Variable>()
  for (const v of variables) varById.set(v.id, v)

  const collectionsInput: CollectionInput[] = collections.map((c) => ({
    id: c.id,
    name: c.name,
    modes: c.modes.map((m) => ({ modeId: m.modeId, name: m.name })),
    defaultModeId: c.defaultModeId,
    variableIds: [...c.variableIds],
  }))

  const variablesInput: VariableInput[] = variables.map((v) => toVariableInput(v, varById, collections))

  const result = transform({
    collections: collectionsInput,
    variables: variablesInput,
    selectedCollectionIds: selectedIds,
    fileName: figma.root.name || 'Untitled',
  })

  const json = JSON.stringify(
    { metadata: result.metadata, tokens: result.tokens },
    null,
    2,
  )

  // Recompute size with final JSON string
  const sizeKB = Math.round((new TextEncoder().encode(json).length / 1024) * 10) / 10

  post({
    type: 'export-result',
    json,
    stats: { ...result.stats, sizeKB },
    warnings: result.warnings,
    fileName: figma.root.name || 'Untitled',
  })
}

function toVariableInput(
  v: Variable,
  varById: Map<string, Variable>,
  collections: VariableCollection[],
): VariableInput {
  const collection = collections.find((c) => c.id === v.variableCollectionId)
  const modeIds = collection ? collection.modes.map((m) => m.modeId) : []

  const resolvedByMode: Record<string, ResolvedLiteral> = {}
  const aliasTargetNameByMode: Record<string, string> = {}

  for (const modeId of modeIds) {
    const raw = v.valuesByMode[modeId]
    if (raw === undefined) continue

    // If it's an alias, capture direct target name, then recurse to find literal
    if (isAlias(raw)) {
      const directTarget = varById.get(raw.id)
      if (directTarget) {
        aliasTargetNameByMode[modeId] = directTarget.name
      }
      const literal = resolveAliasChain(raw, modeId, varById, 0)
      if (literal !== undefined) resolvedByMode[modeId] = literal
      continue
    }

    resolvedByMode[modeId] = raw as ResolvedLiteral
  }

  return {
    id: v.id,
    name: v.name,
    collectionId: v.variableCollectionId,
    resolvedType: v.resolvedType,
    resolvedByMode,
    aliasTargetNameByMode,
  }
}

function isAlias(val: VariableValue): val is VariableAlias {
  return (
    typeof val === 'object' &&
    val !== null &&
    'type' in val &&
    (val as { type: string }).type === 'VARIABLE_ALIAS'
  )
}

const MAX_ALIAS_DEPTH = 10

function resolveAliasChain(
  alias: VariableAlias,
  modeId: string,
  varById: Map<string, Variable>,
  depth: number,
): ResolvedLiteral | undefined {
  if (depth >= MAX_ALIAS_DEPTH) return undefined
  const target = varById.get(alias.id)
  if (!target) return undefined
  const targetVal = target.valuesByMode[modeId]
  if (targetVal === undefined) {
    // Target may use a different mode set — try its default mode
    const defaults = Object.values(target.valuesByMode)
    if (defaults.length === 0) return undefined
    return resolveInnerValue(defaults[0], varById, depth + 1)
  }
  return resolveInnerValue(targetVal, varById, depth + 1, modeId)
}

function resolveInnerValue(
  val: VariableValue,
  varById: Map<string, Variable>,
  depth: number,
  modeId?: string,
): ResolvedLiteral | undefined {
  if (isAlias(val)) {
    if (modeId) return resolveAliasChain(val, modeId, varById, depth)
    const target = varById.get(val.id)
    if (!target) return undefined
    const fallback = Object.values(target.valuesByMode)[0]
    return fallback ? resolveInnerValue(fallback, varById, depth + 1) : undefined
  }
  return val as ResolvedLiteral
}
```

Also add imports at the top of `code.ts`:

```ts
// (augment existing imports)
import type {
  UIToPluginMessage,
  PluginToUIMessage,
  CollectionSummary,
  CollectionInput,
  VariableInput,
  ResolvedLiteral,
} from './types.ts'
```

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/code.ts
git commit -m "feat(code): resolve alias chains and produce transform input from Figma API"
```

---

## Task 11: UI shell — `ui.html` + `ui.css`

**Files:**
- Create: `src/ui.html`, `src/ui.css`

- [ ] **Step 1: Create `src/ui.html`**

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>/* INLINE_CSS */</style>
  </head>
  <body>
    <main id="app" class="state-loading" aria-live="polite">
      <section class="home" hidden>
        <header>
          <h1>Token Extractor</h1>
          <p class="summary" id="summary">Loading variables…</p>
        </header>

        <details class="advanced">
          <summary>Select collections</summary>
          <ul class="collection-list" id="collectionList"></ul>
        </details>

        <footer>
          <button type="button" class="primary" id="exportBtn" disabled>
            Export all
          </button>
        </footer>
      </section>

      <section class="result" hidden>
        <header>
          <p class="success" id="resultSummary"></p>
          <p class="warnings" id="warningsLine" hidden></p>
        </header>
        <pre class="preview" id="preview"></pre>
        <footer class="result-actions">
          <button type="button" id="copyBtn">Copy</button>
          <button type="button" id="downloadBtn">Download .json</button>
          <button type="button" class="link" id="backBtn">← Back</button>
        </footer>
      </section>

      <section class="error" hidden>
        <p id="errorMsg"></p>
        <button type="button" id="closeBtn">Close</button>
      </section>
    </main>

    <script>/* INLINE_JS */</script>
  </body>
</html>
```

- [ ] **Step 2: Create `src/ui.css`**

```css
* { box-sizing: border-box; }

:root {
  color-scheme: light dark;
  --fg: #222;
  --fg-muted: #666;
  --bg: #fff;
  --border: #e5e5e5;
  --primary: #0d99ff;
  --primary-fg: #fff;
  --warn: #b68f00;
  --error: #d94141;
  --code-bg: #f6f6f6;
}
@media (prefers-color-scheme: dark) {
  :root {
    --fg: #eee;
    --fg-muted: #aaa;
    --bg: #2c2c2c;
    --border: #3a3a3a;
    --code-bg: #1f1f1f;
    --primary: #4cc2ff;
    --primary-fg: #0b0b0b;
  }
}

body { margin: 0; font: 12px/1.5 -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: var(--fg); background: var(--bg); }
main { display: flex; flex-direction: column; height: 100vh; padding: 12px; gap: 12px; }

h1 { font-size: 14px; margin: 0 0 4px; }
.summary { margin: 0; color: var(--fg-muted); }

.home, .result, .error { display: flex; flex-direction: column; gap: 12px; flex: 1; min-height: 0; }
section[hidden] { display: none !important; }

.advanced { border: 1px solid var(--border); border-radius: 4px; padding: 8px; }
.advanced summary { cursor: pointer; user-select: none; }
.collection-list { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.collection-list label { display: flex; gap: 6px; align-items: center; }
.collection-list .meta { color: var(--fg-muted); font-size: 11px; margin-left: auto; }

button { cursor: pointer; border: 1px solid var(--border); background: var(--bg); color: var(--fg); padding: 6px 10px; border-radius: 4px; font: inherit; }
button:hover:not(:disabled) { border-color: var(--fg-muted); }
button:disabled { opacity: 0.5; cursor: default; }
button.primary { background: var(--primary); color: var(--primary-fg); border-color: var(--primary); }
button.link { border: 0; background: transparent; color: var(--fg-muted); padding: 6px 0; }

footer { display: flex; gap: 8px; }
.result-actions { flex-wrap: wrap; }

.preview { flex: 1; overflow: auto; background: var(--code-bg); padding: 8px; border-radius: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; margin: 0; white-space: pre; }

.success { margin: 0; color: var(--fg); }
.warnings { margin: 0; color: var(--warn); font-size: 11px; }
.warnings ul { margin: 4px 0 0 16px; padding: 0; }

.error { justify-content: center; align-items: center; text-align: center; color: var(--error); }

.app-state-loading .home, .app-state-loading .result, .app-state-loading .error { display: none; }
```

- [ ] **Step 3: Commit**

```bash
git add src/ui.html src/ui.css
git commit -m "feat(ui): html shell and theme-aware css"
```

---

## Task 12: `ui.ts` — state machine + initial render

**Files:**
- Create: `src/ui.ts`

- [ ] **Step 1: Create `src/ui.ts` with state machine**

```ts
import type {
  UIToPluginMessage,
  PluginToUIMessage,
  CollectionSummary,
  ExportStats,
} from './types.ts'

type State =
  | { kind: 'loading' }
  | { kind: 'home'; collections: CollectionSummary[]; fileName: string }
  | { kind: 'result'; json: string; stats: ExportStats; warnings: string[]; fileName: string; collections: CollectionSummary[] }
  | { kind: 'error'; message: string }

let state: State = { kind: 'loading' }

// --- DOM refs ---
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const homeEl = document.querySelector('section.home') as HTMLElement
const resultEl = document.querySelector('section.result') as HTMLElement
const errorEl = document.querySelector('section.error') as HTMLElement

// --- Messaging ---
function postToPlugin(msg: UIToPluginMessage) {
  parent.postMessage({ pluginMessage: msg }, '*')
}

window.addEventListener('message', (event) => {
  const msg = event.data.pluginMessage as PluginToUIMessage | undefined
  if (!msg) return
  handlePluginMessage(msg)
})

function handlePluginMessage(msg: PluginToUIMessage) {
  if (msg.type === 'collections') {
    if (msg.collections.length === 0) {
      setState({ kind: 'error', message: 'No variables found in this file.' })
    } else {
      setState({ kind: 'home', collections: msg.collections, fileName: msg.fileName })
    }
  } else if (msg.type === 'export-result') {
    setState({
      kind: 'result',
      json: msg.json,
      stats: msg.stats,
      warnings: msg.warnings,
      fileName: msg.fileName,
      collections: state.kind === 'home' || state.kind === 'result' ? state.collections : [],
    })
  } else if (msg.type === 'error') {
    setState({ kind: 'error', message: msg.message })
  }
}

// --- State transitions ---
function setState(next: State) {
  state = next
  render()
}

// --- Render ---
function render() {
  homeEl.hidden = true
  resultEl.hidden = true
  errorEl.hidden = true

  if (state.kind === 'loading') {
    // nothing to show; keep everything hidden except a minimal indicator in summary
    return
  }
  if (state.kind === 'home') {
    renderHome(state.collections)
    homeEl.hidden = false
  } else if (state.kind === 'result') {
    renderResult(state.json, state.stats, state.warnings)
    resultEl.hidden = false
  } else if (state.kind === 'error') {
    $('errorMsg').textContent = state.message
    errorEl.hidden = false
  }
}

function renderHome(collections: CollectionSummary[]) {
  const totalVars = collections.reduce((sum, c) => sum + c.varCount, 0)
  $('summary').textContent = `Found ${collections.length} collection${collections.length === 1 ? '' : 's'}, ${totalVars} variable${totalVars === 1 ? '' : 's'}.`

  const list = $('collectionList') as HTMLUListElement
  list.innerHTML = ''
  for (const c of collections) {
    const li = document.createElement('li')
    const lbl = document.createElement('label')
    const cb = document.createElement('input')
    cb.type = 'checkbox'
    cb.checked = true
    cb.value = c.id
    cb.dataset.collection = '1'
    lbl.append(cb)
    const nameSpan = document.createElement('span')
    nameSpan.textContent = c.name
    lbl.append(nameSpan)
    const meta = document.createElement('span')
    meta.className = 'meta'
    meta.textContent = `${c.varCount} vars · ${c.modeCount} mode${c.modeCount === 1 ? '' : 's'}`
    lbl.append(meta)
    li.append(lbl)
    list.append(li)
  }

  updateExportButton()
}

function renderResult(json: string, stats: ExportStats, warnings: string[]) {
  $('resultSummary').textContent = `✓ Exported ${stats.tokenCount} token${stats.tokenCount === 1 ? '' : 's'} · ${stats.collectionCount} collection${stats.collectionCount === 1 ? '' : 's'} · ${stats.modeCount} mode${stats.modeCount === 1 ? '' : 's'} · ${stats.sizeKB} KB`

  const warnEl = $('warningsLine') as HTMLElement
  if (warnings.length === 0) {
    warnEl.hidden = true
  } else {
    warnEl.hidden = false
    warnEl.innerHTML = ''
    const summary = document.createElement('span')
    summary.textContent = `⚠ ${warnings.length} warning${warnings.length === 1 ? '' : 's'}`
    warnEl.append(summary)
    const details = document.createElement('ul')
    for (const w of warnings) {
      const li = document.createElement('li')
      li.textContent = w
      details.append(li)
    }
    warnEl.append(details)
  }
  $('preview').textContent = json
}

function updateExportButton() {
  const checkboxes = document.querySelectorAll<HTMLInputElement>('input[data-collection]')
  const checked = Array.from(checkboxes).filter((cb) => cb.checked)
  const btn = $('exportBtn') as HTMLButtonElement
  btn.disabled = checked.length === 0
  btn.textContent = checked.length === 0
    ? 'Select at least one collection'
    : checked.length === checkboxes.length
      ? 'Export all'
      : `Export selected (${checked.length})`
}

// --- Event wiring ---
$('collectionList').addEventListener('change', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') updateExportButton()
})

$('exportBtn').addEventListener('click', () => {
  const ids = Array.from(
    document.querySelectorAll<HTMLInputElement>('input[data-collection]:checked'),
  ).map((cb) => cb.value)
  postToPlugin({ type: 'export', collectionIds: ids })
})

$('backBtn').addEventListener('click', () => {
  if (state.kind === 'result') {
    setState({ kind: 'home', collections: state.collections, fileName: state.fileName })
  }
})

$('closeBtn').addEventListener('click', () => {
  parent.postMessage({ pluginMessage: { type: 'close' } }, '*')
})

// Request collections on load
postToPlugin({ type: 'list-collections' })
```

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: no errors. (Note: `document` and `window` come from lib.dom which TS includes by default unless configured otherwise. If missing, add `"lib": ["es2017", "dom"]` to `tsconfig.json`.)

- [ ] **Step 3: Commit**

```bash
git add src/ui.ts tsconfig.json
git commit -m "feat(ui): state machine, rendering, and collection selection wiring"
```

---

## Task 13: `ui.ts` — copy, download, and close-message handling

**Files:**
- Modify: `src/ui.ts`, `src/code.ts`

- [ ] **Step 1: Add copy and download handlers to `ui.ts`**

Append to `src/ui.ts`:

```ts
// --- Copy ---
$('copyBtn').addEventListener('click', async () => {
  if (state.kind !== 'result') return
  const btn = $('copyBtn') as HTMLButtonElement
  try {
    await navigator.clipboard.writeText(state.json)
    flash(btn, 'Copied ✓', 2000)
  } catch {
    flash(btn, 'Copy failed — use Download', 3000)
  }
})

// --- Download ---
$('downloadBtn').addEventListener('click', () => {
  if (state.kind !== 'result') return
  const btn = $('downloadBtn') as HTMLButtonElement
  try {
    const blob = new Blob([state.json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${sanitizeFileName(state.fileName)}-tokens.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    flash(btn, 'Download failed — use Copy', 3000)
  }
})

function flash(btn: HTMLButtonElement, text: string, ms: number) {
  const original = btn.textContent
  btn.textContent = text
  btn.disabled = true
  setTimeout(() => {
    btn.textContent = original
    btn.disabled = false
  }, ms)
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_\-]+/g, '_').replace(/^_+|_+$/g, '') || 'figma'
}
```

- [ ] **Step 2: Handle `close` message in `code.ts`**

In `src/code.ts`, extend the `figma.ui.onmessage` handler to accept `close`:

```ts
figma.ui.onmessage = async (msg: UIToPluginMessage | { type: 'close' }) => {
  try {
    if (msg.type === 'list-collections') {
      await sendCollections()
    } else if (msg.type === 'export') {
      await runExport((msg as { collectionIds: string[] }).collectionIds)
    } else if (msg.type === 'close') {
      figma.closePlugin()
    }
  } catch (err) {
    postError(err)
  }
}
```

Also widen the `UIToPluginMessage` type in `types.ts`:

```ts
export type UIToPluginMessage =
  | { type: 'list-collections' }
  | { type: 'export'; collectionIds: string[] }
  | { type: 'close' }
```

- [ ] **Step 3: Typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/ui.ts src/code.ts src/types.ts
git commit -m "feat(ui): clipboard copy, file download, and close handling"
```

---

## Task 14: Build, import in Figma, and manual E2E validation

**Files:**
- Modify: (fixes identified during manual testing)

- [ ] **Step 1: Build**

Run: `npm run build`
Expected: `dist/code.js` and `dist/ui.html` created, no errors.

- [ ] **Step 2: Import in Figma desktop**

1. Open Figma desktop.
2. Menu → **Plugins → Development → Import plugin from manifest…**
3. Select `/Users/vincent/Documents/ClaudeDocs/TokenExtractor/manifest.json`.

- [ ] **Step 3: Run Scenario A — simple DS (1 collection, 1 mode)**

1. Open a Figma file with at least one variable collection with literal COLOR values.
2. Run: **Plugins → Development → Token Extractor**.
3. Verify: home screen shows correct collection count and total variables.
4. Click **Export all**.
5. Verify: preview shows valid JSON, stats match.
6. Click **Copy** → paste in a text editor → confirm it's the same JSON.
7. Click **Download** → confirm file is saved, open it, confirm valid.

Expected shape (simplified):
```json
{
  "metadata": { "exportedAt": "...", "version": "1.0.0", "generator": "Token Extractor", ... },
  "tokens": [
    { "name": "...", "type": "group", "children": [...] }
  ]
}
```

- [ ] **Step 4: Run Scenario B — multibrand DS (multiple collections, light/dark modes, aliases)**

1. Open a file with ≥ 2 collections, one with light/dark modes, some aliased variables.
2. Run the plugin.
3. Open the "Select collections" panel → uncheck one → verify button text updates to "Export selected (N)".
4. Re-check all → export → verify JSON shape matches `multibrand_tokens.json` (path, modes keyed by collection name, primitiveName on aliases).

- [ ] **Step 5: Run Scenario C — empty file**

1. Open a Figma file with zero variable collections (create a fresh file if needed).
2. Run the plugin.
3. Verify: error state with "No variables found in this file." and Close button.
4. Click Close → plugin closes.

- [ ] **Step 6: Fix any bugs found**

For each issue, reproduce, add a unit test if the root cause is in a pure module, fix, rebuild, retest. Commit each fix separately with a descriptive message.

- [ ] **Step 7: Commit (if fixes were made)**

```bash
git add -A
git commit -m "fix: address issues found in manual E2E testing"
```

*(If no bugs, skip this commit.)*

---

## Task 15: README, LICENSE, and publication asset placeholders

**Files:**
- Create: `README.md`, `LICENSE`, `assets/icon.png`, `assets/cover.png`

- [ ] **Step 1: Create `LICENSE` (MIT)**

```
MIT License

Copyright (c) 2026 Vincent Battault

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

- [ ] **Step 2: Create `README.md`**

```md
# Token Extractor

> Export all Figma Variables of a design system to a single structured JSON file — ready for AI-assisted coding.

## What it does

Token Extractor reads every Variable in your Figma file (across all collections and modes) and exports a tree-shaped JSON designed for injection into AI coding tools (Claude, Cursor, etc.). Supports multibrand setups, light/dark modes, aliases, and all four variable types (color, number, string, boolean).

## Install (from Figma Community)

Coming soon. For now, install from source:

1. Clone this repo
2. `npm install && npm run build`
3. In Figma desktop: **Plugins → Development → Import plugin from manifest…** → select `manifest.json`

## Usage

1. Run **Plugins → Token Extractor**
2. Click **Export all** (or pick specific collections)
3. **Copy** to clipboard or **Download** the `.json`
4. Paste into your Claude/Cursor prompt as context

## Output format

```json
{
  "metadata": { "exportedAt": "...", "version": "1.0.0", "generator": "Token Extractor" },
  "tokens": [
    {
      "name": "Colors",
      "type": "group",
      "children": [
        {
          "name": "bg-primary",
          "type": "token",
          "path": "Colors/bg-primary",
          "modes": {
            "Primitives": {
              "light": { "hex": "#FFFFFF", "primitiveName": "Base/white" },
              "dark":  { "hex": "#0A0A0A", "primitiveName": "Base/black" }
            }
          }
        }
      ]
    }
  ]
}
```

## Privacy

The plugin runs 100% offline (`networkAccess: none`). No data leaves your file.

## License

MIT © 2026 Vincent Battault
```

- [ ] **Step 3: Create placeholder `assets/icon.png` and `assets/cover.png`**

Run:
```bash
mkdir -p assets
# 1×1 transparent PNG placeholders (base64)
printf 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=' | base64 -d > assets/icon.png
cp assets/icon.png assets/cover.png
```

Add a note to README (already done in Step 2, but add a TODO list at the bottom):

Append to `README.md`:

```md
## TODO before publishing to Figma Community

- [ ] Replace `assets/icon.png` with real 128×128 icon
- [ ] Replace `assets/cover.png` with real 1920×960 cover
- [ ] Record a short demo GIF and embed in this README
- [ ] Obtain final plugin `id` from Figma Community on first publish, update `manifest.json`
```

- [ ] **Step 4: Commit**

```bash
git add README.md LICENSE assets/
git commit -m "docs: add README with usage and MIT license"
```

---

## Task 16: Final check — full test suite + lint-like pass

**Files:** none

- [ ] **Step 1: Run full test suite**

Run: `npm test`
Expected: all color + transform tests PASS.

- [ ] **Step 2: Run typecheck**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 3: Run full build**

Run: `npm run build`
Expected: `dist/code.js` and `dist/ui.html` produced without warnings.

- [ ] **Step 4: Reload plugin in Figma and re-run Scenario B**

1. In Figma desktop: **Plugins → Development → Manage plugins in development → Token Extractor → Rerun**
2. Go through Scenario B from Task 14 one more time end-to-end.
3. If anything regresses, diagnose, fix, and commit.

- [ ] **Step 5: Final commit (if needed)**

```bash
git log --oneline
# Review the commit history; create a final "chore: v0.1.0" commit only if something is uncommitted.
```

The plugin is now v0.1.0 — ready for manual polishing and Figma Community publication.

---

## Out of scope (explicit non-goals)

- CI/CD (GitHub Actions)
- i18n (English only)
- Syntax highlighting in the preview
- Additional output formats (W3C Design Tokens, Style Dictionary)
- Diff between exports
- Export of legacy styles (color/text/effect/grid)
