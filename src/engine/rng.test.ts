import { describe, expect, it } from 'vitest'
import { hashString, mulberry32 } from './rng'

describe('mulberry32', () => {
  it('is deterministic for the same seed', () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    for (let i = 0; i < 100; i++) expect(a()).toBe(b())
  })

  it('stays in [0, 1) and averages about 0.5', () => {
    const r = mulberry32(7)
    let sum = 0
    const n = 100_000
    for (let i = 0; i < n; i++) {
      const v = r()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
      sum += v
    }
    expect(sum / n).toBeCloseTo(0.5, 2)
  })
})

describe('hashString', () => {
  it('is stable and distinguishes inputs', () => {
    expect(hashString('abc')).toBe(hashString('abc'))
    expect(hashString('abc')).not.toBe(hashString('abd'))
  })
})
