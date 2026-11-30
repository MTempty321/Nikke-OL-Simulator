import { describe, expect, it } from 'vitest'
import { newCharacter } from './model'
import { exportJson, type KeyValueStore, LEGACY_STORAGE_KEY, loadData, parseImport, saveData, STORAGE_KEY } from './storage'

const memoryStore = (init: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } => {
  const data = { ...init }
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) }
}

function sampleData() {
  const c = newCharacter('Crown')
  c.pieces.head.lines = [{ effect: 'atk', tier: 13 }, { effect: 'def', tier: 3 }, null]
  c.pieces.head.locks = ['module', null, null]
  c.pieces.head.goals = [
    { effects: ['atk'], minTier: 11 },
    { effects: ['elem'], minTier: 11 },
    { effects: [], minTier: 11 },
  ]
  c.pieces.legs.ignored = true
  const d = loadData(memoryStore())
  return {
    ...d,
    characters: [c],
    selectedId: c.id,
    settings: { ...d.settings, income: { playerLevel: 800, stage: 4, stock: { modules: 30, shards: 5068, customLocks: 449 } } },
  }
}

describe('save / load', () => {
  it('round-trips through browser storage', () => {
    const store = memoryStore()
    const data = sampleData()
    expect(saveData(store, data)).toBe(true)
    expect(loadData(store)).toEqual(data)
  })

  it('round-trips through Export / Import', () => {
    const data = sampleData()
    const r = parseImport(exportJson(data))
    expect(r).toEqual({ kind: 'replace', data })
  })

  it('keeps focus settings (priority, tags, Current target) and repairs damaged ones', () => {
    const data = sampleData()
    const crown = { ...data.characters[0], priority: 'high' as const, tags: ['Raids', 'Shotgun team'], targetFor: ['Raids'] }
    const neon = { ...newCharacter('Neon'), tags: ['Raids'], targetFor: ['Raids', 'PvP'], priority: 'urgent' }
    const store = memoryStore()
    saveData(store, { ...data, characters: [crown, neon as never], customTags: ['Shotgun team', 'Raids'] })
    const back = loadData(store)
    expect(back.characters[0]).toEqual(crown)
    // Neon: a second Raids target (Crown keeps it), PvP target without the tag, and a made-up priority are all dropped.
    expect(back.characters[1].tags).toEqual(['Raids'])
    expect(back.characters[1].targetFor).toBeUndefined()
    expect(back.characters[1].priority).toBeUndefined()
    expect(back.customTags).toEqual(['Shotgun team'])
  })

  it('starts empty when nothing is saved or the save is damaged', () => {
    expect(loadData(memoryStore()).characters).toEqual([])
    expect(loadData(memoryStore({ [STORAGE_KEY]: '{not json' })).characters).toEqual([])
  })

  it('repairs bad values instead of crashing', () => {
    const raw = JSON.stringify({
      version: 6,
      characters: [
        {
          id: 'x',
          name: 'A',
          pieces: {
            head: {
              lines: [
                { effect: 'nope', tier: 3 },
                { effect: 'atk', tier: 99 },
              ],
              locks: ['module', 'module'],
              goals: [{ effects: ['atk', 'atk', 'zzz'], minTier: 0 }],
            },
          },
        },
      ],
    })
    const d = loadData(memoryStore({ [STORAGE_KEY]: raw }))
    const head = d.characters[0].pieces.head
    expect(head.lines).toEqual([null, { effect: 'atk', tier: 15 }, null])
    expect(head.locks).toEqual([null, 'module', null]) // can't lock an empty line
    expect(head.goals[0]).toEqual({ effects: ['atk'], minTier: 1 })
    expect(d.characters[0].pieces.torso.lines).toEqual([null, null, null])
  })

  it('refuses files that are not saves', () => {
    expect(() => parseImport('hello')).toThrow('not valid JSON')
    expect(() => parseImport('{"foo":1}')).toThrow('not a save file')
  })
})

describe('old app (v5) saves', () => {
  const v5 = {
    characters: [
      {
        id: 'old1',
        name: 'Old Helm',
        gear: [
          {
            name: 'Helm',
            goals: [
              { attrs: ['element'], minTier: 11 },
              { attrs: ['atk', 'ammo'], minTier: 5 },
              { attrs: [], minTier: 1 },
            ],
            current: [
              { attr: 'element', tier: 12 },
              { attr: 'none', tier: 1 },
              { attr: 'hit_rate', tier: 15 },
            ],
            ignored: false,
          },
          { name: 'Chest', goals: [], current: [], ignored: true },
          { name: 'Gloves', goals: [], current: [{ attr: 'charge_spd', tier: 3 }], ignored: false },
          { name: 'Boots', goals: [], current: [], ignored: false },
        ],
      },
    ],
    selectedCharId: 'old1',
    selectedGearIdx: 0,
  }

  it('imports from a file, renaming old effect ids and gear names', () => {
    const r = parseImport(JSON.stringify(v5))
    if (r.kind !== 'replace') throw new Error('expected replace')
    const c = r.data.characters[0]
    expect(c.name).toBe('Old Helm')
    expect(c.pieces.head.lines).toEqual([{ effect: 'elem', tier: 12 }, null, { effect: 'hit_rate', tier: 15 }])
    expect(c.pieces.head.goals[1]).toEqual({ effects: ['atk', 'max_ammo'], minTier: 5 })
    expect(c.pieces.torso.ignored).toBe(true)
    expect(c.pieces.arms.lines[0]).toEqual({ effect: 'charge_spd', tier: 3 })
    expect(r.data.selectedId).toBe('old1')
  })

  it('loads automatically from the old browser save when there is no new one', () => {
    const d = loadData(memoryStore({ [LEGACY_STORAGE_KEY]: JSON.stringify(v5) }))
    expect(d.characters[0].name).toBe('Old Helm')
  })
})

/** A made-up unit file in the examples/ format (the owner's real units stay out of the repository). */
const unitFile = JSON.stringify({
  name: 'Test unit',
  unit: { name: 'Nayuta' },
  pieces: {
    head: {
      lines: [
        ['hit_rate', 12.52],
        ['crit_dmg', 6.64],
        ['elem', 22.15],
      ],
      locks: [null, null, null],
      goals: [
        { effects: ['elem'], minTier: 11 },
        { effects: ['atk'], minTier: 11 },
      ],
    },
    torso: { lines: [['elem', 23.56], null, null], locks: [null, null, null], goals: [{ effects: ['elem'], minTier: 11 }] },
    arms: { lines: [['atk', 10.4], null, null], locks: [null, null, null], goals: [{ effects: ['atk'], minTier: 11 }] },
    legs: {
      lines: [
        ['charge_dmg', 9.0],
        ['elem', 26.36],
        ['atk', 14.63],
      ],
      locks: [null, null, 'module'],
      goals: [{ effects: ['elem'], minTier: 11 }],
    },
  },
})

describe('example unit files', () => {
  it('adds the unit as a character, turning % values into Phases', () => {
    const r = parseImport(unitFile)
    if (r.kind !== 'addCharacter') throw new Error('expected addCharacter')
    expect(r.character.name).toBe('Nayuta')
    expect(r.character.pieces.legs.lines[1]).toEqual({ effect: 'elem', tier: 13 }) // 26.36%
    expect(r.character.pieces.legs.locks).toEqual([null, null, 'module'])
    expect(r.character.pieces.head.goals[0]).toEqual({ effects: ['elem'], minTier: 11 })
    expect(r.character.pieces.head.goals[2].effects).toEqual([]) // padded to 3
  })
})
