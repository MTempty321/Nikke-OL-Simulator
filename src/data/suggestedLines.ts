/**
 * Suggested Overload lines per character, as structured data with attribution (never copied guide
 * text). Load one into a character's goals from the Character goals box.
 *
 * Add entries from guides as the owner sends them. Guides usually give line COUNTS only; when no
 * minimum Phase is given, 11 (the tool's default, "blue" lines) is used and the note says so.
 */
import type { UnitLineGoal } from '../engine/distribute.ts'

export interface SuggestedBuild {
  id: string
  /** Character name as the guide writes it. */
  character: string
  label: string
  source: string
  url: string
  /** When the guide was checked. */
  checked: string
  lines: UnitLineGoal[]
  note?: string
}

export const SUGGESTED_BUILDS: readonly SuggestedBuild[] = [
  {
    id: 'neon-prydwen-ideal',
    character: 'Neon',
    label: 'Ideal',
    source: "Prydwen.gg, OL gear tab (owner's screenshot)",
    url: 'https://www.prydwen.gg/nikke/builds',
    checked: '2026-11-27',
    lines: [
      { effect: 'elem', min: 4, max: 4, minTier: 11 },
      { effect: 'charge_spd', min: 4, max: 4, minTier: 11 },
      { effect: 'atk', min: 2, max: 3, minTier: 11 },
      { effect: 'max_ammo', min: 1, max: 2, minTier: 11 },
    ],
    note: "Prydwen gives line counts only; minimum Phase 11 is this tool's default.",
  },
]

/** Builds for a character name, best match first ("Neon: OS" matches "Neon"). */
export function buildsFor(name: string): SuggestedBuild[] {
  const n = name.toLowerCase()
  const score = (b: SuggestedBuild) => {
    const c = b.character.toLowerCase()
    return n === c ? 2 : n.startsWith(c) || c.startsWith(n) ? 1 : 0
  }
  return [...SUGGESTED_BUILDS].sort((a, b) => score(b) - score(a))
}
