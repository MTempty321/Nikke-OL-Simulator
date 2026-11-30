// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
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
const run = () => new Function(HELPER_SOURCE)()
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
    const add = [...box().querySelectorAll('button')].find((b) => b.textContent === 'Add this Nikke')!
    add.click()
    add.click()
    expect(JSON.parse(sessionStorage.getItem('ol-gear-helper')!).map((n: { name: string }) => n.name)).toEqual(['First', 'Second'])
    expect(box().textContent).toContain('2 collected: First, Second')
  })

  it('tells Overload gear, other gear and empty slots apart by the icon fade', () => {
    window.history.pushState({}, '', '/shiftyspad/nikke?nikke=2')
    const page = document.createElement('div')
    page.innerHTML = '<p>Slot Test</p>\n<p>Rarity</p>\n<div class="nikkes-equip-list"><div>Totals</div></div>'
    const list = page.querySelector('.nikkes-equip-list')!
    const slot = (inner: string, fade?: string) => {
      const s = document.createElement('div')
      s.className = 'nikkes-detail-equips'
      if (fade) {
        const icon = document.createElement('div')
        icon.style.backgroundImage = `linear-gradient(rgba(0, 0, 0, 0) 80%, ${fade} 100%)`
        s.append(icon)
      }
      s.append(inner)
      list.append(s)
    }
    const pink = 'rgb(255, 42, 118)'
    slot(block(['Increased ATK', '10.40%', 'Effect not obtained', 'Effect not obtained']), pink)
    slot('No Equipment\nNo Equipment')
    slot(block(['Effect not obtained', 'Effect not obtained', 'Effect not obtained']), 'rgb(255, 137, 0)')
    slot(block(['Increased DEF', '9.00%', 'Effect not obtained', 'Effect not obtained']), pink)
    document.body.append(page)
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

  it('says what to do when it is not on a Nikke page', () => {
    window.history.pushState({}, '', '/shiftyspad')
    run()
    expect(box().textContent).toContain('Open one of your Nikkes on ShiftyPad first')
    expect(sessionStorage.getItem('ol-gear-helper')).toBeNull()
  })
})
