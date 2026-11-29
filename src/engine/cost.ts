import { CUSTOM_LOCK_COST_BY_ORDER, MODULE_LOCK_COST_BY_ORDER, REROLL_COST_BY_LOCKED } from '../data/costs.ts'

/** How a line is locked, if at all. */
export type LockKind = 'module' | 'custom' | null
export type LockKinds = readonly [LockKind, LockKind, LockKind]

export interface RollCost {
  modules: number
  customLocks: number
}

/** Custom Modules for one re-roll, by number of locked lines (any lock type). */
export function rerollCost(lockedCount: number): number {
  const cost = REROLL_COST_BY_LOCKED[lockedCount]
  if (cost === undefined) throw new Error(`Cannot re-roll with ${lockedCount} locked lines`)
  return cost
}

/**
 * One-time Custom Module cost to permanently lock a line, given how many lines are already
 * MODULE-locked. Custom-Locked lines don't raise this price (confirmed by owner 2026-11-26).
 */
export function moduleLockCost(alreadyModuleLocked: number): number {
  const cost = MODULE_LOCK_COST_BY_ORDER[alreadyModuleLocked]
  if (cost === undefined) throw new Error(`Cannot lock a line when ${alreadyModuleLocked} are already locked`)
  return cost
}

/**
 * Custom Locks spent on ONE re-roll. Lines that are already permanently (module) locked count first;
 * each Custom-Locked line is then priced 20 for the 1st locked line, 30 for the 2nd.
 * e.g. 1 custom → 20; 2 custom → 50; 1 custom while another line is module-locked → 30.
 *
 * `newModuleLocks`: module locks being placed in this same step. Placing the Custom Lock first
 * keeps it at 20 (owner's trick: Custom Lock one line for 20, then module-lock the other for 2).
 */
export function customLockCostPerRoll(locks: LockKinds, newModuleLocks = 0): number {
  const moduleCount = locks.filter((k) => k === 'module').length
  const customCount = locks.filter((k) => k === 'custom').length
  if (moduleCount + customCount > 2) throw new Error('Cannot re-roll with 3 locked lines')
  if (newModuleLocks > moduleCount) throw new Error('More new module locks than module-locked lines')
  const before = moduleCount - newModuleLocks
  let cost = 0
  for (let k = before; k < before + customCount; k++) cost += CUSTOM_LOCK_COST_BY_ORDER[k]
  return cost
}

/**
 * Total cost of one re-roll with these locks, including one-time module lock costs for the
 * `newModuleLocks` permanent locks placed in this step (Custom Locks are placed first, so they're
 * priced cheapest, and module locks are priced by module-locked lines only).
 */
export function rollCost(locks: LockKinds, newModuleLocks = 0): RollCost {
  const locked = locks.filter((k) => k !== null).length
  const existingModule = locks.filter((k) => k === 'module').length - newModuleLocks
  let lockModules = 0
  for (let k = 0; k < newModuleLocks; k++) lockModules += moduleLockCost(existingModule + k)
  return { modules: rerollCost(locked) + lockModules, customLocks: customLockCostPerRoll(locks, newModuleLocks) }
}
