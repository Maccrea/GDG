import { telegramService } from '../../services/jagarak'

export type TelegramLog = {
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

export type TelegramSettings = {
  chat_id?: string
  is_enabled?: boolean
  updated_by?: string
  updated_at?: string
}

/** Dokumen 4.7: Riwayat pesan Telegram (M, P). */
export async function getTelegramLogs() {
  const response = await telegramService.listTelegramLogs()
  return response.data
}

/** Dokumen 4.7: Kirim ulang pesan yang gagal (M). */
export function resendTelegramLog(id: string) {
  return telegramService.resendTelegramLog(id)
}

/** Dokumen 4.7: Pengaturan Telegram (M). */
export function getTelegramSettings() {
  return telegramService.getTelegramSettings()
}

/** Dokumen 4.7: Simpan pengaturan Telegram (M). */
export function updateTelegramSettings(body: { chat_id: string; is_enabled: boolean }) {
  return telegramService.updateTelegramSettings(body)
}

/** Dokumen 4.7: Kirim pesan uji ke Telegram (M). */
export function testTelegram() {
  return telegramService.testTelegram()
}
