/**
 * One roll at a time, for the Simulator: what the strategy advises next, what a roll costs, and
 * whether to keep or revert the result. Practice mode rolls with the real odds; Live mode takes the
 * result the player typed in. The strategy is chosen once (by recommend()) and then followed as a
 * fixed policy, which is exactly what the Monte Carlo priced, so advice is instant.
 */
import { EFFECTS } from '../data/effects.ts'
import { type LockKind, type LockKinds, type RollCost, rollCost } from './cost.ts'
import type { EffectId } from '../data/effects.ts'
import { activeGoals, assign, compareAssignment, fillerScore, type GoalSlot, type Goals } from './goals.ts'
import { type Action, type Decision, decide, describeNext, type PieceState, type Strategy } from './optimize.ts'
import type { Rng } from './rng.ts'
import { changeEffects, type LockedMask, type Lines, rerollValues } from './roll.ts'

/** Used when there is no plan to copy a strategy from (e.g. practising on an empty piece). */
export const DEFAULT_STRATEGY: Strategy = { lockPolicy: 'lowLines', tierTiming: 'end', effectMaterial: 'module', valueMaterial: 'module' }

/** Only permanent (module) locks stay on a piece between rolls. */
export const persistentLocks = (locks: LockKinds): LockKinds =>
  locks.map((k) => (k === 'module' ? 'module' : null)) as unknown as LockKinds

export interface Advice {
  /** Null when every goal is met. */
  decision: Decision | null
  steps: string[]
}

export function advise(goalsIn: Goals, state: PieceState, strategy: Strategy): Advice {
  const goals = activeGoals(goalsIn)
  if (goals.length === 0) return { decision: null, steps: [] }
  const s = { lines: state.lines, locks: persistentLocks(state.locks) }
  const decision = decide(goals, s, strategy)
  return { decision, steps: decision ? describeNext(goals, s, decision) : [] }
}

/** Why a chosen set of locks + action can't be used, or null when it can. */
export function rollProblem(lines: Lines, locks: LockKinds, action: Action): string | null {
  if (locks.some((k, i) => k !== null && !lines[i])) return "An empty line can't be locked."
  if (locks.filter((k) => k !== null).length > 2) return 'At most 2 lines can be locked.'
  if (action === 'rerollValues' && !lines.some((l, i) => l && !locks[i])) return 'Reroll Values needs an unlocked line that has an effect.'
  return null
}

/** Cost of rolling with `locks` from `state` (new permanent locks pay their one-time price). */
export function costOf(state: PieceState, locks: LockKinds): RollCost {
  const newModuleLocks = locks.filter((k, i) => k === 'module' && state.locks[i] !== 'module').length
  return rollCost(locks, newModuleLocks)
}

export function roll(lines: Lines, locks: LockKinds, action: Action, rng: Rng): Lines {
  const mask = locks.map((k) => k !== null) as unknown as LockedMask
  return action === 'changeEffects' ? changeEffects(lines, mask, rng) : rerollValues(lines, mask, rng)
}

export interface Verdict {
  keep: boolean
  reason: string
  /** Valuable lines (Phase 11+, not a goal) that keeping would throw away. */
  losing: string[]
}

/** The keep-or-revert rule from the engine, explained. */
export function verdict(goalsIn: Goals, before: Lines, after: Lines, optional: readonly EffectId[] = []): Verdict {
  const goals: GoalSlot[] = activeGoals(goalsIn)
  const a = assign(goals, after)
  const b = assign(goals, before)
  const fb = fillerScore(goals, before, optional)
  const fa = fillerScore(goals, after, optional)
  const c = compareAssignment(a, b) || fa - fb
  let reason: string
  if (a.effectMatches !== b.effectMatches)
    reason = `${a.effectMatches > b.effectMatches ? 'more' : 'fewer'} goal effects (${b.effectMatches} → ${a.effectMatches})`
  else if (a.lowLineMatches !== b.lowLineMatches)
    reason = `same number of goal effects, but ${a.lowLineMatches > b.lowLineMatches ? 'more' : 'fewer'} of them on lines 2–3`
  else if (a.fullMatches !== b.fullMatches)
    reason = `${a.fullMatches > b.fullMatches ? 'more' : 'fewer'} lines at their target Phase (${b.fullMatches} → ${a.fullMatches})`
  else if (a.metTierSum !== b.metTierSum) reason = `finished lines got a ${a.metTierSum > b.metTierSum ? 'higher' : 'lower'} Phase`
  else if (a.unmetExcludedOdds !== b.unmetExcludedOdds)
    reason =
      a.unmetExcludedOdds > b.unmetExcludedOdds
        ? 'a line that is still short moved into Phase 1–5, which gives slightly better odds next roll'
        : 'a line that is still short moved out of Phase 1–5, which gives slightly worse odds next roll'
  else if (fa !== fb)
    reason = fa > fb ? 'same goal progress, but better nice-to-have lines' : 'same goal progress, but worse nice-to-have lines'
  else reason = 'no better than before, so either choice is fine'

  const losing: string[] = []
  before.forEach((l, i) => {
    if (!l || l.tier < 11 || b.goalOfLine[i] >= 0) return
    const kept = after.some((x) => x && x.effect === l.effect && x.tier >= l.tier)
    if (!kept) losing.push(`${EFFECTS[l.effect].short} Phase ${l.tier} on line ${i + 1}`)
  })
  return { keep: c > 0, reason, losing }
}

export interface Totals {
  rolls: number
  modules: number
  customLocks: number
}

export const NO_TOTALS: Totals = { rolls: 0, modules: 0, customLocks: 0 }

export const addCost = (t: Totals, c: RollCost): Totals => ({
  rolls: t.rolls + 1,
  modules: t.modules + c.modules,
  customLocks: t.customLocks + c.customLocks,
})

/** The piece after keeping or reverting: Custom Locks are used up, permanent locks stay. */
export function settle(before: Lines, after: Lines, locks: LockKinds, keep: boolean): PieceState {
  return { lines: keep ? after : before, locks: persistentLocks(locks) }
}

/**
 * Practice helper: follow the advice and the keep-or-revert rule for up to `maxRolls` rolls,
 * stopping early when every goal is met.
 */
export function autoPlay(
  goals: Goals,
  start: PieceState,
  strategy: Strategy,
  rng: Rng,
  maxRolls: number,
  optional: readonly EffectId[] = [],
): { state: PieceState; totals: Totals; done: boolean } {
  let state = { lines: start.lines, locks: persistentLocks(start.locks) }
  let totals = NO_TOTALS
  for (let n = 0; n < maxRolls; n++) {
    const { decision } = advise(goals, state, strategy)
    if (!decision) return { state, totals, done: true }
    totals = addCost(totals, decision.cost)
    const cand = roll(state.lines, decision.locks, decision.action, rng)
    state = settle(state.lines, cand, decision.locks, verdict(goals, state.lines, cand, optional).keep)
  }
  return { state, totals, done: advise(goals, state, strategy).decision === null }
}

export type { LockKind }
