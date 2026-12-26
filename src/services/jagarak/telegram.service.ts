import { http } from './http'
import type { ListResponse } from '../../types/api'

export type TelegramLogOut = {
  id: string
  run_id?: string | null
  kind?: 'final_report' | 'brief_summary' | 'task_notice' | string
  message: string
  status: 'sent' | 'failed' | 'skipped' | string
  attempts?: number
  error?: string | null
  sent_at?: string | null
  created_at?: string
}

export type TelegramSettingsOut = {
  chat_id?: string
  is_enabled?: boolean
  updated_by?: string
  updated_at?: string
}

/** 4.7: GET /telegram/logs (M, P) */
export function listTelegramLogs() {
  return http<ListResponse<TelegramLogOut>>('/telegram/logs?limit=100')
}

/** 4.7: POST /telegram/logs/:id/resend (M) */
export function resendTelegramLog(id: string) {
  return http<TelegramLogOut>(`/telegram/logs/${encodeURIComponent(id)}/resend`, { method: 'POST' })
}

/** 4.7: GET /telegram/settings (M) */
export function getTelegramSettings() {
  return http<TelegramSettingsOut>('/telegram/settings')
}

/** 4.7: PUT /telegram/settings (M) */
export function updateTelegramSettings(body: { chat_id: string; is_enabled: boolean }) {
  return http<TelegramSettingsOut>('/telegram/settings', { method: 'PUT', body })
}

/** 4.7: POST /telegram/test (M) */
export function testTelegram() {
  return http<{ status?: string; message?: string }>('/telegram/test', { method: 'POST' })
}
