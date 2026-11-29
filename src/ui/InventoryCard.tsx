import { FoldCard } from './FoldCard.tsx'
import { SHARDS_PER_MODULE } from '../data/income.ts'
import type { UnitAnalysis } from '../engine/analyze.ts'
import { dailyIncome } from '../engine/income.ts'
import { fmtNum } from './format.ts'
import type { Settings } from './model.ts'

type Stock = NonNullable<Settings['income']['stock']>

interface Props {
  settings: Settings
  onChange: (s: Settings) => void
  /** This character's analysis, for "stock covers X of Y". */
  analysis?: UnitAnalysis
}

/** Quick stock edits after a play session, without opening Account settings. Same saved values. */
export function InventoryCard({ settings, onChange, analysis }: Props) {
  const inc = settings.income
  const stock: Stock = inc.stock ?? {}
  const set = (key: keyof Stock, v: number) =>
    onChange({ ...settings, income: { ...inc, stock: { ...stock, [key]: Math.max(0, Math.round(v)) } } })
  const modules = stock.modules ?? 0
  const shards = stock.shards ?? 0
  const locks = stock.customLocks ?? 0
  const usable = modules + shards / SHARDS_PER_MODULE
  const craftable = Math.floor(shards / SHARDS_PER_MODULE)
  const daily = dailyIncome(inc)
  const need = analysis?.unit

  const row = (key: keyof Stock, label: string, value: number, step: number, note?: string) => (
    <tr>
      <td>{label}</td>
      <td className="stepper">
        <button className="icon-btn" aria-label={`${label} minus ${step}`} onClick={() => set(key, value - step)}>
          −{step > 1 ? step : ''}
        </button>
        <input
          type="number"
          min={0}
          inputMode="numeric"
          aria-label={label}
          value={value}
          onChange={(e) => set(key, Number(e.target.value) || 0)}
        />
        <button className="icon-btn" aria-label={`${label} plus ${step}`} onClick={() => set(key, value + step)}>
          +{step > 1 ? step : ''}
        </button>
      </td>
      <td className="muted small">{note}</td>
    </tr>
  )

  return (
    <FoldCard
      id="inventory"
      title="Inventory"
      label="Inventory"
      className="inventory"
      summary={`${usable.toFixed(1)} modules · ${locks} Custom Locks`}
    >
      <table className="inv-table">
        <tbody>
          {row('modules', 'Custom Modules', modules, 1)}
          {row(
            'shards',
            'Module Shards',
            shards,
            100,
            craftable > 0 ? `= ${craftable} module${craftable === 1 ? '' : 's'} if crafted` : undefined,
          )}
          {row('customLocks', 'Custom Locks', locks, 1)}
        </tbody>
      </table>
      <p className="small">
        Usable now: <strong>{usable.toFixed(1)}</strong> Custom Modules (shards counted) and <strong>{fmtNum(locks)}</strong> Custom Locks.
        Income: about {fmtNum(daily.modules)} modules + {fmtNum(daily.customLocks)} Custom Locks a day.
      </p>
      {need && (
        <p className="small">
          This character needs about {fmtNum(need.modules)} modules
          {need.customLocks >= 0.5 ? ` + ${fmtNum(need.customLocks)} Custom Locks` : ''}. Your stock covers{' '}
          <strong>{Math.min(100, Math.round((usable / Math.max(need.modules, 1e-9)) * 100))}%</strong> of the modules
          {need.customLocks >= 0.5 ? (
            <>
              {' '}
              and <strong>{Math.min(100, Math.round((locks / need.customLocks) * 100))}%</strong> of the Custom Locks
            </>
          ) : null}
          .
        </p>
      )}
      <p className="hint">Same numbers as Account settings, shared by every character. Update them after each play session.</p>
    </FoldCard>
  )
}
