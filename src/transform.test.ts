import { test } from 'node:test'
import assert from 'node:assert/strict'
import { transform, utf8ByteLength } from './transform.ts'
import type { CollectionInput, VariableInput, TransformInput, GroupNode, TokenNode } from './types.ts'
import type { Node } from './types.ts'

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
        resolvedByMode: { m_light: { r: 1, g: 1, b: 1, a: 1 } },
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
        resolvedByMode: {},
      }),
    ],
  })
  assert.equal(out.tokens.length, 0)
  assert.equal(out.stats.tokenCount, 0)
  assert.ok(out.warnings.some((w) => w.includes('broken')))
})

// --- utf8ByteLength ---

test('utf8ByteLength: pure ASCII → same as .length', () => {
  assert.equal(utf8ByteLength('hello'), 5)
  assert.equal(utf8ByteLength(''), 0)
})

test('utf8ByteLength: 2-byte chars', () => {
  assert.equal(utf8ByteLength('é'), 2) // U+00E9
  assert.equal(utf8ByteLength('café'), 5) // 3 ASCII + 2
})

test('utf8ByteLength: 3-byte chars', () => {
  assert.equal(utf8ByteLength('€'), 3) // U+20AC
  assert.equal(utf8ByteLength('✓'), 3) // U+2713
})

test('utf8ByteLength: 4-byte chars (surrogate pairs)', () => {
  assert.equal(utf8ByteLength('🎉'), 4) // U+1F389
  assert.equal(utf8ByteLength('a🎉b'), 6) // 1 + 4 + 1
})
