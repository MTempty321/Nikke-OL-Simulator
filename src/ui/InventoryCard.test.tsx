// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InventoryCard } from './InventoryCard.tsx'
import type { Settings } from './model.ts'

afterEach(cleanup)

const settings = { income: { playerLevel: 800, stock: { modules: 26, shards: 5068, customLocks: 449 } } } as unknown as Settings

describe('Inventory card', () => {
  it('shows usable stock and edits it with the +/− buttons', async () => {
    const onChange = vi.fn()
    render(<InventoryCard settings={settings} onChange={onChange} />)
    expect(screen.getByText('76.7')).toBeTruthy() // 26 + 5068 / 100
    expect(screen.getByText('= 50 modules if crafted')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Custom Modules minus 1' }))
    expect(onChange.mock.calls[0][0].income.stock).toEqual({ modules: 25, shards: 5068, customLocks: 449 })
    await userEvent.click(screen.getByRole('button', { name: 'Module Shards plus 100' }))
    expect(onChange.mock.calls[1][0].income.stock.shards).toBe(5168)
  })

  it('never goes below zero', async () => {
    const onChange = vi.fn()
    render(<InventoryCard settings={{ income: { playerLevel: 800 } } as unknown as Settings} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Custom Locks minus 1' }))
    expect(onChange.mock.calls[0][0].income.stock.customLocks).toBe(0)
  })
})
