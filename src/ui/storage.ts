/**
 * Saving in the browser, plus JSON export/import. Import accepts:
 * - this app's own export (version 6),
 * - the old single-file app's save (`nikke_ol_optimizer_v5`, see legacy/index.html),
 * - a unit file from `examples/` (lines written as in-game % values).
 */
import { EFFECT_IDS, type EffectId, tierFromValue } from '../data/effects.ts'
import { MAX_TIER, PIECES, type PieceId } from '../data/rules.ts'
import { MAX_ANOMALY_STAGE } from '../data/income.ts'
import type { GoalSlot } from '../engine/goals.ts'
import type { Line } from '../engine/roll.ts'
import { BUILT_IN_TAGS } from './focus.ts'
import {
  type AppData,
  type Character,
  defaultSettings,
  emptyData,
  emptyGoal,
  emptyPiece,
  newId,
  type PieceData,
  SAVE_VERSION,
  type Settings,
} from './model.ts'

export const STORAGE_KEY = 'ol-gear-optimizer-v6'
export const LEGACY_STORAGE_KEY = 'nikke_ol_optimizer_v5'

type Json = Record<string, unknown>
const isObj = (x: unknown): x is Json => typeof x === 'object' && x !== null && !Array.isArray(x)
const isEffect = (x: unknown): x is EffectId => typeof x === 'string' && (EFFECT_IDS as readonly string[]).includes(x)
const clampTier = (t: unknown) => Math.min(MAX_TIER, Math.max(1, Math.round(Number(t) || 1)))
const three = <T>(xs: T[] | undefined, fill: () => T): T[] => [0, 1, 2].map((i) => xs?.[i] ?? fill())

// ---------- Cleaning (anything loaded is checked, so a damaged file can't break the app) ----------

function cleanLine(x: unknown): Line | null {
  if (!isObj(x) || !isEffect(x.effect)) return null
  return { effect: x.effect, tier: clampTier(x.tier) }
}

function cleanGoal(x: unknown): GoalSlot {
  if (!isObj(x) || !Array.isArray(x.effects)) return emptyGoal()
  return {
    effects: [...new Set(x.effects.filter(isEffect))],
    minTier: clampTier(x.minTier),
  }
}

function cleanPiece(x: unknown): PieceData {
  if (!isObj(x)) return emptyPiece()
  const lines = three(Array.isArray(x.lines) ? x.lines.map(cleanLine) : undefined, () => null)
  return {
    lines,
    locks: three(Array.isArray(x.locks) ? x.locks.map((k, i) => (k === 'module' && lines[i] ? 'module' : null)) : undefined, () => null),
    goals: three(Array.isArray(x.goals) ? x.goals.map(cleanGoal) : undefined, emptyGoal),
    ignored: x.ignored === true,
  }
}

function cleanUnitGoals(x: unknown): Character['unitGoals'] {
  if (!isObj(x) || !Array.isArray(x.lines)) return undefined
  const count = (n: unknown) => Math.min(4, Math.max(0, Math.round(Number(n) || 0)))
  const seen = new Set<EffectId>()
  const lines = x.lines.filter(isObj).flatMap((l) => {
    if (!isEffect(l.effect) || seen.has(l.effect)) return []
    seen.add(l.effect)
    const min = count(l.min)
    return [
      {
        effect: l.effect,
        min,
        max: Math.max(min, count(l.max)),
        minTier: clampTier(l.minTier),
        ...(typeof l.total === 'number' && Number.isFinite(l.total) && l.total > 0 && { total: l.total }),
      },
    ]
  })
  return { enabled: x.enabled === true, lines }
}

function cleanCharacter(x: unknown): Character | null {
  if (!isObj(x)) return null
  const pieces = isObj(x.pieces) ? x.pieces : {}
  return {
    id: typeof x.id === 'string' && x.id ? x.id : newId(),
    name: typeof x.name === 'string' && x.name.trim() ? x.name : 'Unnamed',
    pieces: Object.fromEntries(PIECES.map((p) => [p, cleanPiece(pieces[p])])) as Record<PieceId, PieceData>,
    ...(x.unitGoals !== undefined && {
      unitGoals: cleanUnitGoals(x.unitGoals),
    }),
    ...(Array.isArray(x.niceToHave) && { niceToHave: [...new Set(x.niceToHave.filter(isEffect))] }),
    ...(x.linesOnly === true && { linesOnly: true }),
    ...cleanFocus(x),
  }
}

