import { type ReactNode, useState } from 'react'

const key = (id: string) => `ol-gear-fold-${id}`

/** A card whose body folds away. Remembers open/closed in this browser (a convenience only). */
export function FoldCard({
  id,
  title,
  label,
  className = '',
  summary,
  children,
}: {
  id: string
  title: string
  label: string
  className?: string
  /** Shown in the header while folded, e.g. "26 modules · 449 Custom Locks". */
  summary?: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(key(id)) !== 'closed'
    } catch {
      return true
    }
  })
  const toggle = () => {
    const next = !open
    setOpen(next)
    try {
      localStorage.setItem(key(id), next ? 'open' : 'closed')
    } catch {
      // Storage blocked: the card still folds, it just won't be remembered.
    }
  }
  return (
    <section className={`card fold ${className}`} aria-label={label}>
      <button className="fold-head" aria-expanded={open} onClick={toggle}>
        <span className="fold-arrow">{open ? '▾' : '▸'}</span>
        <h3>{title}</h3>
        {!open && summary && <span className="muted small fold-summary">{summary}</span>}
      </button>
      {open && children}
    </section>
  )
}
