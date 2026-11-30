import { describe, expect, it } from 'vitest'
import { applyImport, planImport } from '../ui/shiftypadImport.ts'
import { newCharacter } from '../ui/model.ts'
import { effectFromLabel, HELPER_FORMAT, readBlock, readHelperPayload } from './shiftypad.ts'

// Made-up blocks laid out like the ShiftyPad page text (checked against real pages, 2026-11-29).
const block = (...lines: string[]) =>
  `\n\nThe effect will be enabled when entering a battle.\n\n${lines.join('\n\n')}\n\n05\n\nEquipment Stats\n\nHP\n73772\n\nATK\n9021\n\n`
const HEAD = block('Increased ATK', '10.40%', 'Increased Elemental Advantage Dmg', '29.16%', 'Increased Max Ammunition Capacity', '81.26%')
const TORSO = block('Increased Hit Rate', '11.81%', 'Increased Elemental Advantage Dmg', '23.56%', 'Increased Critical Rate', '5.71%')
const ARMS = block('Increased Elemental Advantage Dmg', '16.55%', 'Increased ATK', '10.40%', 'Effect not obtained')
const LEGS =
  '\n\nThe effect will be enabled when entering a battle.\n\nIncreased Charge Damage\n\n9.00%\n\nIncreased Charge Speed\n\n4.63%\n\nIncreased Critical Damage\n\n6.64%\n'

const payload = (nikkes: { name: string; blocks: string[] }[]) => JSON.stringify({ format: HELPER_FORMAT, version: 1, nikkes })

describe('ShiftyPad helper text', () => {
  it('knows every effect by its ShiftyPad name', () => {
    expect(effectFromLabel('Increased Elemental Advantage Dmg')).toBe('elem')
    expect(effectFromLabel('Increased Max Ammunition Capacity')).toBe('max_ammo')
    expect(effectFromLabel('Increased Charge Speed')).toBe('charge_spd')
    expect(effectFromLabel('Increased Charge Damage')).toBe('charge_dmg')
    expect(effectFromLabel('Increased Critical Rate')).toBe('crit_rate')
    expect(effectFromLabel('Increased Critical Damage')).toBe('crit_dmg')
    expect(effectFromLabel('Increased Hit Rate')).toBe('hit_rate')
    expect(effectFromLabel('Increased ATK')).toBe('atk')
    expect(effectFromLabel('Increased DEF')).toBe('def')
    expect(effectFromLabel('Increased Luck')).toBeNull()
  })

  it('reads a block, turning % into Phases and "Effect not obtained" into an empty line', () => {
    expect(readBlock(HEAD).lines).toEqual([
      { effect: 'atk', tier: 9 },
      { effect: 'elem', tier: 15 },
      { effect: 'max_ammo', tier: 14 },
    ])
    expect(readBlock(ARMS).lines).toEqual([{ effect: 'elem', tier: 6 }, { effect: 'atk', tier: 9 }, null])
    expect(readBlock(LEGS).lines[1]).toEqual({ effect: 'charge_spd', tier: 10 })
  })

  it('reads a whole Nikke in Head / Torso / Arms / Legs order', () => {
    const [n] = readHelperPayload(payload([{ name: ' Test Nikke ', blocks: [HEAD, TORSO, ARMS, LEGS] }]))
    expect(n.name).toBe('Test Nikke')
    expect(n.problems).toEqual([])
    expect(n.pieces.torso[2]).toEqual({ effect: 'crit_rate', tier: 11 })
    expect(n.pieces.arms[2]).toBeNull()
    expect(n.pieces.legs[0]).toEqual({ effect: 'charge_dmg', tier: 7 })
  })

  it('reports what it could not read instead of guessing', () => {
    const odd = block('Increased ATK', '12.34%', 'Increased Luck', '5.00%', 'Effect not obtained')
    const [n] = readHelperPayload(payload([{ name: 'Odd', blocks: [odd, TORSO, ARMS] }]))
    expect(n.pieces.head).toEqual([null, null, null])
    const all = n.problems.join(' | ')
    expect(all).toContain("Head line 1: 12.34% isn't a known ATK value")
    expect(all).toContain('Head line 2: unknown effect "Increased Luck"')
    expect(all).toContain('found 3 equipment blocks instead of 4')
    expect(n.pieces.legs).toEqual([null, null, null])
  })

  it('leaves pieces that are not Overload gear, or not equipped, empty without complaining', () => {
    const [n] = readHelperPayload(
      JSON.stringify({
        format: HELPER_FORMAT,
        version: 1,
        nikkes: [{ name: 'Mixed', blocks: [HEAD, '', TORSO, LEGS], gear: ['overload', 'none', 'other', 'overload'] }],
      }),
    )
    expect(n.gear).toEqual({ head: 'overload', torso: 'none', arms: 'other', legs: 'overload' })
    expect(n.pieces.torso).toEqual([null, null, null])
    expect(n.pieces.arms).toEqual([null, null, null])
    expect(n.pieces.legs[1]).toEqual({ effect: 'charge_spd', tier: 10 })
    expect(n.problems).toEqual([])
  })

  it('rejects anything that is not helper output', () => {
    expect(() => readHelperPayload('hello')).toThrow(/ShiftyPad helper/)
    expect(() => readHelperPayload('{"format":"other"}')).toThrow(/ShiftyPad helper/)
  })
})

