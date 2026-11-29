import { EFFECT_IDS_AZ, EFFECTS, type EffectId } from '../data/effects.ts'
import { buildsFor, SUGGESTED_BUILDS } from '../data/suggestedLines.ts'
import { MAX_TIER, PIECE_NAMES, PIECES, type PieceId } from '../data/rules.ts'
import type { SplitSummary } from '../engine/analyze.ts'
import { slotsText, type UnitLineGoal } from '../engine/distribute.ts'
import { fmtNum } from './format.ts'
import { type Character, type UnitGoals, unitGoalsFromPieces } from './model.ts'

const TIERS = Array.from({ length: MAX_TIER }, (_, i) => i + 1)
const COUNTS = [0, 1, 2, 3, 4]

interface Props {
  character: Character
  split: SplitSummary | undefined
  busy: boolean
  onChange: (g: UnitGoals) => void
  onPick: (p: PieceId) => void
  onNiceToHave: (effects: EffectId[]) => void
}

/** "4 Elem, 4 Charge Speed, 2–3 ATK, 1–2 Ammo" for the whole character; the tool picks which piece gets what. */
export function UnitGoalsCard({ character, split, busy, onChange, onPick, onNiceToHave }: Props) {
  const niceToHave = character.niceToHave ?? []
  // A guide entry whose character matches this one's name, shown as a reference line.
  const best = buildsFor(character.name)[0]
  const suggestion = best && character.name.toLowerCase().startsWith(best.character.toLowerCase()) ? best : undefined
  const ug = character.unitGoals
  const enabled = ug?.enabled === true
  const lines = ug?.lines ?? []

  const setLines = (next: UnitLineGoal[]) => onChange({ enabled: true, lines: next })
  const setLine = (i: number, patch: Partial<UnitLineGoal>) =>
    setLines(
      lines.map((l, j) => {
        if (j !== i) return l
        const n = { ...l, ...patch }
        if (patch.min !== undefined && n.max < n.min) n.max = n.min
        if (patch.max !== undefined && n.min > n.max) n.min = n.max
        return n
      }),
    )
  const unused = EFFECT_IDS_AZ.filter((e) => !lines.some((l) => l.effect === e))
  const toggle = (on: boolean) => onChange({ enabled: on, lines: on && lines.length === 0 ? unitGoalsFromPieces(character) : lines })

  return (
    <section className={`card unit-goals${busy && enabled ? ' stale' : ''}`} aria-label="Character goals">
      <div className="card-head">
        <h3>Character goals</h3>
        <label className="switch">
          <input type="checkbox" checked={enabled} onChange={(e) => toggle(e.target.checked)} />
          Plan lines across the whole character
        </label>
      </div>
      {!enabled ? (
        <p className="hint">
          Turn this on to set goals like "4 Elem, 4 Charge Speed, 2–3 ATK, 1–2 Ammo" once for the character. The tool then decides which
          piece should hunt which line, using the lines you already have.
        </p>
      ) : (
        <>
          <table className="ug-table">
            <thead>
              <tr>
                <th>Effect</th>
                <th>Lines</th>
                <th>Min Phase</th>
                <th>Have now</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const c = split?.status === 'ok' ? split.counts.find((x) => x.effect === l.effect) : undefined
                return (
                  <tr key={l.effect}>
                    <td>
                      <select
                        aria-label={`Character goal ${i + 1} effect`}
                        value={l.effect}
                        onChange={(e) => setLine(i, { effect: e.target.value as EffectId })}
                      >
                        {[l.effect, ...unused].map((e) => (
                          <option key={e} value={e}>
                            {EFFECTS[e].short}
                          </option>
                        ))}
                      </select>
                    </td>
                    {l.total !== undefined ? (
                      <td colSpan={2} className="nowrap">
                        <input
                          type="number"
                          className="pct"
                          aria-label={`${EFFECTS[l.effect].short} total %`}
                          min={0}
                          step={0.5}
                          value={l.total}
                          onChange={(e) => setLine(i, { total: Math.max(0, Number(e.target.value) || 0) })}
                        />{' '}
                        % total
                      </td>
                    ) : (
                      <>
                        <td className="nowrap">
                          <select
                            aria-label={`${EFFECTS[l.effect].short} at least`}
                            value={l.min}
                            onChange={(e) => setLine(i, { min: Number(e.target.value) })}
                          >
                            {COUNTS.map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                          {' to '}
                          <select
                            aria-label={`${EFFECTS[l.effect].short} at most`}
                            value={l.max}
                            onChange={(e) => setLine(i, { max: Number(e.target.value) })}
                          >
                            {COUNTS.map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <select
                            aria-label={`${EFFECTS[l.effect].short} minimum Phase`}
                            value={l.minTier}
                            onChange={(e) => setLine(i, { minTier: Number(e.target.value) })}
                          >
                            {TIERS.map((t) => (
                              <option key={t} value={t}>
                                {t === 1 ? 'any' : t}
                              </option>
                            ))}
                          </select>
                        </td>
                      </>
                    )}
                    <td className="muted small have">
                      {!c ? (
                        '–'
                      ) : l.total !== undefined ? (
                        `${c.currentTotal.toFixed(2)}% now`
                      ) : (
                        <>
                          {c.met} done
                          {c.present > c.met && (
                            <>
                              <br />
                              {c.present - c.met} below Phase
                            </>
                          )}
                        </>
                      )}
                    </td>
                    <td className="acts">
                      <button
                        className="link"
                        onClick={() =>
                          setLine(
                            i,
                            l.total !== undefined
                              ? { total: undefined }
                              : { total: Math.round(l.min * EFFECTS[l.effect].values[l.minTier - 1] * 10) / 10 || 10 },
                          )
                        }
                      >
                        {l.total !== undefined ? 'use line count' : 'use total %'}
                      </button>
                      <button
                        className="icon-btn danger"
                        aria-label={`Remove ${EFFECTS[l.effect].short}`}
                        title="Remove this line"
                        onClick={() => setLines(lines.filter((_, j) => j !== i))}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="row small">
            {unused.length > 0 && (
              <button onClick={() => setLines([...lines, { effect: unused[0], min: 1, max: 1, minTier: 11 }])}>+ Add a line</button>
            )}
            <button className="link" onClick={() => setLines(unitGoalsFromPieces(character))}>
              rebuild from the pieces' own goals
            </button>
            <select
              aria-label="Load suggested lines"
              value=""
              onChange={(e) => {
                const b = SUGGESTED_BUILDS.find((x) => x.id === e.target.value)
                if (b && (lines.length === 0 || window.confirm(`Replace these goals with ${b.character} · ${b.label} (${b.source})?`)))
                  setLines(b.lines.map((l) => ({ ...l })))
              }}
            >
              <option value="">Load suggested lines…</option>
              {buildsFor(character.name).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.character} · {b.label} ({b.source.split(',')[0]})
                </option>
              ))}
            </select>
          </div>
          {suggestion && (
            <p className="small muted">
              Suggested for {suggestion.character}:{' '}
              {suggestion.lines.map((l) => `${l.min === l.max ? l.min : `${l.min}–${l.max}`}× ${EFFECTS[l.effect].short}`).join(', ')} ·{' '}
              <a href={suggestion.url} target="_blank" rel="noreferrer">
                {suggestion.source}
              </a>
              , checked {suggestion.checked}. {suggestion.note}
            </p>
          )}
          <details className="help">
            <summary>How these goals work</summary>
            <p className="hint">
              "Lines" is how many pieces should carry that effect (each piece can hold it once). A range like 2 to 3 lets the tool use the
              spare room where it's cheapest. A Phase 1 minimum means any Phase is fine. "Use total %" is for goals like "10% Charge Speed
              in total" (e.g. PvP): the tool tries fewer lines at a high Phase against more lines at a lower Phase and picks the cheapest;
              lines you already have count at their real value. When two splits cost about the same, the one with fewer lines on Legs wins
              (Legs are often left at level 0 and only levelled for CP).
            </p>
          </details>

          {split?.status === 'impossible' && <p className="warn">{split.reason}</p>}
          {split?.status === 'ok' && (
            <div className="split">
              <h4>What rolls what (cheapest split found)</h4>
              <ul className="split-list">
                {PIECES.filter((p) => !character.pieces[p].ignored).map((p) => (
                  <li key={p}>
                    <button className="link" onClick={() => onPick(p)}>
                      {PIECE_NAMES[p]}
                    </button>
                    : {slotsText(split.best.goals[p])}
                  </li>
                ))}
              </ul>
              {split.counts
                .filter((c) => c.total !== undefined)
                .map((c) => {
                  const phases = c.phases ?? Array.from({ length: c.min }, () => c.minTier)
                  const v = (t: number) => EFFECTS[c.effect].values[t - 1]
                  const sum = phases.reduce((s, t) => s + v(t), 0)
                  return (
                    <p key={c.effect} className="small total-plan">
                      <strong>
                        {EFFECTS[c.effect].short} {c.total}% total
                      </strong>{' '}
                      → {c.min} line{c.min === 1 ? '' : 's'} at{' '}
                      {new Set(phases).size === 1 ? `Phase ${phases[0]}+` : `Phase ${phases.map((t) => `${t}+`).join(', ')}`} (
                      {new Set(phases).size === 1 ? `${phases.length} × ${v(phases[0])}%` : phases.map((t) => `${v(t)}%`).join(' + ')} ={' '}
                      {sum.toFixed(2)}%) · now {c.currentTotal.toFixed(2)}%
                    </p>
                  )
                })}
              <p className="muted small">
                {split.target} lines in total · rough estimate {fmtNum(split.best.estimate)} Custom Modules. "A or B" means the piece keeps
                whichever lands first. The split is redone after every change, so it adapts as you roll.
              </p>
              {split.alternatives.length > 0 && (
                <details>
                  <summary>Other splits compared</summary>
                  <table className="others">
                    <tbody>
                      {split.alternatives.map((a, i) => (
                        <tr key={i}>
                          <td>
                            {PIECES.filter((p) => a.goals[p])
                              .map((p) => `${PIECE_NAMES[p]}: ${slotsText(a.goals[p])}`)
                              .join(' | ')}
                          </td>
                          <td className="num">~{fmtNum(a.estimate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </div>
          )}
        </>
      )}

      <div className="nice">
        <h4>Nice to have (filler lines)</h4>
        <div className="chips" role="group" aria-label="Nice-to-have effects">
          {EFFECT_IDS_AZ.map((e) => {
            const on = niceToHave.includes(e)
            return (
              <button
                key={e}
                className={`chip${on ? ' on' : ''}`}
                aria-pressed={on}
                onClick={() => onNiceToHave(on ? niceToHave.filter((x) => x !== e) : [...niceToHave, e])}
              >
                {EFFECTS[e].short}
              </button>
            )
          })}
        </div>
        <details className="help">
          <summary>What are these?</summary>
          <p className="hint">
            Lines you'd like but don't need, e.g. Ammo or the crit lines. They're never locked or paid for: when two results are otherwise
            equally good, the one with more of these is kept. Plans and costs are based on your real goals only.
          </p>
        </details>
      </div>
    </section>
  )
}
