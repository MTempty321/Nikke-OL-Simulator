import { EFFECTS } from '../data/effects.ts'
import { type LockKind, type LockKinds, type RollCost, rollCost } from './cost.ts'
import type { EffectId } from '../data/effects.ts'
import { activeGoals, assign, compareLines, type GoalSlot, type Goals, goalsPossible } from './goals.ts'
import { customLockValueInModules } from './income.ts'
import { hashString, mulberry32, type Rng } from './rng.ts'
import { changeEffects, type LockedMask, type Lines, rerollValues } from './roll.ts'

/**
 * Which matched lines get locked while still hunting for effects.
 * 'line3': only a match on line 3 (the rarest line to appear), the owner's own habit.
 */
export type LockPolicy = 'none' | 'line3' | 'lowLines' | 'all'
/** When to raise a matched line's Phase: once all effects are in ('end'), or right away ('immediate'). */
export type TierTiming = 'end' | 'immediate'
export type Material = 'module' | 'custom'

export interface Strategy {
  lockPolicy: LockPolicy
  tierTiming: TierTiming
  /** Lock material while hunting effects. */
  effectMaterial: Material
  /** Lock material while re-rolling values. */
  valueMaterial: Material
}

/** A piece as the player has it now. Only module locks persist between rolls. */
export interface PieceState {
  lines: Lines
  locks: LockKinds
}

export type Action = 'changeEffects' | 'rerollValues'

export interface Decision {
  action: Action
  /** Lock on each line for this roll. */
  locks: LockKinds
  /** Module locks placed in this step (one-time cost included in `cost`). */
  newModuleLocks: number
  cost: RollCost
}

/** Line 1 always gets an effect, so it's only worth locking there at Phase 11+ ("blue"/"black"). */
const LINE1_LOCK_TIER = 11

/**
 * The strategy's next move from this state, or null when the piece is done.
 * `goals` must be the active goals only.
 */
export function decide(goals: readonly GoalSlot[], state: PieceState, s: Strategy): Decision | null {
  const { lines } = state
  const a = assign(goals, lines)
  if (a.fullMatches === goals.length) return null

  const isMatched = (i: number) => a.goalOfLine[i] >= 0
  const isMet = (i: number) => isMatched(i) && lines[i]!.tier >= goals[a.goalOfLine[i]].minTier
  const desired: LockKind[] = [null, null, null]
  const lock = (i: number, m: Material) => {
    // A line that already has a permanent lock keeps it (already paid for).
    desired[i] = state.locks[i] === 'module' ? 'module' : m
  }

  let action: Action
  if (a.effectMatches === goals.length) {
    // Every goal effect is present: re-roll values, locking lines that already reach their Phase,
    // highest Phase first (a low lock adds +1 cost to every later roll).
    action = 'rerollValues'
    const met = [0, 1, 2].filter(isMet).sort((x, y) => lines[y]!.tier - lines[x]!.tier)
    for (const i of met.slice(0, 2)) lock(i, s.valueMaterial)
  } else {
    const eligible = (i: number) => {
      if (!isMatched(i) || s.lockPolicy === 'none') return false
      if (s.lockPolicy === 'line3') return i === 2
      if (s.lockPolicy === 'all' || i > 0) return true
      return lines[0]!.tier >= Math.max(LINE1_LOCK_TIER, goals[a.goalOfLine[0]].minTier)
    }
    const toLock = [0, 1, 2].filter(eligible)
    const needsPhase = toLock.filter((i) => !isMet(i))
    if (s.tierTiming === 'immediate' && needsPhase.length > 0) {
      // Raise matched lines to their target Phase before hunting the next effect.
      action = 'rerollValues'
      for (const i of toLock.filter(isMet)) lock(i, s.effectMaterial)
    } else {
      action = 'changeEffects'
      for (const i of toLock) lock(i, s.effectMaterial)
    }
  }

  const locks = desired as unknown as LockKinds
  const newModuleLocks = desired.filter((k, i) => k === 'module' && state.locks[i] !== 'module').length
  return { action, locks, newModuleLocks, cost: rollCost(locks, newModuleLocks) }
}

