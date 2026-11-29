/// <reference lib="webworker" />
/** Runs the (slow) Monte Carlo engine off the page's main thread, so typing never freezes. */
import { type AnalyzeInput, analyzeUnit, type RecommendCache } from '../engine/analyze.ts'
import type { EstimateCache, Split } from '../engine/distribute.ts'

export interface WorkerRequest {
  id: number
  characterId: string
  input: AnalyzeInput
}
export interface WorkerResponse {
  id: number
  result?: ReturnType<typeof analyzeUnit>
  error?: string
}

const cache: RecommendCache = new Map()
const estimates: EstimateCache = new Map()
/** Last split shown per character, so near-ties don't flip back and forth. */
const lastSplit = new Map<string, Split['goals']>()

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { id, characterId, input } = e.data
  try {
    if (cache.size > 500) cache.clear()
    if (estimates.size > 5000) estimates.clear()
    const result = analyzeUnit(input, cache, { estimates, previousSplit: lastSplit.get(characterId) })
    if (result.split?.status === 'ok') lastSplit.set(characterId, result.split.best.goals)
    self.postMessage({ id, result } satisfies WorkerResponse)
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) } satisfies WorkerResponse)
  }
}
