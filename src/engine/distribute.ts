/**
 * Character-level line goals ("4 Elem, 4 Charge Speed, 2–3 ATK, 1–2 Ammo"), split into goals for
 * each piece. Every valid split is priced with a quick Monte Carlo estimate that starts from each
 * piece's CURRENT lines (so lines you already have count), and the cheapest split wins. The split is
 * redone after every change, so it adapts as you roll.
 *
 * A piece slot can be flexible ("ATK or Ammo") when both effects have room in their range: the piece
 * keeps whichever lands first. A split is only allowed if EVERY way its flexible slots could end up
 * keeps each effect's count inside its range.
 */
import { EFFECTS, type EffectId } from '../data/effects.ts'
import type { PieceId } from '../data/rules.ts'
import type { LockKinds } from './cost.ts'
import { activeGoals, assign, type GoalSlot, goalsPossible } from './goals.ts'
import { customLockValueInModules } from './income.ts'
import { evaluateStrategy, type Strategy } from './optimize.ts'
import { hashString } from './rng.ts'
import type { Lines } from './roll.ts'

export interface UnitLineGoal {
  effect: EffectId
  /** How many pieces must carry this effect (at minTier or better). */
  min: number
  /** How many pieces may carry it. */
  max: number
  minTier: number
  /**
   * Total-value goal (PvP style): the effect's % summed over the character must reach this. When set,
   * the tool chooses the line count and Phase itself (min/max/minTier are ignored).
   */
  total?: number
  /**
   * Set on resolved total-value goals: the Phase each line must reach, highest first. Lines you
   * already have count at their current Phase, so the rest can aim lower (Phases can mix).
   */
  phases?: number[]
}

export interface SplitPieceInput {
  piece: PieceId
  lines: Lines
  locks: LockKinds
  ignored: boolean
}

export interface Split {
  goals: Partial<Record<PieceId, GoalSlot[]>>
  /** Quick estimate of Custom Modules for the whole split (for ranking only). */
  estimate: number
}

export type SplitResult =
  | {
      status: 'ok'
      target: number
      best: Split
      alternatives: Split[]
      /** The goals as used: total-value goals turned into a line count and Phase. */
      resolved: UnitLineGoal[]
    }
  | { status: 'impossible'; reason: string }

/** Quick estimates by (goals, piece state). Shared between runs so edits only re-price what changed. */
export type EstimateCache = Map<string, number>

const SCREEN_TRIALS = 300
const SCREEN_STRATEGY: Strategy = {
  lockPolicy: 'lowLines',
  tierTiming: 'end',
  effectMaterial: 'module',
  valueMaterial: 'module',
}
const MAX_COMBOS = 20000

/** Average Custom Modules to reach `goalsIn` from this state, following the usual strategy. */
export function quickEstimate(goalsIn: readonly GoalSlot[], lines: Lines, locks: LockKinds, cache?: EstimateCache): number {
  const goals = activeGoals(goalsIn)
  if (goals.length === 0) return 0
  if (!goalsPossible(goals)) return Infinity
  const state = {
    lines,
    locks: locks.map((k) => (k === 'module' ? 'module' : null)) as unknown as LockKinds,
  }
  const key = JSON.stringify([goals, state])
  const hit = cache?.get(key)
  if (hit !== undefined) return hit
  const v =
    assign(goals, lines).fullMatches === goals.length
      ? 0
      : evaluateStrategy(goals, state, SCREEN_STRATEGY, SCREEN_TRIALS, customLockValueInModules(), hashString(key)).meanModules
  cache?.set(key, v)
  return v
}

/** A slot type: one goal entry, or a flexible pair of entries. */
interface SlotType {
  entries: number[]
  slot: GoalSlot
}

/** Why these character goals can't work, or null. */
export function unitGoalProblem(goals: readonly UnitLineGoal[], pieceCount: number): string | null {
  const seen = new Set<EffectId>()
  for (const g of goals) {
    const name = EFFECTS[g.effect].short
    if (seen.has(g.effect)) return `${name} is listed twice.`
    seen.add(g.effect)
    if (g.min > g.max) return `${name}: the minimum is more than the maximum.`
    if (g.min > pieceCount)
      return `${name}: needs ${g.min} lines, but each piece can hold it only once and ${pieceCount} pieces are in the plan.`
  }
  const need = goals.reduce((s, g) => s + g.min, 0)
  if (need > pieceCount * 3) return `These goals need at least ${need} lines, but ${pieceCount} pieces only have ${pieceCount * 3}.`
  return null
}