export interface TrialResult {
  modules: number
  customLocks: number
  rolls: number
  /** True if the roll cap was hit before finishing. */
  capped: boolean
  /** Where the piece ended up. */
  final: PieceState
}

export const MAX_ROLLS_PER_TRIAL = 5000

/** Play one piece to completion with a strategy. After each roll, keep the result only if better. */
/** `optional`: nice-to-have effects, used only to break keep-or-revert ties. */
export function simulate(goals: readonly GoalSlot[], start: PieceState, s: Strategy, rng: Rng, optional: readonly EffectId[] = []): TrialResult {
  let lines = start.lines
  let locks: LockKinds = start.locks.map((k) => (k === 'module' ? 'module' : null)) as unknown as LockKinds
  let modules = 0
  let customLocks = 0
  for (let rolls = 0; rolls < MAX_ROLLS_PER_TRIAL; rolls++) {
    const d = decide(goals, { lines, locks }, s)
    if (!d) return { modules, customLocks, rolls, capped: false, final: { lines, locks } }
    modules += d.cost.modules
    customLocks += d.cost.customLocks
    const mask = d.locks.map((k) => k !== null) as unknown as LockedMask
    const cand = d.action === 'changeEffects' ? changeEffects(lines, mask, rng) : rerollValues(lines, mask, rng)
    if (compareLines(goals, cand, lines, optional) > 0) lines = cand
    locks = d.locks.map((k) => (k === 'module' ? 'module' : null)) as unknown as LockKinds
  }
  return { modules, customLocks, rolls: MAX_ROLLS_PER_TRIAL, capped: true, final: { lines, locks } }
}

export interface StrategyResult {
  strategy: Strategy
  label: string
  /** Within noise of the cheapest strategy (see EQUIVALENT_MARGIN). */
  equivalent: boolean
  meanModules: number
  meanCustomLocks: number
  meanRolls: number
  /** modules + customLocks × customLockValue; used for ranking. */
  meanWeighted: number
  /** Custom Modules needed to finish with 50% / 75% / 90% luck. */
  modulesP50: number
  modulesP75: number
  modulesP90: number
  customLocksP90: number
  /** Share of trials that hit the roll cap (should be ~0). */
  cappedRate: number
}

export interface OptimizeOptions {
  /** Allow strategies that use Custom Locks. Default true. */
  allowCustomLocks?: boolean
  /** Trials per strategy. Default 2000. */
  trials?: number
  /** Custom Modules one Custom Lock is worth when ranking. Default: Stage 9 income ratio (≈0.234). */
  customLockValue?: number
  /** Nice-to-have effects: never locked, only break keep-or-revert ties. */
  optional?: readonly EffectId[]
}

export type Recommendation =
  | { status: 'noGoals' }
  | { status: 'impossible'; reason: string }
  | { status: 'done' }
  | {
      status: 'plan'
      best: StrategyResult
      /** All strategies, cheapest first. */
      strategies: StrategyResult[]
      next: Decision
      nextSteps: string[]
      plan: string[]
    }

