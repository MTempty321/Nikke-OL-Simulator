import { useCallback, useEffect, useRef, useState } from 'react'
import { PIECE_NAMES, PIECES, type PieceId } from '../data/rules.ts'
import { type AppData, type Character, newCharacter, type PieceData } from './model.ts'
import { PieceEditor } from './PieceEditor.tsx'
import { PiecePlanCard, UnitSummary } from './Results.tsx'
import { ShiftyPadCard } from './ShiftyPadCard.tsx'
import { SettingsPanel } from './SettingsPanel.tsx'
import { Simulator } from './Simulator.tsx'
import { UnitGoalsCard } from './UnitGoalsCard.tsx'
import { exportJson, loadData, parseImport, saveData } from './storage.ts'
import { FocusCard } from './FocusCard.tsx'
import {
  addTag,
  allTags,
  LIST_SORTS,
  type ListFilter,
  type ListSort,
  PRIORITY_LABEL,
  removeTag,
  setPriority,
  setTarget,
  toggleTag,
  visibleCharacters,
} from './focus.ts'
import { anyPhase, useAnalysis } from './useAnalysis.ts'
import { LineTotalsCard } from './LineTotalsCard.tsx'
import { InventoryCard } from './InventoryCard.tsx'
import { makeSample, withoutSample } from './tour/sample.ts'
import { SAMPLE_ID, TOUR_STEPS } from './tour/steps.ts'
import { Tour } from './tour/Tour.tsx'
import { TourLauncher } from './tour/TourLauncher.tsx'

const STATUS_MARK: Record<string, string> = {
  done: '✓',
  ignored: '⊘',
  impossible: '!',
  noGoals: '',
}

/** The list's sort is remembered in this browser (A–Z if nothing was saved or storage is blocked). */
const SORT_KEY = 'ol-gear-list-sort'
function loadListSort(): ListSort {
  try {
    const s = window.localStorage.getItem(SORT_KEY)
    return LIST_SORTS.find((x) => x === s) ?? 'name'
  } catch {
    return 'name'
  }
}
function saveListSort(s: ListSort) {
  try {
    window.localStorage.setItem(SORT_KEY, s)
  } catch {
    // Not saved; the list still sorts.
  }
}

