// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PieceData } from './model.ts'
import { Simulator } from './Simulator.tsx'

afterEach(cleanup)

// Neon's Arms: ATK Phase 1, Elem Phase 11 (locked), empty line 3.
const arms: PieceData = {
  lines: [{ effect: 'atk', tier: 1 }, { effect: 'elem', tier: 11 }, null],
  locks: [null, 'module', null],
  goals: [
    { effects: ['elem'], minTier: 11 },
    { effects: ['charge_spd'], minTier: 11 },
    { effects: ['atk', 'max_ammo'], minTier: 11 },
  ],
  ignored: false,
}

describe('Simulator', () => {
  it('shows the advice and the cost of the advised roll', () => {
    render(<Simulator pieceName="Arms" piece={arms} onLiveResult={() => {}} />)
    expect(screen.getByText('Keep line 2 (Elem Phase 11) locked.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Change Effects (advised)' })).toBeTruthy()
    expect(screen.getByText('This roll: 2 Custom Modules')).toBeTruthy()
  })

  it('Practice: a roll shows before/after with a keep-or-revert verdict and counts the cost', async () => {
    const user = userEvent.setup()
    render(<Simulator pieceName="Arms" piece={arms} onLiveResult={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Change Effects (advised)' }))
    expect(screen.getByText(/^(Keep it|Revert)$/, { selector: 'strong' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    expect(screen.getByLabelText('This session').textContent).toContain('1 roll · 2 Custom Modules')
  })

  it('Practice: auto-play until done finishes the piece', async () => {
    const user = userEvent.setup()
    render(<Simulator pieceName="Arms" piece={arms} onLiveResult={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'until done' }))
    expect(screen.getByText('Every goal is met. Nothing left to roll.')).toBeTruthy()
  })

  it('Live: type in the game result, get the verdict, and save it to the Planner', async () => {
    const user = userEvent.setup()
    const onLiveResult = vi.fn()
    render(<Simulator pieceName="Arms" piece={arms} onLiveResult={onLiveResult} />)
    await user.click(screen.getByRole('tab', { name: 'Live' }))
    await user.click(screen.getByRole('button', { name: 'Change Effects (advised)' }))
    await user.selectOptions(screen.getByLabelText('New line 3 effect'), 'charge_spd')
    await user.selectOptions(screen.getByLabelText('New line 3 Phase'), '4')
    await user.click(screen.getByRole('button', { name: 'Check: keep or revert?' }))
    expect(screen.getByText('Keep it')).toBeTruthy()
    expect(screen.getByText(/more goal effects \(2 → 3\)/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'I kept it' }))
    expect(onLiveResult).toHaveBeenCalledWith(
      [{ effect: 'atk', tier: 1 }, { effect: 'elem', tier: 11 }, { effect: 'charge_spd', tier: 4 }],
      [null, 'module', null],
    )
  })

  it("Live: won't accept the same effect twice", async () => {
    const user = userEvent.setup()
    render(<Simulator pieceName="Arms" piece={arms} onLiveResult={() => {}} />)
    await user.click(screen.getByRole('tab', { name: 'Live' }))
    await user.click(screen.getByRole('button', { name: 'Change Effects (advised)' }))
    await user.selectOptions(screen.getByLabelText('New line 3 effect'), 'elem')
    expect(screen.getByText("A piece can't hold the same effect twice.")).toBeTruthy()
  })
})
