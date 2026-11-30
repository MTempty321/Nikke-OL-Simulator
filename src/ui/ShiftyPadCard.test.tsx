// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HELPER_FORMAT } from '../import/shiftypad.ts'
import { type Character, newCharacter } from './model.ts'
import { ShiftyPadCard } from './ShiftyPadCard.tsx'

afterEach(cleanup)

const block = (...l: string[]) => `\nThe effect will be enabled when entering a battle.\n${l.join('\n')}\n05\n`
const pasted = JSON.stringify({
  format: HELPER_FORMAT,
  version: 1,
  nikkes: ['Alpha', 'Beta'].map((name) => ({
    name,
    blocks: [
      block('Increased ATK', '10.40%', 'Increased Elemental Advantage Dmg', '29.16%', 'Effect not obtained'),
      block('Effect not obtained', 'Effect not obtained', 'Effect not obtained'),
      block('Increased Hit Rate', '11.81%', 'Effect not obtained', 'Effect not obtained'),
      block('Increased DEF', '9.00%', 'Effect not obtained', 'Effect not obtained'),
    ],
    gear: ['overload', 'other', 'overload', 'overload'],
  })),
})

describe('ShiftyPadCard', () => {
  it('offers the helper as a bookmark', () => {
    render(<ShiftyPadCard characters={[]} onImport={() => {}} />)
    expect(screen.getByText('OL Gear helper').getAttribute('href')).toMatch(/^javascript:/)
  })

  it('previews what was pasted, then adds new characters and updates same-named ones', async () => {
    const beta: Character = newCharacter('Beta')
    beta.pieces.head.goals[0] = { effects: ['elem'], minTier: 11 }
    const onImport = vi.fn<(c: Character[], openId: string | null, summary: string) => void>()
    render(<ShiftyPadCard characters={[beta]} onImport={onImport} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Paste from ShiftyPad' }), { target: { value: pasted } })
    expect(screen.getByText('new character')).toBeTruthy()
    expect(screen.getByText('updates your existing character (goals kept)')).toBeTruthy()
    expect(screen.getAllByText('Head: ATK 9 · Elem 15 · –')).toHaveLength(2)
    expect(screen.getAllByText('Torso: not Overload gear yet (left out)')).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Add 1 and update 1 characters' }))
    const [chars, openId, summary] = onImport.mock.calls[0]
    expect(chars.map((c) => c.name)).toEqual(['Beta', 'Alpha'])
    expect(chars[0].pieces.head.goals[0].effects).toEqual(['elem'])
    expect(chars[1].pieces.legs.lines[0]).toEqual({ effect: 'def', tier: 7 })
    expect(openId).toBe(chars[1].id) // Alpha, the first one pasted
    expect(summary).toContain('added 1, updated 1')
  })

  it('explains when the paste is something else', () => {
    render(<ShiftyPadCard characters={[]} onImport={() => {}} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Paste from ShiftyPad' }), { target: { value: 'hello' } })
    expect(screen.getByText(/isn't what the ShiftyPad helper copies/)).toBeTruthy()
  })
})
