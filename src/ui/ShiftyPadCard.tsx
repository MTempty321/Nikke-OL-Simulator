import { useEffect, useMemo, useRef, useState } from 'react'
import { EFFECTS } from '../data/effects.ts'
import { PIECE_NAMES, PIECES } from '../data/rules.ts'
import { HELPER_BOOKMARKLET } from '../import/helperScript.ts'
import { type PieceLines, readHelperPayload } from '../import/shiftypad.ts'
import type { Character } from './model.ts'
import { applyImport, type ImportPlan, planImport } from './shiftypadImport.ts'

interface Props {
  characters: readonly Character[]
  /** The new character list, plus the id of the first imported character (to open it). */
  onImport: (characters: Character[], openId: string | null, summary: string) => void
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const linesText = (lines: PieceLines) => lines.map((l) => (l ? `${EFFECTS[l.effect].short} ${l.tier}` : '–')).join(' · ')

/** Import your gear from your own ShiftyPad pages, through the helper bookmark. */
export function ShiftyPadCard({ characters, onImport }: Props) {
  const linkRef = useRef<HTMLAnchorElement>(null)
  // React won't render "javascript:" links, so the bookmark's address is set directly.
  useEffect(() => linkRef.current?.setAttribute('href', HELPER_BOOKMARKLET), [])
  const [text, setText] = useState('')
  const [copied, setCopied] = useState(false)

  const read = useMemo((): { plans: ImportPlan[] } | { error: string } | null => {
    if (!text.trim()) return null
    try {
      return { plans: planImport(characters, readHelperPayload(text)) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Could not read that.' }
    }
  }, [text, characters])
  const plans = read && 'plans' in read ? read.plans : []
  const added = plans.filter((p) => !p.existing).length
  const updated = plans.length - added

  const doImport = () => {
    const next = applyImport(characters, plans)
    const first = plans[0]
    const openId = first
      ? (first.existing?.id ?? next.find((c) => !characters.includes(c) && c.name === first.nikke.name)?.id ?? null)
      : null
    const parts = [added && `added ${added}`, updated && `updated ${updated}`].filter(Boolean).join(', ')
    onImport(
      next,
      openId,
      `ShiftyPad import: ${parts}. Set their goals, and tick "Locked" on any permanently locked lines (ShiftyPad doesn't show locks).`,
    )
    setText('')
  }

  return (
    <section className="card shiftypad" aria-label="ShiftyPad import">
      <h3>Import from ShiftyPad</h3>
      <ol className="steps">
        <li>
          Drag this button to your browser's bookmarks bar (Ctrl+Shift+B shows the bar):{' '}
          <a
            ref={linkRef}
            className="bookmarklet"
            onClick={(e) => {
              e.preventDefault()
              window.alert('Drag this button to your bookmarks bar instead of clicking it here. You use it on ShiftyPad.')
            }}
          >
            OL Gear helper
          </a>{' '}
          <span className="muted small">
            (or{' '}
            <button
              className="link"
              onClick={() => {
                void navigator.clipboard?.writeText(HELPER_BOOKMARKLET).then(() => setCopied(true))
              }}
            >
              copy its address
            </button>{' '}
            and make a bookmark with it{copied ? ': copied!' : ''})
          </span>
        </li>
        <li>
          On blablalink.com, signed in, open <strong>ShiftyPad → My Nikkes</strong> and pick the first Nikke. Click the bookmark: a small
          box appears and adds her. Press <strong>Add all</strong> to let it go through all your Nikkes with the blue arrow (about 1–2
          seconds each, a few minutes for a full list; "Stop" stops it), or move with the arrow yourself and press "Add this Nikke". Nikkes
          with no Overload gear are skipped unless you untick that option.
        </li>
        <li>
          Press <strong>Copy for the optimizer</strong> in that box, then paste here:
        </li>
      </ol>
      <textarea
        aria-label="Paste from ShiftyPad"
        placeholder="Paste what the helper copied"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
      />
      {read && 'error' in read && <p className="warn">{read.error}</p>}
      {plans.length > 0 && (
        <>
          <ul className="sp-preview">
            {plans.map(({ nikke, existing }) => (
              <li key={nikke.name}>
                <strong>{nikke.name}</strong>{' '}
                <span className="muted small">{existing ? 'updates your existing character (goals kept)' : 'new character'}</span>
                <div className="small sp-lines">
                  {PIECES.map((p) => (
                    <span key={p}>
                      {PIECE_NAMES[p]}:{' '}
                      {nikke.gear[p] === 'overload'
                        ? linesText(nikke.pieces[p])
                        : nikke.gear[p] === 'other'
                          ? 'not Overload gear yet (left out)'
                          : 'nothing equipped (left out)'}
                    </span>
                  ))}
                </div>
                {nikke.problems.length > 0 && (
                  <p className="warn small">Couldn't read: {nikke.problems.join('; ')}. Those lines are left empty.</p>
                )}
              </li>
            ))}
          </ul>
          <button className="primary" onClick={doImport}>
            {capitalize([added && `add ${added}`, updated && `update ${updated}`].filter(Boolean).join(' and '))} character
            {plans.length === 1 ? '' : 's'}
          </button>
        </>
      )}
      <p className="hint">
        The helper only reads what your own ShiftyPad page shows and sends nothing anywhere; you copy and paste it yourself. ShiftyPad
        doesn't show locks, so tick "Locked" yourself afterwards. Works with the site in English.
      </p>
    </section>
  )
}
