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
