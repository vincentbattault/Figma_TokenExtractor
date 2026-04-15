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
  | { type: 'close' }

export type PluginToUIMessage =
  | { type: 'collections'; collections: CollectionSummary[]; fileName: string }
  | { type: 'export-result'; json: string; stats: ExportStats; warnings: string[]; fileName: string }
  | { type: 'error'; message: string }
