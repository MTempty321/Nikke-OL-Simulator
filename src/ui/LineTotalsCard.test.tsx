// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LineTotalsCard } from './LineTotalsCard.tsx'
import type { Character, PieceData } from './model.ts'

afterEach(cleanup)

const piece = (lines: PieceData['lines']): PieceData => ({ lines, locks: [null, null, null], goals: [], ignored: false })

// Vesti: TU as entered by the owner.
const vesti: Character = {
  id: 'v',
  name: 'Vesti: TU',
  pieces: {
    head: piece([{ effect: 'atk', tier: 9 }, { effect: 'elem', tier: 7 }, null]),
    torso: piece([{ effect: 'max_ammo', tier: 5 }, { effect: 'charge_spd', tier: 1 }, null]),
    arms: piece([{ effect: 'crit_rate', tier: 11 }, null, { effect: 'max_ammo', tier: 11 }]),
    legs: piece([{ effect: 'elem', tier: 11 }, null, null]),
  },
  unitGoals: {
    enabled: true,
    lines: [
      { effect: 'max_ammo', min: 2, max: 2, minTier: 10 },
      { effect: 'charge_spd', min: 0, max: 0, minTier: 1, total: 15 },
      { effect: 'elem', min: 4, max: 4, minTier: 11 },
    ],
  },
}

describe('Line totals card', () => {
  it('adds up each effect over the pieces and compares with the goals', () => {
    render(<LineTotalsCard character={vesti} />)
    const row = (name: string) => screen.getAllByRole('row').find((r) => within(r).queryAllByText(name, { exact: true }).length > 0)!
    expect(within(row('Chg SPD')).getByText('1.98%', { selector: 'strong' })).toBeTruthy()
    expect(within(row('Chg SPD')).getByText('15% (13.02% to go)')).toBeTruthy()
    expect(within(row('Elem')).getByText('41.51%')).toBeTruthy() // 17.95 + 23.56
    expect(within(row('Elem')).getByText('1/4 at Phase 11+')).toBeTruthy()
    expect(within(row('Ammo')).getByText('1/2 at Phase 10+')).toBeTruthy()
    expect(screen.getByText(/7 of 12 line slots filled/)).toBeTruthy()
    // Effects with no lines and no goal are hidden.
    expect(row('DEF')).toBeUndefined()
  })
})