const cleanTags = (x: unknown): string[] =>
  Array.isArray(x)
    ? [
        ...new Set(
          x
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ]
    : []

function cleanFocus(x: Json): Pick<Character, 'priority' | 'tags' | 'targetFor'> {
  const tags = cleanTags(x.tags)
  const targetFor = cleanTags(x.targetFor).filter((t) => tags.includes(t))
  return {
    ...((x.priority === 'high' || x.priority === 'medium' || x.priority === 'low') && { priority: x.priority }),
    ...(tags.length > 0 && { tags }),
    ...(targetFor.length > 0 && { targetFor }),
  }
}

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : undefined)

function cleanSettings(x: unknown): Settings {
  const d = defaultSettings()
  if (!isObj(x)) return d
  const inc = isObj(x.income) ? x.income : {}
  const stock = isObj(inc.stock) ? inc.stock : {}
  return {
    income: {
      playerLevel: num(inc.playerLevel) ?? d.income.playerLevel,
      attemptsPerDayOverride: num(inc.attemptsPerDayOverride),
      stage:
        Number.isInteger(inc.stage) && (inc.stage as number) >= 1 && (inc.stage as number) <= MAX_ANOMALY_STAGE
          ? (inc.stage as number)
          : undefined,
      extraModulesPerDay: num(inc.extraModulesPerDay),
      extraCustomLocksPerDay: num(inc.extraCustomLocksPerDay),
      stock: {
        modules: num(stock.modules) ?? 0,
        shards: num(stock.shards) ?? 0,
        customLocks: num(stock.customLocks) ?? 0,
      },
    },
    allowCustomLocks: x.allowCustomLocks !== false,
  }
}

function cleanData(x: Json): AppData {
  const characters = (Array.isArray(x.characters) ? x.characters : []).map(cleanCharacter).filter((c): c is Character => c !== null)
  const selectedId = characters.some((c) => c.id === x.selectedId) ? (x.selectedId as string) : (characters[0]?.id ?? null)
  // A tag has one Current target: if a damaged save has two, the first one keeps it.
  const taken = new Set<string>()
  for (const c of characters) {
    if (!c.targetFor) continue
    c.targetFor = c.targetFor.filter((t) => !taken.has(t) && taken.add(t))
    if (c.targetFor.length === 0) delete c.targetFor
  }
  const customTags = cleanTags(x.customTags).filter((t) => !BUILT_IN_TAGS.includes(t))
  return {
    version: SAVE_VERSION,
    characters,
    selectedId,
    settings: cleanSettings(x.settings),
    ...(customTags.length > 0 && { customTags }),
  }
}

// ---------- Old app (v5) ----------

const LEGACY_EFFECT: Record<string, EffectId> = {
  ammo: 'max_ammo',
  element: 'elem',
}
const legacyEffect = (id: unknown): EffectId | null => {
  if (typeof id !== 'string') return null
  const e = LEGACY_EFFECT[id] ?? id
  return isEffect(e) ? e : null
}

