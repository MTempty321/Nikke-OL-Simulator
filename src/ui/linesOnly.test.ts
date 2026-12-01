import { describe, expect, it } from 'vitest'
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
  c.unitGoals = {
    enabled: false,
    lines: [
      { effect: 'elem', min: 4, max: 4, minTier: 11 },
      { effect: 'atk', min: 0, max: 0, minTier: 1, total: 30 },
    ],
  }
  return c
}

describe('Aim for: Just the lines', () => {
  it('plans every goal at any Phase but keeps the saved Phases', () => {
    const c = { ...neon(), linesOnly: true }
    const input = toAnalyzeInput(c, defaultSettings())
    expect(input.pieces[0].goals.map((g) => g.minTier)).toEqual([1, 1, 1])
    expect(c.pieces.head.goals.map((g) => g.minTier)).toEqual([11, 13, 11]) // untouched
    // Off: the Phases count again.
    expect(toAnalyzeInput(neon(), defaultSettings()).pieces[0].goals.map((g) => g.minTier)).toEqual([11, 13, 11])
  })

  it('applies to character goals too, except total-value goals', () => {
    const c = neon()
    c.unitGoals!.enabled = true
    const input = toAnalyzeInput({ ...c, linesOnly: true }, defaultSettings())
    expect(input.unitGoals).toEqual([
      { effect: 'elem', min: 4, max: 4, minTier: 1 },
      { effect: 'atk', min: 0, max: 0, minTier: 1, total: 30 },
    ])
  })

  it('is saved with the character', () => {
    const c = { ...neon(), linesOnly: true }
    const r = parseImport(exportJson({ version: 6, characters: [c], selectedId: c.id, settings: defaultSettings() }))
    if (r.kind !== 'replace') throw new Error('expected a full save')
    expect(r.data.characters[0].linesOnly).toBe(true)
  })
})
