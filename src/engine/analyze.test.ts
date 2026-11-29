import { describe, expect, it } from 'vitest'
import { analyzeUnit, type PieceInput, type RecommendCache } from './analyze'

const NONE = [null, null, null] as const
const piece = (p: Partial<PieceInput> & Pick<PieceInput, 'piece'>): PieceInput => ({
  lines: NONE,
  locks: NONE,
  goals: [],
  ignored: false,
  ...p,
})

describe('analyzeUnit', () => {
  const input = {
    pieces: [
      piece({ piece: 'head', goals: [{ effects: ['atk'], minTier: 1 }], lines: [{ effect: 'hit_rate', tier: 3 }, null, null] }),
      piece({ piece: 'torso', goals: [{ effects: ['atk'], minTier: 1 }], lines: [{ effect: 'atk', tier: 2 }, null, null] }),
      piece({ piece: 'arms', ignored: true }),
      piece({ piece: 'legs' }),
    ],
    income: { playerLevel: 600 },
    allowCustomLocks: true,
  }

  it('reports each piece status and a unit plan with days', () => {
    const r = analyzeUnit(input)
    expect(r.pieces.map((p) => p.status)).toEqual(['plan', 'done', 'ignored', 'noGoals'])
    const head = r.pieces[0]
    if (head.status !== 'plan') throw new Error('expected plan')
    expect(head.plan.nextSteps.join(' ')).toContain('Change Effects')
    expect(r.unit?.order.map((o) => o.piece)).toEqual(['head'])
    expect(r.unit?.days.days).toBeGreaterThan(0)
    expect(r.income.modules).toBeCloseTo(7.02, 2)
  })

  it('reuses cached piece results', () => {
    const cache: RecommendCache = new Map()
    analyzeUnit(input, cache)
    expect(cache.size).toBe(3) // ignored pieces are skipped
    const again = analyzeUnit(input, cache)
    expect(cache.size).toBe(3)
    expect(again).toEqual(analyzeUnit(input))
  })

  it('returns no unit plan when nothing needs rolling', () => {
    expect(analyzeUnit({ ...input, pieces: [input.pieces[1], input.pieces[2]] }).unit).toBeNull()
  })
})