/** Old app: gear order Helm, Chest, Gloves, Boots; `current[{attr,tier}]`; `goals[{attrs,minTier}]`; no locks. */
export function fromLegacyV5(x: Json): AppData {
  const characters: Character[] = (Array.isArray(x.characters) ? x.characters : []).filter(isObj).map((c) => {
    const gear = Array.isArray(c.gear) ? c.gear : []
    const pieces = Object.fromEntries(
      PIECES.map((p, i) => {
        const g = isObj(gear[i]) ? gear[i] : {}
        const current = Array.isArray(g.current) ? g.current : []
        const goals = Array.isArray(g.goals) ? g.goals : []
        const piece: PieceData = {
          lines: three(
            current.map((l) => {
              const e = isObj(l) ? legacyEffect(l.attr) : null
              return e && isObj(l) ? { effect: e, tier: clampTier(l.tier) } : null
            }),
            () => null,
          ),
          locks: [null, null, null],
          goals: three(
            goals.map((gl) =>
              isObj(gl) && Array.isArray(gl.attrs)
                ? {
                    effects: [...new Set(gl.attrs.map(legacyEffect).filter((e): e is EffectId => e !== null))],
                    minTier: clampTier(gl.minTier),
                  }
                : emptyGoal(),
            ),
            emptyGoal,
          ),
          ignored: g.ignored === true,
        }
        return [p, piece]
      }),
    ) as Record<PieceId, PieceData>
    return {
      id: typeof c.id === 'string' && c.id ? c.id : newId(),
      name: typeof c.name === 'string' ? c.name : 'Unnamed',
      pieces,
    }
  })
  const selectedId = characters.some((c) => c.id === x.selectedCharId) ? (x.selectedCharId as string) : (characters[0]?.id ?? null)
  return {
    version: SAVE_VERSION,
    characters,
    selectedId,
    settings: defaultSettings(),
  }
}

// ---------- Example unit files ----------

/** A file from examples/: `{ name, unit: { name }, pieces: { head: { lines: [[effect, %]], locks, goals } } }`. */
export function fromExampleUnit(x: Json): Character {
  const unitName = isObj(x.unit) && typeof x.unit.name === 'string' ? x.unit.name : typeof x.name === 'string' ? x.name : 'Imported unit'
  const src = isObj(x.pieces) ? x.pieces : {}
  const pieces = Object.fromEntries(
    PIECES.map((p) => {
      const s = src[p]
      if (!isObj(s)) return [p, { ...emptyPiece(), ignored: true }]
      const lines = three(
        (Array.isArray(s.lines) ? s.lines : []).map((l): Line | null => {
          if (!Array.isArray(l) || !isEffect(l[0])) return null
          try {
            return { effect: l[0], tier: tierFromValue(l[0], Number(l[1])) }
          } catch {
            return null
          }
        }),
        () => null,
      )
      return [p, cleanPiece({ lines, locks: s.locks, goals: s.goals })]
    }),
  ) as Record<PieceId, PieceData>
  return {
    id: newId(),
    name: unitName,
    pieces,
    ...(x.unitGoals !== undefined && {
      unitGoals: cleanUnitGoals(x.unitGoals),
    }),
    ...(Array.isArray(x.niceToHave) && { niceToHave: [...new Set(x.niceToHave.filter(isEffect))] }),
  }
}

// ---------- Public API ----------

export type ImportResult = { kind: 'replace'; data: AppData } | { kind: 'addCharacter'; character: Character }

/** Read an exported or legacy file. Throws a plain-language Error if it isn't one we know. */
export function parseImport(text: string): ImportResult {
  let x: unknown
  try {
    x = JSON.parse(text)
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  if (!isObj(x)) throw new Error('This file is not a save file from this app.')
  if (x.version === SAVE_VERSION && Array.isArray(x.characters)) return { kind: 'replace', data: cleanData(x) }
  if (Array.isArray(x.characters) && x.characters.some((c) => isObj(c) && Array.isArray(c.gear)))
    return { kind: 'replace', data: fromLegacyV5(x) }
  if (isObj(x.pieces)) return { kind: 'addCharacter', character: fromExampleUnit(x) }
  throw new Error('This file is not a save file from this app.')
}

export function exportJson(data: AppData): string {
  return JSON.stringify(data, null, 2)
}

/** Minimal storage interface so tests can pass a fake. */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function loadData(store: KeyValueStore): AppData {
  try {
    const raw = store.getItem(STORAGE_KEY)
    if (raw) {
      const x = JSON.parse(raw)
      if (isObj(x)) return cleanData(x)
    }
    const legacy = store.getItem(LEGACY_STORAGE_KEY)
    if (legacy) {
      const x = JSON.parse(legacy)
      if (isObj(x)) return fromLegacyV5(x)
    }
  } catch {
    // Unreadable storage: start fresh rather than crash.
  }
  return emptyData()
}

/** Returns false if the browser refused (private mode, storage full). */
export function saveData(store: KeyValueStore, data: AppData): boolean {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}
