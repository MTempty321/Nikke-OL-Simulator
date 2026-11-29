import { describe, expect, it } from 'vitest'
import type { LockKinds } from './cost.ts'
import type { GoalSlot } from './goals.ts'
import type { Lines } from './roll.ts'
import { DEFAULT_STRATEGY } from './session.ts'
import { thirdLineAdvice } from './thirdLine.ts'

const NONE: LockKinds = [null, null, null]
const two: GoalSlot[] = [
  { effects: ['elem'], minTier: 11 },
  { effects: ['charge_spd'], minTier: 7 },
]

describe('3rd line later (CP)', () => {
  it('only applies to pieces with 1–2 goals', () => {
    const three = [...two, { effects: ['atk'], minTier: 11 }] as GoalSlot[]
    expect(thirdLineAdvice(three, { lines: [null, null, null], locks: NONE }, DEFAULT_STRATEGY)).toBeNull()
    expect(thirdLineAdvice([], { lines: [null, null, null], locks: NONE }, DEFAULT_STRATEGY)).toBeNull()
  })

  it('is cheaper when the goals sit on lines 2–3 (line 1 always shows an effect)', () => {
    const on12: Lines = [{ effect: 'elem', tier: 11 }, { effect: 'charge_spd', tier: 9 }, null]
    const on23: Lines = [null, { effect: 'elem', tier: 11 }, { effect: 'charge_spd', tier: 9 }]
    const a = thirdLineAdvice(two, { lines: on12, locks: NONE }, null, ['atk'])!
    const b = thirdLineAdvice(two, { lines: on23, locks: NONE }, null, ['atk'])!
    expect(a).toMatchObject({ freeLine: 3, freeLineChance: 0.3, now: null, effects: ['atk'] })
    expect(b).toMatchObject({ freeLine: 1, freeLineChance: 1 })
    expect(b.later).toBeLessThan(a.later)
  })

  it('compares adding it now against after finishing', () => {
    const t = thirdLineAdvice(two, { lines: [{ effect: 'elem', tier: 11 }, null, null], locks: ['module', null, null] }, DEFAULT_STRATEGY, [
      'atk',
    ])!
    expect(t.now).toBeGreaterThan(0)
    expect(t.later).toBeGreaterThan(0)
    expect(t.freeLine).toBe(3) // line 1 is the locked Elem, so the goals end on 1 + 2 or 1 + 3
  }, 30_000)

  it('stays quiet when the piece already has a wanted 3rd line', () => {
    const lines: Lines = [
      { effect: 'atk', tier: 12 },
      { effect: 'elem', tier: 11 },
      { effect: 'charge_spd', tier: 9 },
    ]
    expect(thirdLineAdvice(two, { lines, locks: NONE }, null, ['atk'])).toBeNull()
  })
})
