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
  bot_token_configured?: boolean
  updated_by?: string
  updated_at?: string
}

/** GET /telegram/logs (M, P) */
export function listTelegramLogs() {
  return http<ListResponse<TelegramLogOut>>('/telegram/logs?limit=100')
}

/** POST /telegram/logs/:id/resend (M) */
export function resendTelegramLog(id: string) {
  return http<Partial<TelegramLogOut> & { id?: string }>(`/telegram/logs/${encodeURIComponent(id)}/resend`, {
    method: 'POST',
  })
}

/** GET /telegram/settings (M) */
export function getTelegramSettings() {
  return http<TelegramSettingsOut>('/telegram/settings')
}

/** PUT /telegram/settings (M) */
export function updateTelegramSettings(body: { chat_id: string; is_enabled: boolean }) {
  return http<TelegramSettingsOut>('/telegram/settings', { method: 'PUT', body })
}

/** POST /telegram/test (M) */
export function testTelegram() {
  return http<{ id?: string; status?: string; message?: string; error?: string | null }>('/telegram/test', {
    method: 'POST',
  })
}
