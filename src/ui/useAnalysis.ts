import { useEffect, useRef, useState } from 'react'
import { PIECES } from '../data/rules.ts'
import type { AnalyzeInput, UnitAnalysis } from '../engine/analyze.ts'
export { anyPhase } from '../engine/analyze.ts'
import type { LockKinds } from '../engine/cost.ts'
import type { Lines } from '../engine/roll.ts'
import type { WorkerRequest, WorkerResponse } from './engine.worker.ts'
import type { Character, Settings } from './model.ts'

export function toAnalyzeInput(c: Character, settings: Settings): AnalyzeInput {
  return {
    pieces: PIECES.map((p) => {
      const d = c.pieces[p]
      return {
        piece: p,
        lines: d.lines as unknown as Lines,
        locks: d.locks as unknown as LockKinds,
        goals: d.goals,
        ignored: d.ignored,
      }
    }),
    income: settings.income,
    allowCustomLocks: settings.allowCustomLocks,
    ...(c.unitGoals?.enabled && { unitGoals: c.unitGoals.lines }),
    // Phases are dropped after the split, so the plan matches the "just the lines" estimate.
    ...(c.linesOnly && { linesOnly: true }),
    ...(c.niceToHave?.length && { optionalEffects: c.niceToHave }),
  }
}

export interface AnalysisState {
  result: UnitAnalysis | null
  /** True while a newer calculation is running (the old result is still shown). */
  busy: boolean
  error: string | null
}

const DEBOUNCE_MS = 350

/** Runs the engine in a background worker whenever the character or settings change. */
export function useAnalysis(character: Character | null, settings: Settings): AnalysisState {
  const workerRef = useRef<Worker | null>(null)
  const latest = useRef(0)
  const [state, setState] = useState<AnalysisState & { forId: string | null }>({ result: null, busy: false, error: null, forId: null })
  const forId = useRef<string | null>(null)

  useEffect(() => {
    const w = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      if (e.data.id !== latest.current) return // an older request; a newer one is on its way
      setState({ result: e.data.result ?? null, busy: false, error: e.data.error ?? null, forId: forId.current })
    }
    workerRef.current = w
    return () => w.terminate()
  }, [])

  const inputJson = character ? JSON.stringify(toAnalyzeInput(character, settings)) : ''
  // The id is part of the key so two characters with identical gear still get their own result.
  const key = character ? `${character.id}|${inputJson}` : ''
  useEffect(() => {
    if (!character) {
      latest.current++
      setState({ result: null, busy: false, error: null, forId: null })
      return
    }
    const id = ++latest.current
    forId.current = character.id
    setState((s) => ({ ...s, busy: true }))
    const t = setTimeout(() => {
      workerRef.current?.postMessage({ id, characterId: character.id, input: JSON.parse(inputJson) } satisfies WorkerRequest)
    }, DEBOUNCE_MS)
    return () => clearTimeout(t)
    // `key` captures every input that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // Never show one character's result on another.
  const result = character && state.forId === character.id ? state.result : null
  return { result, busy: state.busy, error: state.error }
}
