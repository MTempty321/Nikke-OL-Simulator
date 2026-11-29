import { describe, expect, it } from 'vitest'
import { tierFromValue } from './effects'

describe('tierFromValue', () => {
  // Values read off the owner's in-game screenshots, 2026-11-26.
  it.each([
    ['atk', 11.11, 10],
    ['atk', 12.52, 12],
    ['elem', 19.35, 8],
    ['elem', 22.15, 10],
    ['elem', 23.56, 11],
    ['elem', 26.36, 13],
    ['max_ammo', 81.26, 14],
    ['max_ammo', 44.28, 5],
    ['max_ammo', 40.17, 4],
    ['crit_dmg', 10.56, 5],
  ] as const)('%s %s%% is Phase %s', (effect, value, tier) => {
    expect(tierFromValue(effect, value)).toBe(tier)
  })

  it('rejects values that are not on the table', () => {
    expect(() => tierFromValue('atk', 50)).toThrow()
  })
})
