import { create } from 'zustand'

const storageKey = 'jagarak.tour.v1'

function readSeen(): Record<string, boolean> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, boolean> | null
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return parsed
  } catch {
    return {}
  }
}

function persist(seen: Record<string, boolean>) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(seen))
  } catch {
    // abaikan: penyimpanan bisa diblokir (mode privat)
  }
}

export type TourId = 'welcome' | 'simulate'

type TourState = {
  seen: Record<string, boolean>
  activeTour: TourId | null
  nonce: number
  autoStart: boolean
  start: (tour?: TourId, autoStart?: boolean) => void
  stop: () => void
  markSeen: (key: string) => void
}

export const useTourStore = create<TourState>((set, get) => ({
  seen: readSeen(),
  activeTour: null,
  nonce: 0,
  autoStart: false,
  start: (tour = 'welcome', autoStart = false) =>
    set((state) => ({
      activeTour: tour,
      autoStart,
      nonce: state.nonce + 1,
    })),
  stop: () => {
    if (get().activeTour === null) return
    set({ activeTour: null, autoStart: false })
  },
  markSeen: (key) => {
    set((state) => {
      if (state.seen[key]) return state
      const seen = { ...state.seen, [key]: true }
      persist(seen)
      return { seen }
    })
  },
}))

export function seenKeyFor(tour: TourId, userKey: string): string {
  return tour === 'welcome' ? userKey : `${userKey}:${tour}`
}

export function tourKeyFor(user: { id?: string; email?: string } | null | undefined): string | null {
  if (!user) return null
  const id = user.id?.trim()
  return id || user.email?.trim() || null
}
