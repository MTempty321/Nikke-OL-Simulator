/** The app's saved data: characters, their 4 pieces, and the player's settings. */
import type { EffectId } from '../data/effects.ts'
import { PIECES, type PieceId } from '../data/rules.ts'
import type { UnitLineGoal } from '../engine/distribute.ts'
import type { GoalSlot } from '../engine/goals.ts'
import type { IncomeSettings } from '../engine/income.ts'
import type { Line } from '../engine/roll.ts'

export const SAVE_VERSION = 6

export interface PieceData {
  /** Always 3 entries; null = empty line. */
  lines: (Line | null)[]
  /** Always 3 entries; only permanent (module) locks are saved, Custom Locks last one roll. */
  locks: ('module' | null)[]
  /** Always 3 entries; a goal with no effects is unused. */
  goals: GoalSlot[]
  /** Leave this piece out of the plan. */
  ignored: boolean
}

export interface Character {
  id: string
  name: string
  pieces: Record<PieceId, PieceData>
  /** Character-level line goals; when enabled they replace the pieces' own goals. */
  unitGoals?: UnitGoals
  /** Nice-to-have effects (filler lines): kept when they show up, never locked or paid for. */
  niceToHave?: EffectId[]
  /**
   * "Just the lines" mode: plan, simulate and estimate as if every goal said "any Phase" (the Phases
   * set stay saved for when it's turned off). % total goals count their lines only, too.
   */
  linesOnly?: boolean
  /** How much the player cares about building her now; missing = not a focus. */
  priority?: Priority
  /** Groups she's built for: Raids, Campaign, PvP or the player's own ("Shotgun team"). */
  tags?: string[]
  /** Tags she's the Current target for (one character per tag; always a subset of `tags`). */
  targetFor?: string[]
}

export type Priority = 'high' | 'medium' | 'low'

export interface UnitGoals {
  enabled: boolean
  lines: UnitLineGoal[]
}

export interface Settings {
  income: IncomeSettings
  allowCustomLocks: boolean
}

export interface AppData {
  version: typeof SAVE_VERSION
  characters: Character[]
  selectedId: string | null
  settings: Settings
  /** Tags the player made (the built-in ones aren't stored). */
  customTags?: string[]
}

export const emptyGoal = (): GoalSlot => ({ effects: [], minTier: 11 })

export function emptyPiece(): PieceData {
  return { lines: [null, null, null], locks: [null, null, null], goals: [emptyGoal(), emptyGoal(), emptyGoal()], ignored: false }
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

export function newCharacter(name: string): Character {
  const pieces = Object.fromEntries(PIECES.map((p) => [p, emptyPiece()])) as Record<PieceId, PieceData>
  return { id: newId(), name, pieces }
}

export function defaultSettings(): Settings {
  return { income: { playerLevel: 600, stock: { modules: 0, shards: 0, customLocks: 0 } }, allowCustomLocks: true }
}

export function emptyData(): AppData {
  return { version: SAVE_VERSION, characters: [], selectedId: null, settings: defaultSettings() }
}

/** Goals that the same effect appears in twice can never all be met; the UI warns about this. */
export function duplicateGoalEffects(goals: readonly GoalSlot[]): EffectId[] {
  const active = goals.filter((g) => g.effects.length > 0)
  const single = active.filter((g) => g.effects.length === 1).map((g) => g.effects[0])
  return [...new Set(single.filter((e, i) => single.indexOf(e) !== i))]
}

/**
 * A starting point for character goals, taken from the pieces' own goals: an effect that is a
 * piece's only choice counts toward its minimum, and "A or B" goals add room to the maximum.
 */
export function unitGoalsFromPieces(c: Character): UnitLineGoal[] {
  const out = new Map<EffectId, UnitLineGoal>()
  for (const p of PIECES) {
    const piece = c.pieces[p]
    if (piece.ignored) continue
    for (const g of piece.goals) {
      for (const e of g.effects) {
        const cur = out.get(e) ?? { effect: e, min: 0, max: 0, minTier: g.minTier }
        if (g.effects.length === 1) cur.min++
        cur.max++
        cur.minTier = Math.max(cur.minTier, g.minTier)
        out.set(e, cur)
      }
    }
  }
  return [...out.values()].map((g) => ({ ...g, max: Math.min(g.max, 4), min: Math.min(g.min, 4) }))
}
