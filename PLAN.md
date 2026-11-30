# Plan: Rebuild the Nikke Overload Gear Optimizer in stages

## Context
The original optimizer (`index.html`, one 700-line file) was left unfinished, and it's now out of date. It used the wrong tier odds, didn't model the Sep 17, 2026 "no identical result" rule or the one-time lock and Custom Lock costs, and assumed 1.5 Custom Modules a day of income. All current rules are researched and mostly confirmed in-game in `MECHANICS.md`. This plan rebuilds the tool as a maintainable web app, one stage at a time. Each stage ends with automated tests plus a short check the owner can do, and we stop for review before the next stage.

Decisions made with the owner:
- **Goals are set per gear piece first**, like the old tool. Character-total goals come in a later stage.
- **It will be hosted online for free.** The host is chosen at the publishing stage and depends on what ShiftyPad import needs.
- **Planner first, Simulator in a later stage.**
- **Stack:** Vite + React + TypeScript, with Vitest for tests. Node 26, npm 11 and git are already installed.

Everything stays inside `D:\Claude Work\Nikke Projects\Overload Gear Calculator`.

## Pieces of the old code to carry over (`index.html`)
- `TV` tier value table (line 146): carry over as data, checking it against MECHANICS.md.
- `ATTRS` effect list and rates, `LA` activation chances 100/50/30, `RC` re-roll costs 1/2/3 (line 157–158): already correct.
- `simRoll` (165): rolling logic with no duplicate effects. Port it, then add the no-identical rule.
- `optMatch` / `fullMatch` (161–163): match current lines to goal slots. Port these.
- `findBest` / `simGreedyAttr` / `mc` (167–253): two-phase Monte Carlo over lock strategies (lock none / lock all matched / lock one), seeded with `mulberry32` + `hashStr` so the same input always gives the same answer. Keep the approach, add the new costs, and fix the tier odds (`rollTier`, `tierPGte`).
- Save format `nikke_ol_optimizer_v5` (character → 4 gear → `goals[3]{attrs[],minTier}`, `current[3]{attr,tier}`, `ignored`): import it in the new app so old saves still load.

## Stage 0: Project setup
- `git init`, add `.gitignore`, and create the Vite React-TS project in the folder. Move the old `index.html` to `legacy/index.html` (for reference only).
- Add Vitest, an `npm test` script, and a placeholder page.
- Folder layout: `src/data/` (game rules), `src/engine/` (pure logic, no UI), `src/ui/` (React), with tests next to the code (`*.test.ts`).
- **Check:** `npm test` passes, and `npm run dev` opens a page saying "OL Gear Optimizer". First git commit.

## Stage 1: Game data + roll model (`src/data`, `src/engine/roll.ts`, `src/engine/cost.ts`)
- Data files containing everything in MECHANICS.md, with a source and date on each: effects and appear rates, tier values, tier odds (12/7/1), activation chances, lock and re-roll costs, Stage 9 rewards, attempts per level. Use the game's names: Head/Body/Arms/Legs and "Phase" for tier.
- Seeded random-number helper (ported `mulberry32`).
- `changeEffects(piece, locks, rng)` and `rerollValues(piece, locks, rng)`, including the **no identical result** rule (an empty line can stay empty).
- Cost functions: re-roll = 1 + number of locked lines (modules); module lock one-time 2/3/4; Custom Locks per re-roll 20 then 30, priced by order (30 if another line is already locked).
- **Tests:** over 200k simulated rolls, line activation, effect odds (including rescaling when an effect is already on the piece) and tier odds all land within tolerance of the published numbers. The no-identical rule never repeats, and empty lines can repeat. Every cost case from the owner's description returns the exact value.
- **Owner check:** a small table printed by `npm run report:odds`, checked against the in-game probability screen.

