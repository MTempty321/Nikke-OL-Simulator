// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { emptyPiece, type PieceData } from './model'
import { PieceEditor } from './PieceEditor'

afterEach(cleanup)

/** Renders the editor with real state, and exposes the latest piece for assertions. */
function setup(initial: PieceData = emptyPiece()) {
  const out: { piece: PieceData } = { piece: initial }
  function Harness() {
    const [p, setP] = useState(initial)
    out.piece = p
    return <PieceEditor pieceName="Head" piece={p} onChange={setP} />
  }
  render(<Harness />)
  return out
}

describe('PieceEditor', () => {
  it('enters a line, its Phase (shown with the % value) and a lock', () => {
    const out = setup()
    fireEvent.change(screen.getByLabelText('Line 2 effect'), { target: { value: 'atk' } })
    expect(out.piece.lines[1]).toEqual({ effect: 'atk', tier: 1 })
    const phase = screen.getByLabelText('Line 2 Phase') as HTMLSelectElement
    expect(phase.options[10].textContent).toBe('Phase 11 · 11.81%')
    fireEvent.change(phase, { target: { value: '11' } })
    expect(out.piece.lines[1]).toEqual({ effect: 'atk', tier: 11 })
    fireEvent.click(screen.getByLabelText('Line 2 locked'))
    expect(out.piece.locks).toEqual([null, 'module', null])
  })

  it('clearing a line also removes its lock', () => {
    const out = setup({ ...emptyPiece(), lines: [{ effect: 'elem', tier: 5 }, null, null], locks: ['module', null, null] })
    fireEvent.change(screen.getByLabelText('Line 1 effect'), { target: { value: '' } })
    expect(out.piece.lines[0]).toBeNull()
    expect(out.piece.locks[0]).toBeNull()
  })

  it('allows at most 2 locked lines', () => {
    setup({ ...emptyPiece(), lines: [{ effect: 'elem', tier: 5 }, { effect: 'atk', tier: 5 }, { effect: 'def', tier: 5 }], locks: ['module', 'module', null] })
    expect((screen.getByLabelText('Line 3 locked') as HTMLInputElement).disabled).toBe(true)
  })

  it('sets goals: several acceptable effects and a minimum Phase', () => {
    const out = setup()
    const group = screen.getByRole('group', { name: 'Goal 1 effects' })
    fireEvent.click(within(group).getByRole('button', { name: 'Crit Rate' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Crit DMG' })[0])
    fireEvent.change(screen.getByLabelText('Goal 1 minimum Phase'), { target: { value: '8' } })
    expect(out.piece.goals[0]).toEqual({ effects: ['crit_rate', 'crit_dmg'], minTier: 8 })
  })

  it('warns when the same effect is a goal twice', () => {
    setup({ ...emptyPiece(), goals: [{ effects: ['atk'], minTier: 11 }, { effects: ['atk'], minTier: 11 }, { effects: [], minTier: 11 }] })
    expect(screen.getByText(/ATK is a goal twice/)).toBeTruthy()
  })

  it('hides the editor when the piece is left out', () => {
    const out = setup()
    fireEvent.click(screen.getByLabelText('Leave this piece out'))
    expect(out.piece.ignored).toBe(true)
    expect(screen.queryByLabelText('Line 1 effect')).toBeNull()
  })
})