export default function App() {
  const [data, setData] = useState<AppData>(() => withoutSample(loadData(window.localStorage)))
  const [pieceId, setPieceId] = useState<PieceId>('head')
  const [showSettings, setShowSettings] = useState(false)
  const [showShiftyPad, setShowShiftyPad] = useState(false)
  const [view, setView] = useState<'planner' | 'simulator'>('planner')
  const [message, setMessage] = useState<string | null>(null)
  const [listFilter, setListFilter] = useState<ListFilter>('all')
  const [listSort, setListSort] = useState<ListSort>(loadListSort)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!saveData(window.localStorage, data)) setMessage("Your browser didn't allow saving. Use Export to keep a copy.")
  }, [data])

  const character = data.characters.find((c) => c.id === data.selectedId) ?? null
  const analysis = useAnalysis(character, data.settings)

  const updateCharacter = (c: Character) =>
    setData((d) => ({
      ...d,
      characters: d.characters.map((x) => (x.id === c.id ? c : x)),
    }))
  const updatePiece = (p: PieceData) =>
    character &&
    updateCharacter({
      ...character,
      pieces: { ...character.pieces, [pieceId]: p },
    })

  const addCharacter = () => {
    const name = window.prompt('Character name?')?.trim()
    if (!name) return
    const c = newCharacter(name)
    setData((d) => ({
      ...d,
      characters: [...d.characters, c],
      selectedId: c.id,
    }))
    setPieceId('head')
  }
  const renameCharacter = () => {
    if (!character) return
    const name = window.prompt('New name?', character.name)?.trim()
    if (name) updateCharacter({ ...character, name })
  }
  const deleteCharacter = () => {
    if (!character || !window.confirm(`Delete ${character.name}? This can't be undone (unless you exported a copy).`)) return
    setData((d) => {
      const characters = d.characters.filter((c) => c.id !== character.id)
      return { ...d, characters, selectedId: characters[0]?.id ?? null }
    })
  }

  const doExport = () => {
    const blob = new Blob([exportJson(data)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `ol-gear-optimizer-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const doImport = async (file: File) => {
    try {
      const r = parseImport(await file.text())
      if (r.kind === 'addCharacter') {
        setData((d) => ({
          ...d,
          characters: [...d.characters, r.character],
          selectedId: r.character.id,
        }))
        setMessage(`Added ${r.character.name}.`)
      } else {
        if (
          data.characters.length > 0 &&
          !window.confirm(`Replace your ${data.characters.length} saved character(s) with the ${r.data.characters.length} in this file?`)
        )
          return
        setData(r.data)
        setMessage(`Loaded ${r.data.characters.length} character(s).`)
      }
      setPieceId('head')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Import failed.')
    }
  }

  // ---------- Tutorial ----------
  const [tourStep, setTourStep] = useState<number | null>(null)
  const [beforeTour, setBeforeTour] = useState<string | null>(null)
  /** Practice rolls made and kept/reverted during the tour (its Simulator steps wait for them). */
  const [simEvents, setSimEvents] = useState({ rolls: 0, settled: 0 })
  const sample = data.characters.find((c) => c.id === SAMPLE_ID) ?? null
  const startTour = (at: number) => {
    // A full tour starts from a fresh sample; a refresher reuses the sample if it's still there.
    const fresh = at === 0 || !sample
    setBeforeTour(data.selectedId === SAMPLE_ID ? null : data.selectedId)
    setData((d) => ({
      ...d,
      characters: fresh ? [...d.characters.filter((c) => c.id !== SAMPLE_ID), makeSample()] : d.characters,
      selectedId: SAMPLE_ID,
    }))
    setShowSettings(false)
    setSimEvents({ rolls: 0, settled: 0 })
    showStep(at)
  }
  /** Open step i, putting the page in the state it needs (sample selected, right piece and view). */
  const showStep = useCallback((i: number) => {
    const s = TOUR_STEPS[i]
    if (!s) return
    if (s.setup?.pieceId) setPieceId(s.setup.pieceId)
    if (s.setup?.view) setView(s.setup.view)
    setData((d) => (d.selectedId === SAMPLE_ID ? d : { ...d, selectedId: SAMPLE_ID }))
    setTourStep(i)
  }, [])
  /** Finish or skip: the practice Rapi is always removed, and the character you had open comes back. */
  const endTour = () => {
    setTourStep(null)
    setView('planner')
    setData((d) => {
      const characters = d.characters.filter((c) => c.id !== SAMPLE_ID)
      const back = characters.some((c) => c.id === beforeTour) ? beforeTour : (characters[0]?.id ?? null)
      return { ...d, characters, selectedId: back }
    })
  }
  const tourNext = useCallback(() => tourStep !== null && showStep(Math.min(tourStep + 1, TOUR_STEPS.length - 1)), [tourStep, showStep])
  const tourBack = useCallback(() => tourStep !== null && showStep(Math.max(tourStep - 1, 0)), [tourStep, showStep])

  const pieceAnalysis = analysis.result?.pieces.find((x) => x.piece === pieceId)
  const piecePlan = pieceAnalysis?.status === 'plan' ? pieceAnalysis.plan : undefined
  const split = analysis.result?.split
  // With character goals on, each piece's goals come from the split (null while it's being worked out).
  const splitGoals = character?.unitGoals?.enabled ? (split?.status === 'ok' ? (split.best.goals[pieceId] ?? []) : null) : undefined
  // "Just the lines": the editor and Simulator show the same any-Phase goals the plan uses.
  const autoGoals = character?.linesOnly && splitGoals ? anyPhase(splitGoals) : splitGoals
  // The Simulator advises on the same goals the plan uses ("Just the lines" = any Phase).
  const ownGoals = character && (character.linesOnly ? anyPhase(character.pieces[pieceId].goals) : character.pieces[pieceId].goals)
  const simPiece = character && { ...character.pieces[pieceId], goals: autoGoals !== undefined ? (autoGoals ?? []) : ownGoals! }
  const pieceStatus = (p: PieceId) => analysis.result?.pieces.find((x) => x.piece === p)?.status

  // ---------- Focus list ----------
  const tags = allTags(data)
  // A tag filter whose tag was deleted falls back to "All".
  const filter: ListFilter = typeof listFilter === 'object' && !tags.includes(listFilter.tag) ? 'all' : listFilter
  const shown = visibleCharacters(data.characters, filter, listSort)
  const filterValue = typeof filter === 'object' ? `tag:${filter.tag}` : filter

  return (
    <div className="app">
      <header className="top">
        <h1>OL Gear Optimizer</h1>
        <div className="actions">
          <button onClick={() => setShowSettings((s) => !s)} aria-expanded={showSettings}>
            {showSettings ? 'Hide account settings' : 'Account settings'}
          </button>
          <button onClick={doExport}>Export</button>
          <button onClick={() => fileRef.current?.click()}>Import</button>
          <button onClick={() => setShowShiftyPad((s) => !s)} aria-expanded={showShiftyPad}>
            {showShiftyPad ? 'Hide ShiftyPad import' : 'ShiftyPad import'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void doImport(f)
              e.target.value = ''
            }}
          />
        </div>
      </header>

      {message && (
        <div className="message" role="status">
          {message}{' '}
          <button className="link" onClick={() => setMessage(null)}>
            dismiss
          </button>
        </div>
      )}

      {showShiftyPad && (
        <ShiftyPadCard
          characters={data.characters}
          onImport={(characters, openId, summary) => {
            setData((d) => ({ ...d, characters, selectedId: openId ?? d.selectedId }))
            setView('planner')
            setMessage(summary)
            setShowShiftyPad(false)
          }}
        />
      )}

      {showSettings && <SettingsPanel settings={data.settings} onChange={(settings) => setData((d) => ({ ...d, settings }))} />}

      <div className="layout">
        <nav className="characters" aria-label="Characters">
          <h2>Characters</h2>
          {data.characters.length > 1 && (
            <div className="list-controls">
              <select
                aria-label="Show"
                value={filterValue}
                onChange={(e) => {
                  const v = e.target.value
                  setListFilter(v === 'all' || v === 'focus' ? v : { tag: v.slice(4) })
                }}
              >
                <option value="all">All</option>
                <option value="focus">Focus only</option>
                {tags.map((t) => (
                  <option key={t} value={`tag:${t}`}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                aria-label="Sort"
                value={listSort}
                onChange={(e) => {
                  const s = e.target.value as ListSort
                  setListSort(s)
                  saveListSort(s)
                }}
              >
                <option value="name">A–Z</option>
                <option value="priority">By priority</option>
                <option value="added">Order added</option>
              </select>
            </div>
          )}
          <ul>
            {shown.map((c) => (
              <li key={c.id}>
                <button
                  data-id={c.id}
                  className={c.id === data.selectedId ? 'char on' : 'char'}
                  onClick={() => setData((d) => ({ ...d, selectedId: c.id }))}
                >
                  {c.name}
                  {(c.targetFor?.length ?? 0) > 0 && (
                    <span className="badge target" title={`Current target for ${c.targetFor!.join(', ')}`}>
                      🎯
                    </span>
                  )}
                  {c.priority && (
                    <span className={`badge prio ${c.priority}`} title={`${PRIORITY_LABEL[c.priority]} priority`}>
                      {PRIORITY_LABEL[c.priority][0]}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {shown.length === 0 && data.characters.length > 0 && <p className="muted small">No characters match.</p>}
          <button className="primary" onClick={addCharacter}>
            + Add character
          </button>
        </nav>

        <main className="main">
          {!character ? (
            <section className="card intro">
              <h2>Welcome</h2>
              <p>Add a character to start. For each gear piece, enter its current Overload lines and the lines you want.</p>
              <p>The plan tells you what to press next, what to lock, and how long it will take with your income.</p>
              <p className="muted">
                Already on ShiftyPad? "ShiftyPad import" at the top brings your gear in. Set your Anomaly Interception stage, clears per day
                and stock under Account settings. Everything is saved in this browser; use Export to keep a backup.
              </p>
            </section>
          ) : (
            <>
              <div className="char-head">
                <h2>{character.name}</h2>
                <button className="link" onClick={renameCharacter}>
                  rename
                </button>
                <button className="link danger" onClick={deleteCharacter}>
                  delete
                </button>
              </div>
              <FocusCard
                character={character}
                tags={tags}
                targetOf={(t) => data.characters.find((c) => c.targetFor?.includes(t))}
                onPriority={(p) => updateCharacter(setPriority(character, p))}
                onToggleTag={(t) => updateCharacter(toggleTag(character, t))}
                onTarget={(t, on) => setData((d) => ({ ...d, characters: setTarget(d.characters, character.id, t, on) }))}
                onAddTag={(name) =>
                  setData((d) => {
                    const r = addTag(d, name)
                    if (!r.tag) return r.data
                    // A new tag goes straight onto the character you're looking at.
                    const c = r.data.characters.find((x) => x.id === character.id)
                    return c && !c.tags?.includes(r.tag)
                      ? { ...r.data, characters: r.data.characters.map((x) => (x.id === c.id ? toggleTag(c, r.tag!) : x)) }
                      : r.data
                  })
                }
                onRemoveTag={(t) => setData((d) => removeTag(d, t))}
              />
              <div className="mode-row">
                <div className="seg view-switch" role="tablist" aria-label="View">
                  <button
                    role="tab"
                    aria-selected={view === 'planner'}
                    className={view === 'planner' ? 'on' : ''}
                    onClick={() => setView('planner')}
                  >
                    Planner
                  </button>
                  <button
                    role="tab"
                    aria-selected={view === 'simulator'}
                    className={view === 'simulator' ? 'on' : ''}
                    onClick={() => setView('simulator')}
                  >
                    Simulator
                  </button>
                </div>
                <div className="seg aim" role="radiogroup" aria-label="Aim for">
                  <span className="muted small">Aim for</span>
                  <button
                    role="radio"
                    aria-checked={!character.linesOnly}
                    className={!character.linesOnly ? 'on' : ''}
                    onClick={() => updateCharacter({ ...character, linesOnly: undefined })}
                    title="Plan until every goal line is there at its minimum Phase"
                  >
                    Lines and Phases
                  </button>
                  <button
                    role="radio"
                    aria-checked={!!character.linesOnly}
                    className={character.linesOnly ? 'on' : ''}
                    onClick={() => updateCharacter({ ...character, linesOnly: true })}
                    title="Plan until every goal effect is there at any Phase; higher Phases still win ties"
                  >
                    Just the lines
                  </button>
                </div>
              </div>
              {character.linesOnly && (
                <p className="hint aim-hint">
                  Just the lines: the plan, Simulator and estimates stop once each goal's effect is on its piece, at any Phase. When two
                  rolls are otherwise equal, the higher Phase still wins. Your Min Phase settings are kept for when you switch back
                  {character.unitGoals?.enabled ? ' (% total goals count their lines only)' : ''}.
                </p>
              )}
              {view === 'planner' && (
                <div className="unit-row">
                  <UnitGoalsCard
                    character={character}
                    split={split}
                    busy={analysis.busy}
                    onChange={(unitGoals) => updateCharacter({ ...character, unitGoals })}
                    onPick={setPieceId}
                    onNiceToHave={(niceToHave) => updateCharacter({ ...character, niceToHave })}
                  />
                  <div className="unit-side">
                    {analysis.result ? (
                      <UnitSummary
                        analysis={analysis.result}
                        busy={analysis.busy}
                        onPick={(p) => setPieceId(p as PieceId)}
                        linesMode={character.linesOnly}
                      />
                    ) : (
                      <section className="card muted">{analysis.busy ? 'Calculating the whole character…' : ''}</section>
                    )}
                    <LineTotalsCard character={character} />
                  </div>
                </div>
              )}
              <div className="tabs" role="tablist" aria-label="Gear piece">
                {PIECES.map((p) => (
                  <button
                    key={p}
                    role="tab"
                    aria-selected={p === pieceId}
                    className={p === pieceId ? 'tab on' : 'tab'}
                    onClick={() => setPieceId(p)}
                  >
                    {PIECE_NAMES[p]} <span className="mark">{STATUS_MARK[pieceStatus(p) ?? ''] ?? ''}</span>
                  </button>
                ))}
              </div>
              {view === 'simulator' ? (
                <Simulator
                  key={character.id + pieceId}
                  pieceName={PIECE_NAMES[pieceId]}
                  piece={simPiece!}
                  strategy={piecePlan?.strategy}
                  strategyLabel={piecePlan?.label}
                  optional={character.niceToHave}
                  onLiveResult={(lines, locks) => updatePiece({ ...character.pieces[pieceId], lines, locks })}
                  onEvent={(e) =>
                    tourStep !== null &&
                    setSimEvents((s) => (e === 'roll' ? { ...s, rolls: s.rolls + 1 } : { ...s, settled: s.settled + 1 }))
                  }
                />
              ) : (
                <div className="piece-grid">
                  {/* Inventory sits under the piece editor: it's what you spend while rolling, and it fills the space beside the longer Recommendation. */}
                  <div className="unit-side">
                    <PieceEditor
                      pieceName={PIECE_NAMES[pieceId]}
                      piece={character.pieces[pieceId]}
                      onChange={updatePiece}
                      autoGoals={autoGoals}
                      linesOnly={character.linesOnly}
                    />
                    <InventoryCard
                      settings={data.settings}
                      onChange={(settings) => setData((d) => ({ ...d, settings }))}
                      analysis={analysis.result ?? undefined}
                    />
                  </div>
                  <div className="results">
                    {analysis.error && <section className="card warn">Calculation failed: {analysis.error}</section>}
                    <PiecePlanCard
                      analysis={pieceAnalysis}
                      busy={analysis.busy}
                      onSimulate={() => setView('simulator')}
                      unitGoals={autoGoals !== undefined}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {tourStep === null ? (
        <TourLauncher onStart={startTour} />
      ) : (
        <Tour
          steps={TOUR_STEPS}
          index={tourStep}
          ctx={{ sample, selectedId: data.selectedId, pieceId, view, simRolls: simEvents.rolls, simSettled: simEvents.settled }}
          onBack={tourBack}
          onNext={tourNext}
          onSkip={endTour}
          onFinish={endTour}
        />
      )}
    </div>
  )
}
