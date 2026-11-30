# Overload Gear Mechanics Reference

These are the game rules the optimizer engine has to model. Each fact has a confidence level and a source, and the original `index.html` is compared against current info.
Last researched: 2026-11-26. Tier odds, lock costs and Stage 9 rewards were confirmed in-game by the project owner that day. Re-verify after any patch that touches "Equipment Modification".

Confidence: **✅ confirmed** (official notice, or several sources that agree) · **🟡 likely** (one good source) · **❓ open** (conflicting or unknown; check in-game)

---

## 1. Basics (unchanged)

- ✅ Only T9 gear from the Nikke's own manufacturer can be Overloaded. Once Overloaded, the gear can't be unequipped. *(L&W, Prydwen)*
- ✅ The Lv. 100 requirement to access OL was **removed** on Sep 17, 2026. *(Sep 17 patch notes)*
- ✅ Each piece has **3 lines**. On every Change Effects, line 1 gets an effect 100% of the time, line 2 50%, and line 3 30%. *(L&W, Prydwen, NIKKE Synergy)*
- ✅ There are 9 possible effects, and each can appear **at most once per piece**. When an effect is already on the piece, it's removed from the draw and the remaining odds are rescaled to add up to 100%. *(NIKKE Synergy, L&W)*

✅ **Appear rates and value ranges re-checked against the in-game probability screen** (owner screenshot, 2026-11-27): Ammo, Chg SPD, Chg DMG, Crit Rate, Hit Rate 12%; ATK, Elem, Crit DMG, DEF 10%. The engine has used these weights since Stage 1.

| Effect | Appear rate | T1 → T15 value |
|---|---|---|
| Max Ammo | 12% | 27.84% → 85.37% |
| Charge Speed | 12% | 1.98% → 6.09% |
| Charge Damage | 12% | 4.77% → 14.63% |
| Crit Rate | 12% | 2.30% → 7.07% |
| Hit Rate | 12% | 4.77% → 14.63% |
| ATK | 10% | 4.77% → 14.63% |
| Elemental DMG | 10% | 9.54% → 29.16% |
| Crit Damage | 10% | 6.64% → 20.36% |
| DEF | 10% | 4.77% → 14.63% |

The per-tier value table in the legacy file (`TV`) is off by 0.01 at T7–T9. ✅ The in-game ATK screen shows T7 = 9.00 (legacy 8.99), matching L&W, so `src/data/effects.ts` uses **L&W's table**. ✅ The owner's gear screenshots (2026-11-26) also match L&W for Charge Speed T7 = 3.75 (legacy 3.74), Charge DMG T7 = 9.00, T8 = 9.70, Max Ammo T9 = 60.71 (legacy 60.72), and many T1–T15 values for every other effect. 🟡 Elem T7 (17.95) and Crit Rate T7–T9 haven't appeared in a screenshot yet.

## 2. Tier ("Phase") odds: ⚠️ the old file had these wrong

