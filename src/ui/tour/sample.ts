import type { GoalSlot } from '../../engine/goals.ts'
import type { AppData, Character, PieceData } from '../model.ts'
import { SAMPLE_ID, SAMPLE_NAME } from './steps.ts'

const goals = (): GoalSlot[] => [
  { effects: ['elem'], minTier: 11 },
  { effects: ['atk'], minTier: 11 },
  { effects: [], minTier: 11 },
]
const piece = (lines: PieceData['lines'], locks: PieceData['locks'] = [null, null, null]): PieceData => ({
  lines,
  locks,
  goals: goals(),
  ignored: false,
})

/**
 * The tour's practice character: goals of Elem + ATK (Phase 11+) on every piece. Head starts empty
 * (the tour has you enter its first line and its ATK goal), Arms is already done (the tour shows you
 * a finished piece), and the others are part-way, so the Planner has something real to show.
 * Character goals are ready but off: 4 Elem, 4 ATK, 2 Ammo, 1 Crit DMG, to show how lines get spread.
 */
export function makeSample(): Character {
  const head = piece([null, null, null])
  head.goals[1] = { effects: [], minTier: 11 }
  return {
    id: SAMPLE_ID,
    name: SAMPLE_NAME,
    pieces: {
      head,
      torso: piece([{ effect: 'atk', tier: 4 }, { effect: 'elem', tier: 11 }, null], [null, 'module', null]),
      arms: piece([{ effect: 'elem', tier: 12 }, { effect: 'atk', tier: 11 }, null]),
      legs: piece([{ effect: 'crit_rate', tier: 3 }, null, null]),
    },
    unitGoals: {
      enabled: false,
      lines: [
        { effect: 'elem', min: 4, max: 4, minTier: 11 },
        { effect: 'atk', min: 4, max: 4, minTier: 11 },
        { effect: 'max_ammo', min: 2, max: 2, minTier: 1 },
        { effect: 'crit_dmg', min: 1, max: 1, minTier: 1 },
      ],
    },
  }
}

/**
 * Drops a practice Rapi left behind by a tour that never finished (e.g. the page was refreshed or
 * closed mid-tour). Used when the app loads, since no tour can be running yet at that point.
 */
export function withoutSample(d: AppData): AppData {
  if (!d.characters.some((c) => c.id === SAMPLE_ID)) return d
  const characters = d.characters.filter((c) => c.id !== SAMPLE_ID)
  return { ...d, characters, selectedId: d.selectedId === SAMPLE_ID ? (characters[0]?.id ?? null) : d.selectedId }
}