## Stage 2: Recommendation engine for one piece (`src/engine/optimize.ts`)
- Input: the piece's current lines and locks, 3 goal slots (each a list of acceptable effects plus a minimum tier), and which lock materials are allowed.
- Simulates each strategy with Monte Carlo (seeded), using the old strategy set plus: module lock vs Custom Lock for each lock, and Prydwen's "lock line 2/3 first; line 1 only if T11+" rule.
- Phase 1 rolls for the effects, Phase 2 re-rolls values to reach the minimum tiers. Locks the higher tier first in Phase 2.
- Output: the best strategy with expected **Custom Modules and Custom Locks** spent, 50/75/90% "worst-case" amounts, a step-by-step plan ("Change Effects until ATK or Elem appears on line 2 or 3, then lock it with…"), and a comparison with the other strategies.
- **Tests:** a finished piece costs 0. Impossible goals are reported as impossible. For one goal and no locks, the simulated cost matches the exact math (1 ÷ chance the effect appears on any line) within 2%. Results are identical on every run. Locking line 1 is never recommended for a low-tier line.
- **Owner check:** 3–4 real situations from your account, compared with the NIKKE Synergy calculator and your own experience.

## Stage 3: Income and timeline (`src/engine/income.ts`, `src/engine/unit.ts`): done 2026-11-26
- Settings: player level (sets 3/4/5 attempts), Stage 9 rewards (about 1.403 modules + 6 Custom Locks per clear), optional extra modules per day, and current stock of modules, shards and Custom Locks.
- Converts the cost of a plan into days, and decides between Custom Lock and module lock based on your Custom Lock stock and income.
- **Tests:** expected-per-clear and per-day numbers match MECHANICS.md (4.21 / 5.61 / 7.02 modules a day). Day counts use your current stock.
- Result on the owner's units: modules are almost always the limit. Even with 5,000 Custom Locks in stock, spending them saves only about 2–3 days out of about 50 (~5%), so module locks stay the default.

## Stage 4: Planner UI (`src/ui`): built 2026-11-26, waiting for the owner's check
- Character list (add/rename/delete), with 4 piece tabs per character: current lines (effect + tier, shown with the actual % values), lock state, goal slots, and an "ignore this piece" switch.
- Recommendation card per piece, plus a character summary: total modules/Custom Locks, days, and the order to work through pieces (cheapest first, as in the old priority panel).
- Settings panel for Stage 3. Saves automatically in the browser. JSON export/import, including old v5 save files.
- Heavy calculations run in the background (a Web Worker) so the page never freezes.
- **Tests:** the save/load round trip works, old v5 saves load, and component tests cover entering lines and goals.
- **Owner check:** enter 1–2 of your real characters in the browser and say what's confusing.

## Stage 5: Simulator tab: done 2026-11-27
- "Practice" mode: fake rolls with the real odds and costs, showing the engine's advice after each roll.
- "Live" mode: type in what you actually rolled in-game and it tells you the next step (keep/revert, lock, which action).
- Can be opened from a piece in the Planner.
- As built: a Planner / Simulator switch above the piece tabs, plus a "Roll it in the Simulator" button on each recommendation.
  - Advice follows the Planner's chosen strategy roll by roll, so it's instant (`src/engine/session.ts`).
  - You can override the locks per line (unlocked / permanent / Custom Lock) and see each roll's price.
  - The keep-or-revert verdict comes with a reason, and warns before throwing away a Phase 11+ line that isn't a goal.
  - Practice can auto-play 1, 10 or all rolls, and can start from the Planner's lines or an empty piece. Nothing is saved.
  - Live saves each kept or reverted result back to the Planner.
- Owner check passed: it "felt pretty good", and following the advice gave good results even when it went against instinct. Idea to build trust: a "Why?" next to each piece of advice, showing what the instinctive alternative would cost (e.g. "locking line 1 now: ~15 more modules on average").

## Stage 6: Character-level goals + suggested lines

