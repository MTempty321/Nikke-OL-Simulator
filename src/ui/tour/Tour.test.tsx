// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import { chapters, TOUR_STEPS } from './steps.ts'

// The planner's background calculations aren't needed here.
class NoWorker {
  onmessage: unknown = null
  postMessage() {}
  terminate() {}
}

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('Worker', NoWorker)
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('tutorial', () => {
  it('offers itself once, on the first visit', async () => {
    const { unmount } = render(<App />)
    expect(screen.getByRole('region', { name: 'First time here?' })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'No thanks' }))
    expect(screen.queryByRole('region', { name: 'First time here?' })).toBeNull()
    unmount()
    render(<App />)
    expect(screen.queryByRole('region', { name: 'First time here?' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Tutorial and help' })).toBeTruthy()
  })

  it('walks through entering a line on a practice Rapi, then removes her', { timeout: 20_000 }, async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    expect(screen.getByRole('dialog', { name: 'Tutorial' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Rapi' })).toBeTruthy()
    expect(screen.getByText('Welcome!')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Next' })) // characters
    await userEvent.click(screen.getByRole('button', { name: 'Next' })) // pieces

    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Enter a line: the effect')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull() // a 'do' step: no Next
    expect(screen.queryByRole('alert')).toBeNull()
    // A wrong pick is pointed out in red, and the step waits.
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Line 1 effect' }), 'atk')
    expect(screen.getByRole('alert').textContent).toContain('That\'s "ATK". Pick "Elem" instead.')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Line 1 effect' }), 'elem')
    await waitFor(() => expect(screen.getByText('Enter a line: the Phase')).toBeTruthy(), { timeout: 3000 })
    expect(screen.queryByRole('alert')).toBeNull() // the automatic Phase 1 isn't "wrong" yet

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Line 1 Phase' }), '5')
    expect(screen.getByRole('alert').textContent).toContain("That's Phase 5")
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Line 1 Phase' }), '11')
    await waitFor(() => expect(screen.getByText('Locked lines')).toBeTruthy(), { timeout: 3000 })

    // Back to a finished step stays there (with Next), instead of jumping forward again.
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await new Promise((r) => setTimeout(r, 1000))
    expect(screen.getByText('Enter a line: the Phase')).toBeTruthy()
    expect(screen.getByText('✓ Already done.')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await new Promise((r) => setTimeout(r, 1000))
    expect(screen.getByText('Enter a line: the effect')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Locked lines')).toBeTruthy()

    // Next through the looking steps to the 'turn on character goals' step.
    const bubbleTitle = () => document.querySelector('.tour-bubble h3')?.textContent
    const next = () => userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await next()
    expect(bubbleTitle()).toBe('Goals for this piece')
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    const goal2 = within(screen.getByRole('group', { name: 'Goal 2 effects' }))
    await userEvent.click(goal2.getByRole('button', { name: 'Ammo' }))
    await userEvent.click(goal2.getByRole('button', { name: 'ATK' }))
    expect(screen.getByRole('alert').textContent).toContain('Goal 2 also has "Ammo"')
    await userEvent.click(goal2.getByRole('button', { name: 'Ammo' }))
    await waitFor(() => expect(bubbleTitle()).toBe('Your next roll'), { timeout: 3000 })
    for (const title of ['The overall plan', 'The whole character', 'A finished piece']) {
      await next()
      expect(bubbleTitle()).toBe(title)
    }
    // (No background calculation in tests, so use the Arms tab instead of the Whole character link.)
    await userEvent.click(screen.getByRole('tab', { name: /Arms/ }))
    await waitFor(() => expect(bubbleTitle()).toBe('Nothing left to roll'), { timeout: 3000 })
    await next()
    expect(bubbleTitle()).toBe('Character goals')
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Plan lines across the whole character' }))
    await waitFor(() => expect(screen.getByText('Lines for the whole character')).toBeTruthy(), { timeout: 3000 })
    for (const title of [
      'What rolls what',
      'Nice to have',
      'Line totals',
      'Inventory',
      'Account settings, Export and Import',
      'The Simulator',
    ]) {
      await next()
      expect(bubbleTitle()).toBe(title)
    }
    // Without the background calculation the character goals never get split, so use the pieces' own goals here.
    await userEvent.click(screen.getByRole('checkbox', { name: 'Plan lines across the whole character' }))
    await userEvent.click(screen.getByRole('tab', { name: 'Simulator' }))
    await waitFor(() => expect(screen.getByText('Practice and Live')).toBeTruthy(), { timeout: 3000 })
    await next()
    expect(bubbleTitle()).toBe('Try a practice roll')
    const sim = within(screen.getByRole('region', { name: 'Simulator' }))
    await userEvent.click(sim.getByRole('button', { name: /(advised)/ }))
    await waitFor(() => expect(bubbleTitle()).toBe('Keep or revert?'), { timeout: 3000 })
    await userEvent.click(within(screen.getByLabelText('Roll result')).getAllByRole('button', { name: /^(Keep|Revert)$/ })[0])
    await waitFor(() => expect(bubbleTitle()).toBe("You're all set!"), { timeout: 3000 })
    expect(screen.getByText("You're all set!")).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Finish' }))
    expect(screen.queryByRole('dialog', { name: 'Tutorial' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Rapi' })).toBeNull()
  })

  it('removes a practice Rapi left behind when the page is refreshed mid-tour', async () => {
    const first = render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    expect(screen.getByRole('button', { name: 'Rapi' })).toBeTruthy()
    await new Promise((r) => setTimeout(r, 600)) // let the save happen
    first.unmount() // the refresh: the tour never got to clean up
    expect(localStorage.getItem('ol-gear-optimizer') ?? JSON.stringify(localStorage)).toContain('tutorial-sample')
    render(<App />)
    expect(screen.queryByRole('dialog', { name: 'Tutorial' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Rapi' })).toBeNull()
  })

  it('has a chapter list for the refresher menu', () => {
    expect(chapters().map((c) => c.chapter)).toEqual(['Basics', 'Reading the advice', 'Character goals', 'Extras'])
    expect(TOUR_STEPS.at(-1)!.final).toBe(true)
  })
})