/** Keep the previous split unless a new one is cheaper by more than this share (avoids flip-flopping on noise). */
export const KEEP_SPLIT_MARGIN = 0.03

/**
 * Ways to reach a total-value goal: n lines, each at the lowest Phase where n of them reach the total.
 * The split is priced this way first; bankTotals then lets lines you already have count at their
 * real value, so the rest can aim lower (mixed Phases).
 */
export function totalOptions(g: UnitLineGoal, pieceCount: number): UnitLineGoal[] {
  if (g.total === undefined) return [g]
  const values = EFFECTS[g.effect].values
  const out: UnitLineGoal[] = []
  for (let n = 1; n <= pieceCount; n++) {
    const t = values.findIndex((v) => v * n >= g.total! - 1e-9)
    if (t >= 0) out.push({ effect: g.effect, min: n, max: n, minTier: t + 1 })
  }
  return out
}

/** Like splitFixed, but first turns total-value goals into each possible line count and keeps the cheapest. */
export function splitUnitGoals(
  pieces: readonly SplitPieceInput[],
  goals: readonly UnitLineGoal[],
  cache?: EstimateCache,
  previous?: Split['goals'],
): SplitResult {
  const count = pieces.filter((p) => !p.ignored).length
  const choices = goals.map((g) => totalOptions(g, count))
  const bad = goals.find((g, i) => g.total !== undefined && choices[i].length === 0)
  if (bad) {
    const most = EFFECTS[bad.effect].values[14] * count
    return {
      status: 'impossible',
      reason: `${EFFECTS[bad.effect].short}: ${bad.total}% in total is out of reach (at most ${most.toFixed(2)}% with ${count} pieces).`,
    }
  }
  const results: SplitResult[] = []
  const rec = (i: number, picked: UnitLineGoal[]) => {
    if (i === goals.length) {
      const r = splitFixed(pieces, picked, cache, previous && uniformPrevious(previous, goals, picked))
      return void results.push(r.status === 'ok' ? bankTotals(pieces, goals, r, cache) : r)
    }
    for (const o of choices[i]) rec(i + 1, [...picked, o])
  }
  rec(0, [])
  // Options are tried fewest lines first; a later option must be clearly cheaper (beyond noise) to win.
  let best: SplitResult = results[0]
  for (const r of results) {
    if (r.status !== 'ok') continue
    if (best.status !== 'ok' || r.best.estimate < best.best.estimate * (1 - KEEP_SPLIT_MARGIN)) best = r
  }
  return best
}

/** The previous split with total-goal slots put back at the option's single Phase, so it can be compared. */
function uniformPrevious(previous: Split['goals'], goals: readonly UnitLineGoal[], picked: readonly UnitLineGoal[]): Split['goals'] {
  const out: Split['goals'] = {}
  for (const [piece, slots] of Object.entries(previous) as [PieceId, GoalSlot[]][]) {
    out[piece] = slots.map((s) => {
      const i = goals.findIndex((g) => g.total !== undefined && s.effects.length === 1 && s.effects[0] === g.effect)
      return i >= 0 ? { ...s, minTier: picked[i].minTier } : s
    })
  }
  return out
}

/** Phase of this effect on the piece now (0 if absent). */
function phaseOf(p: SplitPieceInput, effect: EffectId): number {
  return p.lines.reduce((t, l) => (l && l.effect === effect ? l.tier : t), 0)
}

/**
 * Total-value goals let Phases mix: a line you already have counts at its current value, and the
 * remaining lines only need to cover what's left. For each total goal, try "banking" the best 1, 2, …
 * existing lines (they must keep their current Phase) and lowering the others' minimum Phase to
 * match; keep whichever is cheapest. Applied to the best split and to the alternatives.
 */
