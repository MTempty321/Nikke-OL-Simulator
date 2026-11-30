import { PIECES } from '../data/rules.ts'
import type { ReadNikke } from '../import/shiftypad.ts'
import { type Character, newCharacter } from './model.ts'

export interface ImportPlan {
  nikke: ReadNikke
  /** The character with the same name that would be updated; undefined = added as new. */
  existing?: Character
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Which Nikkes would update an existing character (same name) and which would be added. */
export function planImport(characters: readonly Character[], nikkes: readonly ReadNikke[]): ImportPlan[] {
  return nikkes.map((nikke) => ({ nikke, existing: characters.find((c) => sameName(c.name, nikke.name)) }))
}

/**
 * Applies the import: new Nikkes become characters with their lines (no goals yet); existing ones
 * get their lines replaced, keeping goals and settings. ShiftyPad doesn't show locks, so a lock is
 * kept only where the same effect is still on that line.
 */
export function applyImport(characters: readonly Character[], plans: readonly ImportPlan[]): Character[] {
  const out = [...characters]
  for (const { nikke, existing } of plans) {
    if (existing) {
      const i = out.findIndex((c) => c.id === existing.id)
      const c = out[i]
      const pieces = { ...c.pieces }
      for (const p of PIECES) {
        const lines = [...nikke.pieces[p]]
        const locks = c.pieces[p].locks.map((k, j) => (k && lines[j]?.effect === c.pieces[p].lines[j]?.effect ? k : null))
        pieces[p] = { ...c.pieces[p], lines, locks }
      }
      out[i] = { ...c, pieces }
    } else {
      const c = newCharacter(nikke.name)
      for (const p of PIECES) c.pieces[p] = { ...c.pieces[p], lines: [...nikke.pieces[p]] }
      out.push(c)
    }
  }
  return out
}
