import { describe, expect, it } from 'vitest'
import { customLockCostPerRoll, moduleLockCost, rerollCost, rollCost } from './cost'

// Every case below is the project owner's in-game description (MECHANICS.md §4).
describe('re-roll cost', () => {
  it('is 1 / 2 / 3 Custom Modules for 0 / 1 / 2 locked lines', () => {
    expect(rerollCost(0)).toBe(1)
    expect(rerollCost(1)).toBe(2)
    expect(rerollCost(2)).toBe(3)
    expect(() => rerollCost(3)).toThrow()
  })

  it('depends only on how many lines are locked, not the lock type', () => {
    expect(rollCost(['module', null, null]).modules).toBe(2)
    expect(rollCost([null, 'custom', null]).modules).toBe(2)
    expect(rollCost(['module', 'custom', null]).modules).toBe(3)
    expect(rollCost([null, 'custom', 'custom']).modules).toBe(3)
  })
})

describe('module lock (permanent, one-time)', () => {
  it('costs 2 / 3 / 4 Custom Modules for the 1st / 2nd / 3rd locked line', () => {
    expect(moduleLockCost(0)).toBe(2)
    expect(moduleLockCost(1)).toBe(3)
    expect(moduleLockCost(2)).toBe(4)
  })

  it('adds no Custom Lock cost to re-rolls', () => {
    expect(customLockCostPerRoll(['module', null, null])).toBe(0)
    expect(customLockCostPerRoll(['module', 'module', null])).toBe(0)
  })
})

describe('Custom Lock (paid on every re-roll)', () => {
  it('1 line, nothing else locked: 20', () => {
    expect(customLockCostPerRoll([null, 'custom', null])).toBe(20)
  })
  it('2 lines: 50 (20 + 30)', () => {
    expect(customLockCostPerRoll([null, 'custom', 'custom'])).toBe(50)
  })
  it('1 line while another is module-locked: 30', () => {
    expect(customLockCostPerRoll(['module', null, 'custom'])).toBe(30)
  })
  it('nothing locked: 0', () => {
    expect(rollCost([null, null, null])).toEqual({ modules: 1, customLocks: 0 })
  })
})

describe('lock order trick (owner, 2026-11-26)', () => {
  it('Custom Locks do not raise the price of a permanent module lock', () => {
    // 1 line Custom-Locked, 0 module-locked → next module lock is the 1st: 2.
    expect(moduleLockCost(0)).toBe(2)
  })

  it('Custom Lock one line, then module-lock the other in the same step: 20 locks + 2 modules', () => {
    // Re-roll with 2 locked lines = 3 modules, plus the one-time module lock of 2.
    expect(rollCost(['module', 'custom', null], 1)).toEqual({ modules: 5, customLocks: 20 })
  })

  it('on later re-rolls the module lock already exists, so the Custom Lock costs 30', () => {
    expect(rollCost(['module', 'custom', null])).toEqual({ modules: 3, customLocks: 30 })
  })

  it('placing a first module lock alone costs 2 on top of the re-roll', () => {
    expect(rollCost(['module', null, null], 1)).toEqual({ modules: 4, customLocks: 0 })
  })
})