function bankTotals(
  pieces: readonly SplitPieceInput[],
  goals: readonly UnitLineGoal[],
  r: Extract<SplitResult, { status: 'ok' }>,
  cache?: EstimateCache,
): SplitResult {
  if (!goals.some((g) => g.total !== undefined)) return r
  const resolved = r.resolved.map((g) => ({ ...g }))
  const bank = (split: Split, record: boolean): Split => {
    let out = split
    goals.forEach((g, i) => {
      if (g.total === undefined) return
      const total = g.total
      const n = r.resolved[i].min
      const values = EFFECTS[g.effect].values
      const carries = (slots: GoalSlot[] | undefined) => slots?.some((s) => s.effects.length === 1 && s.effects[0] === g.effect) === true
      const carriers = pieces
        .filter((p) => !p.ignored && carries(out.goals[p.piece]))
        .sort((a, b) => phaseOf(b, g.effect) - phaseOf(a, g.effect))
      let best = out
      let bestPhases = carriers.map(() => r.resolved[i].minTier)
      for (let b = 1; b <= Math.min(n, carriers.length) && phaseOf(carriers[b - 1], g.effect) > 0; b++) {
        const banked = carriers.slice(0, b).reduce((s, p) => s + values[phaseOf(p, g.effect) - 1], 0)
        const rest = carriers.length - b
        let tier = 1
        if (rest === 0) {
          if (banked < total - 1e-9) continue
        } else {
          const t = values.findIndex((v) => v * rest >= total - banked - 1e-9)
          if (t < 0) continue
          tier = t + 1
        }
        const phases = carriers.map((p, k) => (k < b ? phaseOf(p, g.effect) : tier))
        const next: Split['goals'] = { ...out.goals }
        let estimate = out.estimate
        carriers.forEach((p, k) => {
          const old = out.goals[p.piece]!
          const slots = old.map((s) => (s.effects.length === 1 && s.effects[0] === g.effect ? { ...s, minTier: phases[k] } : s))
          estimate += quickEstimate(slots, p.lines, p.locks, cache) - quickEstimate(old, p.lines, p.locks, cache)
          next[p.piece] = slots
        })
        if (estimate < best.estimate) {
          best = { goals: next, estimate }
          bestPhases = phases
        }
      }
      out = best
      if (record) resolved[i].phases = [...bestPhases].sort((a, b) => b - a)
    })
    return out
  }
  return { ...r, resolved, best: bank(r.best, true), alternatives: r.alternatives.map((a) => bank(a, false)) }
}

