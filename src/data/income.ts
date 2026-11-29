/**
 * Anomaly Interception income. In-game reward screens, checked by the project owner 2026-11-26
 * (MECHANICS.md §5). Only Stage 9 is modeled for now.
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

export const ANOMALY_STAGE_9: AnomalyStageRewards = {
  stage: 9,
  customLocks: 6,
  moduleShards: 50,
  boxChance: 0.69,
  boxContents: [
    [1, 0.700963],
    [2, 0.289037],
    [3, 0.01],
  ],
}

/** Daily Anomaly Interception attempts by player level. */
export function attemptsPerDay(playerLevel: number): number {
  if (playerLevel >= 600) return 5
  if (playerLevel >= 500) return 4
  return 3
}
