import { describe, expect, it } from 'vitest'
import { addTag, allTags, removeTag, setPriority, setTarget, toggleTag, visibleCharacters } from './focus.ts'
import { type AppData, type Character, defaultSettings, newCharacter } from './model.ts'

const make = (name: string, extra: Partial<Character> = {}): Character => ({ ...newCharacter(name), ...extra })
const appData = (characters: Character[], customTags?: string[]): AppData => ({
  version: 6,
  characters,
  selectedId: characters[0]?.id ?? null,
  settings: defaultSettings(),
  ...(customTags && { customTags }),
})

describe('focus list', () => {
  it('lists the built-in tags first, then the player’s own, without case duplicates', () => {
    const d = appData([make('A', { tags: ['Electric team', 'raids'] })], ['Shotgun team'])
    expect(allTags(d)).toEqual(['Raids', 'Campaign', 'PvP', 'Shotgun team', 'Electric team'])
  })

  it('keeps one Current target per tag', () => {
    const a = make('A', { tags: ['Raids'], targetFor: ['Raids'] })
    const b = make('B')
    const out = setTarget([a, b], b.id, 'Raids', true)
    expect(out[0].targetFor).toBeUndefined()
    expect(out[0].tags).toEqual(['Raids']) // A keeps the tag, just not the target
    expect(out[1].tags).toEqual(['Raids']) // B gets the tag along with the target
    expect(out[1].targetFor).toEqual(['Raids'])
    // Targets for different tags don't clash.
    const both = setTarget(out, out[0].id, 'PvP', true)
    expect(both[0].targetFor).toEqual(['PvP'])
    expect(both[1].targetFor).toEqual(['Raids'])
    // Turning it off only ends hers.
    expect(setTarget(both, both[1].id, 'Raids', false)[1].targetFor).toBeUndefined()
  })

  it('removing a tag also ends the Current target for it', () => {
    const a = toggleTag(make('A', { tags: ['Raids', 'PvP'], targetFor: ['Raids'] }), 'Raids')
    expect(a.tags).toEqual(['PvP'])
    expect(a.targetFor).toBeUndefined()
  })

  it('priority "none" leaves nothing behind in the save', () => {
    const a = setPriority(setPriority(make('A'), 'high'), undefined)
    expect('priority' in a).toBe(false)
  })

  it('adds player tags once and deletes them from everyone; built-ins stay', () => {
    let d = appData([make('A')])
    const r = addTag(d, '  Shotgun   team ')
    expect(r.tag).toBe('Shotgun team')
    d = r.data
    expect(addTag(d, 'shotgun TEAM')).toEqual({ data: d, tag: 'Shotgun team' })
    expect(addTag(d, 'pvp').tag).toBe('PvP')
    expect(addTag(d, '   ').tag).toBeNull()
    d = { ...d, characters: setTarget(d.characters, d.characters[0].id, 'Shotgun team', true) }
    d = removeTag(d, 'Shotgun team')
    expect(d.customTags).toBeUndefined()
    expect(d.characters[0].tags).toBeUndefined()
    expect(d.characters[0].targetFor).toBeUndefined()
    expect(removeTag(d, 'Raids')).toBe(d)
  })

  it('sorts A–Z ignoring letter case, with numbers in number order', () => {
    const list = ['rapi', 'Anis', 'Rei (Squad B)', 'Nikke 10', 'Nikke 2'].map((n) => make(n))
    expect(visibleCharacters(list, 'all', 'name').map((c) => c.name)).toEqual(['Anis', 'Nikke 2', 'Nikke 10', 'rapi', 'Rei (Squad B)'])
  })

  it('filters and sorts the character list', () => {
    const list = [
      make('Low', { priority: 'low', tags: ['PvP'] }),
      make('Plain'),
      make('High', { priority: 'high' }),
      make('Target', { tags: ['Raids'], targetFor: ['Raids'] }),
      make('High2', { priority: 'high', tags: ['Raids'] }),
    ]
    const names = (cs: Character[]) => cs.map((c) => c.name)
    expect(names(visibleCharacters(list, 'all', 'added'))).toEqual(['Low', 'Plain', 'High', 'Target', 'High2'])
    expect(names(visibleCharacters(list, 'all', 'name'))).toEqual(['High', 'High2', 'Low', 'Plain', 'Target'])
    expect(names(visibleCharacters(list, 'all', 'priority'))).toEqual(['Target', 'High', 'High2', 'Low', 'Plain'])
    expect(names(visibleCharacters(list, 'focus', 'added'))).toEqual(['Low', 'High', 'Target', 'High2'])
    expect(list.map((c) => c.name)).toEqual(['Low', 'Plain', 'High', 'Target', 'High2']) // the saved order is untouched
    expect(names(visibleCharacters(list, { tag: 'Raids' }, 'priority'))).toEqual(['Target', 'High2'])
  })
})