There are 15 tiers. The game calls them "Phases". ✅ **Confirmed from the in-game probability screen** (2026-11-26, ATK shown; Synergy's tables match for every effect):

| Tiers | Each | Band total |
|---|---|---|
| 1–5 | 12% | 60% |
| 6–10 | 7% | 35% |
| 11–15 | 1% | 5% |

**The old `index.html` used different bands:** T1–4 at 15% each, T5–10 at about 5.83% each, and T11–15 at 1% each (`rollTier()`, `tierPGte()`). Prydwen's and L&W's tables only print the rate at tiers 1, 5 and 11, which is probably where that misreading came from.

Other tier notes:
- Prydwen calls T12–14 "blue lines" and T15 the "black line".
- ❓ Synergy says "only the very first reforge gives stage 11." Find out what this means, e.g. whether the first Overload upgrade guarantees a T11+ line or has different odds.

## 3. Re-roll actions

- ✅ **Change Effects** re-rolls the effect *and* tier on every unlocked line (each line rolls its 100/50/30 activation again).
- ✅ **Reroll Values** (old UI name: "% Reset Attributes") re-rolls only the tiers of existing effects. Effects never change, and empty lines stay empty.
- ✅ After either action you choose to **keep the old result or take the new one**. (The old file modeled this as "Keep / Change".)

### NEW since Sep 17, 2026: no identical results ✅
On unlocked lines, a re-roll can no longer give back the **same effect and same tier** a line had before. If it would, that tier is rolled again. Empty lines are the exception: an empty line can stay empty. *(Aug 2026 Dev Note, Sep 17 patch notes, Synergy)*

How this changes the math (🟡 Synergy's model): when a line keeps its previous effect, its previous tier is excluded and the other tiers rescale. New P(tier) = base% ÷ (100% − base% of previous tier). For example, a T15 chance is 1/88 ≈ 1.14% when coming from T1–5, 1/93 ≈ 1.08% from T6–10, 1/99 ≈ 1.01% from T11–14, and 0% when the line is already T15 (so re-rolling it can only go down).

## 4. Locks and cost

There are two lock materials:
- **Custom Module lock:** permanent until you remove it.
- **Custom Lock** (an item, also called a "lock key"): used up on every re-roll it protects. You get them from Anomaly Interception, which unlocks after Chapter 22.

✅ **Costs did not change with the Sep 17 patch** (confirmed by the project owner in-game, 2026-11-26). Sep 17 only changed *when* you pay (see the end of this section).

**Module locks are permanent and paid once.** The cost goes up with how many lines are already locked:

| Lock this line… | Cost (one-time) |
|---|---|
| 1st locked line | 2 Custom Modules |
| 2nd locked line | 3 Custom Modules |
| 3rd locked line | 4 Custom Modules (almost never worth it, since a piece that needs 3 locks is finished) |

**Custom Locks last for one re-roll.** You pay again on every re-roll where you want that line kept. The price depends on how many lines are locked by *any* means:

| Situation | Custom Lock cost per re-roll |
|---|---|
| 1 line locked with Custom Locks, nothing else locked | 20 |
| 2 lines locked with Custom Locks | 50 (20 + 30) |
| 1 line locked with Custom Locks while another line is already locked with modules | 30 |

**Re-roll cost (Change Effects or Reroll Values):** 1 Custom Module with nothing locked, 2 with one line locked, 3 with two. ✅ (owner) This depends only on **how many** lines are locked. It's the same whether a line is held by a Custom Module lock or a Custom Lock. Custom Locks save only the one-time module lock cost; the re-roll is still paid in Custom Modules.

✅ **Lock order matters** (owner, 2026-11-26). Custom Locks don't raise the price of a module lock; module lock prices count only module-locked lines. A Custom Lock *does* cost 30 when another line is already module-locked. So when placing both in the same step, **Custom Lock first (20), then module-lock (2)**. ✅ It's a one-time saving: on later re-rolls the module lock already exists, so re-applying that Custom Lock costs 30. Implemented in `rollCost(locks, newModuleLocks)` in `src/engine/cost.ts`.

Engine cost model, per re-roll:
`modules = 1 + lockedLines` (+ one-time 2/3/4 whenever a new module lock is placed)
`customLocks = sum of 20/30 for the Custom-Locked lines, priced by position in lock order`

**What Sep 17 changed about locking ✅ (patch notes):**
- Clicking Lock is now free. You choose the material when you lock, and it's only spent once a re-roll actually happens (same prices as above).
- The game offers to reuse your last Custom Lock setup, so you no longer re-select it every roll.
- The game shows a total of all OL effects across a Nikke's gear, and warns you before you re-roll away a T15 line.

## 5. Currency income

The player picks the **Anomaly Interception stage** they clear (Stage 9 by default). ✅ In-game reward screens: Stage 9 on 2026-11-26, Stages 1–8 on 2026-11-29 (owner).

Each Stage 9 clear gives:
| Reward | Amount | Chance |
|---|---|---|
| Custom Locks | 6 | 100% |
| T7–T8 gear | 7 | 100% (ignored) |
| Custom Module Shards | 50 (100 shards = 1 module) | 100% |
| Custom Module Box (Stage 9) | 1 | **69%** |

What's in the Stage 9 box: 1 module 70.0963%, 2 modules 28.9037%, 3 modules 1.0000%, so on average **1.309 modules per box**.

Expected value per clear: **6 Custom Locks** + **0.5 modules (shards)** + 0.69 × 1.309 = **0.903 modules (box)**, which works out to about **1.403 Custom Modules per clear**.

Attempts per day depend on player level ✅ (owner): **3 below level 500, 4 at level 500+, 5 at level 600+**.

| Attempts/day | Modules/day (expected) | Custom Locks/day |
|---|---|---|
| 3 | 4.21 | 18 |
| 4 | 5.61 | 24 |
| 5 | 7.02 | 30 |

- Other sources (Special Interception, events, shop) aren't modeled yet. Leave room for a "modules per day from other sources" setting.
- All stages, per clear (the ×7 brown box of low-level fodder equipment is ignored). The box for Stage n is "Custom Module Random Box Lv. n":

| Stage | Custom Locks | Shards | Box chance | Box contents (modules: chance) | Modules per clear |
|---|---|---|---|---|---|
| 1 | 2 | 20 | 38% | 1: 94.09%, 2: 5.91% | 0.602 |
| 2 | 2 | 21 | 39% | 1: 90.9871%, 2: 9.0129% | 0.635 |
| 3 | 4 | 28 | 49% | 1: 77.857%, 2: 22.143% | 0.879 |
| 4 | 4 | 29 | 50% | 1: 75.926%, 2: 24.074% | 0.910 |
| 5 | 4 | 30 | 51% | 1: 74.082%, 2: 25.918% | 0.942 |
| 6 | 6 | 42 | 62% | 1: 72.75%, 2: 26.25%, 3: 1% | 1.215 |
| 7 | 6 | 45 | 65% | 1: 70.0963%, 2: 28.9037%, 3: 1% | 1.301 |
| 8 | 6 | 47 | 67% | 1: 70.0963%, 2: 28.9037%, 3: 1% | 1.347 |
| 9 | 6 | 50 | 69% | 1: 70.0963%, 2: 28.9037%, 3: 1% | 1.403 |

- Stages 7–9 give almost the same rewards, and the Lv. 7–9 boxes have identical odds (owner confirmed 2026-11-29): for a long time Stages 8–9 were mostly bragging rights.
- Strategies weigh Custom Locks against modules by the chosen stage's ratio (modules per clear ÷ Custom Locks per clear).
- The old file assumed **1.5 modules/day** (`RPD`). Replace that with player level/attempts and stage settings, which give the numbers above, plus an optional manual override.

## 6. Strategy guidance (Prydwen re-roll guide, updated Nov 2025)

Recommendations should follow this guidance, and the engine's math should agree with it:
- Rate lines as **Essential / Ideal / Passable** per character. The usual target is 2 good lines per piece. Aiming for 3 is the expensive "Category 3" route.
- **One target line:** Change Effects with no locks until it appears, then Reroll Values if it's below the minimum.
- **Two target lines:** roll with no locks until one appears on **line 2 or 3**, bring it up to the minimum tier, lock it, then roll for the second. If the first one shows up on line 1, keep rolling unlocked, unless it's T11+ (blue or black), in which case lock it.
- Lock lines 2 and 3 before line 1, because line 1 always gets an effect and is the cheapest to re-roll. Synergy says the same: "leave the 100% slot unlocked" unless it's a T15 you're keeping.
- **Minimum acceptable values** (below these, a line counts as half): Elem ≥ 19.35% (T8), Max Ammo ≥ 52.50% (T7), ATK ≥ 9.70% (T8), Charge Speed ≥ 4.04% (T8), Hit Rate ≥ 9.70% (T8). For Charge DMG, Crit Rate, Crit DMG and DEF, any value is fine.
- Some requirements add up across all 4 pieces (e.g. a target total Max Ammo %), so the optimizer has to work at the **character level**, not just piece by piece.
- Order of pieces to OL: Head > Arm > Body > Leg for ATK scalers. HP scalers use Body > Head > Leg > Arm, and DEF scalers use Leg > Arm > Head > Body.
- Synergy: when re-rolling values with several target tiers, lock the higher-tier line first, because a low-tier lock adds +1 cost to every re-roll that follows.
- **Our engine's finding (2026-11-26):** while a line is still below target, a Phase 1–5 value is a slightly *better* place to re-roll from than Phase 6–10. The no-identical rule removes the current Phase from the next roll, and removing a 12% Phase leaves more room for 11+ than removing a 7% one (5% ÷ 88% = 5.68% vs 5% ÷ 93% = 5.38% per line). So on a miss, revert if the short line would move up into 6–10, and keep the result if it moves down into 1–5. On the owner's 4-piece "everything to Phase 11" test, this saved about 5% (296 → 281 modules).
- Visual cue in-game: a line's value text turns **blue at Phase 11+** and **black at Phase 15** (owner).
- Lock icons on the gear screen: a **blue** padlock is a permanent Custom Module lock, and a **red** padlock is a Custom Lock (screenshots, 2026-11-26). An empty line shows as "None".

## 7. What the old `index.html` got right and wrong

| Area | Old file | Status |
|---|---|---|
| Effect list and appear rates | 12%×5, 10%×4 | ✅ correct |
| Line activation 100/50/30 | `LA=[1,.5,.3]` | ✅ correct |
| No duplicate effects per piece | `used` set in `simRoll` | ✅ correct |
| Tier values `TV` | matches L&W | ✅ (check small rounding differences) |
| Tier odds | T1–4 15%, T5–10 5.83%, T11–15 1% | ❌ wrong; in-game shows 12/7/1 per tier |
| No identical re-roll results | not modeled | ❌ needs adding |
| Reroll cost 1/2/3 | `RC=[1,2,3]` | ✅ correct |
| One-time module lock cost (2/3/4) | not included in simulated cost | ❌ needs adding |
| Custom Lock cost (20/30 per re-roll) | shown in UI only | ❌ needs modeling as a second currency |
| Engine structure | Monte Carlo over "lock all / lock none / lock one" strategies, seeded randomness | Worth keeping; it's the same approach Synergy uses |
| Income | fixed 1.5/day | ❌ replace with the Stage 9 model (~1.40 modules + 6 Custom Locks per clear) |

## Sources

- Prydwen, re-roll guide (updated 19 Nov 2025): https://www.prydwen.gg/nikke/guides/overload-gear-reroll
- Loot & Waifus, "Understanding OL gear" (updated 4 Jul 2026): https://lootandwaifus.com/guides/overload-gear-and-stats-priority/
- Aug 2026 Developer's Note: https://nikke.gg/august-2026-developers-note/
- Sep 17, 2026 patch notes: https://nikke.gg/september-17-patch-notes/
- NIKKE Synergy calculator, "What & how this is calculated" and probability tables (updated 11 Nov 2026): https://nikke-synergy.com/overload-custommodule_en
- March 2026 Dev Note summary (income): https://nikke.gg/march-2026-developers-note-summary/
- Not yet read: Prydwen OL intro page, nikke.gg overload-equipment and overload-gear-priority pages, and the CP spreadsheet.
