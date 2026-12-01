import { describe, expect, it } from 'vitest'
import { analyzeUnit, type PieceInput, type RecommendCache } from '../engine/analyze.ts'
import { defaultSettings, newCharacter } from './model.ts'
import { exportJson, parseImport } from './storage.ts'
import { toAnalyzeInput } from './useAnalysis.ts'

function neon() {
  const c = newCharacter('Neon')
  c.pieces.head.goals = [
    { effects: ['elem'], minTier: 11 },
    { effects: ['atk'], minTier: 13 },
    { effects: [], minTier: 11 },
  ]
  return c
}

describe('Aim for: Just the lines', () => {
  it('tells the engine, and keeps the saved Phases', () => {
    const c = { ...neon(), linesOnly: true }
    const input = toAnalyzeInput(c, defaultSettings())
    expect(input.linesOnly).toBe(true)
    expect(input.pieces[0].goals.map((g) => g.minTier)).toEqual([11, 13, 11]) // Phases are dropped inside the engine
    expect(toAnalyzeInput(neon(), defaultSettings()).linesOnly).toBeUndefined()
  })

  it('is saved with the character', () => {
    const c = { ...neon(), linesOnly: true }
    const r = parseImport(exportJson({ version: 6, characters: [c], selectedId: c.id, settings: defaultSettings() }))
    if (r.kind !== 'replace') throw new Error('expected a full save')
    expect(r.data.characters[0].linesOnly).toBe(true)
  })

  it('matches the "just the lines" estimate exactly, % total goals included, and shows only one estimate', () => {
    const piece = (p: PieceInput['piece'], lines: PieceInput['lines']): PieceInput => ({
      piece: p,
      lines,
      locks: [null, null, null],
      goals: [],
      ignored: false,
    })
    const input = {
      pieces: [
        piece('head', [{ effect: 'charge_spd', tier: 3 }, null, null]),
        piece('torso', [{ effect: 'elem', tier: 12 }, null, null]),
        { ...piece('arms', [null, null, null]), ignored: true },
        { ...piece('legs', [null, null, null]), ignored: true },
      ],
      income: { playerLevel: 600 },
      allowCustomLocks: true,
      unitGoals: [
        { effect: 'elem' as const, min: 1, max: 1, minTier: 11 },
        { effect: 'charge_spd' as const, min: 0, max: 0, minTier: 1, total: 6 },
      ],
    }
    const cache: RecommendCache = new Map()
    const normal = analyzeUnit(input, cache).unit!
    const lines = analyzeUnit({ ...input, linesOnly: true }, cache).unit!
    if (!normal.linesOnly || normal.linesOnly === 'done') throw new Error('expected a lines estimate')
    expect(lines.days.days).toBeCloseTo(normal.linesOnly.days.days, 6)
    expect(lines.modules).toBeCloseTo(normal.linesOnly.modules, 6)
    expect(lines.linesOnly).toBeUndefined() // nothing left to split out: one estimate
  }, 60_000) // % total goals are slow to split on GitHub's build machine
})
