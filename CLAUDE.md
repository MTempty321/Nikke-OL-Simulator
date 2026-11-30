# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A web app for the game **NIKKE: Goddess of Victory** that helps players plan **Overload (OL) Gear** rolls and re-rolls. The user enters (or imports) a character, its current OL lines per gear piece, and goals for that character. The app then recommends which gear and lines to roll or re-roll, and when and how to use locks.

This is a restart of an earlier, unfinished version. That version survives as `legacy/index.html`: one self-contained file with a Planner tab and a Simulator tab, its engine in the `E` module, data saved to localStorage, and JSON export/import. It's a reference only. Its general approach (Monte Carlo over lock strategies, seeded so the same inputs always give the same results) is worth keeping, but some of its game constants are out of date.

**`MECHANICS.md` is the source of truth for game rules.** It lists each rule with a confidence level and source, the Sep 17, 2026 re-roll changes (no identical results, free-until-spent locks), and the open questions to check in-game. Update it whenever a mechanic is confirmed or changes, and keep the engine's data files matching it.

The owner is not a programmer. Explain choices in plain language, prefer simple and maintainable solutions, and give exact commands when they need to run something.

## Scope rule

All work stays inside `D:\Claude Work\Nikke Projects\Overload Gear Calculator`. Within that folder you're free to structure things however works best.

## Stack and commands

- **Frontend:** React 19 + TypeScript (strict), built with Vite 8. This is a static site that runs in the browser.
- **Tests:** Vitest, used most heavily on the optimizer/recommendation logic. Test files sit next to the code as `src/**/*.test.ts(x)`.
- **Lint:** oxlint.
- **Backend:** only add one when it's needed for blablalink import (see below). Keep it a small Node/TypeScript service or serverless function. Don't put it in the frontend.

