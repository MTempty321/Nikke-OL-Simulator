import { describe, expect, it } from 'vitest'
import type { StrategyResult } from './optimize'
import { paretoFront, planUnit, timeline } from './unit'

const sr = (meanModules: number, meanCustomLocks: number, label = ''): StrategyResult => ({
  strategy: { lockPolicy: 'lowLines', tierTiming: 'end', effectMaterial: 'module', valueMaterial: 'module' },
  label,
  equivalent: false,
  meanModules,
  meanCustomLocks,
  meanRolls: 0,
  meanWeighted: meanModules + meanCustomLocks * 0.234,
  modulesP50: meanModules,
  modulesP75: meanModules,
  modulesP90: meanModules * 2,
  customLocksP90: meanCustomLocks * 2,
  cappedRate: 0,
})

// Like Crown's Torso: modules only ≈108, or ≈56 modules + ≈557 Custom Locks.
const modulesOnly = sr(108, 0, 'modules')
const lockHeavy = sr(56, 557, 'custom locks')
const dominated = sr(120, 10, 'worse')
const piece = { strategies: [modulesOnly, lockHeavy, dominated], best: modulesOnly }

describe('planUnit', () => {
  it('drops strategies beaten on both currencies', () => {
    expect(paretoFront(piece)).toEqual([modulesOnly, lockHeavy])
  })

  it('with no Custom Lock stock, keeps the module plan', () => {
    const p = planUnit([piece], { playerLevel: 600 })
    expect(p.picks).toEqual([modulesOnly])
    expect(p.days.days).toBeCloseTo(108 / 7.02, 1)
  })

  it('with a big Custom Lock stock, switches to the Custom Lock plan and finishes sooner', () => {
    const p = planUnit([piece], { playerLevel: 600, stock: { customLocks: 1000 } })
    expect(p.picks).toEqual([lockHeavy])
    expect(p.days.days).toBeCloseTo(56 / 7.02, 1)
    expect(p.days.limitedBy).toBe('modules')
  })

  it('uses spare daily Custom Lock income on one piece when the unit has two (no stock)', () => {
    // Both on modules: 216 / 7.02 ≈ 30.8 days. One each: 164 modules ≈ 23.4 days, and 557 Custom Locks arrive in ≈ 18.6.
    const p = planUnit([piece, piece], { playerLevel: 600 })
    expect(p.picks.filter((x) => x === lockHeavy)).toHaveLength(1)
  })

  it('keeps the piece plans when switching saves under 2 days', () => {
    const slightlyFaster = sr(100, 200)
    const p = planUnit([{ strategies: [modulesOnly, slightlyFaster], best: modulesOnly }], { playerLevel: 600, stock: { customLocks: 1000 } })
    expect(p.picks).toEqual([modulesOnly]) // 108 → 100 modules is only ≈1.1 days
  })

  it('reports a pessimistic (90% luck) day count', () => {
    const p = planUnit([piece], { playerLevel: 600 })
    expect(p.unluckyDays.days).toBeCloseTo(216 / 7.02, 1)
  })
})

describe('timeline', () => {
  it('orders cheapest first with cumulative finish days', () => {
    const t = timeline([sr(70.2, 0), sr(35.1, 0)], { playerLevel: 600 })
    expect(t.map((x) => x.piece)).toEqual([1, 0])
    expect(t[0].finishDay).toBeCloseTo(5, 1)
    expect(t[1].finishDay).toBeCloseTo(15, 1)
  })
})
