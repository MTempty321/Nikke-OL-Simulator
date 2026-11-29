import { describe, expect, it } from 'vitest'
import { EFFECT_IDS, EFFECTS, type EffectId } from '../data/effects'
import { LINE_ACTIVATION } from '../data/rules'
import type { LockKinds } from './cost'
import { assign, type GoalSlot, goalsPossible } from './goals'
import { decide, evaluateStrategy, type PieceState, recommend, type Strategy } from './optimize'
import type { Lines } from './roll'

const NO_LOCK: LockKinds = [null, null, null]
const empty: PieceState = { lines: [null, null, null], locks: NO_LOCK }
const goal = (effects: EffectId[], minTier = 1): GoalSlot => ({ effects, minTier })
const none: Strategy = { lockPolicy: 'none', tierTiming: 'end', effectMaterial: 'module', valueMaterial: 'module' }
const lowLines: Strategy = { ...none, lockPolicy: 'lowLines' }

/** Exact chance that one Change Effects roll (no locks) puts `target` on some line. */
function exactChanceAppears(target: EffectId): number {
  const rec = (line: number, taken: Set<EffectId>): number => {
    // Returns P(target never appears on lines line..3).
    if (line === 3) return 1
    const pool = EFFECT_IDS.filter((e) => !taken.has(e))
    const total = pool.reduce((s, e) => s + EFFECTS[e].appearRate, 0)
    let pNo = (1 - LINE_ACTIVATION[line]) * rec(line + 1, taken)
    for (const e of pool) {
      if (e === target) continue
      const p = LINE_ACTIVATION[line] * (EFFECTS[e].appearRate / total)
      pNo += p * rec(line + 1, new Set([...taken, e]))
    }
    return pNo
  }
  return 1 - rec(0, new Set())
}

describe('goal matching', () => {
  it('rejects goals that need the same single effect twice', () => {
    expect(goalsPossible([goal(['atk']), goal(['atk'])])).toBe(false)
    expect(goalsPossible([goal(['atk', 'elem']), goal(['atk'])])).toBe(true)
  })

  it('assigns lines to goals and prefers matches on lines 2–3', () => {
    const lines: Lines = [{ effect: 'atk', tier: 3 }, null, { effect: 'elem', tier: 9 }]
    const a = assign([goal(['atk', 'elem'])], lines)
    expect(a.effectMatches).toBe(1)
    expect(a.goalOfLine).toEqual([-1, -1, 0])
  })
})

describe('recommend: special cases', () => {
  it('reports no goals', () => {
    expect(recommend([goal([])], empty).status).toBe('noGoals')
  })
  it('reports impossible goals', () => {
    expect(recommend([goal(['atk']), goal(['atk'])], empty).status).toBe('impossible')
  })
  it('a finished piece needs nothing', () => {
    const state: PieceState = { lines: [{ effect: 'atk', tier: 9 }, { effect: 'elem', tier: 12 }, null], locks: NO_LOCK }
    expect(recommend([goal(['elem'], 8), goal(['atk'], 8)], state).status).toBe('done')
  })
})

describe('simulation matches exact math', () => {
  it.each(['max_ammo', 'atk'] as EffectId[])('one goal (%s), no locks: cost = 1 ÷ chance it appears', (e) => {
    const p = exactChanceAppears(e)
    const r = evaluateStrategy([goal([e])], empty, none, 20_000, 0.234, 123)
    expect(Math.abs(r.meanModules - 1 / p) / (1 / p)).toBeLessThan(0.02)
    expect(r.meanCustomLocks).toBe(0)
  })

  it("owner's Torso: values only, 2 lines met, 1 line at Phase 5 → 5 + 3 × 0.88 ÷ 0.05 modules", () => {
    // Lock the 2 met lines (2 + 3 modules once), then each Reroll Values costs 3 and hits Phase 11+
    // with chance 5% ÷ 88% (Phase 5 can't repeat; reverting keeps the line on a 12% Phase).
    const state: PieceState = {
      lines: [{ effect: 'elem', tier: 11 }, { effect: 'max_ammo', tier: 5 }, { effect: 'atk', tier: 12 }],
      locks: NO_LOCK,
    }
    const goals = [goal(['elem'], 11), goal(['max_ammo'], 11), goal(['atk'], 11)]
    const expected = 5 + (3 * 0.88) / 0.05
    const r = evaluateStrategy(goals, state, lowLines, 20_000, 0.234, 7)
    expect(Math.abs(r.meanModules - expected) / expected).toBeLessThan(0.03)
  })

  it('a minimum Phase makes it more expensive', () => {
    const easy = evaluateStrategy([goal(['atk'])], empty, none, 5000, 0.234, 1)
    const hard = evaluateStrategy([goal(['atk'], 11)], empty, none, 5000, 0.234, 1)
    expect(hard.meanModules).toBeGreaterThan(easy.meanModules * 1.5)
  })
})

