import { create } from 'zustand'
import type { UserProfile } from '../types/models'

const storageKey = 'jagarak.session'
type Session = { token: string; user: UserProfile }
type AuthState = {
  session: Session | null
  setSession: (session: Session) => void
  clearSession: () => void
}

function readSession(): Session | null {
  if (typeof localStorage === 'undefined') return null
  const saved = localStorage.getItem(storageKey)
  if (!saved) return null
  try {
    return JSON.parse(saved) as Session
  } catch {
    localStorage.removeItem(storageKey)
    return null
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  session: readSession(),
  setSession: (session) => {
    localStorage.setItem(storageKey, JSON.stringify(session))
    set({ session })
  },
  clearSession: () => {
    localStorage.removeItem(storageKey)
    set({ session: null })
  },
}))