/** `phaseGoals`: whether any goal has a minimum Phase (otherwise Phase wording is left out). */
export function strategyLabel(s: Strategy, phaseGoals = true, valuesOnly = false): string {
  if (valuesOnly)
    return `Reroll Values only; lock lines that reach their Phase with ${s.valueMaterial === 'module' ? 'modules' : 'Custom Locks'}`
  const lockText = {
    none: 'No locks while hunting effects',
    line3: 'Lock a match on line 3 only',
    lowLines: 'Lock matches on lines 2–3 (line 1 only at Phase 11+)',
    all: 'Lock every match',
  }[s.lockPolicy]
  const tierText = s.tierTiming === 'end' ? 'fix Phases last' : 'fix Phases as you go'
  const mat = (m: Material) => (m === 'module' ? 'modules' : 'Custom Locks')
  const matText =
    s.lockPolicy === 'none'
      ? `value locks: ${mat(s.valueMaterial)}`
      : s.effectMaterial === s.valueMaterial
        ? `locks: ${mat(s.effectMaterial)}`
        : `effect locks: ${mat(s.effectMaterial)}, value locks: ${mat(s.valueMaterial)}`
  if (phaseGoals) return `${lockText}; ${tierText}; ${matText}`
  return s.lockPolicy === 'none' ? 'No locks' : `${lockText}; locks: ${mat(s.effectMaterial)}`
}

/**
 * All strategies worth comparing for these goals (duplicates removed).
 * `effectsComplete`: every goal effect is already on the piece, so only Reroll Values will be used
 * (it never changes effects) and only the value-lock material matters.
 */
export function candidateStrategies(goals: readonly GoalSlot[], allowCustom: boolean, effectsComplete = false): Strategy[] {
  if (effectsComplete) {
    const base: Strategy = { lockPolicy: 'lowLines', tierTiming: 'end', effectMaterial: 'module', valueMaterial: 'module' }
    return allowCustom ? [base, { ...base, valueMaterial: 'custom' }] : [base]
  }
  const hasPhaseGoal = goals.some((g) => g.minTier > 1)
  const timings: TierTiming[] = hasPhaseGoal ? ['end', 'immediate'] : ['end']
  const materials: Material[] = allowCustom ? ['module', 'custom'] : ['module']
  // Value locks are only used when a goal has a minimum Phase.
  const valueMaterials: Material[] = hasPhaseGoal ? materials : ['module']
  const out: Strategy[] = []
  const seen = new Set<string>()
  for (const lockPolicy of ['none', 'line3', 'lowLines', 'all'] as const)
    for (const tierTiming of timings)
      for (const effectMaterial of materials)
        for (const valueMaterial of valueMaterials) {
          // With no effect locks, the effect material is irrelevant; immediate timing only applies to locked lines.
          const s: Strategy = {
            lockPolicy,
            tierTiming: lockPolicy === 'none' ? 'end' : tierTiming,
            effectMaterial: lockPolicy === 'none' ? 'module' : effectMaterial,
            valueMaterial,
          }
          const key = JSON.stringify(s)
          if (seen.has(key)) continue
          seen.add(key)
          out.push(s)
        }
  return out
}

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
}

