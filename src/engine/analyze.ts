/**
 * Everything the Planner shows for one character, as plain data (safe to send from the
 * background worker). Wraps recommend() per piece + planUnit() + timeline().
 */
import type { PieceId } from '../data/rules.ts'
import type { LockKinds } from './cost.ts'
import { EFFECTS, type EffectId } from '../data/effects.ts'
import { type EstimateCache, type Split, splitUnitGoals, type UnitLineGoal } from './distribute.ts'
import { assign, type GoalSlot } from './goals.ts'
import { anomalyStage } from '../data/income.ts'
import {
  customLockValueInModules,
  type DailyIncome,
  type DaysResult,
  dailyIncome,
  daysToAfford,
  type IncomeSettings,
  stockOf,
} from './income.ts'
import { type Decision, describeStrategy, type PieceState, type Recommendation, recommend, type Strategy } from './optimize.ts'
import type { Lines } from './roll.ts'
import { type PieceOptions, planUnit, timeline } from './unit.ts'
import { thirdLineAdvice, type ThirdLineAdvice } from './thirdLine.ts'

export interface PieceInput {
  piece: PieceId
  lines: Lines
  locks: LockKinds
  goals: GoalSlot[]
  ignored: boolean
}

export interface AnalyzeInput {
  pieces: PieceInput[]
  income: IncomeSettings
  allowCustomLocks: boolean
  /** Nice-to-have effects (e.g. Ammo, Crit): never locked, only break keep-or-revert ties. */
  optionalEffects?: EffectId[]
  /** Character-level line goals. When set, they replace the pieces' own goals. */
  unitGoals?: UnitLineGoal[]
  /**
   * "Just the lines": after the goals are split across pieces, every piece goal counts at any Phase
   * (% total goals included). Same split as the full plan, so it matches the "just the lines" estimate.
   */
  linesOnly?: boolean
}

export interface AnalyzeExtras {
  estimates?: EstimateCache
  /** The split shown last time, kept unless a new one is clearly cheaper. */
  previousSplit?: Split['goals']
}

export interface UnitGoalCount extends UnitLineGoal {
  /** Pieces that already have this effect at its target Phase. */
  met: number
  /** Pieces that have this effect at any Phase. */
  present: number
  /** The effect's % summed over the character now (for total-value goals). */
  currentTotal: number
}

export type SplitSummary =
  | {
      status: 'ok'
      target: number
      best: Split
      alternatives: Split[]
      counts: UnitGoalCount[]
    }
  | { status: 'impossible'; reason: string }

export interface StrategySummary {
  label: string
  modules: number
  customLocks: number
}

export interface PiecePlan {
  label: string
  /** The strategy to follow (the Simulator uses it to advise roll by roll). */
  strategy: Strategy
  modules: number
  customLocks: number
  modulesP50: number
  modulesP75: number
  modulesP90: number
  planSteps: string[]
  nextSteps: string[]
  /** True when the unit plan picked a different strategy than the piece would on its own. */
  switched: boolean
  /** The piece's own pick, when switched. */
  ownLabel?: string
  others: StrategySummary[]
  /** Phase 11+ lines that aren't goals and that the next roll would re-roll away. */
  atRisk: string[]
  /** For pieces with 1–2 goals: what a 3rd line would cost now vs after finishing. */
  thirdLine?: ThirdLineAdvice
}

export type PieceAnalysis =
  | { piece: PieceId; status: 'ignored' | 'noGoals' | 'done'; thirdLine?: ThirdLineAdvice }
  | { piece: PieceId; status: 'impossible'; reason: string }
  | { piece: PieceId; status: 'plan'; plan: PiecePlan }

export interface UnitAnalysis {
  pieces: PieceAnalysis[]
  income: DailyIncome
  stock: { modules: number; customLocks: number }
  /** Nice-to-have lines the pieces have now, e.g. "Torso: Ammo Phase 11". */
  fillers: string[]
  /** Present when the character uses character-level goals. */
  split?: SplitSummary
  /** Null when no piece needs rolling. */
  unit: null | {
    modules: number
    customLocks: number
    days: DaysResult
    unluckyDays: DaysResult
    /** Days if every piece used its own pick (to show what switching saves). */
    ownDays: DaysResult
    order: { piece: PieceId; finishDay: number }[]
    /**
     * Just the lines: the same goals at any Phase. 'done' = every goal effect is already on the right
     * piece. Absent when no goal asks for a Phase above 1 (then it's the same as the full estimate).
     */
    linesOnly?: LinesOnlyEstimate
  }
}

