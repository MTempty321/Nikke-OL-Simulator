import { useState } from 'react'
import { markTourSeen, tourSeen } from './seen.ts'
import { chapters } from './steps.ts'

/** The one-time "First time here?" card and the ? button in the bottom-right corner. */
export function TourLauncher({ onStart }: { onStart: (at: number) => void }) {
  const [showPrompt, setShowPrompt] = useState(() => !tourSeen())
  const [menu, setMenu] = useState(false)
  const start = (at: number) => {
    markTourSeen()
    setShowPrompt(false)
    setMenu(false)
    onStart(at)
  }
  return (
    <div className="tour-corner">
      {showPrompt && (
        <section className="card tour-prompt" aria-label="First time here?">
          <h3>First time here?</h3>
          <p>Take a 2-minute tour on a sample character. Your own characters stay untouched.</p>
          <div className="tour-buttons">
            <button className="primary" onClick={() => start(0)}>
              Start tour
            </button>
            <button
              onClick={() => {
                markTourSeen()
                setShowPrompt(false)
              }}
            >
              No thanks
            </button>
          </div>
          <p className="muted small">You can open it later with the ? button.</p>
        </section>
      )}
      {menu && (
        <section className="card tour-menu" aria-label="Tutorial menu">
          <button className="primary" onClick={() => start(0)}>
            Full tour
          </button>
          <div className="muted small">Refresher on one part:</div>
          {chapters().map((c) => (
            <button key={c.chapter} onClick={() => start(c.start)}>
              {c.chapter}
            </button>
          ))}
        </section>
      )}
      <button
        className="tour-help"
        aria-label="Tutorial and help"
        aria-expanded={menu}
        title="Tutorial / refresher"
        onClick={() => setMenu((m) => !m)}
      >
        ?
      </button>
    </div>
  )
}
