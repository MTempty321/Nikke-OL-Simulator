// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { HELPER_BOOKMARKLET, HELPER_SOURCE } from './helperScript.ts'
import { HELPER_FORMAT, readHelperPayload } from './shiftypad.ts'

// jsdom has no innerText; the page text is plain lines here, so textContent stands in for it.
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'innerText', {
    configurable: true,
    get(this: HTMLElement) {
      return this.textContent
    },
  })
})
afterEach(() => {
  document.body.textContent = ''
  sessionStorage.clear()
})

const block = (lines: string[]) =>
  `Change Equipment Effects\nThe effect will be enabled when entering a battle.\n${lines.join('\n')}\n05\nEquipment Stats\nHP\n1234\n`
/** A made-up Nikke page, laid out like ShiftyPad's text (2026-11-29). */
function fakePage(name: string) {
  window.history.pushState({}, '', '/shiftyspad/nikke?nikke=1')
  const page = document.createElement('div')
  page.textContent =
    `ShiftyPad\nCV: Someone\n${name}\nRarity\nSquad\n` +
    block(['Increased ATK', '10.40%', 'Increased Elemental Advantage Dmg', '29.16%', 'Effect not obtained']) +
    block(['Increased Hit Rate', '11.81%', 'Increased Elemental Advantage Dmg', '23.56%', 'Increased Critical Rate', '5.71%']) +
    block(['Effect not obtained', 'Effect not obtained', 'Effect not obtained']) +
    block(['Increased Charge Speed', '4.63%', 'Increased ATK', '14.63%', 'Increased DEF', '9.00%']) +
    'Collapse\nNikke Stories\nSquad text that should not be copied'
  document.body.append(page)
}
const PINK = 'rgb(255, 42, 118)'
const OL_BLOCKS = [
  block(['Increased ATK', '10.40%', 'Effect not obtained', 'Effect not obtained']),
  block(['Increased Hit Rate', '11.81%', 'Effect not obtained', 'Effect not obtained']),
  block(['Increased Elemental Advantage Dmg', '16.55%', 'Effect not obtained', 'Effect not obtained']),
  block(['Increased DEF', '9.00%', 'Effect not obtained', 'Effect not obtained']),
]
type Slot = 'ol' | 'other' | 'none'
/** A made-up Nikke page with ShiftyPad's slot layout: an icon fade per piece, or "No Equipment". */
function showSlots(name: string, id: number, slots: Slot[], cv = 'Someone', squad = 'Squad A') {
  window.history.pushState({}, '', `/shiftyspad/nikke?nikke=${id}`)
  document.getElementById('page')?.remove()
  const page = document.createElement('div')
  page.id = 'page'
  page.innerHTML = `<p>CV: ${cv}</p>\n<p>${name}</p>\n<p>Rarity</p>\n<p>Squad</p>\n<p>${squad}</p>\n<div class="nikkes-equip-list"><div>Totals</div></div>`
  const list = page.querySelector('.nikkes-equip-list')!
  slots.forEach((kind, i) => {
    const s = document.createElement('div')
    s.className = 'nikkes-detail-equips'
    if (kind !== 'none') {
      const icon = document.createElement('div')
      icon.style.backgroundImage = `linear-gradient(rgba(0, 0, 0, 0) 80%, ${kind === 'ol' ? PINK : 'rgb(255, 137, 0)'} 100%)`
      s.append(icon)
    }
    const empty = block(['Effect not obtained', 'Effect not obtained', 'Effect not obtained'])
    s.append(kind === 'none' ? 'No Equipment\nNo Equipment' : kind === 'ol' ? OL_BLOCKS[i] : empty)
    list.append(s)
  })
  document.body.prepend(page)
}
const run = () => new Function(HELPER_SOURCE)()
const button = (label: string) => [...box().querySelectorAll('button')].find((b) => b.textContent === label)
const stored = () => JSON.parse(sessionStorage.getItem('ol-gear-helper') ?? '[]').map((n: { name: string }) => n.name)
const box = () => document.getElementById('ol-gear-helper-box')!

