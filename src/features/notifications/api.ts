import { agentService } from '../../services/jagarak'

export type BackendNotification = {
  id: string
  message: string
  read_at?: string | null
  created_at: string
}

export type BackendNotificationList = { data: BackendNotification[]; meta?: { page: number; limit: number; total: number } }

export async function getNotifications() {
  const response = await agentService.listNotifications()
  return response.data
}

export function markNotificationRead(id: string) {
  return agentService.markNotificationRead(id)
}
