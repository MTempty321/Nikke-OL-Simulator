/**
 * Runs the recommendation engine on a few example pieces and prints the results, for comparing
 * with the NIKKE Synergy calculator and real experience. Run with: npm run report:scenarios
 */
import type { EffectId } from '../src/data/effects.ts'
import type { LockKinds } from '../src/engine/cost.ts'
import type { GoalSlot } from '../src/engine/goals.ts'
import { type PieceState, recommend } from '../src/engine/optimize.ts'
import type { Line } from '../src/engine/roll.ts'

const g = (effects: EffectId[], minTier = 1): GoalSlot => ({ effects, minTier })
const l = (effect: EffectId, tier: number): Line => ({ effect, tier })
const NO: LockKinds = [null, null, null]

const scenarios: { name: string; goals: GoalSlot[]; state: PieceState }[] = [
  { name: '1 goal: Max Ammo, any Phase (empty piece)', goals: [g(['max_ammo'])], state: { lines: [null, null, null], locks: NO } },
  {
    name: '2 goals: Elem 8+ and ATK 8+ (empty piece)',
    goals: [g(['elem'], 8), g(['atk'], 8)],
    state: { lines: [null, null, null], locks: NO },
  },
  {
    name: '2 goals: Elem 8+ and ATK 8+ (have ATK Phase 3 on line 1, Hit Rate on line 3)',
    goals: [g(['elem'], 8), g(['atk'], 8)],
    state: { lines: [l('atk', 3), null, l('hit_rate', 6)], locks: NO },
  },
  {
    name: '2 goals: Elem 8+ and ATK 8+ (have ATK Phase 9 on line 3)',
    goals: [g(['elem'], 8), g(['atk'], 8)],
    state: { lines: [l('crit_rate', 2), null, l('atk', 9)], locks: NO },
  },
  {
    name: '3 goals: Elem, ATK, Crit DMG, any Phase (empty piece)',
    goals: [g(['elem']), g(['atk']), g(['crit_dmg'])],
    state: { lines: [null, null, null], locks: NO },
  },
]

for (const sc of scenarios) {
  const t0 = performance.now()
  const r = recommend(sc.goals, sc.state)
  const ms = performance.now() - t0
  console.log(`\n=== ${sc.name}  (${ms.toFixed(0)} ms)`)
  if (r.status !== 'plan') {
    console.log(`  ${r.status}`)
    continue
  }
  console.log('  Plan:')
  for (const p of r.plan) console.log(`   - ${p}`)
  console.log('  Next roll:')
  for (const s of r.nextSteps) console.log(`   - ${s}`)
  console.log('  Strategies (★ = recommended, ≈ = tie with the cheapest)')
  console.log('     avg modules / avg Custom Locks / modules needed at 50%-75%-90% luck')
  for (const s of r.strategies.slice(0, 6))
    console.log(
      ` ${s === r.best ? '★' : s.equivalent ? '≈' : ' '} ${s.meanModules.toFixed(1).padStart(6)} / ${s.meanCustomLocks.toFixed(0).padStart(4)} / ` +
        `${s.modulesP50}-${s.modulesP75}-${s.modulesP90}`.padEnd(12) +
        `  ${s.label}`,
    )
  const worst = r.strategies[r.strategies.length - 1]
  console.log(`   ... worst of ${r.strategies.length}: ${worst.meanModules.toFixed(1)} / ${worst.meanCustomLocks.toFixed(0)}  ${worst.label}`)
}
