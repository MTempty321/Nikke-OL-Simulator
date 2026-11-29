import { FoldCard } from './FoldCard.tsx'
import { EFFECT_IDS_AZ, EFFECTS, type EffectId } from '../data/effects.ts'
import { PIECE_NAMES, PIECES } from '../data/rules.ts'
import type { Character } from './model.ts'

/** Each effect's % summed over the character's pieces, with every line it comes from. Read straight from the entered lines. */
export function LineTotalsCard({ character }: { character: Character }) {
  const goals = character.unitGoals?.enabled ? character.unitGoals.lines : []
  const nice = character.niceToHave ?? []
  const value = (e: EffectId, tier: number) => EFFECTS[e].values[tier - 1]
  const rows = EFFECT_IDS_AZ.map((e) => {
    const cells = PIECES.map((p) => {
      const l = character.pieces[p].lines.find((x) => x?.effect === e)
      return l ? { tier: l.tier, pct: value(e, l.tier) } : null
    })
    const total = cells.reduce((s, c) => s + (c?.pct ?? 0), 0)
    return { e, cells, total, count: cells.filter(Boolean).length, goal: goals.find((g) => g.effect === e) }
  }).filter((r) => r.count > 0 || r.goal)
  const lines = rows.reduce((s, r) => s + r.count, 0)

  return (
    <FoldCard id="line-totals" title="Line totals" label="Line totals" className="line-totals" summary={`${lines} of 12 line slots filled`}>
      {rows.length === 0 ? (
        <p className="muted">No Overload lines entered yet.</p>
      ) : (
        <table className="totals-table">
          <thead>
            <tr>
              <th>Effect</th>
              {PIECES.map((p) => (
                <th key={p} className="piece-col">
                  {PIECE_NAMES[p]}
                </th>
              ))}
              <th className="num">Total</th>
              <th>Goal</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const g = r.goal
              let goalText = '–'
              let done = false
              if (g?.total !== undefined) {
                done = r.total >= g.total - 1e-9
                goalText = done ? `${g.total}% ✓` : `${g.total}% (${(g.total - r.total).toFixed(2)}% to go)`
              } else if (g) {
                const met = r.cells.filter((c) => c && c.tier >= g.minTier).length
                done = met >= g.min
                const want = g.min === g.max ? `${g.min}` : `${g.min}–${g.max}`
                goalText = `${met}/${want} at Phase ${g.minTier === 1 ? 'any' : `${g.minTier}+`}${done ? ' ✓' : ''}`
              }
              return (
                <tr key={r.e}>
                  <td>
                    {EFFECTS[r.e].short}
                    {nice.includes(r.e) && !g && <span className="muted small"> (nice)</span>}
                  </td>
                  {r.cells.map((c, i) => (
                    <td key={PIECES[i]} className="piece-col small">
                      {c ? (
                        <>
                          <span className={c.tier >= 11 ? 'hi' : 'muted'}>P{c.tier}</span> {c.pct}%
                        </>
                      ) : (
                        <span className="muted">–</span>
                      )}
                    </td>
                  ))}
                  <td className="num">
                    <strong>{r.total.toFixed(2)}%</strong>
                  </td>
                  <td className={`small${done ? ' ok-text' : g ? '' : ' muted'}`}>{goalText}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      <p className="hint">
        {lines} of 12 line slots filled. Totals add up every piece's lines, including pieces left out of the plan. Effects with no lines are
        hidden unless they're a character goal. "P11" and up are shown in blue.
      </p>
    </FoldCard>
  )
}