describe('recommend', () => {
  const goals = [goal(['elem'], 8), goal(['atk'], 8)]

  it('is deterministic for the same input', () => {
    const a = recommend(goals, empty, { trials: 300 })
    const b = recommend(goals, empty, { trials: 300 })
    expect(a).toEqual(b)
  })

  it('ranks strategies cheapest first and never hits the roll cap', () => {
    const r = recommend(goals, empty, { trials: 300 })
    if (r.status !== 'plan') throw new Error(r.status)
    for (let i = 1; i < r.strategies.length; i++)
      expect(r.strategies[i].meanWeighted).toBeGreaterThanOrEqual(r.strategies[i - 1].meanWeighted)
    for (const s of r.strategies) expect(s.cappedRate).toBe(0)
    expect(r.best.modulesP90).toBeGreaterThanOrEqual(r.best.modulesP50)
  })

  it('without Custom Locks allowed, no strategy spends them', () => {
    const r = recommend(goals, empty, { trials: 200, allowCustomLocks: false })
    if (r.status !== 'plan') throw new Error(r.status)
    for (const s of r.strategies) expect(s.meanCustomLocks).toBe(0)
  })

  it('among near-ties it recommends the simplest strategy (Prydwen: lock lines 2–3, modules only)', () => {
    const state: PieceState = { lines: [{ effect: 'crit_rate', tier: 2 }, null, { effect: 'atk', tier: 9 }], locks: NO_LOCK }
    const r = recommend(goals, state, { trials: 1000 })
    if (r.status !== 'plan') throw new Error(r.status)
    expect(r.best.equivalent).toBe(true)
    expect(r.best.strategy).toEqual({ lockPolicy: 'lowLines', tierTiming: 'end', effectMaterial: 'module', valueMaterial: 'module' })
    expect(r.next.locks).toEqual([null, null, 'module'])
  })

  it('first step on an empty piece is Change Effects with no locks', () => {
    const r = recommend(goals, empty, { trials: 200 })
    if (r.status !== 'plan') throw new Error(r.status)
    expect(r.next.action).toBe('changeEffects')
    expect(r.next.locks).toEqual([null, null, null])
    expect(r.next.cost).toEqual({ modules: 1, customLocks: 0 })
  })
})

describe('decide (policy rules)', () => {
  const goals = [goal(['elem'], 8), goal(['atk'], 8)]

  it('lowLines does not lock a low-Phase line 1 match, but does lock a line 2–3 match', () => {
    const d1 = decide(goals, { lines: [{ effect: 'atk', tier: 3 }, null, null], locks: NO_LOCK }, lowLines)!
    expect(d1.locks).toEqual([null, null, null])
    const d3 = decide(goals, { lines: [{ effect: 'hit_rate', tier: 3 }, null, { effect: 'atk', tier: 9 }], locks: NO_LOCK }, lowLines)!
    expect(d3.action).toBe('changeEffects')
    expect(d3.locks).toEqual([null, null, 'module'])
    expect(d3.cost).toEqual({ modules: 2 + 2, customLocks: 0 }) // re-roll 2 + one-time lock 2
  })

  it('line3 locks only a line 3 match, even a Phase 11+ line 1 or a line 2 match', () => {
    const line3: Strategy = { ...none, lockPolicy: 'line3' }
    const d = decide(goals, { lines: [{ effect: 'atk', tier: 12 }, { effect: 'elem', tier: 4 }, null], locks: NO_LOCK }, line3)
    // Both goal effects are in, so this is the values phase; only line 1 meets its Phase.
    expect(d!.action).toBe('rerollValues')
    const goals3 = [goal(['elem']), goal(['atk']), goal(['crit_dmg'])]
    const d2 = decide(goals3, { lines: [{ effect: 'atk', tier: 12 }, { effect: 'elem', tier: 4 }, null], locks: NO_LOCK }, line3)!
    expect(d2.action).toBe('changeEffects')
    expect(d2.locks).toEqual([null, null, null])
    const d3 = decide(goals3, { lines: [{ effect: 'hit_rate', tier: 3 }, { effect: 'elem', tier: 4 }, { effect: 'atk', tier: 2 }], locks: NO_LOCK }, line3)!
    expect(d3.locks).toEqual([null, null, 'module'])
  })

  it('lowLines locks line 1 at Phase 11+', () => {
    const d = decide(goals, { lines: [{ effect: 'atk', tier: 12 }, null, null], locks: NO_LOCK }, lowLines)!
    expect(d.locks).toEqual(['module', null, null])
  })

  it('an existing permanent lock is not paid again', () => {
    const d = decide(goals, { lines: [null, null, { effect: 'atk', tier: 9 }], locks: [null, null, 'module'] }, lowLines)!
    expect(d.newModuleLocks).toBe(0)
    expect(d.cost).toEqual({ modules: 2, customLocks: 0 })
  })

  it('with all effects in, re-rolls values and locks lines that reached their Phase', () => {
    const state: PieceState = { lines: [{ effect: 'elem', tier: 3 }, null, { effect: 'atk', tier: 10 }], locks: NO_LOCK }
    const d = decide(goals, state, { ...lowLines, valueMaterial: 'custom' })!
    expect(d.action).toBe('rerollValues')
    expect(d.locks).toEqual([null, null, 'custom'])
    expect(d.cost).toEqual({ modules: 2, customLocks: 20 })
  })

  it('immediate timing raises a locked line to its Phase before hunting the next effect', () => {
    const state: PieceState = { lines: [null, { effect: 'atk', tier: 2 }, null], locks: NO_LOCK }
    const d = decide(goals, state, { ...lowLines, tierTiming: 'immediate' })!
    expect(d.action).toBe('rerollValues')
    expect(d.locks).toEqual([null, null, null])
  })

  it('next-step text puts the Custom Lock before the new module lock', () => {
    const goals3 = [goal(['elem']), goal(['atk']), goal(['crit_dmg'])]
    const state: PieceState = {
      lines: [{ effect: 'def', tier: 1 }, { effect: 'atk', tier: 5 }, { effect: 'elem', tier: 5 }],
      locks: NO_LOCK,
    }
    const r = recommend(goals3, state, { trials: 200 })
    if (r.status !== 'plan') throw new Error(r.status)
    const text = r.nextSteps.join('\n')
    if (r.next.locks.includes('custom') && r.next.newModuleLocks > 0)
      expect(text.indexOf('Custom Locks.')).toBeLessThan(text.indexOf('Custom Modules (permanent)'))
    expect(text).toMatch(/Press (Change Effects|Reroll Values)/)
  })
})
