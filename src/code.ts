import type {
  UIToPluginMessage,
  PluginToUIMessage,
  CollectionSummary,
  CollectionInput,
  VariableInput,
  ResolvedLiteral,
} from './types.ts'
import { transform, utf8ByteLength } from './transform.ts'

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
    } else if (msg.type === 'close') {
      figma.closePlugin()
    }
  } catch (err) {
    postError(err)
  }
}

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

async function runExport(selectedIds: string[]) {
  const collections = await figma.variables.getLocalVariableCollectionsAsync()
  const variables = await figma.variables.getLocalVariablesAsync()

  // Build id → Variable lookup for alias resolution
  const varById = new Map<string, Variable>()
  for (const v of variables) varById.set(v.id, v)

  // Build id → VariableCollection lookup for default-mode fallback
  const collectionsById = new Map<string, VariableCollection>()
  for (const c of collections) collectionsById.set(c.id, c)

  const collectionsInput: CollectionInput[] = collections.map((c) => ({
    id: c.id,
    name: c.name,
    modes: c.modes.map((m) => ({ modeId: m.modeId, name: m.name })),
    defaultModeId: c.defaultModeId,
    variableIds: [...c.variableIds],
  }))

  const variablesInput: VariableInput[] = variables.map((v) =>
    toVariableInput(v, varById, collectionsById),
  )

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

  // Recompute size with final JSON string (utf8ByteLength because TextEncoder is unavailable in Figma sandbox)
  const sizeKB = Math.round((utf8ByteLength(json) / 1024) * 10) / 10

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
  collectionsById: Map<string, VariableCollection>,
): VariableInput {
  const collection = collectionsById.get(v.variableCollectionId)
  const modeIds = collection ? collection.modes.map((m) => m.modeId) : []

  const resolvedByMode: Record<string, ResolvedLiteral> = {}
  const aliasTargetNameByMode: Record<string, string> = {}

  for (const modeId of modeIds) {
    const raw = v.valuesByMode[modeId]
    if (raw === undefined) continue

    if (isAlias(raw)) {
      const directTarget = varById.get(raw.id)
      if (directTarget) {
        aliasTargetNameByMode[modeId] = directTarget.name
      }
      const literal = resolveAliasChain(raw, modeId, varById, collectionsById, 0)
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
  collectionsById: Map<string, VariableCollection>,
  depth: number,
): ResolvedLiteral | undefined {
  if (depth >= MAX_ALIAS_DEPTH) return undefined
  const target = varById.get(alias.id)
  if (!target) return undefined
  const targetVal = target.valuesByMode[modeId]
  if (targetVal === undefined) {
    // Target uses a different mode set — use its collection's default mode
    const targetCollection = collectionsById.get(target.variableCollectionId)
    if (!targetCollection) return undefined
    const fallbackVal = target.valuesByMode[targetCollection.defaultModeId]
    if (fallbackVal === undefined) return undefined
    return resolveInnerValue(fallbackVal, varById, collectionsById, depth + 1)
  }
  return resolveInnerValue(targetVal, varById, collectionsById, depth + 1, modeId)
}

function resolveInnerValue(
  val: VariableValue,
  varById: Map<string, Variable>,
  collectionsById: Map<string, VariableCollection>,
  depth: number,
  modeId?: string,
): ResolvedLiteral | undefined {
  if (isAlias(val)) {
    if (modeId) return resolveAliasChain(val, modeId, varById, collectionsById, depth)
    const target = varById.get(val.id)
    if (!target) return undefined
    const targetCollection = collectionsById.get(target.variableCollectionId)
    if (!targetCollection) return undefined
    const fallback = target.valuesByMode[targetCollection.defaultModeId]
    return fallback ? resolveInnerValue(fallback, varById, collectionsById, depth + 1) : undefined
  }
  return val as ResolvedLiteral
}
