/**
 * Runs the recommendation engine on a unit saved as JSON (see examples/). Lines are written as the
 * % shown in-game and converted to Phases. Run with: npm run pieces -- examples/<file>.json
 * Income/stock flags (default level 600, empty stock): --level --modules --shards --locks --attempts --extra-modules
 */
import { readFileSync } from 'node:fs'
import { EFFECTS, type EffectId, tierFromValue } from '../src/data/effects.ts'
import { PIECE_NAMES, PIECES } from '../src/data/rules.ts'
import type { LockKinds } from '../src/engine/cost.ts'
import type { GoalSlot } from '../src/engine/goals.ts'
import { dailyIncome, daysToAfford, type IncomeSettings, stockOf } from '../src/engine/income.ts'
import { describeStrategy, type PieceState, type Recommendation, recommend } from '../src/engine/optimize.ts'
import { planUnit, timeline } from '../src/engine/unit.ts'
import type { Line, Lines } from '../src/engine/roll.ts'

interface PieceFile {
  lines: ([EffectId, number] | null)[]
  locks?: ('module' | null)[]
  goals: GoalSlot[]
}

const args = process.argv.slice(2)
const file = args.find((a) => a.endsWith('.json'))
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? Number(args[i + 1]) : undefined
}
const settings: IncomeSettings = {
  playerLevel: flag('level') ?? 600,
  attemptsPerDayOverride: flag('attempts'),
  extraModulesPerDay: flag('extra-modules'),
  stock: { modules: flag('modules'), shards: flag('shards'), customLocks: flag('locks') },
}
const planned: { id: string; goals: GoalSlot[]; state: PieceState; rec: Extract<Recommendation, { status: 'plan' }> }[] = []
if (!file) {
  console.error(
    'Usage: npm run pieces -- examples/<file>.json [--level 600] [--modules N] [--shards N] [--locks N] [--attempts N] [--extra-modules N]',
  )
  process.exit(1)
}
const unit = JSON.parse(readFileSync(file, 'utf8')) as { name: string; pieces: Partial<Record<string, PieceFile>> }
console.log(`\n${unit.name}`)

let totalAvg = 0
let totalP90 = 0
let totalLocks = 0
for (const id of PIECES) {
  const p = unit.pieces[id]
  if (!p) continue
  const lines = p.lines.map((l): Line | null => (l ? { effect: l[0], tier: tierFromValue(l[0], l[1]) } : null)) as unknown as Lines
  const locks = (p.locks ?? [null, null, null]) as unknown as LockKinds
  console.log(`\n=== ${PIECE_NAMES[id]}`)
  lines.forEach((l, i) =>
    console.log(
      `   line ${i + 1}: ${l ? `${EFFECTS[l.effect].short.padEnd(9)} ${EFFECTS[l.effect].values[l.tier - 1].toFixed(2).padStart(6)}%  Phase ${l.tier}` : '(empty)'}${locks[i] ? '  [locked]' : ''}`,
    ),
  )
  const t0 = performance.now()
  const r = recommend(p.goals, { lines, locks })
  const ms = performance.now() - t0
  if (r.status !== 'plan') {
    console.log(`   → ${r.status === 'done' ? 'Already meets every goal.' : r.status}`)
    continue
  }
  for (const s of r.plan) console.log(`   - ${s}`)
  console.log('   Next roll:')
  for (const s of r.nextSteps) console.log(`     · ${s}`)
  const b = r.best
  console.log(
    `   Cost: avg ${b.meanModules.toFixed(1)} Custom Modules` +
      (b.meanCustomLocks >= 0.5 ? ` + ${b.meanCustomLocks.toFixed(0)} Custom Locks` : '') +
      ` (50% luck: ${b.modulesP50}, 75%: ${b.modulesP75}, 90%: ${b.modulesP90})  [${b.label}; ${ms.toFixed(0)} ms]`,
  )
  for (const s of r.strategies.filter((x) => x !== b))
    console.log(`     vs ${s.meanModules.toFixed(1)} modules + ${s.meanCustomLocks.toFixed(0)} Custom Locks: ${s.label}`)
  planned.push({ id, goals: p.goals, state: { lines, locks }, rec: r })
  totalAvg += b.meanModules
  totalP90 += b.modulesP90
  totalLocks += b.meanCustomLocks
}

const income = dailyIncome(settings)
const stock = stockOf(settings)
console.log(`\n=== Whole unit, with your income and stock`)
console.log(
  `   Income: ${income.attempts} Anomaly Stage ${income.stage} clears/day = ${income.modules.toFixed(2)} Custom Modules + ${income.customLocks} Custom Locks a day` +
    `  |  Stock: ${stock.modules.toFixed(1)} modules, ${stock.customLocks} Custom Locks`,
)
const fmtDays = (d: number) =>
  d === Infinity ? 'never (no income)' : d === 0 ? 'now (stock covers it)' : `~${Math.ceil(d)} day${Math.ceil(d) === 1 ? '' : 's'}`
if (planned.length === 0) console.log('   Nothing left to roll.')
else {
  const plan = planUnit(
    planned.map((p) => p.rec),
    settings,
  )
  const own = daysToAfford({ modules: totalAvg, customLocks: totalLocks }, settings)
  console.log(`   Each piece's own pick: ${totalAvg.toFixed(0)} modules + ${totalLocks.toFixed(0)} Custom Locks -> ${fmtDays(own.days)}`)
  console.log(
    `   Best for the unit:     ${plan.total.modules.toFixed(0)} modules + ${plan.total.customLocks.toFixed(0)} Custom Locks -> ${fmtDays(plan.days.days)}` +
      (plan.days.limitedBy === 'none' ? '' : ` (limited by ${plan.days.limitedBy === 'modules' ? 'Custom Modules' : 'Custom Locks'})`),
  )
  console.log(`   Unlucky (90% luck on every piece, pessimistic): ${fmtDays(plan.unluckyDays.days)}`)
  plan.picks.forEach((s, k) => {
    const p = planned[k]
    if (s === p.rec.best) return
    console.log(
      `\n   ${PIECE_NAMES[p.id as keyof typeof PIECE_NAMES]}: switch to "${s.label}" ` +
        `(${s.meanModules.toFixed(0)} modules + ${s.meanCustomLocks.toFixed(0)} Custom Locks). ${s.meanCustomLocks > p.rec.best.meanCustomLocks + 0.5 ? 'It spends Custom Locks your farming earns anyway, so the unit finishes sooner:' : 'It fits the unit plan better:'}`,
    )
    const d = describeStrategy(p.goals, p.state, s.strategy)
    for (const x of d.plan) console.log(`     - ${x}`)
    for (const x of d.nextSteps) console.log(`     · ${x}`)
  })
  console.log('\n   Suggested order (cheapest first):')
  for (const e of timeline(plan.picks, settings))
    console.log(`     ${PIECE_NAMES[planned[e.piece].id as keyof typeof PIECE_NAMES].padEnd(6)} done ${fmtDays(e.finishDay)}`)
}
console.log('')
