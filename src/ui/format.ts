import { EFFECTS, type EffectId } from '../data/effects.ts'

export const fmtNum = (n: number) => Math.round(n).toLocaleString()

export function fmtDays(d: number): string {
  if (d === Infinity) return 'never (no income)'
  if (d <= 0) return 'now'
  const n = Math.ceil(d)
  return `~${n} day${n === 1 ? '' : 's'}`
}

export const fmtValue = (effect: EffectId, tier: number) => `${EFFECTS[effect].values[tier - 1].toFixed(2)}%`

/** Colour band, matching the game: blue text from Phase 11, black at 15. */
export function phaseClass(tier: number): string {
  if (tier >= 15) return 'phase-max'
  if (tier >= 11) return 'phase-high'
  if (tier >= 6) return 'phase-mid'
  return 'phase-low'
}

/** "+15 modules", "about the same", "−8 modules but +420 Custom Locks". */
export function diffText(dModules: number, dLocks: number): string {
  const m = Math.round(dModules)
  const l = Math.round(dLocks)
  const parts: string[] = []
  if (Math.abs(m) >= 1) parts.push(`${m > 0 ? '+' : '−'}${Math.abs(m)} modules`)
  if (Math.abs(l) >= 1) parts.push(`${l > 0 ? '+' : '−'}${fmtNum(Math.abs(l))} Custom Locks`)
  if (parts.length === 0) return 'about the same'
  return parts.join(parts.length === 2 && m > 0 !== l > 0 ? ' but ' : ', ')
}