function splitFixed(
  pieces: readonly SplitPieceInput[],
  goals: readonly UnitLineGoal[],
  cache?: EstimateCache,
  previous?: Split['goals'],
): SplitResult {
  const active = pieces.filter((p) => !p.ignored)
  const entries = goals.filter((g) => g.max > 0)
  if (entries.length === 0)
    return {
      status: 'impossible',
      reason: 'Add at least one line to the character goals.',
    }
  const problem = unitGoalProblem(entries, active.length)
  if (problem) return { status: 'impossible', reason: problem }
  const target = Math.min(
    active.length * 3,
    entries.reduce((s, g) => s + Math.min(g.max, active.length), 0),
  )

  // Slot types: each entry alone, plus flexible pairs of entries that both have room and share a Phase.
  const types: SlotType[] = entries.map((g, i) => ({
    entries: [i],
    slot: { effects: [g.effect], minTier: g.minTier },
  }))
  for (let i = 0; i < entries.length; i++)
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i]
      const b = entries[j]
      if (a.min < a.max && b.min < b.max && a.minTier === b.minTier)
        types.push({
          entries: [i, j],
          slot: { effects: [a.effect, b.effect], minTier: a.minTier },
        })
    }

  // Possible goal sets for each piece (up to 3 slots, no effect twice). A permanently locked goal
  // effect must stay in the piece's set: that lock is already paid for.
  const setsFor = (p: SplitPieceInput): SlotType[][] => {
    const mustHave = p.lines
      .map((l, i) => (l && p.locks[i] === 'module' ? entries.findIndex((g) => g.effect === l.effect) : -1))
      .filter((i) => i >= 0)
    const out: SlotType[][] = []
    const rec = (start: number, chosen: SlotType[], used: Set<number>) => {
      if (mustHave.every((m) => used.has(m))) out.push([...chosen])
      if (chosen.length === 3) return
      for (let t = start; t < types.length; t++) {
        if (types[t].entries.some((e) => used.has(e))) continue
        chosen.push(types[t])
        const next = new Set(used)
        for (const e of types[t].entries) next.add(e)
        rec(t + 1, chosen, next)
        chosen.pop()
      }
    }
    rec(0, [], new Set())
    return out
  }
  const options = active.map(setsFor)

  // All splits that keep every effect count in range, whatever the flexible slots end up as.
  const combos: number[][] = []
  const fixed = entries.map(() => 0)
  const flex = entries.map(() => 0)
  const pick: number[] = []
  const walk = (k: number, used: number) => {
    if (combos.length >= MAX_COMBOS) return
    const remaining = (active.length - k) * 3
    if (used + remaining < target) return
    let deficit = 0
    for (let e = 0; e < entries.length; e++) {
      if (fixed[e] + flex[e] > entries[e].max) return
      deficit += Math.max(0, entries[e].min - fixed[e])
    }
    if (deficit > remaining) return
    if (k === active.length) {
      if (used === target && deficit === 0) combos.push([...pick])
      return
    }
    options[k].forEach((set, si) => {
      if (used + set.length > target) return
      for (const t of set) for (const e of t.entries) (t.entries.length === 1 ? fixed : flex)[e]++
      pick.push(si)
      walk(k + 1, used + set.length)
      pick.pop()
      for (const t of set) for (const e of t.entries) (t.entries.length === 1 ? fixed : flex)[e]--
    })
  }
  walk(0, 0)
  if (combos.length === 0)
    return {
      status: 'impossible',
      reason: 'No way to spread these lines over the pieces (check the locked lines and the counts).',
    }

  const priced = combos.map((c) => {
    let estimate = 0
    let finished = 0
    const g: Partial<Record<PieceId, GoalSlot[]>> = {}
    c.forEach((si, k) => {
      const p = active[k]
      const slots = options[k][si].map((t) => t.slot)
      g[p.piece] = slots
      estimate += quickEstimate(slots, p.lines, p.locks, cache)
      finished += slots.length ? assign(slots, p.lines).fullMatches : 0
    })
    return { goals: g, estimate, finished, legs: g.legs?.length ?? 0 }
  })
  // Splits within noise of the cheapest count as ties. Among ties, keep the most lines that are
  // already finished (e.g. don't roll away an Ammo Phase 11 the piece already has), then put the
  // fewest lines on Legs (players often leave Legs at level 0 and only level them for CP), then the cheapest.
  priced.sort((a, b) => a.estimate - b.estimate)
  const cheapest = priced[0].estimate
  const tie = (x: { estimate: number }) => x.estimate <= cheapest * (1 + KEEP_SPLIT_MARGIN) + 0.5
  priced.sort(
    (a, b) => Number(tie(b)) - Number(tie(a)) || (tie(a) ? b.finished - a.finished || a.legs - b.legs : 0) || a.estimate - b.estimate,
  )
  // Then stick with the split shown last time if it is still an equal tie, so advice doesn't flip between rolls.
  const prevKey = previous && JSON.stringify(previous)
  const kept = prevKey ? priced.findIndex((p) => JSON.stringify(p.goals) === prevKey) : -1
  if (kept > 0 && tie(priced[kept]) && priced[kept].finished === priced[0].finished && priced[kept].legs === priced[0].legs)
    priced.unshift(...priced.splice(kept, 1))
  const strip = ({ goals, estimate }: Split) => ({ goals, estimate })
  return {
    status: 'ok',
    target,
    resolved: [...goals],
    best: strip(priced[0]),
    alternatives: priced.slice(1, 4).map(strip),
  }
}

/** "Elem · Chg SPD · ATK or Ammo" */
export function slotsText(slots: readonly GoalSlot[] | undefined): string {
  if (!slots || slots.length === 0) return 'nothing needed'
  return slots.map((s) => s.effects.map((e) => EFFECTS[e].short).join(' or ')).join(' · ')
}
