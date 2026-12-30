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
    // localStorage penuh/dimatikan: cukup simpan di memori
  }
}

export type TourId = 'welcome' | 'simulate'

type TourState = {
  /** Penanda per user+tur bahwa tur sudah pernah dilihat / dilewati. */
  seen: Record<string, boolean>
  /**
   * Tur yang sedang tampil. Dinaikkan dengan nonce supaya tombol "Panduan"
   * tetap bisa memulai ulang tur walaupun flag active belum sempat turun.
   */
  activeTour: TourId | null
  nonce: number
  /** true = tur simulasi dimulai sebagai bagian dari tombol "Simulasi lonjakan" (auto-klik). */
  autoStart: boolean
  start: (tour?: TourId, autoStart?: boolean) => void
  stop: () => void
  markSeen: (key: string) => void
}

export const useTourStore = create<TourState>((set) => ({
  seen: readSeen(),
  activeTour: null,
  nonce: 0,
  autoStart: false,
  start: (tour = 'welcome', autoStart = false) =>
    set((state) => ({ activeTour: tour, autoStart, nonce: state.nonce + 1 })),
  stop: () => set({ activeTour: null, autoStart: false }),
  markSeen: (key) => {
    set((state) => {
      if (state.seen[key]) return state
      const seen = { ...state.seen, [key]: true }
      persist(seen)
      return { seen }
    })
  },
}))

/** Kunci penanda per tur (mis. "u-01" untuk tur sambutan, "u-01:simulate" untuk simulasi). */
export function seenKeyFor(tour: TourId, userKey: string): string {
  return tour === 'welcome' ? userKey : `${userKey}:${tour}`
}

export function tourKeyFor(user: { id?: string; email?: string } | null | undefined): string | null {
  if (!user) return null
  const id = user.id?.trim()
  return id || user.email?.trim() || null
}
