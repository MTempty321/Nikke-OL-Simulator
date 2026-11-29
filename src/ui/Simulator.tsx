import { useState } from 'react'
import { EFFECT_IDS_AZ, EFFECTS, type EffectId } from '../data/effects.ts'
import { MAX_TIER } from '../data/rules.ts'
import type { LockKind, LockKinds, RollCost } from '../engine/cost.ts'
import { activeGoals } from '../engine/goals.ts'
import type { Action, PieceState, Strategy } from '../engine/optimize.ts'
import { mulberry32 } from '../engine/rng.ts'
import type { Line, Lines } from '../engine/roll.ts'
import {
  addCost,
  advise,
  autoPlay,
  costOf,
  DEFAULT_STRATEGY,
  NO_TOTALS,
  roll,
  rollProblem,
  settle,
  type Totals,
  verdict,
} from '../engine/session.ts'
import { fmtValue, phaseClass } from './format.ts'
import type { PieceData } from './model.ts'

type Mode = 'practice' | 'live'
const TIERS = Array.from({ length: MAX_TIER }, (_, i) => i + 1)
const ACTION_NAME: Record<Action, string> = { changeEffects: 'Change Effects', rerollValues: 'Reroll Values' }
const EMPTY: Lines = [null, null, null]
const NO_LOCKS: LockKinds = [null, null, null]

interface Pending {
  action: Action
  locks: LockKinds
  cost: RollCost
  before: Lines
  /** Practice: the random result. Live: what the player is typing in. */
  after: (Line | null)[]
  /** Live: the player pressed "Check". Practice: always true. */
  checked: boolean
}

interface HistoryEntry {
  n: number
  text: string
}

const toState = (p: PieceData): PieceState => ({
  lines: p.lines as unknown as Lines,
  locks: p.locks as unknown as LockKinds,
})

const costText = (c: RollCost) =>
  `${c.modules} Custom Module${c.modules === 1 ? '' : 's'}${c.customLocks ? ` + ${c.customLocks} Custom Locks` : ''}`

const linesText = (lines: readonly (Line | null)[]) =>
  lines.map((l) => (l ? `${EFFECTS[l.effect].short} ${l.tier}` : '—')).join(' · ')

function LineView({ line, lock, n, compact }: { line: Line | null; lock: LockKind; n: number; compact?: boolean }) {
  return (
    <div className={compact ? 'sim-line compact' : 'sim-line'}>
      <span className="line-num">{compact ? `${n}.` : `Line ${n}`}</span>
      {line ? (
        <span>
          {EFFECTS[line.effect].short}{' '}
          <span className={phaseClass(line.tier)}>
            {compact ? `P${line.tier}` : `Phase ${line.tier}`} · {fmtValue(line.effect, line.tier)}
          </span>
        </span>
      ) : (
        <span className="muted">None</span>
      )}
      {lock && <span className={`badge ${lock}`}>{lock === 'module' ? 'locked' : 'Custom Lock'}</span>}
    </div>
  )
}

interface Props {
  pieceName: string
  piece: PieceData
  /** The Planner's strategy for this piece, if it has a plan. */
  strategy?: Strategy
  strategyLabel?: string
  /** Live mode: save the real result back to the Planner. */
  onLiveResult: (lines: (Line | null)[], locks: ('module' | null)[]) => void
  /** Nice-to-have effects (only break keep-or-revert ties). */
  optional?: EffectId[]
  /** Tells the tutorial a practice roll was made ('roll') or kept/reverted ('settle'). */
  onEvent?: (e: 'roll' | 'settle') => void
}

