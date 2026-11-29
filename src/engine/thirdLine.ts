/**
 * "Want a 3rd line later?" A piece with only 1–2 goals is planned to stop once those are done. If the
 * player later wants a 3rd line (e.g. for CP), where the goal lines ended up matters a lot: goals on
 * lines 1 + 2 leave only line 3 free, which shows an effect just 30% of the time, and the locks on
 * the goal lines make every re-roll dearer. This estimates both ways so the player can decide now.
 */
import { EFFECT_IDS, type EffectId } from '../data/effects.ts'
import { LINE_ACTIVATION } from '../data/rules.ts'
import { quickEstimate, type EstimateCache } from './distribute.ts'
import { activeGoals, assign, type GoalSlot } from './goals.ts'
import { simulate, type PieceState, type Strategy } from './optimize.ts'
import { hashString, mulberry32 } from './rng.ts'
import type { Lines } from './roll.ts'

export interface ThirdLineAdvice {
  /** The 3rd line considered: the nice-to-have effects, or any non-goal effect when none are set. */
  effects: EffectId[]
  /** Extra Custom Modules to include it in the plan now (null when the piece is already done). */
  now: number | null
  /** Custom Modules to add it after the plan is finished as it is. */
  later: number
  /** The line (1–3) most often left free when the plan finishes. */
  freeLine: number
  /** Chance that line shows an effect on a roll (100/50/30%). */
  freeLineChance: number
}

const TRIALS = 120
/** A 3rd line worth having for CP is priced at Phase 11+ (the tool's usual "blue line" default). */
export const THIRD_LINE_MIN_TIER = 11
const cache = new Map<string, ThirdLineAdvice | null>()

/** Null when the piece has 3 goals, no goals, or already has a 3rd line it would want. */
export function thirdLineAdvice(
  goalsIn: readonly GoalSlot[],
  state: PieceState,
  strategy: Strategy | null,
  optional: readonly EffectId[] = [],
  estimates?: EstimateCache,
): ThirdLineAdvice | null {
  const goals = activeGoals(goalsIn)
  if (goals.length === 0 || goals.length >= 3) return null
  const used = new Set(goals.flatMap((g) => g.effects))
  const wanted = optional.filter((e) => !used.has(e))
  const effects = wanted.length > 0 ? wanted : EFFECT_IDS.filter((e) => !used.has(e))
  const withThird: GoalSlot[] = [...goals, { effects, minTier: THIRD_LINE_MIN_TIER }]
  if (assign(withThird, state.lines).fullMatches === withThird.length) return null

  const key = JSON.stringify([goals, state, strategy, effects])
  if (cache.has(key)) return cache.get(key)!
  if (cache.size > 500) cache.clear()

  let result: ThirdLineAdvice
  if (!strategy) {
    // Already done: price adding it from where the piece is now.
    const free = freeLineOf(goals, state.lines)
    result = {
      effects,
      now: null,
      later: quickEstimate(withThird, state.lines, state.locks, estimates),
      freeLine: free + 1,
      freeLineChance: LINE_ACTIVATION[free],
    }
  } else {
    const now = Math.max(
      0,
      quickEstimate(withThird, state.lines, state.locks, estimates) - quickEstimate(goals, state.lines, state.locks, estimates),
    )
    const rng = mulberry32(hashString(key))
    let later = 0
    const freeCount = [0, 0, 0]
    for (let t = 0; t < TRIALS; t++) {
      const end = simulate(goals, state, strategy, rng).final
      // Keep only the goal lines (at top Phase so equal positions share a cache entry). A wanted
      // line that happens to be there already is kept too.
      const a = assign(goals, end.lines)
      const lines = end.lines.map((l, i) =>
        !l ? null : a.goalOfLine[i] >= 0 ? { ...l, tier: 15 } : effects.includes(l.effect) && l.tier >= THIRD_LINE_MIN_TIER ? l : null,
      ) as unknown as Lines
      later += quickEstimate(withThird, lines, end.locks, estimates)
      freeCount[freeLineOf(goals, end.lines)]++
    }
    const free = freeCount.indexOf(Math.max(...freeCount))
    result = { effects, now, later: later / TRIALS, freeLine: free + 1, freeLineChance: LINE_ACTIVATION[free] }
  }
  cache.set(key, result)
  return result
}

/** Index of the best line not used by a goal (the first such line, which has the best odds). */
function freeLineOf(goals: readonly GoalSlot[], lines: Lines): number {
  const a = assign(goals, lines)
  const i = a.goalOfLine.findIndex((g) => g < 0)
  return i < 0 ? 2 : i
}
