/**
 * Re-roll and lock prices. Confirmed in-game by the project owner, 2026-11-26 (MECHANICS.md §4).
 */

/** Custom Modules per re-roll (Change Effects or Reroll Values), by number of locked lines (any lock type). */
export const REROLL_COST_BY_LOCKED = [1, 2, 3] as const

/** One-time Custom Module cost of a permanent lock: the 1st, 2nd or 3rd locked line. */
export const MODULE_LOCK_COST_BY_ORDER = [2, 3, 4] as const

/** Custom Locks spent per re-roll for a Custom-Locked line: the 1st or 2nd locked line. */
export const CUSTOM_LOCK_COST_BY_ORDER = [20, 30] as const