describe('ShiftyPad helper bookmark', () => {
  it('is a single javascript: address', () => {
    expect(HELPER_BOOKMARKLET.startsWith('javascript:')).toBe(true)
    expect(decodeURIComponent(HELPER_BOOKMARKLET.slice('javascript:'.length))).toBe(HELPER_SOURCE)
  })

  it('collects the Nikke on the page in a format the optimizer reads', () => {
    fakePage('Test Nikke')
    run()
    expect(box().textContent).toContain('Test Nikke added')
    const stored = sessionStorage.getItem('ol-gear-helper')!
    expect(stored).not.toContain('should not be copied')
    const [n] = readHelperPayload(JSON.stringify({ format: HELPER_FORMAT, version: 1, nikkes: JSON.parse(stored) }))
    expect(n.name).toBe('Test Nikke')
    expect(n.problems).toEqual([])
    expect(n.pieces.head).toEqual([{ effect: 'atk', tier: 9 }, { effect: 'elem', tier: 15 }, null])
    expect(n.pieces.arms).toEqual([null, null, null])
    expect(n.pieces.legs[0]).toEqual({ effect: 'charge_spd', tier: 10 })
  })

  it('adds a second Nikke to the same list, and replaces one added twice', () => {
    fakePage('First')
    run()
    document.body.querySelector('div')!.remove()
    fakePage('Second')
    const add = button('Add this Nikke')!
    add.click()
    add.click()
    expect(JSON.parse(sessionStorage.getItem('ol-gear-helper')!).map((n: { name: string }) => n.name)).toEqual(['First', 'Second'])
    expect(box().textContent).toContain('2 collected: First, Second')
  })

  it('tells Overload gear, other gear and empty slots apart by the icon fade', () => {
    showSlots('Slot Test', 2, ['ol', 'none', 'other', 'ol'])
    run()
    expect(box().textContent).toContain('Slot Test added')
    const [n] = readHelperPayload(
      JSON.stringify({ format: HELPER_FORMAT, version: 1, nikkes: JSON.parse(sessionStorage.getItem('ol-gear-helper')!) }),
    )
    expect(n.gear).toEqual({ head: 'overload', torso: 'none', arms: 'other', legs: 'overload' })
    expect(n.pieces.head[0]).toEqual({ effect: 'atk', tier: 9 })
    expect(n.pieces.legs[0]).toEqual({ effect: 'def', tier: 7 })
    expect(n.problems).toEqual([])
  })

  it('skips Nikkes with no Overload gear unless that option is unticked', () => {
    showSlots('Low Tier', 3, ['other', 'other', 'none', 'other'])
    run()
    expect(box().textContent).toContain('Low Tier skipped: no Overload gear')
    expect(stored()).toEqual([])
    const skip = box().querySelector<HTMLInputElement>('[data-role=skip]')!
    expect(skip.checked).toBe(true)
    skip.click()
    button('Add this Nikke')!.click()
    expect(stored()).toEqual(['Low Tier'])
  })

  it('"Add all" goes through the Nikkes with the next arrow until it is back at the first', async () => {
    ;(window as unknown as { olGearHelperTiming: object }).olGearHelperTiming = { poll: 5, nameTimeout: 500, loadTimeout: 500 }
    const nikkes: [string, Slot[], string?][] = [
      ['Alpha', ['ol', 'ol', 'ol', 'ol']],
      ['Bravo', ['none', 'none', 'none', 'none']],
      ['Charlie', ['ol', 'other', 'ol', 'none']],
      ['Delta', []], // ShiftyPad shows "Network Error" for her
      ['Alpha', ['ol', 'none', 'none', 'none'], 'Another Voice'], // a different Nikke with the same name
    ]
    let at = 0
    showSlots(nikkes[0][0], 100, nikkes[0][1])
    const bar = document.createElement('div')
    bar.className = 'fixed bottom-0'
    bar.innerHTML = '<div class="fade-element">prev</div><div class="fade-element">next</div>'
    bar.lastElementChild!.addEventListener('click', () => {
      at = (at + 1) % nikkes.length
      document.getElementById('page')!.innerHTML = '<p>Loading...</p>'
      setTimeout(() => {
        showSlots(nikkes[at][0], 100 + at, nikkes[at][1], nikkes[at][2], nikkes[at][2] ? 'Squad B' : 'Squad A')
        if (!nikkes[at][1].length) document.getElementById('page')!.append('Network Error')
      }, 20)
    })
    document.body.append(bar)
    run()
    sessionStorage.removeItem('ol-gear-helper') // start from an empty list
    button('Add all')!.click()
    expect(button('Stop')).toBeTruthy()
    await vi.waitFor(() => expect(box().textContent).toContain('Back at the first Nikke: done.'), { timeout: 3000 })
    expect(stored()).toEqual(['Alpha', 'Charlie', 'Alpha (Squad B)'])
    expect(box().textContent).toContain('3 added, 1 skipped')
    expect(box().textContent).toContain("No gear data for Delta (usually Nikkes you don't have yet)")
    expect(button('Add all')).toBeTruthy()
  })

  it('says what to do when it is not on a Nikke page', () => {
    window.history.pushState({}, '', '/shiftyspad')
    run()
    expect(box().textContent).toContain('Open one of your Nikkes on ShiftyPad first')
    expect(sessionStorage.getItem('ol-gear-helper')).toBeNull()
  })
})
