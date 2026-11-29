import { EFFECT_IDS, EFFECTS, type EffectId } from '../data/effects.ts'
import { LINE_ACTIVATION, LINE_COUNT, TIER_ODDS } from '../data/rules.ts'
import type { Rng } from './rng.ts'

/** One Overload line. `null` means the line has no effect. */
export interface Line {
  effect: EffectId
  tier: number
}

/** The 3 lines of a piece (line 1, 2, 3). */
export type Lines = readonly [Line | null, Line | null, Line | null]

/** Which lines are locked. The lock material doesn't affect rolling, only cost. */
export type LockedMask = readonly [boolean, boolean, boolean]

export const NO_LOCKS: LockedMask = [false, false, false]
export const EMPTY_LINES: Lines = [null, null, null]

/** Pick an index from a list of weights (they don't need to sum to 1). */
function pickWeighted(weights: readonly number[], rng: Rng): number {
  let total = 0
  for (const w of weights) total += w
  let r = rng() * total
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]
    if (r < 0) return i
  }
  // Floating-point fallback: last index with a positive weight.
  for (let i = weights.length - 1; i >= 0; i--) if (weights[i] > 0) return i
  throw new Error('pickWeighted: no positive weights')
}

/** Roll a tier 1..15 using the in-game odds, never returning `excludeTier` (if given). */
export function rollTier(rng: Rng, excludeTier?: number): number {
  const weights = excludeTier ? TIER_ODDS.map((p, i) => (i + 1 === excludeTier ? 0 : p)) : TIER_ODDS
  return pickWeighted(weights, rng) + 1
}

/** Draw an effect from the pool, excluding effects already on the piece; odds are rescaled. */
function rollEffect(rng: Rng, taken: ReadonlySet<EffectId>): EffectId {
  const pool = EFFECT_IDS.filter((id) => !taken.has(id))
  return pool[pickWeighted(pool.map((id) => EFFECTS[id].appearRate), rng)]
}

function assertCanRoll(locked: LockedMask) {
  if (locked.every(Boolean)) throw new Error('All 3 lines are locked; nothing to re-roll')
}

/**
 * "Change Effects": every unlocked line rolls its activation chance (100/50/30%), then a new effect
 * (no duplicates on the piece) and tier. Locked lines are kept as they are.
 *
 * No-identical rule (Sep 17, 2026): if an unlocked line comes back with the same effect AND tier it
 * had before, the tier is rolled again excluding the old tier. A line that was empty may stay empty.
 *
 * Returns the candidate result; in-game the player then chooses to keep it or revert.
 */
export function changeEffects(prev: Lines, locked: LockedMask, rng: Rng): Lines {
  assertCanRoll(locked)
  const taken = new Set<EffectId>()
  for (let i = 0; i < LINE_COUNT; i++) {
    const line = prev[i]
    if (locked[i] && line) taken.add(line.effect)
  }
  const out: (Line | null)[] = [null, null, null]
  for (let i = 0; i < LINE_COUNT; i++) {
    if (locked[i]) {
      out[i] = prev[i]
      continue
    }
    if (rng() >= LINE_ACTIVATION[i]) continue
    const effect = rollEffect(rng, taken)
    taken.add(effect)
    const old = prev[i]
    const tier = old && old.effect === effect ? rollTier(rng, old.tier) : rollTier(rng)
    out[i] = { effect, tier }
  }
  return out as unknown as Lines
}

/**
 * "Reroll Values": every unlocked line that has an effect gets a new tier. Effects never change and
 * empty lines stay empty. No-identical rule: the new tier is never the line's previous tier.
 */
export function rerollValues(prev: Lines, locked: LockedMask, rng: Rng): Lines {
  assertCanRoll(locked)
  return prev.map((line, i) => {
    if (locked[i] || !line) return line
    return { effect: line.effect, tier: rollTier(rng, line.tier) }
  }) as unknown as Lines
}
