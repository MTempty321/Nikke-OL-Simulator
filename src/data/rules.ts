/**
 * Core Overload Gear rules. See MECHANICS.md for sources and confidence.
 */

export const MAX_TIER = 15
export const LINE_COUNT = 3

/**
 * Chance each line gets an effect on Change Effects (line 1, 2, 3).
 * Source: L&W, Prydwen, NIKKE Synergy (all agree).
 */
export const LINE_ACTIVATION = [1, 0.5, 0.3] as const

/**
 * Chance of each tier (index 0 = tier 1). Confirmed on the in-game probability screen, 2026-11-26:
 * T1–5 12% each, T6–10 7% each, T11–15 1% each.
 */
export const TIER_ODDS: readonly number[] = [
  0.12, 0.12, 0.12, 0.12, 0.12, 0.07, 0.07, 0.07, 0.07, 0.07, 0.01, 0.01, 0.01, 0.01, 0.01,
]

/** Gear slots, using in-game names (gear screen, 2026-11-26). */
export const PIECES = ['head', 'torso', 'arms', 'legs'] as const
export type PieceId = (typeof PIECES)[number]
export const PIECE_NAMES: Record<PieceId, string> = {
  head: 'Head',
  torso: 'Torso',
  arms: 'Arms',
  legs: 'Legs',
}