/** Practice rolls with the real odds, or follow along live with what the game gives you. */
export function Simulator({ pieceName, piece, strategy, strategyLabel, onLiveResult, optional = [], onEvent }: Props) {
  const [mode, setMode] = useState<Mode>('practice')
  const [practice, setPractice] = useState<PieceState>(() => toState(piece))
  const [chosen, setChosen] = useState<LockKinds | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [totals, setTotals] = useState<Totals>(NO_TOTALS)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [rng] = useState(() => mulberry32((Date.now() ^ (Math.random() * 2 ** 32)) >>> 0))

  const goals = piece.goals
  const hasGoals = activeGoals(goals).length > 0
  const strat = strategy ?? DEFAULT_STRATEGY
  const state = mode === 'live' ? toState(piece) : practice
  const advice = advise(goals, state, strat)
  const locks: LockKinds = chosen ?? advice.decision?.locks ?? state.locks
  const followsAdvice = !chosen || JSON.stringify(chosen) === JSON.stringify(advice.decision?.locks)

  const log = (text: string) => setHistory((h) => [{ n: (h[0]?.n ?? 0) + 1, text }, ...h].slice(0, 30))
  const resetRun = () => {
    setPending(null)
    setChosen(null)
    setTotals(NO_TOTALS)
    setHistory([])
    setError(null)
  }
  const switchMode = (m: Mode) => {
    setMode(m)
    setPractice(toState(piece))
    resetRun()
  }

  const press = (action: Action) => {
    const problem = rollProblem(state.lines, locks, action)
    if (problem) return setError(problem)
    setError(null)
    const cost = costOf(state, locks)
    const after = mode === 'practice' ? [...roll(state.lines, locks, action, rng)] : [...state.lines]
    setPending({ action, locks, cost, before: state.lines, after, checked: mode === 'practice' })
    onEvent?.('roll')
  }

  const resolve = (keep: boolean) => {
    if (!pending) return
    const next = settle(pending.before, pending.after as unknown as Lines, pending.locks, keep)
    setTotals((t) => addCost(t, pending.cost))
    log(`${ACTION_NAME[pending.action]} (${costText(pending.cost)}) → ${linesText(pending.after)} · ${keep ? 'kept' : 'reverted'}`)
    if (mode === 'practice') setPractice(next)
    else onLiveResult([...next.lines], next.locks.map((k) => (k === 'module' ? 'module' : null)))
    setPending(null)
    setChosen(null)
    onEvent?.('settle')
  }

  const auto = (maxRolls: number) => {
    const r = autoPlay(goals, practice, strat, rng, maxRolls, optional)
    setPractice(r.state)
    setTotals((t) => ({ rolls: t.rolls + r.totals.rolls, modules: t.modules + r.totals.modules, customLocks: t.customLocks + r.totals.customLocks }))
    log(`Auto: ${r.totals.rolls} roll${r.totals.rolls === 1 ? '' : 's'} following the advice (${costText(r.totals)})${r.done ? ' · done!' : ''}`)
    setPending(null)
    setChosen(null)
    onEvent?.('roll')
    onEvent?.('settle')
  }

  const setLock = (i: number, k: LockKind) => {
    const next = [...locks] as LockKind[]
    next[i] = k
    setChosen(next as unknown as LockKinds)
  }

  const editAfter = (i: number, line: Line | null) =>
    pending && setPending({ ...pending, after: pending.after.map((l, j) => (j === i ? line : l)), checked: false })

  const v = pending?.checked ? verdict(goals, pending.before, pending.after as unknown as Lines, optional) : null
  const dupes = pending ? pending.after.filter((l, i) => l && pending.after.findIndex((x) => x?.effect === l.effect) !== i) : []

  return (
    <div className="sim-grid">
      <section className="card" aria-label="Simulator">
        <div className="card-head">
          <h3>{pieceName}</h3>
          <div className="seg" role="tablist" aria-label="Simulator mode">
            {(['practice', 'live'] as const).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => switchMode(m)}>
                {m === 'practice' ? 'Practice' : 'Live'}
              </button>
            ))}
          </div>
        </div>
        <p className="hint">
          {mode === 'practice'
            ? 'Practice: rolls use the real odds and prices, but nothing is saved and nothing is spent in-game.'
            : 'Live: do each roll in the game, then type in what you got. Your result is saved to the Planner.'}
        </p>

        {!hasGoals ? (
          <p className="muted">Set at least one goal for this piece in the Planner first.</p>
        ) : (
          <>
            {!pending && <h4>Piece now</h4>}
            {!pending && state.lines.map((l, i) => (
              <div className="sim-row" key={i}>
                <LineView line={l} lock={null} n={i + 1} />
                {advice.decision && (
                  <select
                    aria-label={`Line ${i + 1} lock`}
                    value={locks[i] ?? ''}
                    disabled={!l}
                    onChange={(e) => setLock(i, (e.target.value || null) as LockKind)}
                  >
                    <option value="">Unlocked</option>
                    <option value="module">{state.locks[i] === 'module' ? 'Locked (already paid)' : 'Lock (Custom Modules)'}</option>
                    <option value="custom">Custom Lock</option>
                  </select>
                )}
              </div>
            ))}

            {mode === 'practice' && !pending && (
              <div className="row small">
                <button className="link" onClick={() => { setPractice(toState(piece)); resetRun() }}>
                  start again from the Planner's lines
                </button>
                <button className="link" onClick={() => { setPractice({ lines: EMPTY, locks: NO_LOCKS }); resetRun() }}>
                  start from an empty piece
                </button>
              </div>
            )}

            {!advice.decision && !pending ? (
              <p className="ok big-line">Every goal is met. Nothing left to roll.</p>
            ) : (
              !pending && (
                <>
                  <div className="row">
                    {(['changeEffects', 'rerollValues'] as const).map((a) => (
                      <button key={a} className={advice.decision?.action === a ? 'primary' : ''} onClick={() => press(a)}>
                        {ACTION_NAME[a]}
                        {advice.decision?.action === a && followsAdvice ? ' (advised)' : ''}
                      </button>
                    ))}
                    <span className="muted">This roll: {costText(costOf(state, locks))}</span>
                  </div>
                  {!followsAdvice && (
                    <p className="small">
                      Your locks differ from the advice.{' '}
                      <button className="link" onClick={() => setChosen(null)}>
                        use the advised locks
                      </button>
                    </p>
                  )}
                  {mode === 'practice' && (
                    <div className="row small">
                      <span className="muted">Let the advice play for you:</span>
                      <button onClick={() => auto(1)}>1 roll</button>
                      <button onClick={() => auto(10)}>10 rolls</button>
                      <button onClick={() => auto(5000)}>until done</button>
                    </div>
                  )}
                </>
              )
            )}
            {error && <p className="warn">{error}</p>}

            {pending && (
              <div className="result" aria-label="Roll result">
                <h4>
                  {ACTION_NAME[pending.action]} · {costText(pending.cost)}
                </h4>
                {mode === 'live' && !pending.checked ? (
                  <>
                    <p className="small">What did the game show? Locked lines can't change.</p>
                    {pending.after.map((l, i) => {
                      const fixed = pending.locks[i] !== null || (pending.action === 'rerollValues' && !pending.before[i])
                      if (fixed) return <LineView key={i} line={l} lock={pending.locks[i]} n={i + 1} />
                      return (
                        <div className="line-row" key={i}>
                          <span className="line-num">Line {i + 1}</span>
                          {pending.action === 'changeEffects' && (
                            <select
                              aria-label={`New line ${i + 1} effect`}
                              value={l?.effect ?? ''}
                              onChange={(e) => editAfter(i, e.target.value ? { effect: e.target.value as EffectId, tier: l?.tier ?? 1 } : null)}
                            >
                              <option value="">None (empty)</option>
                              {EFFECT_IDS_AZ.map((e) => (
                                <option key={e} value={e}>
                                  {EFFECTS[e].short}
                                </option>
                              ))}
                            </select>
                          )}
                          {pending.action === 'rerollValues' && l && <span>{EFFECTS[l.effect].short}</span>}
                          {l && (
                            <select
                              aria-label={`New line ${i + 1} Phase`}
                              className={phaseClass(l.tier)}
                              value={l.tier}
                              onChange={(e) => editAfter(i, { effect: l.effect, tier: Number(e.target.value) })}
                            >
                              {TIERS.map((t) => (
                                <option key={t} value={t}>
                                  Phase {t} · {fmtValue(l.effect, t)}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      )
                    })}
                    {dupes.length > 0 && <p className="warn">A piece can't hold the same effect twice.</p>}
                    <div className="row">
                      <button className="primary" disabled={dupes.length > 0} onClick={() => setPending({ ...pending, checked: true })}>
                        Check: keep or revert?
                      </button>
                      <button className="link" onClick={() => setPending(null)}>
                        cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="compare">
                      <div>
                        <h5>Before</h5>
                        {pending.before.map((l, i) => (
                          <LineView key={i} line={l} lock={pending.locks[i]} n={i + 1} compact />
                        ))}
                      </div>
                      <div>
                        <h5>New</h5>
                        {pending.after.map((l, i) => (
                          <LineView key={i} line={l} lock={pending.locks[i]} n={i + 1} compact />
                        ))}
                      </div>
                    </div>
                    {v && (
                      <p className={v.keep ? 'ok' : 'warn'}>
                        <strong>{v.keep ? 'Keep it' : 'Revert'}</strong>: {v.reason}.
                      </p>
                    )}
                    {v && v.keep && v.losing.length > 0 && (
                      <p className="warn">Keeping this throws away {v.losing.join(', ')}, which isn't one of your goals. Make sure you don't want it.</p>
                    )}
                    <div className="row">
                      <button className={v?.keep ? 'primary' : ''} onClick={() => resolve(true)}>
                        {mode === 'live' ? 'I kept it' : 'Keep'}
                      </button>
                      <button className={v && !v.keep ? 'primary' : ''} onClick={() => resolve(false)}>
                        {mode === 'live' ? 'I reverted' : 'Revert'}
                      </button>
                      {mode === 'live' && (
                        <button className="link" onClick={() => setPending({ ...pending, checked: false })}>
                          edit what I got
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </section>

      <div className="results">
        {hasGoals && advice.decision && !pending && (
          <section className="card plan" aria-label="Advice">
            <h3>Advice</h3>
            <div className="next">
              <ol>
                {advice.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            </div>
            <p className="muted small">Following the plan: {strategyLabel ?? 'lock goal lines on lines 2–3 with Custom Modules, fix Phases last'}.</p>
          </section>
        )}
        <section className="card" aria-label="This session">
          <h3>This session</h3>
          <p>
            <span className="big">{totals.rolls}</span> roll{totals.rolls === 1 ? '' : 's'} · {totals.modules} Custom Modules
            {totals.customLocks ? ` · ${totals.customLocks} Custom Locks` : ''}
          </p>
          {history.length > 0 && (
            <>
              <ol className="history" reversed>
                {history.map((h) => (
                  <li key={h.n} value={h.n}>
                    {h.text}
                  </li>
                ))}
              </ol>
              <button className="link" onClick={resetRun}>
                clear
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
