import { PIECE_NAMES } from '../data/rules.ts'
import type { PieceAnalysis, UnitAnalysis } from '../engine/analyze.ts'
import { EFFECT_IDS, EFFECTS } from '../data/effects.ts'
import { THIRD_LINE_MIN_TIER, type ThirdLineAdvice } from '../engine/thirdLine.ts'
import { diffText, fmtDays, fmtNum } from './format.ts'

const cost = (modules: number, customLocks: number) =>
  `${fmtNum(modules)} Custom Modules${customLocks >= 0.5 ? ` + ${fmtNum(customLocks)} Custom Locks` : ''}`

/** The recommendation for the selected piece. */
export function PiecePlanCard({
  analysis,
  busy,
  onSimulate,
  unitGoals,
}: {
  analysis: PieceAnalysis | undefined
  busy: boolean
  onSimulate?: () => void
  /** The piece's goals come from the character goals. */
  unitGoals?: boolean
}) {
  if (!analysis) return <section className="card muted">{busy ? 'Calculating…' : 'No result yet.'}</section>
  if (analysis.status === 'ignored') return <section className="card muted">This piece is left out of the plan.</section>
  if (analysis.status === 'noGoals') return <section className="card muted">Add at least one goal to get a plan for this piece.</section>
  if (analysis.status === 'done')
    return (
      <section className="card ok" aria-label="Recommendation">
        This piece already meets every goal. Nothing to roll.
        {analysis.thirdLine && <ThirdLineNote t={analysis.thirdLine} unitGoals={unitGoals} />}
      </section>
    )
  if (analysis.status === 'impossible') return <section className="card warn">These goals can't all be met: {analysis.reason}</section>
  if (analysis.status !== 'plan') return null
  const p = analysis.plan
  return (
    <section className={`card plan${busy ? ' stale' : ''}`} aria-label="Recommendation">
      <div className="card-head">
        <h3>Recommendation {busy && <span className="busy">updating…</span>}</h3>
        {onSimulate && <button onClick={onSimulate}>Roll it in the Simulator</button>}
      </div>
      {p.atRisk.length > 0 && (
        <p className="warn">
          Heads up: this roll would replace {p.atRisk.join(', ')}, which isn't one of this piece's goals. If you want to keep it,{' '}
          {unitGoals ? 'give that effect more room in the character goals' : 'add it to the goals'} first.
        </p>
      )}
      {p.thirdLine && <ThirdLineNote t={p.thirdLine} unitGoals={unitGoals} />}
      <div className="next">
        <h4>Next roll</h4>
        <ol>
          {p.nextSteps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      </div>
      <h4>Overall plan</h4>
      <ul>
        {p.planSteps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ul>
      {p.switched && (
        <p className="note">
          Uses Custom Locks because your farming earns them anyway and it gets the whole unit done sooner. On its own this piece would use:{' '}
          {p.ownLabel}.
        </p>
      )}
      <div className="cost">
        <div>
          <span className="big">{cost(p.modules, p.customLocks)}</span> on average
        </div>
        <div className="muted">
          Enough half the time: {fmtNum(p.modulesP50)} · 3 times in 4: {fmtNum(p.modulesP75)} · 9 times in 10: {fmtNum(p.modulesP90)} Custom
          Modules
        </div>
      </div>
      {p.others.length > 0 && (
        <details>
          <summary>Why this plan?</summary>
          <p className="small">
            Each approach was played out about 2,000 times from your piece as it is now. The advised one costs the least on average (results
            within ~3% count as a tie, and then the simpler approach wins). Compared with it:
          </p>
          <table className="others">
            <tbody>
              <tr>
                <td>
                  <strong>Advised:</strong> {p.label}
                </td>
                <td className="num">{cost(p.modules, p.customLocks)}</td>
              </tr>
              {p.others.map((o, i) => (
                <tr key={i}>
                  <td>{o.label}</td>
                  <td className="num">{diffText(o.modules - p.modules, o.customLocks - p.customLocks)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  )
}

/** Totals, days and suggested order for the whole character. */
export function UnitSummary({
  analysis,
  busy,
  onPick,
  linesMode,
}: {
  analysis: UnitAnalysis | null
  busy: boolean
  onPick: (piece: string) => void
  /** The character is set to "Aim for: Just the lines". */
  linesMode?: boolean
}) {
  if (!analysis) return null
  const u = analysis.unit
  // Two estimates only when aiming for lines and Phases; "Just the lines" mode shows just its own.
  const linesEst = linesMode ? undefined : u?.linesOnly
  return (
    <section className={`card summary${busy ? ' stale' : ''}`} aria-label="Whole character">
      <h3>Whole character</h3>
      {!u ? (
        <p className="muted">Nothing left to roll. Add goals to a piece to plan it.</p>
      ) : (
        <>
          {linesEst && (
            <div className="estimate">
              <h4>Just the lines (any Phase)</h4>
              {linesEst === 'done' ? (
                <p>Done ✓ Every goal effect is already on its piece; what's left is raising Phases.</p>
              ) : (
                <p>
                  <span className="big">{fmtDays(linesEst.days.days)}</span> on average ({cost(linesEst.modules, linesEst.customLocks)}).
                  With bad luck on every piece: {fmtDays(linesEst.unluckyDays.days)}.
                </p>
              )}
            </div>
          )}
          <div className="estimate">
            {linesEst && <h4>Lines and Phases (everything done)</h4>}
            {linesMode && <h4>Just the lines (any Phase)</h4>}
            <p>
              <span className="big">{fmtDays(u.days.days)}</span> on average ({cost(u.modules, u.customLocks)}). With bad luck on every
              piece: {fmtDays(u.unluckyDays.days)}.
            </p>
          </div>
          {linesEst && (
            <p className="muted small">
              Both use the same split of lines across pieces. "Just the lines" counts the cheapest way to get each goal's effect onto its
              piece, whatever its Phase. "Aim for: Just the lines" at the top plans for that.
            </p>
          )}
          {u.ownDays.days - u.days.days >= 1 && (
            <p className="muted">Using some Custom Locks saves about {Math.round(u.ownDays.days - u.days.days)} days.</p>
          )}
          <h4>Suggested order (cheapest first)</h4>
          <ol className="order">
            {u.order.map((o) => (
              <li key={o.piece}>
                <button className="link" onClick={() => onPick(o.piece)}>
                  {PIECE_NAMES[o.piece]}
                </button>{' '}
                done {fmtDays(o.finishDay) === 'now' ? 'now (your stock covers it)' : `in ${fmtDays(o.finishDay)}`}
              </li>
            ))}
          </ol>
        </>
      )}
      <ul className="piece-status">
        {analysis.pieces
          .filter((p) => p.status !== 'plan')
          .map((p) => (
            <li key={p.piece}>
              <button className="link" data-piece={p.piece} onClick={() => onPick(p.piece)}>
                {PIECE_NAMES[p.piece]}
              </button>
              :{' '}
              {{ ignored: 'left out', noGoals: 'no goals set', done: 'done ✓', impossible: 'goals not possible' }[p.status as string] ?? ''}
            </li>
          ))}
      </ul>
      {analysis.fillers.length > 0 && <p className="small">Nice-to-have lines you have: {analysis.fillers.join(' · ')}</p>}
      <p className="muted small">
        Income: {analysis.income.attempts} Anomaly Interception Stage {analysis.income.stage} clears a day ={' '}
        {analysis.income.modules.toFixed(2)} Custom Modules + {analysis.income.customLocks} Custom Locks. Stock used first:{' '}
        {analysis.stock.modules.toFixed(1)} modules, {fmtNum(analysis.stock.customLocks)} Custom Locks.
      </p>
    </section>
  )
}

/** "Want a 3rd line later (e.g. for CP)?" for pieces with only 1–2 goals. */
function ThirdLineNote({ t, unitGoals }: { t: ThirdLineAdvice; unitGoals?: boolean }) {
  const what = t.effects.length >= EFFECT_IDS.length - 3 ? 'any other' : t.effects.map((e) => EFFECTS[e].short).join(' or ')
  const pct = Math.round(t.freeLineChance * 100)
  const howToAdd = unitGoals ? 'give it a line in the Character goals' : 'add it as goal 3'
  const muchDearer = t.now !== null && t.later > t.now * 1.2 + 5
  return (
    <details className={`third-line${muchDearer ? ' warn' : ''}`} open={muchDearer}>
      <summary>Want a 3rd line later (e.g. for CP)?</summary>
      {t.now === null ? (
        <p>
          The free line is line {t.freeLine}, which shows an effect on {pct}% of rolls. A Phase {THIRD_LINE_MIN_TIER}+ {what} line would
          cost about {fmtNum(t.later)} Custom Modules from here.
        </p>
      ) : (
        <>
          <p>
            This plan stops once the goals are done. It usually finishes with line {t.freeLine} as the only free line, which shows an effect
            on just {pct}% of rolls{t.freeLine > 1 ? ', and the locked goal lines make every re-roll dearer' : ''}.
          </p>
          <p>
            A Phase {THIRD_LINE_MIN_TIER}+ {what} line: about <strong>{fmtNum(t.now)}</strong> extra Custom Modules if you {howToAdd} now,
            against about <strong>{fmtNum(t.later)}</strong> if you add it after finishing.{' '}
            {muchDearer ? "If you think you'll want it, add it now." : "That's about the same either way, so it's fine to decide later."}
          </p>
        </>
      )}
    </details>
  )
}
