/**
 * The tutorial's steps, in order. Edit the wording or order here; the Tour component only shows them.
 *
 * - `target`: CSS selector of the part to spotlight (no target = a centred card).
 * - `arrow`: CSS selector of what to click or fill in next (an animated arrow points at it).
 * - `kind`: 'look' steps have a Next button; 'do' steps move on by themselves once `done` is true.
 * - `chapter`: the first step of each chapter is where "Refresher on one part" starts.
 */
import type { PieceId } from '../../data/rules.ts'
import { EFFECTS } from '../../data/effects.ts'
import type { Character } from '../model.ts'

export interface TourContext {
  /** The sample character, as it is now (null if it was deleted). */
  sample: Character | null
  selectedId: string | null
  pieceId: PieceId
  view: 'planner' | 'simulator'
  /** Practice rolls made / kept or reverted in the Simulator since the tour started. */
  simRolls: number
  simSettled: number
}

export interface TourStep {
  id: string
  chapter: string
  title: string
  text: string
  target?: string
  arrow?: string
  /** Where the arrow sits: right of the target pointing left (default), inside its right end (wide buttons), or above pointing down. */
  arrowSide?: 'right' | 'inside' | 'above'
  kind: 'look' | 'do'
  done?: (ctx: TourContext) => boolean
  /** On a 'do' step: what's wrong with the current answer (shown in red), or null. */
  wrong?: (ctx: TourContext) => string | null
  /** Shown under the text on a 'do' step until it's done. */
  hint?: string
  /** Puts the page in the right state when the step opens (e.g. the Head tab of the Planner). */
  setup?: { pieceId?: PieceId; view?: 'planner' | 'simulator' }
  /** Ends the tour: shows Finish instead of Next (the practice character is then removed). */
  final?: boolean
}

export const SAMPLE_ID = 'tutorial-sample'
/** Rapi: every player has her, so she's familiar. Always removed when the tour ends. */
export const SAMPLE_NAME = 'Rapi'