**Part 1, built 2026-11-27 (waiting for the owner's check):**
- A "Character goals" box in the Planner: per effect, a line count range (e.g. ATK 2 to 3) and a minimum Phase. It's pre-filled from the pieces' own goals.
- `src/engine/distribute.ts` tries every valid split of those lines over the non-ignored pieces.
  - Each split is priced with a quick 300-trial estimate that starts from each piece's current lines, so lines you already have count.
  - The tool picks the cheapest split. A slot can be flexible ("ATK or Ammo") when every outcome stays in range.
  - A permanently locked goal line must stay in its piece's goals.
  - Among splits within 3% (noise), it keeps the most already-finished lines, then sticks with last time's split, so the advice doesn't flip between rolls.
  - The split is redone after every change, about 0.2 s for Neon.
- Pieces then show "Set by the character goals". The Planner, days and Simulator all use the split.
- New warning on the recommendation card: "this roll would replace X Phase 11+ on line N, which isn't a goal".
- Neon result: Head Ammo, Torso "ATK or Ammo" (keeps its Ammo Phase 11), Arms ATK, Legs ATK. About 477 modules, ~57 days with the owner's stock.

**Part 2, built 2026-11-27 (waiting for the owner's check):**
- **Nice-to-have (filler) lines:** a per-character chip list in the Character goals box (`Character.niceToHave`).
  - They're only the last keep-or-revert tie-breaker (`fillerScore` / `compareLines` in goals.ts), threaded through `simulate`, `recommend` (`opts.optional`), `verdict` and `autoPlay`.
  - They're never locked or priced. The Whole character card lists the ones you have.
  - Not built: test-Custom-Locking a filler near the end. That would only pay off in rare cases.
- **"Why this plan?"** (replaces "Other approaches compared"): each alternative's difference from the advised plan ("+9 modules but −606 Custom Locks"). It always includes the best option for every lock habit, including "line 3 only".
- **Total-value goals:** "use total %" on a character goal row (`UnitLineGoal.total`).
  - `totalOptions()` turns the total into "n lines at Phase t+" for each n, and the cheapest wins (fewer lines on ties). "Have now" shows the current total %.
  - **Mixed Phases (added 2026-11-27 for Vesti PvP):** after the split is picked, `bankTotals()` tries counting the best 1, 2, … lines you already have at their real value (they must keep their Phase) and lowers the others' minimum Phase to cover the rest; whichever is cheapest wins. The goal row then lists each line's Phase (e.g. one Phase 15 line already rolled lets the rest aim lower). A low existing line (Vesti's Charge Speed Phase 1) is correctly ignored, since counting it would raise the others' target.
- **Legs carry the fewest lines** (owner request, 2026-11-27): players usually level Head/Torso/Arms to 5 and leave Legs at 0 until CP padding. Among splits within the 3% tie margin, after "keep finished lines", the one with fewer Legs lines wins.
- **Total-% goal row** is just "[15] % total"; the line plan ("4 lines at Phase 7+ (4 × 3.75% = 15.00%) · now 1.98%") sits under Who rolls what.
- **Line totals card** (owner pick, 2026-11-27; `src/ui/LineTotalsCard.tsx`): under Whole character. Each effect's % summed over all pieces, with every line's Phase and %, and progress against the character goals ("15% (13.02% to go)", "1/4 at Phase 11+"). Read straight from the entered lines, so it updates instantly. A base for the CP calculator later.
- **Inventory card** (`src/ui/InventoryCard.tsx`): under the piece editor (moved there 2026-11-27 to balance the page: it's what you spend while rolling, and the Recommendation beside it is taller). Line totals and Inventory fold away (`FoldCard`, remembered per browser). Edits the same stock as Account settings with −/+ buttons (shards in 100s), shows usable modules (shards counted), how many modules the shards craft into, daily income, and how much of this character's cost the stock covers.
- **"Want a 3rd line later (e.g. for CP)?"** (owner request, 2026-11-27): pieces with only 1–2 goals, in progress or done, get a note (`src/engine/thirdLine.ts`). It prices a Phase 11+ 3rd line (the nice-to-have effects, else any non-goal effect) added to the plan now vs added after finishing: it simulates the plan to the end, keeps the goal lines and locks, then prices the 3rd line from there. It also names the line usually left free (line 3 only shows an effect 30% of the time). The note opens as a warning when later is clearly dearer (> 1.2 × now + 5). Vesti check: Head 72 now vs 112 later (warning); Legs 108 vs 117 (about the same, because the Elem Phase 11 on line 1 is worth keeping either way).
- **Suggested lines library:** `src/data/suggestedLines.ts`, with a "Load suggested lines…" menu and a reference line when the character name matches. It holds only Neon (Prydwen ideal, from the owner's screenshot). Add more as the owner sends guide screenshots; don't copy guide text.

Notes from running the owner's real units (2026-11-26, `examples/`):
- **Character-level goals:** e.g. Crown "4 ATK, 4 Elem, 2–3 Ammo", or Helm "4 Elem, 4 ATK, 4 Charge Speed". The tool should choose *which* pieces carry the Ammo lines; for now the example files pick them by hand and keep a variant for each option.
- **Optional ("filler") lines:** e.g. Nayuta's crit line, or Ammo / Crit Rate / Crit DMG on a unit that only needs 4 ATK + 4 Elem. Each goal gets a priority, Required or Optional. Measured: a piece with ATK Phase 1 on line 1 and Ammo on line 3 costs about 64 modules to reach ATK + Elem Phase 11 if Ammo is ignored, and about 111–118 if Ammo is treated as required, which locks it. Planned behaviour:
  - The plan and cost are based on required goals only. A piece is done when its required goals are met.
  - An optional line is never module-locked while hunting effects. Keep-or-revert counts it only as a tie-breaker, so a result with filler is kept only if it's otherwise just as good.
  - Optional lines already on the piece when Reroll Values starts survive for free, because Reroll Values never changes effects.
  - Test a Custom Lock on an optional line only when the hunt is nearly finished (the owner's suggestion), and recommend it only if the engine shows it's cheap.
  - Show the optional lines the piece ended up with, and warn before rolling away a Phase 11+ optional line.
  - For now the examples compare a "core" file with a "max" file.
- **Unit-wide line goals (owner request, 2026-11-27):** a per-character box like Prydwen's "4 Elem, 4 CS, 2–3 ATK, 1–2 Ammo", with a min and max count and a minimum Phase for each effect. The tool reads every piece's current lines, counts what's already there (e.g. Ammo already sitting on row 3), and decides which piece carries which line. It re-decides after every roll you enter, not just once at the start.
  - Prototype on Neon (all 16 ATK/Ammo splits, `scratchpad/neon-splits.ts`): best fixed split 475 modules vs 479 as entered (within noise). With Ammo at any Phase, 449 (~53 days vs ~57). For Neon, *which* piece gets Ammo matters little.
  - Bigger finding: a flexible "ATK or Ammo" goal on a piece (110 on Torso) beats fixing it to either (117 / 123), because the piece takes whichever line lands first. So the unit planner should keep pieces flexible and tighten them only once a count reaches its maximum (e.g. 2 Ammo done → remaining pieces switch to ATK only).
  - The minimum Phase per effect matters more than the split (Ammo Phase 11+ vs any: ~26 modules). Ask the owner what each effect really needs.
- **Warn before re-rolling away valuable non-goal lines:** e.g. Helm's Head has Hit Rate at Phase 15. The game warns about Phase 15 lines, but the tool should warn too, and earlier, for any Phase 11+ line.
- **Move missing lines to the cheapest piece (owner idea):** when a unit needs fewer than 12 lines, the tool should test every way of spreading the goal lines across the 4 pieces, price each with the per-piece engine, and suggest the cheapest. Example: Arms has good lines on rows 2–3, Torso on rows 1–2. The 3rd line is about 3× cheaper on Arms, because row 1 always appears and row 3 only 30% of the time.
- **Total-value goals (owner idea, e.g. PvP):** "Charge Speed ≥ 10% in total across the unit" instead of a Phase per line. The tool tries the possible splits (fewer lines at high Phases vs more lines at lower Phases) and picks the cheapest.
- **Owner's habit: lock only row 3 while hunting effects.** Add it as a 4th lock policy so the engine compares it with "rows 2–3".
- **Speed:** a 3-goal piece that still needs effects takes about 4 s, so Stage 4's background calculation (Web Worker) is a must. It's also worth trimming strategies that never win.

## First-time tutorial (owner request, started 2026-11-29)

Built before Stage 7 at the owner's choice. Code: `src/ui/tour/` (`steps.ts` = the step list to edit, `Tour.tsx` = overlay, `TourLauncher.tsx` = prompt + ? button, `sample.ts` = practice character).
- A one-time "First time here?" card (bottom-right) and a ? button (bottom-right) with "Full tour" and a per-chapter refresher list.
- The page dims except a spotlight box; a note bubble with Back / Next / Skip; a bouncing arrow at what to click. "Look" steps have Next; "do" steps move on by themselves once done. Esc skips.
- Runs on a practice **Rapi** (every player has her; fixed id `tutorial-sample`). She is always removed when the tour ends or is skipped (owner: few people OL Rapi, and a leftover could be confused with Rapi: Red Hood). Real characters are never touched.
- Owner's wording for steps 1–5 (2026-11-29); step 3 is titled "Equipment". The arrow sits to the right of its target pointing left (`arrowSide: 'above'` for targets with something on their right).
- "Do" steps say what's wrong in red (`wrong` in steps.ts), but only after the player changes something on that step. Going Back to a finished "do" step shows "✓ Already done." and a Next button instead of jumping forward again. Arrow sides per step: right (default), inside (wide buttons, e.g. the character list), above (Phase box, which has the Locked tick box on its right).
- **If blablalink import is built (Stage 8):** step 4 must offer a choice between manual entry and an import guide.
- **Round 1 (built and checked 2026-11-29):** look and feel + Basics steps 1–5 (welcome, characters, piece tabs, enter a line's effect, then its Phase). Owner fixes: red text on wrong picks, Back works on finished steps, arrows beside their targets.
- **Round 2 (built and checked 2026-11-29):** 20 steps in 4 chapters: Basics (+ locked lines, piece goals), Reading the advice (next roll, overall plan, whole character), Character goals (turn on, table, who rolls what, nice to have), Extras (line totals, inventory, account settings, Simulator, Practice/Live, finish). The refresher menu lists all 4 chapters.
- **Round 3 (built 2026-11-29; owner signed off the whole tutorial 2026-11-29):** owner wanted more hands-on steps. Now 24 steps, 8 of them "do it yourself": pick ATK in Head's Goal 2, open the finished Arms piece ("Nothing left to roll"), make a practice roll and keep/revert it in the Simulator. Practice Rapi now has ready-made character goals (4 Elem, 4 ATK, 2 Ammo, 1 Crit DMG) so "What rolls what" (renamed from "Who rolls what") shows lines being spread; the split takes ~20 s to appear. Total-% goals are no longer described as PvP-only.
- **After Round 3 (2026-11-29):** Account settings now asks "Anomaly Interception clears per day" (3 / 4 / 5) instead of the player level (saved as `attemptsPerDayOverride`; old saves show the count their level gave). This leaves room to add the other Anomaly Interception stages later (only Stage 9 is counted now). The owner felt lines 2–3 appeared too often in Practice: measured 300 Change Effects in the Simulator with line 1 locked → line 2 48%, line 3 29%, and 100,000 engine rolls → 49.9% / 30.0%, so the odds are right (each line independent).
- A practice Rapi left behind by an unfinished tour (page refreshed or closed mid-tour) is removed when the app loads (`withoutSample` in tour/sample.ts).
- Effect lists in the UI are now in A–Z order (`EFFECT_IDS_AZ`); the dice still use the game's order, so results don't change.

## Stage 7: Publish online
- Host on GitHub Pages, or on Netlify/Cloudflare Pages if Stage 8 needs a small server function, since those can host both. You'll need a free account; I'll walk you through it.
- **Live 2026-11-29: https://mtempty321.github.io/Nikke-OL-Simulator/** (repository `MTempty321/Nikke-OL-Simulator`, which replaced the old single-file version at the owner's choice; Pages source = GitHub Actions; commits use the account's private no-reply email). Checked by the owner 2026-11-29. `.github/workflows/deploy.yml` runs the tests, builds and publishes on every push to main; `vite.config.ts` uses `base: './'` so the site works under `/<repository>/` (checked locally under a subfolder, Web Worker included). The owner's unit files (`examples/`) are git-ignored and stay local only; the published repository starts from a fresh history (one commit) so they aren't in old commits either. The full local history is kept on the local-only branch `private-history` (never pushed).

## Stage 8: ShiftyPad import
- **Terms of service checked 2026-11-29** (https://www.blablalink.com/compliance/termsofservice/en.html, last updated 2025-06-16). The licence is "personal, non-exclusive… for your internal, personal entertainment or informational purposes leveraging only the functionality of the Site". User Conduct forbids (a) use "for the benefit of any third party", and (c) "unauthorized third party programs that intercept, emulate, or redirect any communication between the Site and us or that collect information about the Site". There's no specific API or bot clause, and no public API.
  - A **shared server with a dummy account** that fetches other players' profiles (the ChimeBot/Enikk model) runs straight into (a) and (c). If they notice, the account gets banned and the import breaks for everyone. It also needs a hosted server holding a login session that expires.
  - A **"run it on your own page" helper** (a bookmarklet the player clicks while signed in to their own ShiftyPad, which copies their own gear for pasting into our app) is personal and low-volume, uses no shared account and no server. But it is still a third-party program reading the site, so it's a grey area under (c).
  - Fully clear of blablalink: manual entry (works now), or reading the player's own **in-game screenshots** in the browser (OCR). The second is more work and less exact.
  - **Owner chose the own-page helper (2026-11-29).**
- **Research findings (2026-11-29, owner signed in to their own account in the browser pane):**
  - Each Nikke's ShiftyPad page (`/shiftyspad/nikke?nikke=<id>`) shows the name as its heading, then four "Change Equipment Effects" blocks in Head / Torso / Arms / Legs order. Each block has 3 lines of "Increased <effect>" + "%", and an empty line reads "Effect not obtained" in its own slot. Every % checked converts exactly with `tierFromValue()`.
  - Rows with a black background are **Phase 15**, not locks. ShiftyPad does not show locks at all, so imported lines come in unlocked and the player ticks "Locked" by hand.
  - The page's data calls (`GetUserCharacterDetails` etc.) work with the player's session, but character names live in files whose addresses are deliberately obfuscated (`obfuscatedPath`). Working around that would breach ToS (e)/(f), so **the helper only reads the visible page text**: no API calls, nothing unscrambled.
  - Effect names seen: Increased Elemental Advantage Dmg / ATK / Max Ammunition Capacity / Hit Rate / Critical Rate / Critical Damage / Charge Damage / Charge Speed (DEF assumed "Increased DEF"). English site language only at first.
- **Built 2026-11-29, live and checked by the owner (worked in their own browser):** `src/import/helperScript.ts` (the bookmark: plain JS in a string, reads only the visible page text, keeps the collected list in the tab's sessionStorage, copies with the classic copy command first because blablalink blocks the newer clipboard API, with a select-and-Ctrl+C fallback), `src/import/shiftypad.ts` (parses what was copied), `src/ui/shiftypadImport.ts` (same name = update lines and keep goals, a lock is kept only if the same effect is still on that line), `src/ui/ShiftyPadCard.tsx` ("ShiftyPad import" button in the header). Tested end to end on the owner's Nayuta and Helm pages: the optimizer's Line totals matched ShiftyPad's own totals exactly.
- **Non-Overload and empty slots (2026-11-29, owner's question):** lower-tier gear shows the same "Effect not obtained" text as an empty Overload piece, so the helper looks at each slot's icon fade instead: pink = Overload, orange = lower tier (checked on Nayuta and Alice: Wonderland Bunny). "No Equipment" slots (checked on Soldier OW) are kept in order as empty. Both kinds are imported with "Leave this piece out" ticked. Matching the 12 Tier 9 icons was considered, but the fade colour is one check that covers all of them and doesn't depend on image files.
- **Skip option and "Add all" (2026-11-29, owner's request):** the helper can skip Nikkes with no Overload gear (on by default), and "Add all" goes through the whole list with ShiftyPad's blue arrow, one page at a time. I flagged that automatic paging is closer to ToS (c) than reading a page the player opened; the owner decided it's fine for their own account. Speed is set by ShiftyPad loading each Nikke: a full run over the owner's 207 Nikkes took 4.5 minutes (94 added, 110 skipped, 3 with no gear data), and all 121 distinct % values read cleanly. Two different Nikkes are both called "Rei", so Nikkes are told apart by name + voice actor. Makima, Power and Himeno showed "Network Error": the owner explained these are Nikkes in the game that they don't own, so it's expected; the helper lists them as "no gear data" and carries on. The page address lags behind the shown Nikke, so "back at the start" is detected by name.
- **Helper design:**
  - A bookmarklet, dragged from the optimizer's Import area to the bookmarks bar.
  - On a Nikke's page it reads the name and the 4 pieces and adds them to a small "collected" list. The list is kept in the tab, so the blue arrows can be used to collect several Nikkes.
  - "Copy for the optimizer" puts them on the clipboard.
  - In the optimizer, "Paste from ShiftyPad" shows a preview, then adds them as characters with their lines (no goals, no locks).
- Research first: open a public ShiftyPad share link in the browser and see what data requests the page makes. No code until we know it's possible.
- If it is: a small server function that takes the share link, fetches the public profile, and maps it into our character format, with a preview before overwriting anything. Typing data in by hand will always keep working.

## Stage 9: Focus list, priorities and "you can afford it" alerts (owner request, 2026-11-30)

Resources are scarce, so players build one or two Nikkes at a time. The owner wants to mark which ones matter and have the tool watch the stock for them. Three steps, each checked by the owner:

1. **Tags and priority on each character.** Priority: none (not a focus) / Low / Medium / High, plus **Current target**: one character per tag (setting another takes it off the old one). Tags: Raids, Campaign, PvP built in, plus the player's own (e.g. "Shotgun team", "Electric team"). The character list can be filtered by tag/focus and sorted by priority. Saved with the character (export, import and ShiftyPad re-import keep it).
2. **Focus overview.** Focus characters in priority order (current targets first, then High, Medium, Low), each with modules and Custom Locks still needed, days to finish and the next step. Stock is shared out in that order. Only focus characters are calculated, and results are kept until something changes.
3. **"You can afford it" alerts**, when the site opens or stock changes: a piece the stock can finish (on average, or even with bad luck = the 90% case), and a whole set the stock can finish on average. No alerts for a single re-roll (owner's call). No push notifications: it's a static site, so the check runs when the page is open.

## Owner feedback from the Stage 4 check (2026-11-27, Neon)
- The owner entered Neon correctly, but found the UI a little unintuitive. Add a **first-time tutorial / guided walkthrough** (later stage, after Stage 6).
- Real case for the Phase 11+ warning: Neon's Torso had Ammo Phase 11 (68.93%) on line 1 while its goal 3 was ATK only, so the plan would have rolled that line away. Setting Torso goal 3 to "ATK or Ammo" keeps it, and it's slightly cheaper (466 vs 479 modules). Stage 6 should spot this kind of thing automatically (`examples/neon-*.json`).
- The browser's Account settings start empty, so stock has to be entered there too (~69 days without stock vs ~57 with it).

## Later / optional
- **More suggested lines (owner idea, 2026-11-30, not started).** Today `src/data/suggestedLines.ts` holds one build (Neon, from Prydwen) and `buildsFor()` sorts all builds by name match, so every character is offered Neon's lines. Options to weigh: (a) only offer builds that match the character, plus a set of **generic presets** (e.g. "Elemental attacker: 4 Elem, 4 Charge Speed…", "Burst support", "Ammo-hungry"); (b) let players **save their own presets** and share them (Export/Import a small file, like characters); (c) a hand-kept **list of recommended builds** shipped with the site, updated as guides change (structured counts + attribution and link, never copied guide text). A "live" list pulled from Prydwen or similar sites on each visit would mean scraping someone else's site from the browser: check their terms first, and it would break whenever they change their pages, so (c) is the safer way to "keep it current".
- CP contribution calculation (from the community spreadsheet). **On hold (owner, 2026-11-29):** CP has many large factors besides OL gear. Note for later: the ShiftyPad Nikke page the helper already reads shows the Nikke's POWER (CP) next to Rarity/Squad, so the helper could copy it too.
- Other Anomaly Interception stages as income options. **Done 2026-11-29 (owner checked the numbers, published):** Stages 1–8 from the owner's screenshots (MECHANICS.md §5), a "stage you clear" picker in Account settings (default 9) with each clear's income shown, saved in `settings.income.stage`. Lv. 7–9 boxes have identical odds (owner confirmed).

## How each stage is verified
1. `npm test`: all automated tests pass (I run this every stage).
2. `npm run dev`: you open the local page and try the stage's feature (from Stage 4 on).
3. I update MECHANICS.md / CLAUDE.md if anything changes, and make a git commit at the end of the stage.
4. We stop and review before starting the next stage.
