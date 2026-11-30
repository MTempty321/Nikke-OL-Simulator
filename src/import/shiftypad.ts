/**
 * Reads what the ShiftyPad helper (bookmarklet) copied from a player's own ShiftyPad pages.
 *
 * The helper only copies the visible page text: each Nikke's name and the four "Change Equipment
 * Effects" blocks (Head, Torso, Arms, Legs). All the parsing happens here, where it can be tested.
 * ShiftyPad shows no locks, so imported lines come in unlocked. Findings: PLAN.md, Stage 8.
 */
import { EFFECT_IDS, EFFECTS, type EffectId, tierFromValue } from '../data/effects.ts'
import { PIECES, type PieceId } from '../data/rules.ts'
import type { Line } from '../engine/roll.ts'

export const HELPER_FORMAT = 'ol-gear-shiftypad'

/** What's in a gear slot: Overload gear, other (lower-tier) gear, or nothing. */
export type GearKind = 'overload' | 'other' | 'none'

/** One Nikke as the helper copies it: her name and the raw text of each equipment block. */
export interface HelperNikke {
  name: string
  blocks: string[]
  /** Per slot, from the icon's fade colour. Missing in older copies: then every piece counts as Overload. */
  gear?: GearKind[]
}

export interface HelperPayload {
  format: typeof HELPER_FORMAT
  version: 1
  nikkes: HelperNikke[]
}

export type PieceLines = [Line | null, Line | null, Line | null]

export interface ReadNikke {
  name: string
  pieces: Record<PieceId, PieceLines>
  gear: Record<PieceId, GearKind>
  /** Anything that couldn't be read; the Nikke is still usable, those lines are left empty. */
  problems: string[]
}

const NOT_OBTAINED = 'Effect not obtained'
const stripIncreased = (s: string) =>
  s
    .replace(/^Increased\s+/i, '')
    .trim()
    .toLowerCase()

/** "Increased Elemental Advantage Dmg" → 'elem' (English site only). */
export function effectFromLabel(label: string): EffectId | null {
  const want = stripIncreased(label)
  return EFFECT_IDS.find((id) => stripIncreased(EFFECTS[id].name) === want) ?? null
}

/** The 3 lines of one "Change Equipment Effects" block. */
export function readBlock(text: string, pieceName = 'piece'): { lines: PieceLines; problems: string[] } {
  const tokens = text
    .split('\n')
    .map((t) => t.trim())
    .filter(Boolean)
  // Skip the heading and the "The effect will be enabled when entering a battle." note.
  let i = tokens.findIndex((t) => t === NOT_OBTAINED || /^Increased\s/i.test(t))
  const lines: (Line | null)[] = []
  const problems: string[] = []
  while (i >= 0 && i < tokens.length && lines.length < 3) {
    const t = tokens[i]
    if (t === NOT_OBTAINED) {
      lines.push(null)
      i++
      continue
    }
    const pct = /^(\d+(?:\.\d+)?)%$/.exec(tokens[i + 1] ?? '')
    if (!/^Increased\s/i.test(t) || !pct) break
    const effect = effectFromLabel(t)
    if (!effect) {
      problems.push(`${pieceName} line ${lines.length + 1}: unknown effect "${t}"`)
      lines.push(null)
    } else {
      try {
        lines.push({ effect, tier: tierFromValue(effect, Number(pct[1])) })
      } catch {
        problems.push(`${pieceName} line ${lines.length + 1}: ${pct[1]}% isn't a known ${EFFECTS[effect].short} value`)
        lines.push(null)
      }
    }
    i += 2
  }
  if (lines.length < 3 && i < 0) problems.push(`${pieceName}: no Overload lines found`)
  while (lines.length < 3) lines.push(null)
  return { lines: lines as PieceLines, problems }
}

const PIECE_LABEL: Record<PieceId, string> = { head: 'Head', torso: 'Torso', arms: 'Arms', legs: 'Legs' }

/** Turns what the helper copied into Nikkes with lines and Phases. Throws if it isn't helper output. */
export function readHelperPayload(text: string): ReadNikke[] {
  let x: unknown
  try {
    x = JSON.parse(text.trim())
  } catch {
    throw new Error('That isn\'t what the ShiftyPad helper copies. Click "Copy for the optimizer" on ShiftyPad, then paste here.')
  }
  const p = x as Partial<HelperPayload>
  if (!p || p.format !== HELPER_FORMAT || !Array.isArray(p.nikkes))
    throw new Error('That isn\'t what the ShiftyPad helper copies. Click "Copy for the optimizer" on ShiftyPad, then paste here.')
  return p.nikkes
    .filter((n): n is HelperNikke => !!n && typeof n.name === 'string' && Array.isArray(n.blocks))
    .map((n) => {
      const problems: string[] = []
      if (n.blocks.length !== 4) problems.push(`found ${n.blocks.length} equipment blocks instead of 4; only the first 4 are used`)
      const gear = Object.fromEntries(
        PIECES.map((piece, i) => {
          const g = Array.isArray(n.gear) ? n.gear[i] : undefined
          return [piece, g === 'other' || g === 'none' ? g : 'overload']
        }),
      ) as Record<PieceId, GearKind>
      const pieces = Object.fromEntries(
        PIECES.map((piece, i) => {
          const block = n.blocks[i]
          if (typeof block !== 'string' || gear[piece] !== 'overload') return [piece, [null, null, null]]
          const r = readBlock(block, PIECE_LABEL[piece])
          problems.push(...r.problems)
          return [piece, r.lines]
        }),
      ) as Record<PieceId, PieceLines>
      return { name: n.name.trim() || 'Unnamed Nikke', pieces, gear, problems }
    })
}
