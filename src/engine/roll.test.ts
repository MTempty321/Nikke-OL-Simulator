import { describe, expect, it } from 'vitest'
import { EFFECT_IDS, EFFECTS, type EffectId } from '../data/effects'
import { TIER_ODDS } from '../data/rules'
import { mulberry32 } from './rng'
import { changeEffects, EMPTY_LINES, type Line, type Lines, NO_LOCKS, rerollValues, rollTier } from './roll'

const N = 200_000
/** About 5 standard deviations for a proportion near 0.5 at N = 200k. */
const TOL = 0.006

function expectNear(actual: number, expected: number, tol = TOL) {
  expect(Math.abs(actual - expected), `expected ${actual} ≈ ${expected}`).toBeLessThanOrEqual(tol)
}

const atk = (tier: number): Line => ({ effect: 'atk', tier })

describe('rollTier', () => {
  it('matches in-game odds (12/7/1)', () => {
    const rng = mulberry32(1)
    const counts = new Array(16).fill(0)
    for (let i = 0; i < N; i++) counts[rollTier(rng)]++
    for (let t = 1; t <= 15; t++) expectNear(counts[t] / N, TIER_ODDS[t - 1], 0.003)
  })

  it('never returns the excluded tier and rescales the rest', () => {
    const rng = mulberry32(2)
    const counts = new Array(16).fill(0)
    for (let i = 0; i < N; i++) counts[rollTier(rng, 3)]++
    expect(counts[3]).toBe(0)
    expectNear(counts[15] / N, 0.01 / 0.88, 0.002)
    expectNear(counts[1] / N, 0.12 / 0.88, 0.003)
  })
})

describe('changeEffects', () => {
  it('activates lines 1/2/3 at 100/50/30%', () => {
    const rng = mulberry32(3)
    const active = [0, 0, 0]
    for (let i = 0; i < N; i++) {
      const out = changeEffects(EMPTY_LINES, NO_LOCKS, rng)
      out.forEach((l, j) => l && active[j]++)
    }
    expectNear(active[0] / N, 1, 0)
    expectNear(active[1] / N, 0.5)
    expectNear(active[2] / N, 0.3)
  })

  it('draws line 1 effects at their appear rates', () => {
    const rng = mulberry32(4)
    const counts = new Map<EffectId, number>()
    for (let i = 0; i < N; i++) {
      const e = changeEffects(EMPTY_LINES, NO_LOCKS, rng)[0]!.effect
      counts.set(e, (counts.get(e) ?? 0) + 1)
    }
    for (const id of EFFECT_IDS) expectNear((counts.get(id) ?? 0) / N, EFFECTS[id].appearRate, 0.003)
  })

  it('rescales effect odds when an effect is already on the piece (locked ATK)', () => {
    const rng = mulberry32(5)
    const prev: Lines = [atk(5), null, null]
    const counts = new Map<EffectId, number>()
    let n = 0
    for (let i = 0; i < N; i++) {
      const line2 = changeEffects(prev, [true, false, false], rng)[1]
      if (!line2) continue
      n++
      counts.set(line2.effect, (counts.get(line2.effect) ?? 0) + 1)
    }
    expect(counts.get('atk')).toBeUndefined()
    expectNear((counts.get('max_ammo') ?? 0) / n, 0.12 / 0.9, 0.005)
    expectNear((counts.get('elem') ?? 0) / n, 0.1 / 0.9, 0.005)
  })

  it('never puts the same effect on two lines', () => {
    const rng = mulberry32(6)
    let prev: Lines = EMPTY_LINES
    for (let i = 0; i < 50_000; i++) {
      prev = changeEffects(prev, [false, i % 2 === 0, false], rng)
      const effects = prev.filter((l) => l).map((l) => l!.effect)
      expect(new Set(effects).size).toBe(effects.length)
    }
  })

  it('keeps locked lines exactly as they were', () => {
    const rng = mulberry32(7)
    const prev: Lines = [null, atk(9), { effect: 'elem', tier: 12 }]
    for (let i = 0; i < 10_000; i++) {
      const out = changeEffects(prev, [false, true, true], rng)
      expect(out[1]).toEqual(prev[1])
      expect(out[2]).toEqual(prev[2])
    }
  })

  it('no-identical rule: a line never comes back with the same effect and tier', () => {
    const rng = mulberry32(8)
    const prev: Lines = [atk(5), null, null]
    let sameEffect = 0
    const tiers = new Array(16).fill(0)
    for (let i = 0; i < N; i++) {
      const l1 = changeEffects(prev, NO_LOCKS, rng)[0]!
      if (l1.effect !== 'atk') continue
      sameEffect++
      tiers[l1.tier]++
    }
    expect(tiers[5]).toBe(0)
    // ATK appears on line 1 at its normal 10%; its tier is rescaled excluding T5.
    expectNear(sameEffect / N, 0.1, 0.003)
    expectNear(tiers[1] / sameEffect, 0.12 / 0.88, 0.01)
  })

  it('an empty line may stay empty', () => {
    const rng = mulberry32(9)
    let emptyAgain = 0
    for (let i = 0; i < 10_000; i++) if (!changeEffects([atk(1), null, null], NO_LOCKS, rng)[1]) emptyAgain++
    expect(emptyAgain).toBeGreaterThan(4000)
  })

  it('refuses to roll with all 3 lines locked', () => {
    expect(() => changeEffects([atk(1), null, null], [true, true, true], mulberry32(1))).toThrow()
  })
})

describe('rerollValues', () => {
  it('changes only tiers, keeps effects, leaves empty lines empty, never repeats a tier', () => {
    const rng = mulberry32(10)
    const prev: Lines = [atk(7), null, { effect: 'elem', tier: 2 }]
    for (let i = 0; i < 20_000; i++) {
      const out = rerollValues(prev, NO_LOCKS, rng)
      expect(out[0]!.effect).toBe('atk')
      expect(out[0]!.tier).not.toBe(7)
      expect(out[1]).toBeNull()
      expect(out[2]!.effect).toBe('elem')
      expect(out[2]!.tier).not.toBe(2)
    }
  })

  it('from T15 the line can only go down, and T11–14 are each 1/99', () => {
    const rng = mulberry32(11)
    const tiers = new Array(16).fill(0)
    for (let i = 0; i < N; i++) tiers[rerollValues([atk(15), null, null], NO_LOCKS, rng)[0]!.tier]++
    expect(tiers[15]).toBe(0)
    expectNear(tiers[11] / N, 0.01 / 0.99, 0.002)
    expectNear(tiers[1] / N, 0.12 / 0.99, 0.003)
  })

  it('keeps locked lines', () => {
    const rng = mulberry32(12)
    const prev: Lines = [atk(3), { effect: 'elem', tier: 9 }, null]
    for (let i = 0; i < 5_000; i++) expect(rerollValues(prev, [false, true, false], rng)[1]).toEqual(prev[1])
  })
})
