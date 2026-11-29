/**
 * Overload line effects, their appear rates and per-tier ("Phase") values.
 *
 * Sources (see MECHANICS.md §1):
 * - Appear rates: NIKKE Synergy probability tables (updated 2026-11-11), matches L&W and legacy.
 * - Tier values: Loot & Waifus "Understanding OL gear" (updated 2026-07-04).
 *   The ATK row was checked against the in-game probability screen on 2026-11-26. Hit Rate,
 *   Charge DMG and DEF share ATK's range. The legacy file had small rounding differences at
 *   T7–T9 (e.g. ATK T7 8.99 vs in-game 9.00), so the L&W values are used.
 */

export const EFFECT_IDS = [
  'max_ammo',
  'charge_spd',
  'charge_dmg',
  'crit_rate',
  'hit_rate',
  'atk',
  'elem',
  'crit_dmg',
  'def',
] as const

export type EffectId = (typeof EFFECT_IDS)[number]

export interface EffectDef {
  id: EffectId
  name: string
  short: string
  /** Chance of this effect being drawn for a line, out of the full pool of 9 (sums to 1). */
  appearRate: number
  /** Value in % for tiers 1..15 (index 0 = tier 1). */
  values: readonly number[]
}

// Same range for ATK, Hit Rate, Charge DMG and DEF (in-game verified for ATK).
const PCT_4_77 = [4.77, 5.47, 6.18, 6.88, 7.59, 8.29, 9.0, 9.7, 10.4, 11.11, 11.81, 12.52, 13.22, 13.93, 14.63]

export const EFFECTS: Record<EffectId, EffectDef> = {
  max_ammo: {
    id: 'max_ammo',
    name: 'Increased Max Ammunition Capacity',
    short: 'Ammo',
    appearRate: 0.12,
    values: [27.84, 31.95, 36.06, 40.17, 44.28, 48.39, 52.5, 56.6, 60.71, 64.82, 68.93, 73.04, 77.15, 81.26, 85.37],
  },
  charge_spd: {
    id: 'charge_spd',
    name: 'Charge Speed',
    short: 'Chg SPD',
    appearRate: 0.12,
    values: [1.98, 2.28, 2.57, 2.86, 3.16, 3.45, 3.75, 4.04, 4.33, 4.63, 4.92, 5.21, 5.51, 5.8, 6.09],
  },
  charge_dmg: {
    id: 'charge_dmg',
    name: 'Charge Damage',
    short: 'Chg DMG',
    appearRate: 0.12,
    values: PCT_4_77,
  },
  crit_rate: {
    id: 'crit_rate',
    name: 'Critical Rate',
    short: 'Crit Rate',
    appearRate: 0.12,
    values: [2.3, 2.64, 2.98, 3.32, 3.66, 4.0, 4.35, 4.69, 5.03, 5.37, 5.71, 6.05, 6.39, 6.73, 7.07],
  },
  hit_rate: {
    id: 'hit_rate',
    name: 'Hit Rate',
    short: 'Hit Rate',
    appearRate: 0.12,
    values: PCT_4_77,
  },
  atk: {
    id: 'atk',
    name: 'Increased ATK',
    short: 'ATK',
    appearRate: 0.1,
    values: PCT_4_77,
  },
  elem: {
    id: 'elem',
    name: 'Increased Elemental Advantage Dmg',
    short: 'Elem',
    appearRate: 0.1,
    values: [9.54, 10.94, 12.34, 13.75, 15.15, 16.55, 17.95, 19.35, 20.75, 22.15, 23.56, 24.96, 26.36, 27.76, 29.16],
  },
  crit_dmg: {
    id: 'crit_dmg',
    name: 'Increased Critical Damage',
    short: 'Crit DMG',
    appearRate: 0.1,
    values: [6.64, 7.62, 8.6, 9.58, 10.56, 11.54, 12.52, 13.5, 14.48, 15.46, 16.44, 17.42, 18.4, 19.38, 20.36],
  },
  def: {
    id: 'def',
    name: 'Increased DEF',
    short: 'DEF',
    appearRate: 0.1,
    values: PCT_4_77,
  },
}

/** Value in % of an effect at a tier (1..15). */
export function effectValue(effect: EffectId, tier: number): number {
  return EFFECTS[effect].values[tier - 1]
}

/**
 * Phase (tier) of an effect from the % shown in-game, e.g. ATK 11.11 → 10. Picks the nearest
 * listed value, so small rounding differences still map correctly. Throws if nothing is within 0.05.
 */
export function tierFromValue(effect: EffectId, value: number): number {
  const values = EFFECTS[effect].values
  let best = 0
  for (let i = 1; i < values.length; i++) if (Math.abs(values[i] - value) < Math.abs(values[best] - value)) best = i
  if (Math.abs(values[best] - value) > 0.05) throw new Error(`${value}% is not a known ${EFFECTS[effect].short} value`)
  return best + 1
}

/**
 * Effects in A–Z order of their short names, for lists on screen (owner request, 2026-11-29).
 * The roll engine keeps using EFFECT_IDS, so seeded results don't change.
 */
export const EFFECT_IDS_AZ: readonly EffectId[] = [...EFFECT_IDS].sort((a, b) =>
  EFFECTS[a].short.localeCompare(EFFECTS[b].short, 'en', { sensitivity: 'base' }),
)