export function evaluateStrategy(
  goals: readonly GoalSlot[],
  start: PieceState,
  s: Strategy,
  trials: number,
  customLockValue: number,
  seed: number,
  optional: readonly EffectId[] = [],
): StrategyResult {
  const rng = mulberry32(seed)
  const modules: number[] = []
  const locks: number[] = []
  let rolls = 0
  let capped = 0
  for (let t = 0; t < trials; t++) {
    const r = simulate(goals, start, s, rng, optional)
    modules.push(r.modules)
    locks.push(r.customLocks)
    rolls += r.rolls
    if (r.capped) capped++
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  const meanModules = mean(modules)
  const meanCustomLocks = mean(locks)
  modules.sort((a, b) => a - b)
  locks.sort((a, b) => a - b)
  return {
    strategy: s,
    label: strategyLabel(s, goals.some((g) => g.minTier > 1), assign(goals, start.lines).effectMatches === goals.length),
    equivalent: false,
    meanModules,
    meanCustomLocks,
    meanRolls: rolls / trials,
    meanWeighted: meanModules + meanCustomLocks * customLockValue,
    modulesP50: percentile(modules, 0.5),
    modulesP75: percentile(modules, 0.75),
    modulesP90: percentile(modules, 0.9),
    customLocksP90: percentile(locks, 0.9),
    cappedRate: capped / trials,
  }
}

/**
 * Strategies whose average weighted cost is within this share (+0.5 module) of the cheapest are
 * treated as ties: Monte Carlo noise at the default trial count is about ±2%.
 */
export const EQUIVALENT_MARGIN = 0.03

function simplicity(s: Strategy): number {
  const policy = { lowLines: 0, line3: 1, all: 2, none: 3 }[s.lockPolicy]
  const usesCustom = s.effectMaterial === 'custom' || s.valueMaterial === 'custom' ? 1 : 0
  return policy * 4 + (s.tierTiming === 'end' ? 0 : 2) + usesCustom
}

function normalizeState(state: PieceState): PieceState {
  return { lines: state.lines, locks: state.locks.map((k) => (k === 'module' ? 'module' : null)) as unknown as LockKinds }
}

/** Recommend how to re-roll one piece toward its goals. Deterministic for the same inputs. */
export function recommend(goalsIn: Goals, stateIn: PieceState, opts: OptimizeOptions = {}): Recommendation {
  const goals = activeGoals(goalsIn)
  if (goals.length === 0) return { status: 'noGoals' }
  if (!goalsPossible(goals))
    return { status: 'impossible', reason: 'Each goal needs its own effect, and a piece cannot hold the same effect twice.' }
  const state = normalizeState(stateIn)
  const a = assign(goals, state.lines)
  if (a.fullMatches === goals.length) return { status: 'done' }

  const trials = opts.trials ?? 2000
  const clValue = opts.customLockValue ?? customLockValueInModules()
  const baseSeed = hashString(JSON.stringify([goals, state]))
  const strategies = candidateStrategies(goals, opts.allowCustomLocks ?? true, a.effectMatches === goals.length)
    .map((s) => evaluateStrategy(goals, state, s, trials, clValue, baseSeed ^ hashString(JSON.stringify(s)), opts.optional ?? []))
    .sort((x, y) => x.meanWeighted - y.meanWeighted)
  const cutoff = strategies[0].meanWeighted * (1 + EQUIVALENT_MARGIN) + 0.5
  for (const s of strategies) s.equivalent = s.meanWeighted <= cutoff
  // Among near-ties, recommend the simplest: fewest Custom Locks, then Prydwen's preferred policy.
  const best = strategies
    .filter((s) => s.equivalent)
    .sort((x, y) => x.meanCustomLocks - y.meanCustomLocks || simplicity(x.strategy) - simplicity(y.strategy))[0]
  return { status: 'plan', best, strategies, ...describeStrategy(goalsIn, stateIn, best.strategy) }
}

/** Next roll and overall plan for a chosen strategy (e.g. one picked by the unit planner). Piece must not be done. */
export function describeStrategy(goalsIn: Goals, stateIn: PieceState, s: Strategy): { next: Decision; nextSteps: string[]; plan: string[] } {
  const goals = activeGoals(goalsIn)
  const state = normalizeState(stateIn)
  const next = decide(goals, state, s)!
  return {
    next,
    nextSteps: describeNext(goals, state, next),
    plan: describePlan(goals, s, assign(goals, state.lines).effectMatches === goals.length),
  }
}

// ---------- Plain-language text ----------

const lineName = (i: number) => `line ${i + 1}`

function goalText(g: GoalSlot): string {
  const names = g.effects.map((e) => EFFECTS[e].short).join(' or ')
  return g.minTier > 1 ? `${names} (Phase ${g.minTier}+)` : names
}

/** Instructions for the very next roll. Custom Locks are listed before new module locks (cheaper order). */
export function describeNext(goals: readonly GoalSlot[], state: PieceState, d: Decision): string[] {
  const out: string[] = []
  const lineLabel = (i: number) => {
    const l = state.lines[i]
    return l ? `${lineName(i)} (${EFFECTS[l.effect].short} Phase ${l.tier})` : lineName(i)
  }
  const customLines = [0, 1, 2].filter((i) => d.locks[i] === 'custom')
  const newModule = [0, 1, 2].filter((i) => d.locks[i] === 'module' && state.locks[i] !== 'module')
  const keptModule = [0, 1, 2].filter((i) => d.locks[i] === 'module' && state.locks[i] === 'module')
  const dropped = [0, 1, 2].filter((i) => state.locks[i] === 'module' && d.locks[i] !== 'module')
  for (const i of dropped) out.push(`Unlock ${lineLabel(i)}.`)
  for (const i of keptModule) out.push(`Keep ${lineLabel(i)} locked.`)
  for (const i of customLines) out.push(`Lock ${lineLabel(i)} with Custom Locks.`)
  for (const i of newModule) out.push(`Lock ${lineLabel(i)} with Custom Modules (permanent).`)
  if (customLines.length > 0 && newModule.length > 0)
    out.push('Place the Custom Lock before the module lock: it keeps the Custom Lock at the cheaper price.')
  const cost = `${d.cost.modules} Custom Module${d.cost.modules === 1 ? '' : 's'}` +
    (d.cost.customLocks ? ` + ${d.cost.customLocks} Custom Locks` : '')
  if (d.action === 'changeEffects') {
    const missing = goals.filter((_, gi) => !assign(goals, state.lines).goalOfLine.includes(gi)).map(goalText)
    out.push(`Press Change Effects (${cost}), looking for ${missing.join(', ')}.`)
    out.push('Keep the new result only if it has more goal effects, or the same number with more of them on lines 2–3. Otherwise revert.')
  } else {
    out.push(`Press Reroll Values (${cost}).`)
    out.push(
      'Keep the new result only if more lines reach their target Phase. Otherwise revert, except: if a line that is still short moved into Phase 1–5 from Phase 6–10, keep that (a re-roll can never repeat the current Phase, and Phase 1–5 are the most common results, so this makes the next roll slightly likelier to hit).',
    )
  }
  return out
}

/** The overall approach for a strategy, as a short list. */
export function describePlan(goals: readonly GoalSlot[], s: Strategy, valuesOnly = false): string[] {
  const mat = (m: Material) => (m === 'module' ? 'Custom Modules (permanent lock)' : 'Custom Locks (paid every roll)')
  const out = [`Goals: ${goals.map(goalText).join(' · ')}`]
  if (valuesOnly) {
    out.push(
      `All goal effects are already on the piece, so only use Reroll Values. Lock each line as it reaches its target Phase (highest first) with ${mat(s.valueMaterial)}; that line then stops changing.`,
    )
    return out
  }
  if (s.lockPolicy === 'none')
    out.push('Use Change Effects without locking until every goal effect is on the piece at once.')
  else if (s.lockPolicy === 'line3')
    out.push(
      `Use Change Effects. When a goal effect lands on line 3, lock it with ${mat(s.effectMaterial)}. ` +
        'Leave lines 1 and 2 unlocked: they appear more often, so goal effects there are easier to roll again.',
    )
  else if (s.lockPolicy === 'lowLines')
    out.push(
      `Use Change Effects. When a goal effect lands on line 2 or 3, lock it with ${mat(s.effectMaterial)}. ` +
        'Leave line 1 unlocked unless it rolls Phase 11+, since line 1 always gets an effect and is the cheapest to re-roll.',
    )
  else out.push(`Use Change Effects and lock every goal effect as it appears, with ${mat(s.effectMaterial)}.`)
  if (goals.some((g) => g.minTier > 1)) {
    if (s.tierTiming === 'immediate' && s.lockPolicy !== 'none')
      out.push('Before hunting the next effect, use Reroll Values until each locked goal line reaches its target Phase.')
    out.push(
      `Once all goal effects are in, use Reroll Values; lock lines as they reach their target Phase (highest first) with ${mat(s.valueMaterial)}.`,
    )
  }
  return out
}
