/**
 * Focus list (Stage 9): which characters the player is building now. Each character can have a
 * priority (High / Medium / Low; none = not a focus), tags (Raids, Campaign, PvP or the player's own)
 * and be the Current target for some of her tags: one character per tag, because resources are
 * scarce and players build one Nikke at a time.
 */
import type { AppData, Character, Priority } from './model.ts'

export const BUILT_IN_TAGS: readonly string[] = ['Raids', 'Campaign', 'PvP']

export const PRIORITY_LABEL: Record<Priority, string> = { high: 'High', medium: 'Medium', low: 'Low' }

/** Built-in tags first, then the player's own (including any only found on characters, e.g. after an import). */
export function allTags(data: Pick<AppData, 'characters' | 'customTags'>): string[] {
  const out = [...BUILT_IN_TAGS]
  const add = (t: string) => {
    if (!out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t)
  }
  for (const t of data.customTags ?? []) add(t)
  for (const c of data.characters) for (const t of c.tags ?? []) add(t)
  return out
}

/** A character counts as a focus if she has a priority or is a Current target. */
export const isFocus = (c: Character) => c.priority !== undefined || (c.targetFor?.length ?? 0) > 0

/** Sort rank: Current target first, then High, Medium, Low, then everyone else. */
export function focusRank(c: Character): number {
  if ((c.targetFor?.length ?? 0) > 0) return 0
  return c.priority === 'high' ? 1 : c.priority === 'medium' ? 2 : c.priority === 'low' ? 3 : 4
}

/** Drops empty fields so saves stay tidy. */
function tidy(c: Character): Character {
  const out = { ...c }
  if (!out.priority) delete out.priority
  if (!out.tags?.length) delete out.tags
  if (!out.targetFor?.length) delete out.targetFor
  return out
}

export function setPriority(c: Character, priority: Priority | undefined): Character {
  return tidy({ ...c, priority })
}

/** Adds or removes a tag; removing it also ends her Current target for it. */
export function toggleTag(c: Character, tag: string): Character {
  const has = c.tags?.includes(tag)
  return tidy({
    ...c,
    tags: has ? c.tags!.filter((t) => t !== tag) : [...(c.tags ?? []), tag],
    targetFor: has ? c.targetFor?.filter((t) => t !== tag) : c.targetFor,
  })
}

/**
 * Makes `id` the Current target for `tag` (giving her the tag if needed) and takes it off whoever
 * had it; `on = false` just ends hers.
 */
export function setTarget(characters: readonly Character[], id: string, tag: string, on: boolean): Character[] {
  return characters.map((c) => {
    if (c.id === id) {
      if (!on) return tidy({ ...c, targetFor: c.targetFor?.filter((t) => t !== tag) })
      const tags = c.tags?.includes(tag) ? c.tags : [...(c.tags ?? []), tag]
      const targetFor = c.targetFor?.includes(tag) ? c.targetFor : [...(c.targetFor ?? []), tag]
      return tidy({ ...c, tags, targetFor })
    }
    return on && c.targetFor?.includes(tag) ? tidy({ ...c, targetFor: c.targetFor.filter((t) => t !== tag) }) : c
  })
}

/** Removes a player-made tag everywhere. Built-in tags can't be removed. */
export function removeTag(data: AppData, tag: string): AppData {
  if (BUILT_IN_TAGS.includes(tag)) return data
  const customTags = (data.customTags ?? []).filter((t) => t !== tag)
  return {
    ...data,
    customTags: customTags.length ? customTags : undefined,
    characters: data.characters.map((c) => (c.tags?.includes(tag) ? toggleTag(c, tag) : c)),
  }
}

/** Adds a player-made tag (ignored if it exists already, in any letter case). Returns the tag's name as stored. */
export function addTag(data: AppData, name: string): { data: AppData; tag: string | null } {
  const tag = name.trim().replace(/\s+/g, ' ').slice(0, 30)
  if (!tag) return { data, tag: null }
  const existing = allTags(data).find((t) => t.toLowerCase() === tag.toLowerCase())
  if (existing) return { data, tag: existing }
  return { data: { ...data, customTags: [...(data.customTags ?? []), tag] }, tag }
}

/** "all", "focus" (any priority or target) or a tag name. */
export type ListFilter = 'all' | 'focus' | { tag: string }

export function matchesFilter(c: Character, f: ListFilter): boolean {
  if (f === 'all') return true
  if (f === 'focus') return isFocus(c)
  return c.tags?.includes(f.tag) ?? false
}

/** 'name' = A–Z (the default), 'priority' = focus groups then A–Z, 'added' = the order they were added/imported. */
export type ListSort = 'name' | 'priority' | 'added'
export const LIST_SORTS: readonly ListSort[] = ['name', 'priority', 'added']

/** A–Z ignoring letter case and accents, with numbers in number order. */
export const byName = (a: Character, b: Character) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })

/**
 * The character list to show. 'priority' puts Current targets first, then High, Medium, Low and the
 * rest, A–Z inside each group.
 */
export function visibleCharacters(characters: readonly Character[], filter: ListFilter, sort: ListSort): Character[] {
  const list = characters.filter((c) => matchesFilter(c, filter))
  if (sort === 'added') return list
  if (sort === 'name') return list.sort(byName)
  return list.sort((a, b) => focusRank(a) - focusRank(b) || byName(a, b))
}
