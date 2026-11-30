import { describe, expect, it } from 'vitest'
import { ANOMALY_STAGES, anomalyStage } from '../data/income.ts'
import { customLockValueInModules, dailyIncome, daysToAfford, expectedModulesPerClear, stockOf } from './income'

describe('income (MECHANICS.md §5)', () => {
  it('Stage 9 gives about 1.403 modules per clear', () => {
    expect(expectedModulesPerClear()).toBeCloseTo(1.403, 3)
    expect(customLockValueInModules()).toBeCloseTo(0.234, 3)
  })

  it('per-day income by player level: 4.21 / 5.61 / 7.02 modules, 18 / 24 / 30 Custom Locks', () => {
    expect(dailyIncome({ playerLevel: 400 })).toMatchObject({ attempts: 3, customLocks: 18 })
    expect(dailyIncome({ playerLevel: 400 }).modules).toBeCloseTo(4.21, 2)
    expect(dailyIncome({ playerLevel: 500 }).modules).toBeCloseTo(5.61, 2)
    expect(dailyIncome({ playerLevel: 600 }).modules).toBeCloseTo(7.02, 2)
    expect(dailyIncome({ playerLevel: 600 }).customLocks).toBe(30)
  })

  it('attempt override and extra income are added', () => {
    const d = dailyIncome({ playerLevel: 600, attemptsPerDayOverride: 2, extraModulesPerDay: 1, extraCustomLocksPerDay: 4 })
    expect(d.attempts).toBe(2)
    expect(d.modules).toBeCloseTo(2 * 1.403 + 1, 2)
    expect(d.customLocks).toBe(16)
  })

  it('every stage 1–9 from the in-game screens: box odds add up, income grows with the stage', () => {
    for (const st of ANOMALY_STAGES) expect(st.boxContents.reduce((t, [, p]) => t + p, 0)).toBeCloseTo(1, 9)
    expect(expectedModulesPerClear(anomalyStage(1))).toBeCloseTo(0.2 + 0.38 * 1.0591, 6)
    expect(expectedModulesPerClear(anomalyStage(4))).toBeCloseTo(0.29 + 0.5 * 1.24074, 6)
    expect(expectedModulesPerClear(anomalyStage(6))).toBeCloseTo(0.42 + 0.62 * 1.2825, 6)
    const perClear = ANOMALY_STAGES.map((st) => expectedModulesPerClear(st))
    perClear.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(perClear[i]))
    expect(anomalyStage(undefined).stage).toBe(9)
    expect(anomalyStage(12).stage).toBe(9)
  })

  it('daily income follows the chosen stage', () => {
    const d = dailyIncome({ playerLevel: 600, stage: 1 })
    expect(d).toMatchObject({ attempts: 5, stage: 1, customLocks: 10 })
    expect(d.modules).toBeCloseTo(5 * (0.2 + 0.38 * 1.0591), 6)
    expect(dailyIncome({ playerLevel: 600 }).stage).toBe(9)
  })

  it('shards count as 1/100 of a module', () => {
    expect(stockOf({ playerLevel: 1, stock: { modules: 3, shards: 250 } })).toEqual({ modules: 5.5, customLocks: 0 })
  })
})

describe('daysToAfford', () => {
  const lvl600 = { playerLevel: 600 }
  it('from zero stock, modules decide', () => {
    const r = daysToAfford({ modules: 70.2, customLocks: 0 }, lvl600)
    expect(r.days).toBeCloseTo(10, 1)
    expect(r.limitedBy).toBe('modules')
  })

  it('uses current stock first', () => {
    const r = daysToAfford({ modules: 70.2, customLocks: 0 }, { ...lvl600, stock: { modules: 35.1 } })
    expect(r.days).toBeCloseTo(5, 1)
    expect(daysToAfford({ modules: 10, customLocks: 50 }, { ...lvl600, stock: { modules: 10, customLocks: 60 } })).toMatchObject({
      days: 0,
      limitedBy: 'none',
    })
  })

  it('the slower currency decides', () => {
    const r = daysToAfford({ modules: 7.02, customLocks: 300 }, lvl600)
    expect(r.limitedBy).toBe('customLocks')
    expect(r.days).toBeCloseTo(10, 5)
  })

  it('never finishes without income', () => {
    expect(daysToAfford({ modules: 5, customLocks: 0 }, { playerLevel: 600, attemptsPerDayOverride: 0 }).days).toBe(Infinity)
  })
})
