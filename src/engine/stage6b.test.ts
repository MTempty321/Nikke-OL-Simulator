import { describe, expect, it } from 'vitest'
import { EFFECTS } from '../data/effects.ts'
import { buildsFor } from '../data/suggestedLines.ts'
import { diffText } from '../ui/format.ts'
import type { LockKinds } from './cost.ts'
import { splitUnitGoals, totalOptions } from './distribute.ts'
import { compareLines, type GoalSlot } from './goals.ts'
import { DEFAULT_STRATEGY } from './session.ts'
import { mulberry32 } from './rng.ts'
import type { Lines } from './roll.ts'
import { simulate } from './optimize.ts'
import { verdict } from './session.ts'

const NONE: LockKinds = [null, null, null]
const goals: GoalSlot[] = [
  { effects: ['atk'], minTier: 11 },
  { effects: ['elem'], minTier: 11 },
]

describe('nice-to-have (filler) lines', () => {
  it('only break ties: a result with Ammo is kept over an equal one without', () => {
    const before: Lines = [{ effect: 'atk', tier: 3 }, null, null]
    const after: Lines = [{ effect: 'atk', tier: 3 }, null, { effect: 'max_ammo', tier: 4 }]
    expect(compareLines(goals, after, before)).toBe(0)
    expect(compareLines(goals, after, before, ['max_ammo'])).toBeGreaterThan(0)
    expect(verdict(goals, before, after, ['max_ammo'])).toMatchObject({ keep: true, reason: expect.stringContaining('nice-to-have') })
  })

  it('never beat real goal progress', () => {
    const withFiller: Lines = [
      { effect: 'atk', tier: 3 },
      { effect: 'crit_rate', tier: 15 },
      { effect: 'max_ammo', tier: 15 },
    ]
    const withGoal: Lines = [{ effect: 'atk', tier: 3 }, { effect: 'elem', tier: 1 }, null]
    expect(compareLines(goals, withGoal, withFiller, ['max_ammo', 'crit_rate'])).toBeGreaterThan(0)
  })

  it("don't change what a plan costs (they're only a tie-breaker)", () => {
    const start = { lines: [null, null, null] as Lines, locks: NONE }
    let a = 0
    let b = 0
    for (let seed = 1; seed <= 200; seed++) {
      a += simulate(goals, start, DEFAULT_STRATEGY, mulberry32(seed)).modules
      b += simulate(goals, start, DEFAULT_STRATEGY, mulberry32(seed + 10_000), ['max_ammo', 'crit_rate']).modules
    }
    expect(Math.abs(a - b) / a).toBeLessThan(0.15) // same distribution, different random numbers
  })
})

describe('total-value goals (PvP)', () => {
  it('turns "10% Charge Speed in total" into line count + Phase options', () => {
    const opts = totalOptions({ effect: 'charge_spd', min: 0, max: 0, minTier: 1, total: 10 }, 4)
    // 1 line can't reach 10% (max 6.09%); 2 lines need 5.21% (Phase 12); 3 need 3.45% (Phase 6); 4 need 2.57% (Phase 3).
    expect(opts).toEqual([
      { effect: 'charge_spd', min: 2, max: 2, minTier: 12 },
      { effect: 'charge_spd', min: 3, max: 3, minTier: 6 },
      { effect: 'charge_spd', min: 4, max: 4, minTier: 3 },
    ])
  })

  it('picks the cheapest way and reports what it chose', () => {
    const pieces = (['head', 'torso', 'arms', 'legs'] as const).map((piece) => ({
      piece,
      lines: [null, null, null] as Lines,
      locks: NONE,
      ignored: false,
    }))
    const r = splitUnitGoals(pieces, [{ effect: 'charge_spd', min: 0, max: 0, minTier: 1, total: 10 }], new Map())
    if (r.status !== 'ok') throw new Error(r.reason)
    expect(r.resolved[0].min).toBeGreaterThanOrEqual(2)
    const n = r.resolved[0].min
    expect(Object.values(r.best.goals).filter((g) => g!.length > 0)).toHaveLength(n)
  })

  it('lets Phases mix: a high line already rolled counts, so the rest can aim lower', () => {
    const pieces = (['head', 'torso', 'arms', 'legs'] as const).map((piece) => ({
      piece,
      lines: (piece === 'legs' ? [{ effect: 'charge_spd', tier: 15 }, null, null] : [null, null, null]) as Lines,
      locks: NONE,
      ignored: false,
    }))
    const r = splitUnitGoals(pieces, [{ effect: 'charge_spd', min: 0, max: 0, minTier: 1, total: 15 }], new Map())
    if (r.status !== 'ok') throw new Error(r.reason)
    const phases = r.resolved[0].phases!
    expect(phases).toHaveLength(r.resolved[0].min)
    expect(phases[0]).toBe(15)
    expect(new Set(phases).size).toBeGreaterThan(1)
    expect(r.best.goals.legs![0].minTier).toBe(15)
    // The lines still reach the total.
    const sum = phases.reduce((s, t) => s + EFFECTS.charge_spd.values[t - 1], 0)
    expect(sum).toBeGreaterThanOrEqual(15 - 1e-9)
  }, 60_000)

  it('says when a total is out of reach', () => {
    const pieces = [{ piece: 'head' as const, lines: [null, null, null] as Lines, locks: NONE, ignored: false }]
    expect(splitUnitGoals(pieces, [{ effect: 'charge_spd', min: 0, max: 0, minTier: 1, total: 10 }])).toMatchObject({
      status: 'impossible',
      reason: expect.stringContaining('out of reach'),
    })
  })
})

describe('Legs carry the fewest lines when it costs nothing extra', () => {
  it('puts a lone goal line on Head/Torso/Arms, not Legs', () => {
    // All pieces are empty, so every placement costs exactly the same.
    const pieces = (['legs', 'head', 'torso', 'arms'] as const).map((piece) => ({
      piece,
      lines: [null, null, null] as Lines,
      locks: NONE,
      ignored: false,
    }))
    const r = splitUnitGoals(pieces, [{ effect: 'elem', min: 1, max: 1, minTier: 11 }], new Map())
    if (r.status !== 'ok') throw new Error(r.reason)
    expect(r.best.goals.legs ?? []).toHaveLength(0)
  })
})

describe('"Why this plan?" and suggested lines', () => {
  it('describes cost differences plainly', () => {
    expect(diffText(15.4, 0)).toBe('+15 modules')
    expect(diffText(0.3, 0.2)).toBe('about the same')
    expect(diffText(-8, 420)).toBe('−8 modules but +420 Custom Locks')
  })

  it('finds Neon\'s suggested lines for "Neon: OS"', () => {
    expect(buildsFor('Neon: OS')[0].character).toBe('Neon')
  })
})
