import { type AnomalyStageRewards, ANOMALY_STAGE_9, SHARDS_PER_MODULE, anomalyStage, attemptsPerDay } from '../data/income.ts'

/** Expected Custom Modules per clear (shards + box), e.g. ≈ 1.403 for Stage 9. */
export function expectedModulesPerClear(stage: AnomalyStageRewards = ANOMALY_STAGE_9): number {
  const boxAvg = stage.boxContents.reduce((s, [n, p]) => s + n * p, 0)
  return stage.moduleShards / SHARDS_PER_MODULE + stage.boxChance * boxAvg
}

/**
 * How many Custom Modules one Custom Lock is "worth", by income: both come from the same clears,
 * so 1 Custom Lock ≈ (modules per clear ÷ Custom Locks per clear). ≈ 0.234 for Stage 9.
 * Used to rank strategies that spend both currencies.
 */
export function customLockValueInModules(stage: AnomalyStageRewards = ANOMALY_STAGE_9): number {
  return expectedModulesPerClear(stage) / stage.customLocks
}

// ---------- Player settings, daily income and days to finish (Stage 3) ----------

/** What the player has now and how much they earn. All fields are plain numbers the player types in. */
export interface IncomeSettings {
  /** Sets Anomaly Interception attempts per day (3 / 4 at 500+ / 5 at 600+). */
  playerLevel: number
  /** Overrides the attempts implied by level (e.g. a player who skips some clears). */
  attemptsPerDayOverride?: number
  /** The Anomaly Interception stage the player clears (1–9). Default 9. */
  stage?: number
  /** Custom Modules per day from anything else (events, shop), on average. */
  extraModulesPerDay?: number
  /** Custom Locks per day from anything else. */
  extraCustomLocksPerDay?: number
  /** Current stock. */
  stock?: { modules?: number; shards?: number; customLocks?: number }
}

export interface DailyIncome {
  attempts: number
  stage: number
  modules: number
  customLocks: number
}

export function dailyIncome(settings: IncomeSettings, stage: AnomalyStageRewards = anomalyStage(settings.stage)): DailyIncome {
  const attempts = settings.attemptsPerDayOverride ?? attemptsPerDay(settings.playerLevel)
  return {
    attempts,
    stage: stage.stage,
    modules: attempts * expectedModulesPerClear(stage) + (settings.extraModulesPerDay ?? 0),
    customLocks: attempts * stage.customLocks + (settings.extraCustomLocksPerDay ?? 0),
  }
}

/** Stock in usable terms: shards count as 1/100 of a module each. */
export function stockOf(settings: IncomeSettings): { modules: number; customLocks: number } {
  const s = settings.stock ?? {}
  return { modules: (s.modules ?? 0) + (s.shards ?? 0) / SHARDS_PER_MODULE, customLocks: s.customLocks ?? 0 }
}

export interface DaysResult {
  /** Days of farming until both currencies cover the cost (0 = affordable now; Infinity = never). */
  days: number
  /** Which currency runs out last ('none' when the stock already covers it). */
  limitedBy: 'modules' | 'customLocks' | 'none'
  modulesDays: number
  customLocksDays: number
}

/** Expected days to afford a cost, using current stock first. Fractional; round up for display. */
export function daysToAfford(cost: { modules: number; customLocks: number }, settings: IncomeSettings): DaysResult {
  const stock = stockOf(settings)
  const income = dailyIncome(settings)
  const daysFor = (need: number, have: number, perDay: number) => {
    const short = need - have
    if (short <= 1e-9) return 0
    return perDay > 0 ? short / perDay : Infinity
  }
  const modulesDays = daysFor(cost.modules, stock.modules, income.modules)
  const customLocksDays = daysFor(cost.customLocks, stock.customLocks, income.customLocks)
  const days = Math.max(modulesDays, customLocksDays)
  const limitedBy = days === 0 ? 'none' : modulesDays >= customLocksDays ? 'modules' : 'customLocks'
  return { days, limitedBy, modulesDays, customLocksDays }
}
