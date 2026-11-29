// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings, type Settings } from './model.ts'
import { SettingsPanel } from './SettingsPanel.tsx'

afterEach(cleanup)

describe('SettingsPanel', () => {
  it('asks for clears per day (3, 4 or 5) instead of the player level', async () => {
    const onChange = vi.fn<(s: Settings) => void>()
    render(<SettingsPanel settings={defaultSettings()} onChange={onChange} />)
    const clears = screen.getByRole('combobox', { name: /clears per day/ }) as HTMLSelectElement
    expect(clears.value).toBe('5') // the default account (level 600) gets 5
    expect([...clears.options].map((o) => o.value)).toEqual(['3', '4', '5'])
    expect(screen.queryByText('Player level')).toBeNull()
    await userEvent.selectOptions(clears, '4')
    expect(onChange.mock.calls[0][0].income.attemptsPerDayOverride).toBe(4)
  })
})
