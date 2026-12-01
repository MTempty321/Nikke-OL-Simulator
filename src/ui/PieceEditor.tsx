import { EFFECT_IDS_AZ, EFFECTS, type EffectId } from '../data/effects.ts'
import { MAX_TIER } from '../data/rules.ts'
import type { GoalSlot } from '../engine/goals.ts'
import { fmtValue, phaseClass } from './format.ts'
import { duplicateGoalEffects, type PieceData } from './model.ts'

const TIERS = Array.from({ length: MAX_TIER }, (_, i) => i + 1)

interface Props {
  pieceName: string
  piece: PieceData
  onChange: (p: PieceData) => void
  /** Goals set by the character goals (null while being worked out); undefined = the piece's own goals. */
  autoGoals?: GoalSlot[] | null
  /** "Aim for: Just the lines" is on: Min Phase is kept but not aimed for. */
  linesOnly?: boolean
}

const goalLabel = (g: GoalSlot) => g.effects.map((e) => EFFECTS[e].short).join(' or ') + (g.minTier > 1 ? ` (Phase ${g.minTier}+)` : '')

/** Current lines, permanent locks and goals for one gear piece. */
export function PieceEditor({ pieceName, piece, onChange, autoGoals, linesOnly }: Props) {
  const setLine = (i: number, effect: EffectId | '', tier?: number) => {
    const lines = [...piece.lines]
    const locks = [...piece.locks]
    if (effect === '') {
      lines[i] = null
      locks[i] = null
    } else lines[i] = { effect, tier: tier ?? lines[i]?.tier ?? 1 }
    onChange({ ...piece, lines, locks })
  }
  const setLock = (i: number, on: boolean) => {
    const locks = [...piece.locks]
    locks[i] = on ? 'module' : null
    onChange({ ...piece, locks })
  }
  const setGoal = (i: number, g: GoalSlot) => {
    const goals = [...piece.goals]
    goals[i] = g
    onChange({ ...piece, goals })
  }
  const toggleGoalEffect = (i: number, e: EffectId) => {
    const g = piece.goals[i]
    setGoal(i, {
      ...g,
      effects: g.effects.includes(e) ? g.effects.filter((x) => x !== e) : [...g.effects, e],
    })
  }
  const dupes = duplicateGoalEffects(piece.goals)
  const lockedCount = piece.locks.filter(Boolean).length

  return (
    <section className="card" aria-label={`${pieceName} editor`}>
      <div className="card-head">
        <h3>{pieceName}</h3>
        <label className="switch">
          <input type="checkbox" checked={piece.ignored} onChange={(e) => onChange({ ...piece, ignored: e.target.checked })} />
          Leave this piece out
        </label>
      </div>

      {!piece.ignored && (
        <>
          <h4>Current lines</h4>
          <div className="lines">
            {piece.lines.map((l, i) => (
              <div className="line-row" key={i}>
                <span className="line-num">Line {i + 1}</span>
                <select
                  aria-label={`Line ${i + 1} effect`}
                  value={l?.effect ?? ''}
                  onChange={(e) => setLine(i, e.target.value as EffectId | '')}
                >
                  <option value="">None (empty)</option>
                  {EFFECT_IDS_AZ.map((e) => (
                    <option key={e} value={e}>
                      {EFFECTS[e].short}
                    </option>
                  ))}
                </select>
                {l && (
                  <select
                    aria-label={`Line ${i + 1} Phase`}
                    className={phaseClass(l.tier)}
                    value={l.tier}
                    onChange={(e) => setLine(i, l.effect, Number(e.target.value))}
                  >
                    {TIERS.map((t) => (
                      <option key={t} value={t}>
                        Phase {t} · {fmtValue(l.effect, t)}
                      </option>
                    ))}
                  </select>
                )}
                {l && (
                  <label className="lock" title="Permanently locked with Custom Modules (blue padlock)">
                    <input
                      type="checkbox"
                      aria-label={`Line ${i + 1} locked`}
                      checked={piece.locks[i] === 'module'}
                      disabled={piece.locks[i] !== 'module' && lockedCount >= 2}
                      onChange={(e) => setLock(i, e.target.checked)}
                    />
                    Locked
                  </label>
                )}
              </div>
            ))}
          </div>
          <p className="hint">
            Only tick "Locked" for a permanent (blue padlock) lock. Custom Locks only last one roll, so leave those unticked.
          </p>

          <h4>Goals</h4>
          {autoGoals !== undefined ? (
            <div className="auto-goals">
              {autoGoals === null ? (
                <p className="muted">Working out the split…</p>
              ) : autoGoals.length === 0 ? (
                <p>Nothing needed from this piece.</p>
              ) : (
                <ul>
                  {autoGoals.map((g, i) => (
                    <li key={i}>{goalLabel(g)}</li>
                  ))}
                </ul>
              )}
              <p className="hint">Set by the character goals above. Turn those off to set this piece's goals by hand.</p>
            </div>
          ) : (
            <>
              {linesOnly && (
                <p className="hint">Aiming for just the lines: Min Phase is kept for later, but the plan doesn't aim for it.</p>
              )}
              <div className="goals">
                {piece.goals.map((g, i) => (
                  <div className="goal" key={i}>
                    <div className="goal-head">
                      <span>Goal {i + 1}</span>
                      <label>
                        Min Phase{' '}
                        <select
                          aria-label={`Goal ${i + 1} minimum Phase`}
                          value={g.minTier}
                          onChange={(e) =>
                            setGoal(i, {
                              ...g,
                              minTier: Number(e.target.value),
                            })
                          }
                        >
                          {TIERS.map((t) => (
                            <option key={t} value={t}>
                              {t === 1 ? 'any' : t}
                            </option>
                          ))}
                        </select>
                      </label>
                      {g.effects.length > 0 && (
                        <button className="link" onClick={() => setGoal(i, { ...g, effects: [] })}>
                          clear
                        </button>
                      )}
                    </div>
                    <div className="chips" role="group" aria-label={`Goal ${i + 1} effects`}>
                      {EFFECT_IDS_AZ.map((e) => (
                        <button
                          key={e}
                          className={`chip${g.effects.includes(e) ? ' on' : ''}`}
                          aria-pressed={g.effects.includes(e)}
                          onClick={() => toggleGoalEffect(i, e)}
                        >
                          {EFFECTS[e].short}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="hint">
                Pick one effect per goal, or several if any of them will do. Leave a goal empty if you don't care about that line.
              </p>
              {dupes.length > 0 && (
                <p className="warn">
                  {dupes.map((e) => EFFECTS[e].short).join(', ')} is a goal twice, but a piece can only hold each effect once.
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
