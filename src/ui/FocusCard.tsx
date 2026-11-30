import { useState } from 'react'
import { BUILT_IN_TAGS, PRIORITY_LABEL } from './focus.ts'
import type { Character, Priority } from './model.ts'

interface Props {
  character: Character
  /** Every tag there is (built-in first). */
  tags: readonly string[]
  /** Who is the Current target for each tag right now. */
  targetOf: (tag: string) => Character | undefined
  onPriority: (p: Priority | undefined) => void
  onToggleTag: (tag: string) => void
  onTarget: (tag: string, on: boolean) => void
  onAddTag: (name: string) => void
  onRemoveTag: (tag: string) => void
}

/** Priority, tags and Current target for one character. */
export function FocusCard({ character, tags, targetOf, onPriority, onToggleTag, onTarget, onAddTag, onRemoveTag }: Props) {
  const [newTag, setNewTag] = useState('')
  const mine = character.tags ?? []
  const add = () => {
    if (!newTag.trim()) return
    onAddTag(newTag)
    setNewTag('')
  }
  return (
    <section className="card focus" aria-label="Focus">
      <div className="focus-row">
        <label className="field inline">
          <span>Priority</span>
          <select value={character.priority ?? ''} onChange={(e) => onPriority((e.target.value || undefined) as Priority | undefined)}>
            <option value="">Not a focus</option>
            {(['high', 'medium', 'low'] as const).map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <div className="tag-chips" role="group" aria-label="Tags">
          {tags.map((t) => (
            <span key={t} className={mine.includes(t) ? 'chip on' : 'chip'}>
              <button className="chip-name" aria-pressed={mine.includes(t)} onClick={() => onToggleTag(t)}>
                {t}
              </button>
              {!BUILT_IN_TAGS.includes(t) && (
                <button
                  className="chip-x"
                  aria-label={`Delete the tag ${t}`}
                  title="Delete this tag from every character"
                  onClick={() => window.confirm(`Delete the tag "${t}" from every character?`) && onRemoveTag(t)}
                >
                  ×
                </button>
              )}
            </span>
          ))}
          <span className="new-tag">
            <input
              aria-label="New tag"
              placeholder="New tag, e.g. Shotgun team"
              value={newTag}
              maxLength={30}
              onChange={(e) => setNewTag(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
            />
            <button onClick={add} disabled={!newTag.trim()}>
              Add
            </button>
          </span>
        </div>
      </div>
      {mine.length > 0 && (
        <div className="targets" role="group" aria-label="Current target">
          {mine.map((t) => {
            const on = character.targetFor?.includes(t) ?? false
            const other = targetOf(t)
            return (
              <label key={t} className="switch">
                <input type="checkbox" checked={on} onChange={(e) => onTarget(t, e.target.checked)} />
                🎯 Current target for {t}
                {!on && other && <span className="muted small"> (now: {other.name})</span>}
              </label>
            )
          })}
        </div>
      )}
      <p className="hint">
        Current target: the one Nikke you're building now for that tag (one per tag). Focus characters come first in the list when sorted by
        priority.
      </p>
    </section>
  )
}