Commands:
- `npm install` sets up the project.
- `npm run dev` starts the local dev server (http://localhost:5173).
- `npm test` runs all tests once. `npm run test:watch` runs them in watch mode.
- `npx vitest run src/engine/rng.test.ts` runs a single test file. Add `-t "name"` to run a single test.
- `npm run build` type-checks and builds the site into `dist/`.
- `npm run lint` runs the linter.
- `npm run report:odds` simulates rolls and prints the odds and costs next to the in-game numbers, so the owner can check them by eye. It runs `scripts/*.ts` directly with Node's built-in TypeScript support, so **imports inside `src/data` and `src/engine` must use explicit `.ts` extensions**, and these folders can't use TS-only syntax (enums, namespaces).

## Code layout (as built so far)

- `src/data/`: game rules as plain data. Each file names its source. `effects.ts` holds the 9 effects, appear rates and tier values; `rules.ts` the activation and tier odds and piece names; `costs.ts` the re-roll and lock prices; `income.ts` the Anomaly Interception Stage 1–9 rewards (`ANOMALY_STAGES`, `anomalyStage()`; Stage 9 is the default) and attempts per level.
- `src/engine/`: pure logic, no UI. `rng.ts` is the seeded random-number generator; `roll.ts` has `changeEffects` / `rerollValues`, which return the candidate result (keep or revert is the caller's choice) and enforce no duplicate effects plus the Sep-17 no-identical rule; `cost.ts` prices re-rolls, module locks and Custom Locks.
- Rolling only needs to know *which* lines are locked (`LockedMask`). The lock material (`LockKind`) only affects cost.
- `src/engine/goals.ts`: a piece has up to 3 `GoalSlot`s (acceptable effects + minimum Phase). `assign()` matches lines to goals, and `compareAssignment()` is the keep-or-revert rule: more goal effects, then more on lines 2–3, then more goals met, then higher Phases.
- `src/engine/optimize.ts`: the recommendation engine for one piece.
  - A `Strategy` has 4 parts: lock policy (`none` / `line3` / `lowLines` / `all`), Phase timing (`end` / `immediate`), and the lock material for the effect phase and the value phase.
  - `decide()` gives a strategy's next roll from any state. `simulate()` plays a piece to the finish, keeping or reverting after every roll. `recommend()` runs every candidate strategy through seeded Monte Carlo, so results are the same for the same inputs.
  - Strategies are ranked by modules + Custom Locks × `customLockValueInModules()` (the chosen stage's income ratio, ≈0.234 for Stage 9; `analyze.ts` passes it in). Results within 3% count as ties, and the simplest tie wins: fewest Custom Locks, then the `lowLines` policy, then `end` timing, then modules only.
  - It returns the next roll (`describeNext`) and the overall plan (`describePlan`) as plain text.
- `src/engine/income.ts`:
  - Income per clear for the stage in `IncomeSettings.stage` (default 9).
  - `IncomeSettings`: player level, attempts override, extra income, and stock of modules, shards and Custom Locks.
  - `dailyIncome()` and `daysToAfford()`. Days are set by whichever currency runs out last, after stock is used.
- `src/engine/unit.ts`:
  - `planUnit()` picks one strategy per piece so the whole unit finishes in the fewest days. Custom Locks are earned every day anyway, so spending them can cost nothing. It only switches away from the pieces' own picks if that saves at least 2 days and 5% (`MIN_DAYS_SAVED`, `MIN_SHARE_SAVED`).
  - `timeline()` orders pieces cheapest first, with cumulative finish days.
  - `describeStrategy()` in `optimize.ts` gives the steps for a switched piece.
- `npm run report:scenarios` prints recommendations for example pieces, to sanity-check the engine against Prydwen's guide and the NIKKE Synergy calculator.
- `npm run pieces -- examples/<file>.json` runs the engine on a real unit, then plans the whole unit in days. Flags: `--level` (default 600), `--modules`, `--shards`, `--locks`, `--attempts`, `--extra-modules`. `examples/` holds the owner's real units, with lines written as the in-game % values; `tierFromValue()` in `src/data/effects.ts` turns those into Phases. These files also keep the unit's CP, stats and equipment stats for the future CP calculator. When the owner sends gear screenshots, save them as a new example file.
- `src/engine/distribute.ts`: character-level line goals (`UnitLineGoal`: effect, min/max count, minTier).
  - `splitUnitGoals()` enumerates every valid split over the pieces, including flexible "A or B" slots that are valid only if all outcomes stay in range.
  - It prices each split with `quickEstimate()`: 300 trials of the default strategy, cached in an `EstimateCache`.
  - It picks the cheapest. Within 3% it prefers keeping already-finished lines, then the previous split.
  - `analyzeUnit(input, cache, { estimates, previousSplit })` applies the split when `input.unitGoals` is set. The worker remembers the last split per character.
  - Saved on `Character.unitGoals` (`{ enabled, lines }`); the UI is `UnitGoalsCard`.
  - A line with `total` (PvP "X% in total") is expanded by `totalOptions()` into "n lines at Phase t+" options, and `splitUnitGoals` keeps the cheapest. The chosen goals come back as `resolved`. `bankTotals()` then lets existing lines count at their real value so Phases can mix (`resolved[i].phases`).
  - `src/engine/thirdLine.ts`: "3rd line later (CP)?" advice for pieces with 1–2 goals, on `PiecePlan.thirdLine` and on done pieces. Uses `TrialResult.final` (where `simulate` ended).
- Nice-to-have lines (`Character.niceToHave` → `AnalyzeInput.optionalEffects`) are only the last keep-or-revert tie-breaker (`compareLines` / `fillerScore` in goals.ts). They never change what gets locked, so costs don't change.
- `src/data/suggestedLines.ts`: per-character suggested lines with source and date (only Neon so far). `buildsFor(name)` matches "Neon: OS" to "Neon".
- `src/engine/analyze.ts`: `analyzeUnit()` produces everything the Planner shows for one character as plain data, using `recommend()` per piece, `planUnit()` and `timeline()`. An optional cache means an edit only re-simulates the changed piece.
- `src/ui/` (the Planner):
  - `model.ts` holds the saved data shape (version 6).
  - `focus.ts` + `FocusCard.tsx` (Stage 9): per-character priority (High/Medium/Low), tags (built-in Raids/Campaign/PvP plus the player's own in `AppData.customTags`) and Current target (`targetFor`: one character per tag, enforced in `setTarget` and again when loading). These fields are not part of the analysis input, so changing them never re-runs the calculation.
  - `storage.ts` saves to localStorage and handles Import, which accepts this app's exports, old v5 saves (`nikke_ol_optimizer_v5`) and `examples/*.json` unit files.
  - `engine.worker.ts` and `useAnalysis.ts` run `analyzeUnit` in a Web Worker: debounced, latest request wins, and a result is only shown for the character it was computed for.
  - The components are `PieceEditor`, `Results` (`PiecePlanCard`, `UnitSummary`), `SettingsPanel` and `Simulator`.
  - `Simulator` has Practice (random rolls) and Live (the player types in the game's result, which is saved back to the piece) modes. It uses `src/engine/session.ts` (`advise`, `costOf`, `roll`, `verdict`, `settle`, `autoPlay`), which follows the Planner's chosen `PiecePlan.strategy` as a fixed policy, so there's no Monte Carlo per roll. `autoPlay` matches `simulate()` exactly for the same seed.
  - UI tests use jsdom (`// @vitest-environment jsdom` at the top of the file) and @testing-library/react.
- In-game names (from screenshots): the pieces are Head / Torso / Arms / Legs, tiers are called "Phase", and the buttons are "Change Effects" and "Reroll Values". Use these names in anything the player sees.

## Work plan

`PLAN.md` holds the build plan, broken into stages (0 = setup … 8 = ShiftyPad import, 9 = focus list and alerts). Each stage ends with passing tests, a check by the owner, and a git commit, and we stop for review before starting the next stage. Don't start the next stage without the owner's go-ahead.

## Publishing

- The site is live at https://mtempty321.github.io/Nikke-OL-Simulator/ (repository `MTempty321/Nikke-OL-Simulator`, public). **Pushing `main` publishes**: `.github/workflows/deploy.yml` runs the tests, builds and deploys to GitHub Pages, and a failing test stops the deploy. Only push when the owner has okayed the change.
- `examples/` (the owner's own units) is git-ignored and must never be committed. Keep tests self-contained (no imports from `examples/`).
- Local-only branches, never push them: `private-history` (the full development history, which contains the unit files) and `old-site-backup` (the old single-file site that the repository used to hold).
- `vite.config.ts` uses `base: './'`, so the build works under any sub-path.

## Architecture intent

Keep these three layers separate:

1. **Game data** (`data/` as JSON/TS): OL line types, value ranges/tiers, roll probabilities, currency costs, lock rules, and per-character recommended lines. Game mechanics change, and recommendations change even more often, so they live in data files, never hard-coded in logic. Every data file should note its source URL and the date it was checked.
2. **Engine** (pure TypeScript, no UI): takes a character's current gear plus goals plus game data, and returns ranked recommendations (what to roll or re-roll, whether to lock, and the expected cost). It must be deterministic and unit-tested. Optional: CP (Combat Power) contribution calculation, based on the community spreadsheet below.
3. **UI** (React): character entry and editing, goal selection, and showing the recommendations. Saves the user's data locally in the browser (localStorage), with JSON import/export.

## Data sources

Mechanics (re-verify against the current game; some guides may predate the recent changes):
- https://www.prydwen.gg/nikke/guides/overload-gear-intro (how OL gear works)
- https://www.prydwen.gg/nikke/guides/overload-gear-reroll (re-roll philosophy)
- https://nikke.gg/overload-equipment/
- CP calculator spreadsheet: https://docs.google.com/spreadsheets/d/1bcn6cSZOqt_9UcV8162oIF5SezrPybZwRktTe0nh1S8/edit?gid=722944657

Per-character recommended lines (nice to have, lower priority):
- https://www.prydwen.gg/nikke/builds (the OL gear recommendations are on the 3rd internal tab of each character's page)
- https://nikke.gg/overload-gear-priority/
- https://lootandwaifus.com/guides/overload-gear-and-stats-priority/

Store recommendations as structured data (character, line priorities) with attribution. Don't copy guide text wholesale.

## ShiftyPad import (built, live, checked by the owner)

The player imports from their own ShiftyPad with a bookmark helper (`src/import/helperScript.ts`) that only reads the visible text of a Nikke's page and copies it. They paste it into "ShiftyPad import" (`src/ui/ShiftyPadCard.tsx`), and `src/import/shiftypad.ts` parses it. No server, no shared account, no calls to blablalink's API, and never work around their obfuscated file paths (ToS (e)/(f); see PLAN.md Stage 8). ShiftyPad shows no locks, and it reads English pages only. Each slot (`.nikkes-detail-equips`, Head/Torso/Arms/Legs order) is tagged `overload` (pink icon fade, rgb(255, 42, 118)), `other` (any other fade, e.g. orange for lower tiers) or `none` ("No Equipment"); non-Overload and empty pieces are imported with "Leave this piece out" ticked. The helper reads only the visible swiper slide (`.swiper-slide-active`), can skip Nikkes with no Overload gear (on by default), and "Add all" presses ShiftyPad's own next arrow (`div.fixed.bottom-0 .fade-element`, last one) until it's back at a name it has read; Nikkes the player doesn't own still appear in the list but their page shows "Network Error"; they're listed as "no gear data" and skipped. Speed depends on the player's connection and on blablalink (207 Nikkes took 4.5 minutes in one test), so the UI gives no time estimate (owner's call). Nikkes are told apart by name + voice actor (two different "Rei"s exist); a second same-named Nikke gets her squad added to the name.

## blablalink import (background research)

Goal: pull a player's characters and gear from the official site https://www.blablalink.com/ so they don't have to type everything in by hand. The relevant page is **ShiftyPad** (https://www.blablalink.com/shiftyspad). The Discord bot ChimeBot shows that this can work without the user's login: the player sets ShiftyPad's "Show my Nikkes" privacy option to "Visible to All", then gives the bot their **ShiftyPad profile share link**, and the bot reads gear, OL lines, cube, dolls and skills from it. **How the bot fetches that data hasn't been investigated yet.** Before building anything, find out what endpoints the public share page calls, what the share link contains (a UID), rate limits, and the site's terms. Browser CORS rules will almost certainly block calling blablalink directly from the frontend, which is why this needs a backend. Never store users' credentials or tokens beyond what the import needs. Manual entry must always work without this feature.

Findings so far (2026-11-26, from the page's JS bundles; no real response seen yet):
- The share link's `uid` is base64 of `29080-<openid>` (29080 = NIKKE's game_id).
- Signed out, the share page only shows "Please login / View game data" and requests no game data. So **some blablalink login is required**, even for a profile that is "Visible to All". ChimeBot presumably uses its own account's session (unconfirmed).
- Data endpoints are under `https://api.blablalink.com/api/game/proxy/Game/`: `GetUserCharacters` (the Nikke list), `GetUserCharacterDetails` (called with `name_codes`, returns `character_details` + `state_effects`), and `GetUserProfileBasicInfo`. Also `/api/game/proxy/Tools/GetUserSavedRoleInfo`.
- The effect-id → effect-type mapping is a static file, `/equip/equip_option_table_v2-<locale>.json`. OL Phase comes from the effect id: if `id%10` is 1..3, it's `(id%10-1)*5 + index+1` using `state_effect_id_list`; otherwise `id%100`.
- Buffs carry `function_type`, `function_value` and `function_battlepower` (the page's CP math uses `function_battlepower/1000`), which will help the CP calculator later.
- Data is cached for 5 minutes on their side.