describe('applying an import', () => {
  const read = () => readHelperPayload(payload([{ name: 'Test Nikke', blocks: [HEAD, TORSO, ARMS, LEGS] }]))

  it('adds a new character with the lines and no goals', () => {
    const plans = planImport([], read())
    expect(plans[0].existing).toBeUndefined()
    const [c] = applyImport([], plans)
    expect(c.name).toBe('Test Nikke')
    expect(c.pieces.head.lines[1]).toEqual({ effect: 'elem', tier: 15 })
    expect(c.pieces.head.locks).toEqual([null, null, null])
    expect(c.pieces.head.goals.every((g) => g.effects.length === 0)).toBe(true)
  })

  it('updates a character with the same name, keeping goals and locks that still fit', () => {
    const old = newCharacter('test nikke')
    old.pieces.head.lines = [{ effect: 'atk', tier: 3 }, { effect: 'elem', tier: 15 }, null]
    old.pieces.head.locks = ['module', 'module', null]
    old.pieces.head.goals[0] = { effects: ['elem'], minTier: 11 }
    old.pieces.torso.locks = [null, 'module', null]
    old.pieces.torso.lines = [null, { effect: 'atk', tier: 11 }, null]
    const plans = planImport([old], read())
    expect(plans[0].existing?.id).toBe(old.id)
    const [c] = applyImport([old], plans)
    expect(c.id).toBe(old.id)
    expect(c.name).toBe('test nikke')
    expect(c.pieces.head.lines[0]).toEqual({ effect: 'atk', tier: 9 })
    expect(c.pieces.head.locks).toEqual(['module', 'module', null]) // same effects on lines 1 and 2
    expect(c.pieces.torso.locks).toEqual([null, null, null]) // line 2 is Elem now, not ATK
    expect(c.pieces.head.goals[0]).toEqual({ effects: ['elem'], minTier: 11 })
  })

  it('leaves out pieces that are not Overload gear, and keeps the choice for Overload ones', () => {
    const mixed = () =>
      readHelperPayload(
        JSON.stringify({
          format: HELPER_FORMAT,
          version: 1,
          nikkes: [{ name: 'Mixed', blocks: [HEAD, '', TORSO, LEGS], gear: ['overload', 'none', 'other', 'overload'] }],
        }),
      )
    const [c] = applyImport([], planImport([], mixed()))
    expect([c.pieces.head.ignored, c.pieces.torso.ignored, c.pieces.arms.ignored, c.pieces.legs.ignored]).toEqual([
      false,
      true,
      true,
      false,
    ])
    const old = newCharacter('Mixed')
    old.pieces.legs.ignored = true
    const [u] = applyImport([old], planImport([old], mixed()))
    expect([u.pieces.head.ignored, u.pieces.torso.ignored, u.pieces.arms.ignored, u.pieces.legs.ignored]).toEqual([false, true, true, true])
  })
})
