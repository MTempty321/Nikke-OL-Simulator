import { useEffect, useLayoutEffect, useState } from 'react'
import type { TourContext, TourStep } from './steps.ts'

interface Box {
  top: number
  left: number
  width: number
  height: number
}

const PAD = 8
const BUBBLE_W = 340

function measure(selector: string | undefined): Box | null {
  if (!selector) return null
  const el = document.querySelector(selector)
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (r.width === 0 && r.height === 0) return null
  return { top: r.top, left: r.left, width: r.width, height: r.height }
}

const same = (a: Box | null, b: Box | null) =>
  a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height)

/** Follows an element's position on screen every frame (the page can scroll or reflow under the tour). */
function useBox(selector: string | undefined): Box | null {
  const [box, setBox] = useState<Box | null>(null)
  useEffect(() => {
    let frame = 0
    let last: Box | null | undefined = undefined // always report the first measurement
    const tick = () => {
      const b = measure(selector)
      if (last === undefined || !same(b, last)) {
        last = b
        setBox(b)
      }
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [selector])
  return box
}

/** Where the note bubble goes: beside the spotlight if there's room, else below, above, or on top. */
function bubblePosition(hole: Box | null, bubbleH: number): { top: number; left: number } {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const w = Math.min(BUBBLE_W, vw - 32)
  const clampX = (x: number) => Math.max(16, Math.min(x, vw - w - 16))
  const clampY = (y: number) => Math.max(16, Math.min(y, vh - bubbleH - 16))
  if (!hole) return { top: clampY(vh / 2 - bubbleH / 2), left: clampX(vw / 2 - w / 2) }
  const right = hole.left + hole.width + PAD + 16
  if (right + w <= vw - 16) return { top: clampY(hole.top), left: right }
  const left = hole.left - PAD - 16 - w
  if (left >= 16) return { top: clampY(hole.top), left }
  const below = hole.top + hole.height + PAD + 16
  if (below + bubbleH <= vh - 16) return { top: below, left: clampX(hole.left) }
  const above = hole.top - PAD - 16 - bubbleH
  if (above >= 16) return { top: above, left: clampX(hole.left) }
  return { top: vh - bubbleH - 16, left: clampX(hole.left) }
}

interface Props {
  steps: readonly TourStep[]
  index: number
  ctx: TourContext
  onBack: () => void
  onNext: () => void
  onSkip: () => void
  onFinish: () => void
}

/** The tutorial overlay: dims the page, spotlights one part, and shows a note bubble and an arrow. */
export function Tour(props: Props) {
  // A fresh view per step, so each step starts clean and knows whether it was already done on arrival.
  return <TourView key={props.index} {...props} />
}

function TourView({ steps, index, ctx, onBack, onNext, onSkip, onFinish }: Props) {
  const step = steps[index]
  const hole = useBox(step.target)
  const arrow = useBox(step.arrow)
  const [bubbleH, setBubbleH] = useState(200)
  const [bubbleEl, setBubbleEl] = useState<HTMLDivElement | null>(null)
  const done = step.kind === 'do' && step.done ? step.done(ctx) : true
  // Coming back (Back) to a step that's already done: show Next instead of jumping forward again.
  const [doneOnArrival] = useState(done)
  const wrongNow = !done && step.wrong ? step.wrong(ctx) : null
  // Only complain about something the player changed on this step (e.g. not the Phase 1 that picking "Elem" sets by itself).
  const [wrongOnArrival] = useState(wrongNow)
  const wrong = wrongNow !== wrongOnArrival ? wrongNow : null

  // Bring the spotlight into view when a step opens.
  useLayoutEffect(() => {
    if (!step.target) return
    document.querySelector(step.target)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [step.target, index])

  // Keep the bubble's height up to date (it changes with each step's text), so it's placed without overflowing.
  useLayoutEffect(() => {
    if (!bubbleEl || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setBubbleH(bubbleEl.offsetHeight))
    ro.observe(bubbleEl)
    return () => ro.disconnect()
  }, [bubbleEl])

  // A 'do' step moves on by itself shortly after it's done.
  useEffect(() => {
    if (step.kind !== 'do' || !done || doneOnArrival) return
    const t = window.setTimeout(onNext, 700)
    return () => window.clearTimeout(t)
  }, [step.kind, done, doneOnArrival, onNext])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSkip()
      else if (e.key === 'ArrowRight' && done && !step.final) onNext()
      else if (e.key === 'ArrowLeft' && index > 0) onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, index, done, onNext, onBack, onSkip])

  const h = hole && {
    top: hole.top - PAD,
    left: hole.left - PAD,
    width: hole.width + PAD * 2,
    height: hole.height + PAD * 2,
  }
  const pos = bubblePosition(hole, bubbleH)

  return (
    <div className="tour" role="dialog" aria-label="Tutorial">
      {/* Four dark panels around the spotlight: they block clicks outside it, the spotlight itself stays usable. */}
      {h ? (
        <>
          <div className="tour-dim" style={{ top: 0, left: 0, right: 0, height: Math.max(0, h.top) }} />
          <div className="tour-dim" style={{ top: h.top + h.height, left: 0, right: 0, bottom: 0 }} />
          <div className="tour-dim" style={{ top: h.top, left: 0, width: Math.max(0, h.left), height: h.height }} />
          <div className="tour-dim" style={{ top: h.top, left: h.left + h.width, right: 0, height: h.height }} />
          <div className="tour-hole" style={h} />
        </>
      ) : (
        <div className="tour-dim" style={{ inset: 0 }} />
      )}

      {arrow && (step.kind === 'look' || !done) && <TourArrow box={arrow} side={step.arrowSide} />}

      <div
        ref={setBubbleEl}
        className="tour-bubble"
        style={{ top: pos.top, left: pos.left, width: Math.min(BUBBLE_W, window.innerWidth - 32) }}
      >
        <div className="tour-count muted small">
          {step.chapter} · step {index + 1} of {steps.length}
        </div>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        {step.target && !hole && (
          <p className="muted small">Waiting for this part of the page… (the plan can take a few seconds to work out)</p>
        )}
        {step.kind === 'do' &&
          (done ? (
            <p className="small ok-text">{doneOnArrival ? '✓ Already done.' : '✓ Done! Moving on…'}</p>
          ) : (
            <>
              {wrong && (
                <p className="small tour-wrong" role="alert">
                  ✗ {wrong}
                </p>
              )}
              <p className="small tour-hint">{step.hint ?? 'Do this to continue.'}</p>
            </>
          ))}
        <div className="tour-buttons">
          {index > 0 && <button onClick={onBack}>Back</button>}
          {step.final ? (
            <button className="primary" onClick={onFinish}>
              Finish
            </button>
          ) : (
            <>
              {(step.kind === 'look' || doneOnArrival) && (
                <button className="primary" onClick={onNext}>
                  Next
                </button>
              )}
              <button className="link tour-skip" onClick={onSkip}>
                Skip tour
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * A bouncing arrow pointing at what to click. By default it sits to the right of the target pointing
 * left (so it never covers the box's label); "above" points down, for targets with something on their right.
 */
function TourArrow({ box, side = 'right' }: { box: Box; side?: 'right' | 'inside' | 'above' }) {
  // 'inside': at the right end of a wide button (whose label sits on the left), pointing left.
  const right = side === 'inside' || (side === 'right' && box.left + box.width + 56 < window.innerWidth)
  const style =
    side === 'inside'
      ? { top: box.top + box.height / 2 - 18, left: box.left + box.width - 50 }
      : right
        ? { top: box.top + box.height / 2 - 18, left: box.left + box.width + 10 }
        : { top: box.top - 42, left: box.left + Math.min(box.width / 2, 40) - 18 }
  return (
    <div className={`tour-arrow ${right ? 'from-right' : 'from-above'}`} style={style} aria-hidden="true">
      <svg viewBox="0 0 36 36" width="36" height="36">
        <path
          d="M4 18 H26 M18 8 L28 18 L18 28"
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  )
}
