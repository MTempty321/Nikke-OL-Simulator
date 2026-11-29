import type { EffectId } from '../data/effects.ts'
import { LINE_COUNT, TIER_ODDS } from '../data/rules.ts'
import type { Lines } from './roll.ts'

/** One goal slot on a piece: any of `effects` is acceptable, at Phase `minTier` or higher. */
export interface GoalSlot {
  effects: readonly EffectId[]
  minTier: number
}

/** Goal slots for a piece. Slots with no effects are inactive. */
export type Goals = readonly GoalSlot[]

export function activeGoals(goals: Goals): GoalSlot[] {
  return goals.filter((g) => g.effects.length > 0)
}

/** How the piece's lines currently line up with the goals. */
export interface Assignment {
  /** For each line, the index (into the active goals) it satisfies, or -1. */
  goalOfLine: readonly [number, number, number]
  /** Goals whose effect is present on some line (any tier). */
  effectMatches: number
  /** Goals that are met: effect present AND tier ≥ minTier. */
  fullMatches: number
  /** Matched goals sitting on line 2 or 3 (the lines worth locking). */
  lowLineMatches: number
  /** Sum of tiers on lines that meet their goal: higher is better for the player (tie-breaker). */
  metTierSum: number
  /**
   * Sum of the base odds of the current tier on matched lines that are still BELOW target. Because
   * a re-roll can't return the same tier (Sep 17 rule), sitting on a common tier (Phase 1–5, 12%)
   * makes the next roll slightly likelier to hit Phase 11+ than sitting on Phase 6–10 (7%).
   * Higher is better; it's the last tie-breaker for keep-or-revert.
   */
  unmetExcludedOdds: number
}

/**
 * Best way to assign lines to (active) goals, each line to at most one goal and vice versa.
 * Maximises, in order: effect matches, matches on lines 2/3, met goals, met tiers, unmet-tier odds.
 * Brute force over 4^3 options, which is cheap.
 */
export function assign(goals: readonly GoalSlot[], lines: Lines): Assignment {
  let best: Assignment | null = null
  const n = goals.length
  const choice = [-1, -1, -1]
  const consider = () => {
    let effectMatches = 0
    let fullMatches = 0
    let lowLineMatches = 0
    let metTierSum = 0
    let unmetExcludedOdds = 0
    for (let i = 0; i < LINE_COUNT; i++) {
      const g = choice[i]
      if (g < 0) continue
      const line = lines[i]!
      effectMatches++
      if (i > 0) lowLineMatches++
      if (line.tier >= goals[g].minTier) {
        fullMatches++
        metTierSum += line.tier
      } else unmetExcludedOdds += TIER_ODDS[line.tier - 1]
    }
    const cand: Assignment = {
      goalOfLine: [choice[0], choice[1], choice[2]],
      effectMatches,
      fullMatches,
      lowLineMatches,
      metTierSum,
      unmetExcludedOdds,
    }
    if (!best || compareAssignment(cand, best) > 0) best = cand
  }
  const rec = (i: number, used: number) => {
    if (i === LINE_COUNT) return consider()
    choice[i] = -1
    rec(i + 1, used)
    const line = lines[i]
    if (!line) return
    for (let g = 0; g < n; g++) {
      if (used & (1 << g)) continue
      if (!goals[g].effects.includes(line.effect)) continue
      choice[i] = g
      rec(i + 1, used | (1 << g))
    }
    choice[i] = -1
  }
  rec(0, 0)
  return best!
}

/** Positive if `a` is a better state than `b` (used for keep-or-revert after a roll). */
export function compareAssignment(a: Assignment, b: Assignment): number {
  return (
    a.effectMatches - b.effectMatches ||
    a.lowLineMatches - b.lowLineMatches ||
    a.fullMatches - b.fullMatches ||
    a.metTierSum - b.metTierSum ||
    a.unmetExcludedOdds - b.unmetExcludedOdds
  )
}

/**
 * Can the goals ever be met together? Every active goal needs its own distinct effect
 * (a piece can't hold the same effect twice).
 */
export function goalsPossible(goals: readonly GoalSlot[]): boolean {
  if (goals.length > LINE_COUNT) return false
  const rec = (g: number, used: Set<EffectId>): boolean => {
    if (g === goals.length) return true
    for (const e of goals[g].effects) {
      if (used.has(e)) continue
      used.add(e)
      if (rec(g + 1, used)) return true
      used.delete(e)
    }
    return false
  }
  return rec(0, new Set())
}

/**
 * Score for "nice to have" lines: lines not used by a goal whose effect is in `optional` (more is
 * better, then higher Phases). Only ever used as the LAST tie-breaker for keep-or-revert, so it can
 * never make a plan more expensive. Optional lines are never locked.
 */
export function fillerScore(goals: readonly GoalSlot[], lines: Lines, optional: readonly EffectId[] = []): number {
  if (optional.length === 0) return 0
  const a = assign(goals, lines)
  let score = 0
  lines.forEach((l, i) => {
    if (l && a.goalOfLine[i] < 0 && optional.includes(l.effect)) score += 100 + l.tier
  })
  return score
}

/** Positive if `after` is better than `before`: goal progress first, then nice-to-have lines. */
export function compareLines(goals: readonly GoalSlot[], after: Lines, before: Lines, optional: readonly EffectId[] = []): number {
  return compareAssignment(assign(goals, after), assign(goals, before)) || fillerScore(goals, after, optional) - fillerScore(goals, before, optional)
}
