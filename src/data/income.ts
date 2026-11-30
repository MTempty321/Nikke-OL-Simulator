/**
 * Anomaly Interception income, from the in-game reward screens: Stage 9 checked by the project
 * owner 2026-11-26, Stages 1–8 on 2026-11-29 (MECHANICS.md §5). The per-stage brown equipment box is
 * left out (low-level fodder equipment, nothing to do with Overload gear).
 */

export const SHARDS_PER_MODULE = 100

export interface AnomalyStageRewards {
  stage: number
  customLocks: number
  moduleShards: number
  /** Chance the Custom Module Box drops per clear. */
  boxChance: number
  /** Distribution of modules inside the box: [modules, probability]. */
  boxContents: readonly (readonly [number, number])[]
}

const box2 = (two: number): readonly (readonly [number, number])[] => [
  [1, 1 - two],
  [2, two],
]
const box3 = (two: number): readonly (readonly [number, number])[] => [
  [1, 1 - 0.01 - two],
  [2, two],
  [3, 0.01],
]

/** Stages 1–9; the Custom Module Box is "Custom Module Random Box Lv. n" for Stage n. */
export const ANOMALY_STAGES: readonly AnomalyStageRewards[] = [
  { stage: 1, customLocks: 2, moduleShards: 20, boxChance: 0.38, boxContents: box2(0.0591) },
  { stage: 2, customLocks: 2, moduleShards: 21, boxChance: 0.39, boxContents: box2(0.090129) },
  { stage: 3, customLocks: 4, moduleShards: 28, boxChance: 0.49, boxContents: box2(0.22143) },
  { stage: 4, customLocks: 4, moduleShards: 29, boxChance: 0.5, boxContents: box2(0.24074) },
  { stage: 5, customLocks: 4, moduleShards: 30, boxChance: 0.51, boxContents: box2(0.25918) },
  { stage: 6, customLocks: 6, moduleShards: 42, boxChance: 0.62, boxContents: box3(0.2625) },
  { stage: 7, customLocks: 6, moduleShards: 45, boxChance: 0.65, boxContents: box3(0.289037) },
  // Lv. 7, 8 and 9 boxes have the same odds (owner confirmed 2026-11-29); Stages 7–9 differ only a little.
  { stage: 8, customLocks: 6, moduleShards: 47, boxChance: 0.67, boxContents: box3(0.289037) },
  { stage: 9, customLocks: 6, moduleShards: 50, boxChance: 0.69, boxContents: box3(0.289037) },
]

export const MAX_ANOMALY_STAGE = ANOMALY_STAGES.length
export const ANOMALY_STAGE_9 = ANOMALY_STAGES[8]

/** The rewards for a stage the player clears; anything missing or out of range means Stage 9. */
export function anomalyStage(stage: number | undefined): AnomalyStageRewards {
  return ANOMALY_STAGES.find((s) => s.stage === stage) ?? ANOMALY_STAGE_9
}

/** Daily Anomaly Interception attempts by player level. */
export function attemptsPerDay(playerLevel: number): number {
  if (playerLevel >= 600) return 5
  if (playerLevel >= 500) return 4
  return 3
}
