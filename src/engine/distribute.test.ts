import { describe, expect, it } from 'vitest'
import type { PieceId } from '../data/rules.ts'
import { analyzeUnit } from './analyze.ts'
import type { LockKinds } from './cost.ts'
import { type SplitPieceInput, splitUnitGoals, type UnitLineGoal, unitGoalProblem } from './distribute.ts'
import type { Lines } from './roll.ts'

const NONE: LockKinds = [null, null, null]
const piece = (id: PieceId, lines: Lines, locks: LockKinds = NONE, ignored = false): SplitPieceInput => ({ piece: id, lines, locks, ignored })

// Neon as the owner entered it (2026-11-27), Arms after one roll.
const neon: SplitPieceInput[] = [
  piece('head', [{ effect: 'elem', tier: 9 }, null, { effect: 'max_ammo', tier: 1 }]),
  piece('torso', [{ effect: 'max_ammo', tier: 11 }, { effect: 'elem', tier: 11 }, null]),
  piece('arms', [{ effect: 'atk', tier: 1 }, { effect: 'elem', tier: 11 }, null], [null, 'module', null]),
  piece('legs', [{ effect: 'elem', tier: 8 }, { effect: 'atk', tier: 6 }, { effect: 'max_ammo', tier: 5 }]),
]
const neonGoals: UnitLineGoal[] = [
  { effect: 'elem', min: 4, max: 4, minTier: 11 },
  { effect: 'charge_spd', min: 4, max: 4, minTier: 11 },
  { effect: 'atk', min: 2, max: 3, minTier: 11 },
  { effect: 'max_ammo', min: 1, max: 2, minTier: 11 },
]

function counts(goals: Partial<Record<PieceId, { effects: readonly string[] }[]>>) {
  const fixed: Record<string, number> = {}
  let flex = 0
  for (const slots of Object.values(goals))
    for (const s of slots ?? []) {
      if (s.effects.length === 1) fixed[s.effects[0]] = (fixed[s.effects[0]] ?? 0) + 1
      else flex++
    }
  return { fixed, flex }
}

