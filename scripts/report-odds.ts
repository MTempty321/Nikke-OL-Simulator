/**
 * Prints simulated odds next to the published/in-game numbers so the owner can compare them with
 * the in-game probability screens. Run with: npm run report:odds
 */
import { EFFECT_IDS, EFFECTS, type EffectId } from '../src/data/effects.ts'
import { LINE_ACTIVATION, TIER_ODDS } from '../src/data/rules.ts'
import { customLockCostPerRoll, moduleLockCost, rerollCost } from '../src/engine/cost.ts'
import { mulberry32 } from '../src/engine/rng.ts'
import { changeEffects, EMPTY_LINES, NO_LOCKS, rerollValues } from '../src/engine/roll.ts'

const N = 500_000
const rng = mulberry32(20261126)
const pct = (x: number) => `${(x * 100).toFixed(2)}%`.padStart(8)

const active = [0, 0, 0]
const effects = new Map<EffectId, number>()
const tiers = new Array(16).fill(0)
for (let i = 0; i < N; i++) {
  const out = changeEffects(EMPTY_LINES, NO_LOCKS, rng)
  out.forEach((l, j) => l && active[j]++)
  const l1 = out[0]!
  effects.set(l1.effect, (effects.get(l1.effect) ?? 0) + 1)
  tiers[l1.tier]++
}

console.log(`\nSimulated ${N.toLocaleString()} "Change Effects" rolls on an empty piece\n`)
console.log('Line activation        simulated   expected')
for (let j = 0; j < 3; j++) console.log(`  Line ${j + 1}               ${pct(active[j] / N)}   ${pct(LINE_ACTIVATION[j])}`)

console.log('\nLine 1 effect          simulated   expected')
for (const id of EFFECT_IDS)
  console.log(`  ${EFFECTS[id].name.padEnd(22)}${pct((effects.get(id) ?? 0) / N)}   ${pct(EFFECTS[id].appearRate)}`)

console.log('\nTier ("Phase")         simulated   in-game   ATK value')
for (let t = 1; t <= 15; t++)
  console.log(`  Phase ${String(t).padEnd(16)}${pct(tiers[t] / N)}  ${pct(TIER_ODDS[t - 1])}   ${EFFECTS.atk.values[t - 1].toFixed(2)}%`)

const fromT15 = new Array(16).fill(0)
for (let i = 0; i < N; i++) fromT15[rerollValues([{ effect: 'atk', tier: 15 }, null, null], NO_LOCKS, rng)[0]!.tier]++
console.log('\n"Reroll Values" on a Phase 15 line (no-identical rule: can only change)')
console.log(`  Phase 15 again: ${pct(fromT15[15] / N)}   Phase 11: ${pct(fromT15[11] / N)} (expected ${pct(0.01 / 0.99)})`)

console.log('\nCosts')
console.log(`  Re-roll with 0/1/2 locked lines: ${[0, 1, 2].map(rerollCost).join(' / ')} Custom Modules`)
console.log(`  Permanent module lock, 1st/2nd/3rd line: ${[0, 1, 2].map(moduleLockCost).join(' / ')} Custom Modules`)
console.log(
  `  Custom Locks per re-roll: 1 line ${customLockCostPerRoll([null, 'custom', null])}, ` +
    `2 lines ${customLockCostPerRoll([null, 'custom', 'custom'])}, ` +
    `1 line + 1 module-locked ${customLockCostPerRoll(['module', null, 'custom'])}\n`,
)
