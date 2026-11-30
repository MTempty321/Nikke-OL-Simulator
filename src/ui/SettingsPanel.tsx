import { ANOMALY_STAGES, anomalyStage, attemptsPerDay } from '../data/income.ts'
import { expectedModulesPerClear } from '../engine/income.ts'
import type { Settings } from './model.ts'

interface Props {
  settings: Settings
  onChange: (s: Settings) => void
}

function NumberField({
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  label: string
  value: number | undefined
  onChange: (v: number | undefined) => void
  placeholder?: string
  hint?: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        min={0}
        inputMode="numeric"
        value={value ?? ''}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)))}
      />
      {hint && <small>{hint}</small>}
    </label>
  )
}

const CLEAR_CHOICES = [3, 4, 5]

/** "Each clear: about 1.40 Custom Modules + 6 Custom Locks" for the chosen stage. */
function stageHint(stage: number | undefined) {
  const s = anomalyStage(stage)
  return `Each clear: about ${expectedModulesPerClear(s).toFixed(2)} Custom Modules + ${s.customLocks} Custom Locks`
}

/** Daily clears, income and current stock. */
export function SettingsPanel({ settings, onChange }: Props) {
  const inc = settings.income
  const stock = inc.stock ?? {}
  const setInc = (patch: Partial<Settings['income']>) => onChange({ ...settings, income: { ...inc, ...patch } })
  const setStock = (patch: Partial<NonNullable<Settings['income']['stock']>>) => setInc({ stock: { ...stock, ...patch } })
  return (
    <section className="card settings" aria-label="Settings">
      <h3>Your account</h3>
      <div className="fields">
        <label className="field">
          <span>Anomaly Interception stage you clear</span>
          <select value={anomalyStage(inc.stage).stage} onChange={(e) => setInc({ stage: Number(e.target.value) })}>
            {ANOMALY_STAGES.map((s) => (
              <option key={s.stage} value={s.stage}>
                Stage {s.stage}
              </option>
            ))}
          </select>
          <small>{stageHint(inc.stage)}</small>
        </label>
        <label className="field">
          <span>Anomaly Interception clears per day</span>
          <select
            value={Math.min(5, Math.max(3, inc.attemptsPerDayOverride ?? attemptsPerDay(inc.playerLevel)))}
            onChange={(e) => setInc({ attemptsPerDayOverride: Number(e.target.value) })}
          >
            {CLEAR_CHOICES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <small>3 a day, 4 from player level 500, 5 from level 600</small>
        </label>
        <NumberField
          label="Extra Custom Modules per day"
          value={inc.extraModulesPerDay}
          onChange={(v) => setInc({ extraModulesPerDay: v })}
          placeholder="0"
          hint="Events, shop, etc., on average"
        />
      </div>
      <h4>Stock right now</h4>
      <div className="fields">
        <NumberField label="Custom Modules" value={stock.modules} onChange={(v) => setStock({ modules: v })} placeholder="0" />
        <NumberField
          label="Module Shards"
          value={stock.shards}
          onChange={(v) => setStock({ shards: v })}
          placeholder="0"
          hint="100 shards = 1 module"
        />
        <NumberField label="Custom Locks" value={stock.customLocks} onChange={(v) => setStock({ customLocks: v })} placeholder="0" />
      </div>
      <label className="switch">
        <input
          type="checkbox"
          checked={settings.allowCustomLocks}
          onChange={(e) => onChange({ ...settings, allowCustomLocks: e.target.checked })}
        />
        Allow plans that use Custom Locks
      </label>
    </section>
  )
}
