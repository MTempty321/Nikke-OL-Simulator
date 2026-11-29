/** Whether this browser has seen (or declined) the tutorial prompt. */
const SEEN_KEY = 'ol-gear-tour-seen'

export function tourSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return true // storage blocked: don't nag every visit
  }
}
export function markTourSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1')
  } catch {
    // ignore
  }
}
