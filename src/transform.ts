import type {
  VariableInput,
  TransformInput,
  TransformOutput,
  ExportMetadata,
  Node,
  GroupNode,
  TokenNode,
  TokenValue,
  RGBA,
} from './types.ts'
import { rgbaToHex } from './color.ts'

const VERSION = '1.0.0'
const GENERATOR = 'Token Extractor'

export function transform(input: TransformInput): TransformOutput {
  const { collections, variables, selectedCollectionIds } = input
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
      warnings.push(`"${v.name}" skipped: no modes could be resolved`)
      continue
    }
    // Note: if skippedModes > 0 but some modes resolved, per-mode warnings
    // were already pushed above — nothing to add here.
    void skippedModes

    tokenNodes.push({
      name: lastSegment(v.name),
      type: 'token',
      path: v.name,
      modes: modesOut,
    })
  }

  const tokens: Node[] = sortTree(assembleTree(tokenNodes))

  const metadata: ExportMetadata = {
    exportedAt: new Date().toISOString(),
    timestamp: Date.now(),
    version: VERSION,
    generator: GENERATOR,
  }
  const json = JSON.stringify({ metadata, tokens }, null, 2)
  // Figma's QuickJS sandbox has no TextEncoder — approximate via UTF-8 byte count.
  const sizeKB = Math.round((utf8ByteLength(json) / 1024) * 10) / 10

  return {
    metadata,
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
      return { hex: rgbaToHex(literal as RGBA), ...base }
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

function assembleTree(tokenNodes: TokenNode[]): Node[] {
  const root: GroupNode = { name: '__root__', type: 'group', children: [] }

  for (const tn of tokenNodes) {
    const segments = tn.path.split('/').filter((s) => s !== '')
    const tokenName = segments.pop()!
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
    cursor.children.push({ ...tn, name: tokenName })
  }

  return root.children
}

function sortTree(nodes: Node[]): Node[] {
  const sorted = [...nodes].sort((a, b) => a.name.localeCompare(b.name))
  for (const n of sorted) {
    if (n.type === 'group') n.children = sortTree(n.children)
  }
  return sorted
}

/**
 * UTF-8 byte length of a string. Replacement for `new TextEncoder().encode(s).length`
 * — Figma's plugin sandbox (QuickJS) does not expose `TextEncoder`.
 */
export function utf8ByteLength(s: string): number {
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i)
    if (code < 0x80) n += 1
    else if (code < 0x800) n += 2
    else if (code >= 0xd800 && code <= 0xdbff) {
      n += 4
      i++ // skip low surrogate
    } else n += 3
  }
  return n
}