const headLine1 = (c: TourContext) => c.sample?.pieces.head.lines[0] ?? null
const headGoal2 = (c: TourContext) => c.sample?.pieces.head.goals[1]?.effects ?? []

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'welcome',
    chapter: 'Basics',
    kind: 'look',
    title: 'Welcome!',
    text: "This tool is for assisting with obtaining your desired Overload Lines: when to re-roll, when to lock, and how long it will take with your income. To begin, we'll start with a practice character.",
  },
  {
    id: 'characters',
    chapter: 'Basics',
    kind: 'look',
    target: 'nav.characters',
    arrow: `nav.characters button[data-id="${SAMPLE_ID}"]`,
    title: 'Your characters',
    arrowSide: 'inside',
    text: 'Every character you plan lives in this list. For this tutorial we\'ll start with "Rapi". Use "+ Add character" to make your own later.',
  },
  {
    id: 'pieces',
    chapter: 'Basics',
    kind: 'look',
    target: '.tabs[aria-label="Gear piece"]',
    setup: { pieceId: 'head', view: 'planner' },
    title: 'Equipment',
    text: "Your Nikke's equipment summary and set goals can be found here. A ✓ on a tab means that piece already meets its set goals.",
  },
  {
    id: 'line-effect',
    chapter: 'Basics',
    kind: 'do',
    target: 'section[aria-label="Head editor"] .lines',
    setup: { pieceId: 'head', view: 'planner' },
    arrow: 'select[aria-label="Line 1 effect"]',
    title: 'Enter a line: the effect',
    text: 'Enter the OL line on your current gear here. Say your Head\'s line 1 shows Elemental Damage: pick "Elem" for Line 1.',
    hint: 'For the tutorial, please enter "Elem" in the Line 1 box to continue.',
    done: (c) => headLine1(c)?.effect === 'elem',
    wrong: (c) => {
      const l = headLine1(c)
      return l && l.effect !== 'elem' ? `That's "${EFFECTS[l.effect].short}". Pick "Elem" instead.` : null
    },
  },
  {
    id: 'line-phase',
    chapter: 'Basics',
    kind: 'do',
    target: 'section[aria-label="Head editor"] .lines',
    setup: { pieceId: 'head', view: 'planner' },
    arrow: 'select[aria-label="Line 1 Phase"]',
    arrowSide: 'above', // the "Locked" tick box is on its right
    title: 'Enter a line: the Phase',
    text: 'Now match the % from the game. Every Phase shows its %, so you never have to work the Phase out: pick "Phase 11 · 23.56%".',
    hint: 'Pick Phase 11 in the Line 1 Phase box to continue.',
    done: (c) => headLine1(c)?.effect === 'elem' && headLine1(c)?.tier === 11,
    wrong: (c) => {
      const l = headLine1(c)
      if (!l || l.effect !== 'elem') return 'Line 1 needs to be "Elem" again: pick it in the first box, then the Phase.'
      return `That's Phase ${l.tier} · ${EFFECTS.elem.values[l.tier - 1]}%. Pick "Phase 11 · 23.56%" instead.`
    },
  },
  {
    id: 'locked',
    chapter: 'Basics',
    kind: 'look',
    target: 'section[aria-label="Head editor"] .lines',
    setup: { pieceId: 'head', view: 'planner' },
    arrow: 'input[aria-label="Line 1 locked"]',
    arrowSide: 'above',
    title: 'Locked lines',
    text: 'Tick "Locked" only for a permanent lock (the blue padlock in game). Custom Locks only last one roll, so leave those unticked: the plan tells you when to use them.',
  },
  {
    id: 'piece-goals',
    chapter: 'Basics',
    kind: 'do',
    target: 'section[aria-label="Head editor"] .goals',
    setup: { pieceId: 'head', view: 'planner' },
    arrow: '[aria-label="Goal 2 effects"] button:nth-child(2)', // ATK (the chips are A–Z)
    title: 'Goals for this piece',
    text: "Goals are the lines you want to end up with. For the tutorial, we'll say Rapi's Head wants Elem and ATK, each at Phase 11 or better. Pick several effects in one goal if any of them will do, and leave a goal empty if you don't care about that line.",
    hint: 'Goal 1 is already Elem. For the tutorial, please pick "ATK" in Goal 2 to continue.',
    done: (c) => headGoal2(c).length === 1 && headGoal2(c)[0] === 'atk',
    wrong: (c) => {
      const others = headGoal2(c).filter((e) => e !== 'atk')
      if (others.length === 0) return null
      const names = others.map((e) => '"' + EFFECTS[e].short + '"').join(', ')
      return headGoal2(c).includes('atk')
        ? `Goal 2 also has ${names}. Click it again to turn it off, so only "ATK" is left.`
        : `That's ${names}. Click it again to turn it off, and pick "ATK" instead.`
    },
  },
  {
    id: 'next-roll',
    chapter: 'Reading the advice',
    kind: 'look',
    target: 'section[aria-label="Recommendation"] .next',
    setup: { pieceId: 'head', view: 'planner' },
    title: 'Your next roll',
    text: 'This is what to press in game right now, and whether to keep or revert the result. It updates every time you enter a new result, so you can follow it roll by roll.',
  },
  {
    id: 'overall-plan',
    chapter: 'Reading the advice',
    kind: 'look',
    target: 'section[aria-label="Recommendation"]',
    setup: { pieceId: 'head', view: 'planner' },
    title: 'The overall plan',
    text: 'Below that: the whole plan for this piece, what it costs on average (and with bad luck), and "Why this plan?", which compares it with other ways of rolling, such as only locking line 3.',
  },
  {
    id: 'whole-character',
    chapter: 'Reading the advice',
    kind: 'look',
    target: 'section[aria-label="Whole character"]',
    setup: { view: 'planner' },
    title: 'The whole character',
    text: 'How many days the whole character will take with your income, and which piece to work on first (the cheapest first). Click a piece name to jump to it.',
  },
  {
    id: 'see-done-piece',
    chapter: 'Reading the advice',
    kind: 'do',
    target: '.tabs[aria-label="Gear piece"]',
    setup: { pieceId: 'head', view: 'planner' },
    arrow: '.tabs[aria-label="Gear piece"] button:nth-child(3)',
    arrowSide: 'above',
    title: 'A finished piece',
    text: "Rapi's Arms already has both lines she wants: that's the ✓ on its tab (and \"done ✓\" under Whole character). Let's see what a finished piece looks like.",
    hint: 'Click "Arms" to continue.',
    done: (c) => c.pieceId === 'arms',
    wrong: (c) => (c.pieceId !== 'head' && c.pieceId !== 'arms' ? 'That\'s a different piece. Click "Arms".' : null),
  },
  {
    id: 'done-piece',
    chapter: 'Reading the advice',
    kind: 'look',
    target: '.piece-grid section[aria-label="Recommendation"]',
    setup: { pieceId: 'arms', view: 'planner' },
    title: 'Nothing left to roll',
    text: 'Arms has Elem at Phase 12 and ATK at Phase 11, so both goals are met: its tab shows ✓ and the plan says there is nothing to roll. When a piece of yours gets here, stop rolling it. "Want a 3rd line later?" helps if you may want a 3rd line for CP one day.',
  },
  {
    id: 'unit-goals-on',
    chapter: 'Character goals',
    kind: 'do',
    target: 'section[aria-label="Character goals"]',
    setup: { view: 'planner' },
    arrow: 'section[aria-label="Character goals"] .switch input',
    arrowSide: 'above',
    title: 'Character goals',
    text: 'Guides often give goals for the whole character, like "4 Elem, 4 ATK, 1–2 Ammo". Turn this on to set them once; the tool then decides which piece should roll which line.',
    hint: 'Tick "Plan lines across the whole character" to continue.',
    done: (c) => c.sample?.unitGoals?.enabled === true,
  },
  {
    id: 'unit-goals-table',
    chapter: 'Character goals',
    kind: 'look',
    target: 'section[aria-label="Character goals"] .ug-table',
    setup: { view: 'planner' },
    title: 'Lines for the whole character',
    text: 'Each row is one effect: how many pieces should carry it (a range like 2 to 3 lets the tool use spare room where it\'s cheapest) and the minimum Phase. "Use total %" is for goals like "15% Charge Speed in total" or "80% Elem in total".',
  },
  {
    id: 'who-rolls-what',
    chapter: 'Character goals',
    kind: 'look',
    target: 'section[aria-label="Character goals"] .split',
    setup: { view: 'planner' },
    title: 'What rolls what',
    text: "Rapi's goals are 4 Elem, 4 ATK, 2 Ammo and 1 Crit DMG. The tool tries every way to spread those lines over the pieces, counting the lines you already have, and picks the cheapest. It redoes this after every change, so it adapts as you roll.",
  },
  {
    id: 'nice-to-have',
    chapter: 'Character goals',
    kind: 'look',
    target: 'section[aria-label="Character goals"] .nice',
    setup: { view: 'planner' },
    title: 'Nice to have',
    text: "Lines you'd like but don't need, such as Ammo or the crit lines. They're never locked or paid for: when two results are otherwise equally good, the one with more of these is kept.",
  },
  {
    id: 'line-totals',
    chapter: 'Extras',
    kind: 'look',
    target: 'section[aria-label="Line totals"]',
    setup: { view: 'planner' },
    title: 'Line totals',
    text: "Every effect added up over the whole character, with each line's Phase, and how close you are to each goal. Click the title to fold it away.",
  },
  {
    id: 'inventory',
    chapter: 'Extras',
    kind: 'look',
    target: 'section[aria-label="Inventory"]',
    setup: { pieceId: 'head', view: 'planner' },
    title: 'Inventory',
    text: "Your Custom Modules, Module Shards and Custom Locks. Update them after each play session with − and +; the days to finish use them. They're shared by all your characters.",
  },
  {
    id: 'account-settings',
    chapter: 'Extras',
    kind: 'look',
    target: 'header.top .actions',
    arrow: 'header.top .actions button:first-child',
    arrowSide: 'above',
    title: 'Account settings, Export and Import',
    text: 'Set the Anomaly Interception stage you clear and how many clears you get a day (3, 4 or 5) here: the days to finish are based on them. Everything is saved in this browser; use Export now and then to keep a backup file.',
  },
  {
    id: 'simulator-open',
    chapter: 'Extras',
    kind: 'do',
    target: '.view-switch',
    setup: { pieceId: 'head', view: 'planner' },
    arrow: '.view-switch button:nth-child(2)',
    title: 'The Simulator',
    text: 'The Simulator lets you roll a piece with its plan, one roll at a time.',
    hint: 'Click "Simulator" to continue.',
    done: (c) => c.view === 'simulator',
  },
  {
    id: 'simulator-modes',
    chapter: 'Extras',
    kind: 'look',
    target: 'section[aria-label="Simulator"]',
    setup: { pieceId: 'head', view: 'simulator' },
    title: 'Practice and Live',
    text: 'Practice: fake rolls with the real odds and prices, to get a feel for the plan (nothing is spent). Live: roll in the game, type in what you got, and it tells you whether to keep it or revert. Live results are saved to the Planner.',
  },
  {
    id: 'practice-roll',
    chapter: 'Extras',
    kind: 'do',
    target: 'section[aria-label="Simulator"]',
    setup: { pieceId: 'head', view: 'simulator' },
    arrow: 'section[aria-label="Simulator"] .row button.primary',
    arrowSide: 'above',
    title: 'Try a practice roll',
    text: 'The highlighted button is the advised roll, with the advised locks already set. Nothing is spent in Practice.',
    hint: 'Press the highlighted button (in Practice mode) to continue.',
    done: (c) => c.simRolls > 0,
  },
  {
    id: 'keep-or-revert',
    chapter: 'Extras',
    kind: 'do',
    target: 'section[aria-label="Simulator"]',
    setup: { pieceId: 'head', view: 'simulator' },
    arrow: '[aria-label="Roll result"] .row button.primary',
    title: 'Keep or revert?',
    text: 'The new lines are shown next to the old ones, with the advice: keep the result, or revert to what you had. The highlighted button follows the advice.',
    hint: 'Press Keep or Revert to continue.',
    done: (c) => c.simSettled > 0,
  },
  {
    id: 'end',
    chapter: 'Extras',
    kind: 'look',
    final: true,
    title: "You're all set!",
    text: 'Add your own characters with "+ Add character" and start entering their lines, or bring them in from your ShiftyPad with "ShiftyPad import" at the top. Finishing removes the practice Rapi. Reopen this tour any time with the ? button in the bottom-right corner, either the full tour or a refresher on one part.',
  },
]

/** The first step index of each chapter, for the refresher menu. */
export function chapters(steps: readonly TourStep[] = TOUR_STEPS): { chapter: string; start: number }[] {
  return steps.flatMap((s, i) => (i === 0 || steps[i - 1].chapter !== s.chapter ? [{ chapter: s.chapter, start: i }] : []))
}
