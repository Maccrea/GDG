import { create } from 'zustand'
import type { UserProfile } from '../types/models'

const storageKey = 'jagarak.session'
type Session = { token: string; user: UserProfile }

type AuthState = {
  /** Profil pengguna aktif (diturunkan dari session agar selector `state.user` selalu benar). */
  user: UserProfile | null
  session: Session | null
  setSession: (session: Session) => void
  clearSession: () => void
}

function readSession(): Session | null {
  if (typeof localStorage === 'undefined') return null
  const saved = localStorage.getItem(storageKey)
  if (!saved) return null
  try {
    const parsed = JSON.parse(saved) as Session
    if (!parsed || typeof parsed !== 'object' || !parsed.token || !parsed.user) return null
    return parsed
  } catch {
    localStorage.removeItem(storageKey)
    return null
  }
}

const initialSession = readSession()

export const useAuthStore = create<AuthState>((set) => ({
  session: initialSession,
  user: initialSession?.user ?? null,
  setSession: (session) => {
    localStorage.setItem(storageKey, JSON.stringify(session))
    set({ session, user: session.user })
  },
  clearSession: () => {
    localStorage.removeItem(storageKey)
    set({ session: null, user: null })
  },
}))
