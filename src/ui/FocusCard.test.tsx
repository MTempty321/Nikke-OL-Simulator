// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FocusCard } from './FocusCard.tsx'
import { addTag, allTags, removeTag, setPriority, setTarget, toggleTag } from './focus.ts'
import { type AppData, defaultSettings, newCharacter } from './model.ts'

afterEach(cleanup)

/** The card wired up the same way App does, around a two-character save. */
function Harness({ onData }: { onData: (d: AppData) => void }) {
  const [data, setData] = useState<AppData>(() => {
    const a = newCharacter('Alice')
    const b = { ...newCharacter('Bea'), tags: ['Raids'], targetFor: ['Raids'] }
    return { version: 6, characters: [a, b], selectedId: a.id, settings: defaultSettings() }
  })
  onData(data)
  const c = data.characters[0]
  const update = (n: typeof c) => setData((d) => ({ ...d, characters: d.characters.map((x) => (x.id === n.id ? n : x)) }))
  return (
    <FocusCard
      character={c}
      tags={allTags(data)}
      targetOf={(t) => data.characters.find((x) => x.targetFor?.includes(t))}
      onPriority={(p) => update(setPriority(c, p))}
      onToggleTag={(t) => update(toggleTag(c, t))}
      onTarget={(t, on) => setData((d) => ({ ...d, characters: setTarget(d.characters, c.id, t, on) }))}
      onAddTag={(name) => setData((d) => addTag(d, name).data)}
      onRemoveTag={(t) => setData((d) => removeTag(d, t))}
    />
  )
}

describe('FocusCard', () => {
  it('sets priority, tags and takes over the Current target', async () => {
    let data!: AppData
    render(<Harness onData={(d) => (data = d)} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Priority' }), 'high')
    expect(data.characters[0].priority).toBe('high')

    await userEvent.click(screen.getByRole('button', { name: 'Raids' }))
    expect(data.characters[0].tags).toEqual(['Raids'])
    expect(screen.getByText(/now: Bea/)).toBeTruthy()

    await userEvent.click(screen.getByRole('checkbox', { name: /Current target for Raids/ }))
    expect(data.characters[0].targetFor).toEqual(['Raids'])
    expect(data.characters[1].targetFor).toBeUndefined()
  })

  it('makes and deletes the player’s own tags', async () => {
    let data!: AppData
    render(<Harness onData={(d) => (data = d)} />)
    await userEvent.type(screen.getByRole('textbox', { name: 'New tag' }), 'Shotgun team{Enter}')
    expect(data.customTags).toEqual(['Shotgun team'])
    expect(screen.queryByRole('button', { name: 'Delete the tag Raids' })).toBeNull() // built-ins can't go
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await userEvent.click(screen.getByRole('button', { name: 'Delete the tag Shotgun team' }))
    expect(data.customTags).toBeUndefined()
  })
})
