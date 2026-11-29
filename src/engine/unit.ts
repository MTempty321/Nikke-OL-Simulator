/**
 * Whole-unit planning with the player's income and stock (Stage 3).
 *
 * Each piece's `recommend()` ranks strategies by a fixed exchange rate between Custom Locks and
 * modules. Across a unit, what really matters is **how many days of farming** it takes. Modules and
 * Custom Locks come from the same clears, so the slower currency decides. A big Custom Lock stock
 * makes Custom-Lock-heavy plans free until it runs out, so this picks one strategy per piece to
 * finish the whole unit soonest.
 */
import { type DaysResult, daysToAfford, type IncomeSettings } from './income.ts'
import { EQUIVALENT_MARGIN, type StrategyResult } from './optimize.ts'

export interface PieceOptions {
  /** All strategies for the piece (from `recommend()`). */
  strategies: readonly StrategyResult[]
  /** The piece's own pick (from `recommend()`), preferred among ties. */
  best: StrategyResult
}

export interface UnitPlan {
  /** Chosen strategy for each piece, same order as the input. */
  picks: StrategyResult[]
  total: { modules: number; customLocks: number }
  /** Expected days, average luck. */
  days: DaysResult
  /** Days if every piece needs its 90%-luck amount (pessimistic). */
  unluckyDays: DaysResult
}

/** Strategies that no other strategy beats on both modules and Custom Locks. The piece's own pick is always kept. */
export function paretoFront(p: PieceOptions): StrategyResult[] {
  const front = p.strategies.filter(
    (s) =>
      !p.strategies.some(
        (o) =>
          o.meanModules <= s.meanModules &&
          o.meanCustomLocks <= s.meanCustomLocks &&
          (o.meanModules < s.meanModules || o.meanCustomLocks < s.meanCustomLocks),
      ),
  )
  return front.includes(p.best) ? front : [p.best, ...front]
}

const MAX_COMBINATIONS = 200_000

/** Only switch away from the pieces' own plans if the unit finishes at least this much sooner (2 days and 5%). */
export const MIN_DAYS_SAVED = 2
export const MIN_SHARE_SAVED = 0.05

/** Pick one strategy per piece so the whole unit is finished in the fewest days. Deterministic. */
export function planUnit(pieces: readonly PieceOptions[], settings: IncomeSettings): UnitPlan {
  let fronts = pieces.map(paretoFront)
  // Safety valve: very large fronts fall back to each piece's own pick plus its lowest-module option.
  if (fronts.reduce((n, f) => n * f.length, 1) > MAX_COMBINATIONS)
    fronts = pieces.map((p) => {
      const minMod = [...p.strategies].sort((a, b) => a.meanModules - b.meanModules)[0]
      return minMod === p.best ? [p.best] : [p.best, minMod]
    })

  interface Combo { picks: StrategyResult[]; modules: number; customLocks: number; weighted: number; days: number; ownPicks: number }
  const combos: Combo[] = []
  const walk = (i: number, picks: StrategyResult[]) => {
    if (i === fronts.length) {
      const modules = picks.reduce((s, x) => s + x.meanModules, 0)
      const customLocks = picks.reduce((s, x) => s + x.meanCustomLocks, 0)
      combos.push({
        picks: [...picks],
        modules,
        customLocks,
        weighted: picks.reduce((s, x) => s + x.meanWeighted, 0),
        days: daysToAfford({ modules, customLocks }, settings).days,
        ownPicks: picks.filter((x, k) => x === pieces[k].best).length,
      })
      return
    }
    for (const s of fronts[i]) {
      picks.push(s)
      walk(i + 1, picks)
      picks.pop()
    }
  }
  walk(0, [])

  // Keep every piece's own pick unless a switch itself saves a meaningful amount of time. Among
  // plans that do, and are within Monte Carlo noise of the fastest, prefer fewer switches, then
  // fewer Custom Locks, then cheaper overall.
  const fastest = Math.min(...combos.map((c) => c.days))
  const own = combos.find((c) => c.ownPicks === pieces.length)!
  const minSaving = Math.max(MIN_DAYS_SAVED, own.days * MIN_SHARE_SAVED)
  const worth = combos.filter((c) => own.days - c.days >= minSaving && c.days <= fastest * (1 + EQUIVALENT_MARGIN) + 0.1)
  const chosen =
    worth.length === 0
      ? own
      : worth.sort((a, b) => b.ownPicks - a.ownPicks || a.customLocks - b.customLocks || a.weighted - b.weighted)[0]

  const total = { modules: chosen.modules, customLocks: chosen.customLocks }
  const unlucky = {
    modules: chosen.picks.reduce((s, x) => s + x.modulesP90, 0),
    customLocks: chosen.picks.reduce((s, x) => s + x.customLocksP90, 0),
  }
  return { picks: chosen.picks, total, days: daysToAfford(total, settings), unluckyDays: daysToAfford(unlucky, settings) }
}

export interface TimelineEntry {
  /** Index into the input pieces. */
  piece: number
  /** Expected day this piece is finished if pieces are done in this order (0 = today, from stock). */
  finishDay: number
}

/**
 * Suggested order: cheapest piece first, so a finished piece starts paying off soonest.
 * Finish days are cumulative.
 */
export function timeline(picks: readonly StrategyResult[], settings: IncomeSettings): TimelineEntry[] {
  const order = picks.map((_, i) => i).sort((a, b) => picks[a].meanWeighted - picks[b].meanWeighted || a - b)
  let modules = 0
  let customLocks = 0
  return order.map((i) => {
    modules += picks[i].meanModules
    customLocks += picks[i].meanCustomLocks
    return { piece: i, finishDay: daysToAfford({ modules, customLocks }, settings).days }
  })
}