describe('splitting character goals across pieces', () => {
  it('Neon: every piece gets Elem + Charge Speed, and the rest stays inside 2–3 ATK / 1–2 Ammo', () => {
    const r = splitUnitGoals(neon, neonGoals, new Map())
    if (r.status !== 'ok') throw new Error(r.reason)
    expect(r.target).toBe(12)
    for (const p of ['head', 'torso', 'arms', 'legs'] as const) {
      const effects = r.best.goals[p]!.flatMap((s) => s.effects)
      expect(effects).toContain('elem')
      expect(effects).toContain('charge_spd')
      expect(r.best.goals[p]).toHaveLength(3)
    }
    const { fixed, flex } = counts(r.best.goals)
    expect(fixed.atk ?? 0).toBeGreaterThanOrEqual(2)
    expect((fixed.atk ?? 0) + flex).toBeLessThanOrEqual(3)
    expect(fixed.max_ammo ?? 0).toBeGreaterThanOrEqual(1)
    expect((fixed.max_ammo ?? 0) + flex).toBeLessThanOrEqual(2)
  })

  it('is cheaper than the split the owner picked by hand', () => {
    const r = splitUnitGoals(neon, neonGoals, new Map())
    if (r.status !== 'ok') throw new Error(r.reason)
    // Owner's hand split: Head/Torso ATK, Arms/Legs "ATK or Ammo" (allows up to 4 ATK, so not valid here).
    expect(r.best.estimate).toBeLessThan(500)
    // The pick is within noise (3%) of the cheapest split...
    for (const a of r.alternatives) expect(r.best.estimate).toBeLessThanOrEqual(a.estimate * 1.03 + 0.5)
    // ...and among those it keeps Torso's finished Ammo Phase 11 line.
    expect(r.best.goals.torso!.flatMap((s) => s.effects)).toContain('max_ammo')
  })

  it('puts fewer lines on the pieces that are cheapest to finish when only 8 lines are needed', () => {
    const pieces = [
      piece('head', [null, null, null]),
      piece('torso', [null, null, null]),
      piece('arms', [null, { effect: 'atk', tier: 12 }, { effect: 'elem', tier: 13 }]),
      piece('legs', [null, null, null]),
    ]
    const r = splitUnitGoals(pieces, [{ effect: 'atk', min: 4, max: 4, minTier: 11 }, { effect: 'elem', min: 4, max: 4, minTier: 11 }])
    if (r.status !== 'ok') throw new Error(r.reason)
    expect(r.target).toBe(8)
    expect(r.best.goals.arms).toHaveLength(2)
  })

  it('keeps a permanently locked goal line in that piece\'s goals', () => {
    const r = splitUnitGoals(neon, neonGoals, new Map())
    if (r.status !== 'ok') throw new Error(r.reason)
    expect(r.best.goals.arms!.flatMap((s) => s.effects)).toContain('elem')
  })

  it('leaves out ignored pieces', () => {
    const pieces = neon.map((p) => (p.piece === 'legs' ? { ...p, ignored: true } : p))
    const r = splitUnitGoals(pieces, [{ effect: 'elem', min: 3, max: 3, minTier: 11 }], new Map())
    if (r.status !== 'ok') throw new Error(r.reason)
    expect(r.best.goals.legs).toBeUndefined()
    expect(Object.keys(r.best.goals)).toHaveLength(3)
  })

  it('keeps the previous split when a new one is only cheaper by noise', () => {
    const cache = new Map()
    const r = splitUnitGoals(neon, neonGoals, cache)
    if (r.status !== 'ok' || r.alternatives.length === 0) throw new Error('need alternatives')
    const close = r.alternatives.find((a) => a.estimate <= r.best.estimate * 1.03)
    if (!close) return // nothing within noise for this input
    const again = splitUnitGoals(neon, neonGoals, cache, close.goals)
    if (again.status !== 'ok') throw new Error('expected ok')
    expect(again.best.goals).toEqual(close.goals)
  })

  it('explains goals that cannot work', () => {
    expect(unitGoalProblem([{ effect: 'atk', min: 5, max: 5, minTier: 1 }], 4)).toMatch(/needs 5 lines/)
    expect(unitGoalProblem([{ effect: 'atk', min: 3, max: 2, minTier: 1 }], 4)).toMatch(/minimum is more/)
    const many: UnitLineGoal[] = ['atk', 'elem', 'charge_spd', 'max_ammo'].map((e) => ({ effect: e as never, min: 4, max: 4, minTier: 1 }))
    expect(unitGoalProblem(many, 4)).toMatch(/at least 16 lines/)
    expect(splitUnitGoals(neon, [], new Map())).toMatchObject({ status: 'impossible' })
  })
})

describe('character goals in the unit analysis', () => {
  it('replaces the pieces\' own goals with the split, and reports counts', () => {
    const r = analyzeUnit(
      {
        pieces: neon.map((p) => ({ ...p, goals: [{ effects: ['def'], minTier: 1 }] })),
        income: { playerLevel: 800 },
        allowCustomLocks: false,
        unitGoals: [{ effect: 'elem', min: 4, max: 4, minTier: 11 }],
      },
      undefined,
      { estimates: new Map() },
    )
    expect(r.split?.status).toBe('ok')
    if (r.split?.status !== 'ok') return
    expect(r.split.counts[0]).toMatchObject({ effect: 'elem', met: 2, present: 4 }) // Torso + Arms at Phase 11
    expect(r.pieces.find((p) => p.piece === 'torso')?.status).toBe('done')
    expect(r.pieces.find((p) => p.piece === 'head')?.status).toBe('plan')
  })

  it('warns when the next roll would replace a Phase 11+ line that is not a goal', () => {
    const r = analyzeUnit({
      pieces: [{ piece: 'torso', lines: neon[1].lines, locks: NONE, ignored: false, goals: [{ effects: ['elem'], minTier: 11 }, { effects: ['charge_spd'], minTier: 11 }, { effects: ['atk'], minTier: 11 }] }],
      income: { playerLevel: 800 },
      allowCustomLocks: false,
    })
    const torso = r.pieces[0]
    if (torso.status !== 'plan') throw new Error('expected plan')
    expect(torso.plan.atRisk).toEqual(['Ammo Phase 11 on line 1'])
  }, 30_000)
})