export type LinesOnlyEstimate = 'done' | { modules: number; customLocks: number; days: DaysResult; unluckyDays: DaysResult }

/** Optional cache so re-analysing after a small edit only re-simulates the changed piece. */
export type RecommendCache = Map<string, Recommendation>

export function analyzeUnit(inputIn: AnalyzeInput, cache?: RecommendCache, extras: AnalyzeExtras = {}): UnitAnalysis {
  let input = inputIn
  let split: SplitSummary | undefined
  if (inputIn.unitGoals) {
    const r = splitUnitGoals(inputIn.pieces, inputIn.unitGoals, extras.estimates, extras.previousSplit)
    if (r.status === 'ok') {
      split = {
        ...r,
        counts: countUnitGoals(
          inputIn,
          r.resolved.map((g, i) => ({ ...g, total: inputIn.unitGoals![i].total })),
        ),
      }
      input = {
        ...inputIn,
        pieces: inputIn.pieces.map((p) => (p.ignored ? p : { ...p, goals: r.best.goals[p.piece] ?? [] })),
      }
    } else {
      split = r
      input = {
        ...inputIn,
        pieces: inputIn.pieces.map((p) => ({ ...p, goals: [] })),
      }
    }
  }
  if (input.linesOnly) input = { ...input, pieces: input.pieces.map((p) => ({ ...p, goals: anyPhase(p.goals) })) }
  const planned: {
    input: PieceInput
    state: PieceState
    rec: Extract<Recommendation, { status: 'plan' }>
  }[] = []
  // Custom Locks are weighed against modules by the income of the stage the player clears.
  const clValue = customLockValueInModules(anomalyStage(input.income.stage))
  const optional = input.optionalEffects ?? []
  const recommendFor = (goals: GoalSlot[], state: PieceState): Recommendation => {
    const key = JSON.stringify([goals, state, input.allowCustomLocks, optional, clValue])
    let rec = cache?.get(key)
    if (!rec) {
      rec = recommend(goals, state, {
        allowCustomLocks: input.allowCustomLocks,
        customLockValue: clValue,
        optional,
      })
      cache?.set(key, rec)
    }
    return rec
  }
  const pieces: PieceAnalysis[] = input.pieces.map((p): PieceAnalysis => {
    if (p.ignored) return { piece: p.piece, status: 'ignored' }
    const state: PieceState = { lines: p.lines, locks: p.locks }
    const rec = recommendFor(p.goals, state)
    if (rec.status === 'impossible') return { piece: p.piece, status: 'impossible', reason: rec.reason }
    if (rec.status === 'done')
      return { piece: p.piece, status: 'done', thirdLine: thirdLineAdvice(p.goals, state, null, optional, extras.estimates) ?? undefined }
    if (rec.status !== 'plan') return { piece: p.piece, status: rec.status }
    planned.push({ input: p, state, rec })
    return {
      piece: p.piece,
      status: 'plan',
      plan: undefined as unknown as PiecePlan,
    } // filled below
  })

  const income = dailyIncome(input.income)
  const stock = stockOf(input.income)
  const fillers = fillerLines(input)
  if (planned.length === 0) return { pieces, income, stock, split, fillers, unit: null }

  const unit = planUnit(
    planned.map((p) => p.rec),
    input.income,
  )
  planned.forEach((p, k) => {
    const pick = unit.picks[k]
    const switched = pick !== p.rec.best
    const steps = switched ? describeStrategy(p.input.goals, p.state, pick.strategy) : p.rec
    const plan: PiecePlan = {
      label: pick.label,
      strategy: pick.strategy,
      modules: pick.meanModules,
      customLocks: pick.meanCustomLocks,
      modulesP50: pick.modulesP50,
      modulesP75: pick.modulesP75,
      modulesP90: pick.modulesP90,
      planSteps: steps.plan,
      nextSteps: steps.nextSteps,
      switched,
      ownLabel: switched ? p.rec.best.label : undefined,
      atRisk: linesAtRisk(p.input.goals, p.state, steps.next),
      thirdLine: thirdLineAdvice(p.input.goals, p.state, pick.strategy, input.optionalEffects, extras.estimates) ?? undefined,
      // The closest alternatives, plus the best of every lock habit (e.g. "line 3 only") so the
      // "Why this plan?" list always answers "what if I did it my usual way?".
      others: p.rec.strategies
        .filter((s) => s !== pick)
        .filter((s, i, all) => i < 4 || all.findIndex((x) => x.strategy.lockPolicy === s.strategy.lockPolicy) === i)
        .slice(0, 8)
        .map((s) => ({
          label: s.label,
          modules: s.meanModules,
          customLocks: s.meanCustomLocks,
        })),
    }
    const i = pieces.findIndex((x) => x.piece === p.input.piece)
    pieces[i] = { piece: p.input.piece, status: 'plan', plan }
  })
  const linesOnly = linesOnlyEstimate(input, recommendFor)
  const own = daysToAfford(
    {
      modules: planned.reduce((s, p) => s + p.rec.best.meanModules, 0),
      customLocks: planned.reduce((s, p) => s + p.rec.best.meanCustomLocks, 0),
    },
    input.income,
  )
  return {
    pieces,
    income,
    stock,
    split,
    fillers,
    unit: {
      modules: unit.total.modules,
      customLocks: unit.total.customLocks,
      days: unit.days,
      unluckyDays: unit.unluckyDays,
      ownDays: own,
      ...(linesOnly && { linesOnly }),
      order: timeline(unit.picks, input.income).map((e) => ({
        piece: planned[e.piece].input.piece,
        finishDay: e.finishDay,
      })),
    },
  }
}

