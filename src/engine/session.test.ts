import { describe, expect, it } from 'vitest'
import type { LockKinds } from './cost.ts'
import type { GoalSlot } from './goals.ts'
import { simulate } from './optimize.ts'
import { mulberry32 } from './rng.ts'
import type { Lines } from './roll.ts'
import { advise, autoPlay, costOf, DEFAULT_STRATEGY, roll, rollProblem, settle, verdict } from './session.ts'

const goals: GoalSlot[] = [
  { effects: ['elem'], minTier: 11 },
  { effects: ['charge_spd'], minTier: 11 },
  { effects: ['atk', 'max_ammo'], minTier: 11 },
]
const NONE: LockKinds = [null, null, null]
// Neon's Arms after the owner's roll: ATK Phase 1, Elem Phase 11 (locked), empty.
const arms: Lines = [{ effect: 'atk', tier: 1 }, { effect: 'elem', tier: 11 }, null]
const armsLocks: LockKinds = [null, 'module', null]

describe('advice', () => {
  it('matches the Planner for Neon Arms: keep Elem locked, Change Effects for 2', () => {
    const a = advise(goals, { lines: arms, locks: armsLocks }, DEFAULT_STRATEGY)
    expect(a.decision?.action).toBe('changeEffects')
    expect(a.decision?.locks).toEqual([null, 'module', null])
    expect(a.decision?.cost).toEqual({ modules: 2, customLocks: 0 })
    expect(a.steps[0]).toBe('Keep line 2 (Elem Phase 11) locked.')
  })

  it('says nothing is left when every goal is met', () => {
    const done: Lines = [{ effect: 'atk', tier: 12 }, { effect: 'elem', tier: 11 }, { effect: 'charge_spd', tier: 15 }]
    expect(advise(goals, { lines: done, locks: NONE }, DEFAULT_STRATEGY).decision).toBeNull()
  })
})

describe('roll costs and checks', () => {
  it('charges the one-time lock price only for new permanent locks', () => {
    expect(costOf({ lines: arms, locks: armsLocks }, [null, 'module', null])).toEqual({ modules: 2, customLocks: 0 })
    expect(costOf({ lines: arms, locks: NONE }, [null, 'module', null])).toEqual({ modules: 4, customLocks: 0 })
    expect(costOf({ lines: arms, locks: NONE }, ['custom', null, null])).toEqual({ modules: 2, customLocks: 20 })
  })

  it('refuses impossible rolls', () => {
    expect(rollProblem(arms, [null, null, 'module'], 'changeEffects')).toMatch(/empty line/)
    const full: Lines = [arms[0], arms[1], { effect: 'def', tier: 2 }]
    expect(rollProblem(full, ['module', 'module', 'custom'], 'changeEffects')).toMatch(/At most 2/)
    expect(rollProblem([null, arms[1], null], [null, 'module', null], 'rerollValues')).toMatch(/needs an unlocked line/)
    expect(rollProblem(arms, armsLocks, 'changeEffects')).toBeNull()
  })

  it('never changes locked lines', () => {
    const rng = mulberry32(7)
    for (let n = 0; n < 200; n++) expect(roll(arms, armsLocks, 'changeEffects', rng)[1]).toEqual(arms[1])
  })

  it('drops Custom Locks after the roll and keeps permanent ones', () => {
    const s = settle(arms, arms, ['custom', 'module', null], false)
    expect(s.locks).toEqual([null, 'module', null])
  })
})

describe('keep or revert', () => {
  it('keeps a new goal effect and explains why', () => {
    const before: Lines = [{ effect: 'crit_dmg', tier: 11 }, { effect: 'elem', tier: 11 }, null]
    const v = verdict(goals, before, arms)
    expect(v).toMatchObject({ keep: true, reason: 'more goal effects (1 → 2)' })
  })

  it('reverts when a goal effect is lost', () => {
    const after: Lines = [{ effect: 'def', tier: 4 }, { effect: 'elem', tier: 11 }, null]
    expect(verdict(goals, arms, after)).toMatchObject({ keep: false, reason: 'fewer goal effects (2 → 1)' })
  })

  it('prefers goal effects on lines 2–3', () => {
    const after: Lines = [{ effect: 'def', tier: 4 }, { effect: 'elem', tier: 11 }, { effect: 'atk', tier: 2 }]
    expect(verdict(goals, arms, after)).toMatchObject({ keep: true, reason: expect.stringContaining('lines 2–3') })
  })

  it('warns when keeping would throw away a Phase 11+ line that is not a goal', () => {
    const before: Lines = [{ effect: 'hit_rate', tier: 15 }, { effect: 'elem', tier: 11 }, null]
    const after: Lines = [{ effect: 'atk', tier: 3 }, { effect: 'elem', tier: 11 }, null]
    const v = verdict(goals, before, after)
    expect(v.keep).toBe(true)
    expect(v.losing).toEqual(['Hit Rate Phase 15 on line 1'])
  })
})

describe('auto-play', () => {
  it('finishes the piece, and costs the same as the engine for the same random numbers', () => {
    const start = { lines: arms, locks: armsLocks }
    for (const seed of [1, 2, 3]) {
      const a = autoPlay(goals, start, DEFAULT_STRATEGY, mulberry32(seed), 5000)
      const s = simulate(goals, start, DEFAULT_STRATEGY, mulberry32(seed))
      expect(a.done).toBe(true)
      expect(a.totals).toEqual({ rolls: s.rolls, modules: s.modules, customLocks: s.customLocks })
    }
  })

  it('stops after the requested number of rolls', () => {
    const r = autoPlay(goals, { lines: [null, null, null], locks: NONE }, DEFAULT_STRATEGY, mulberry32(4), 3)
    expect(r.totals.rolls).toBe(3)
  })
})
