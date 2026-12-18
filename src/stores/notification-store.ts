import { create } from 'zustand'

export type AppNotification = {
  id: string
  title: string
  message: string
  createdAt: string
  read: boolean
}

type NotificationState = {
  items: AppNotification[]
  add: (title: string, message: string) => void
  markAllRead: () => void
}

export const useNotificationStore = create<NotificationState>((set) => ({
  items: [],
  add: (title, message) => set((state) => ({
    items: [{
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      message,
      createdAt: new Date().toISOString(),
      read: false,
    }, ...state.items],
  })),
  markAllRead: () => set((state) => ({ items: state.items.map((item) => ({ ...item, read: true })) })),
}))