/**
 * The same plan, but stopping as soon as each goal's effect is on its piece at any Phase. Players
 * often care more about having the right lines than about their Phases.
 */
function linesOnlyEstimate(
  input: AnalyzeInput,
  recommendFor: (goals: GoalSlot[], state: PieceState) => Recommendation,
): LinesOnlyEstimate | undefined {
  const active = input.pieces.filter((p) => !p.ignored)
  if (!active.some((p) => p.goals.some((g) => g.effects.length > 0 && g.minTier > 1))) return undefined
  const recs: PieceOptions[] = []
  for (const p of active) {
    const rec = recommendFor(anyPhase(p.goals), { lines: p.lines, locks: p.locks })
    if (rec.status === 'impossible') return undefined
    if (rec.status === 'plan') recs.push(rec)
  }
  if (recs.length === 0) return 'done'
  const u = planUnit(recs, input.income)
  return { modules: u.total.modules, customLocks: u.total.customLocks, days: u.days, unluckyDays: u.unluckyDays }
}

/** The same goals at any Phase. */
export const anyPhase = (goals: readonly GoalSlot[]): GoalSlot[] => goals.map((g) => ({ ...g, minTier: 1 }))

function countUnitGoals(input: AnalyzeInput, goals: readonly UnitLineGoal[]): UnitGoalCount[] {
  const active = input.pieces.filter((p) => !p.ignored)
  return goals.map((g) => ({
    ...g,
    met: active.filter((p) => p.lines.some((l) => l && l.effect === g.effect && l.tier >= g.minTier)).length,
    present: active.filter((p) => p.lines.some((l) => l && l.effect === g.effect)).length,
    currentTotal: active.reduce(
      (sum, p) => sum + p.lines.reduce((t, l) => t + (l && l.effect === g.effect ? EFFECTS[l.effect].values[l.tier - 1] : 0), 0),
      0,
    ),
  }))
}

/** Valuable lines (Phase 11+, not a goal) that the next Change Effects would roll away. */
function linesAtRisk(goals: readonly GoalSlot[], state: PieceState, next: Decision): string[] {
  if (next.action !== 'changeEffects') return []
  const a = assign(
    goals.filter((g) => g.effects.length > 0),
    state.lines,
  )
  return state.lines.flatMap((l, i) =>
    l && l.tier >= 11 && a.goalOfLine[i] < 0 && !next.locks[i] ? [`${EFFECTS[l.effect].short} Phase ${l.tier} on line ${i + 1}`] : [],
  )
}

const PIECE_LABEL: Record<string, string> = { head: 'Head', torso: 'Torso', arms: 'Arms', legs: 'Legs' }

function fillerLines(input: AnalyzeInput): string[] {
  const optional = input.optionalEffects ?? []
  if (optional.length === 0) return []
  return input.pieces.flatMap((p) => {
    if (p.ignored) return []
    const a = assign(
      p.goals.filter((g) => g.effects.length > 0),
      p.lines,
    )
    return p.lines.flatMap((l, i) =>
      l && a.goalOfLine[i] < 0 && optional.includes(l.effect)
        ? [PIECE_LABEL[p.piece] + ': ' + EFFECTS[l.effect].short + ' Phase ' + l.tier]
        : [],
    )
  })
}
