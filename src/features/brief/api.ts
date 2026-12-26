import { agentService } from '../../services/jagarak'
import type { RunBrief } from '../../types/agent'
import { mapBriefItem, mapBriefResponse } from './brief-utils'
import type { BriefItem } from '../../types/agent'

/** Dokumen 4.4: GET /briefs/:run_id — Brief per kategori + konflik + evidence. */
export async function getBriefByRun(runId: string): Promise<RunBrief> {
  const response = await agentService.getBrief(runId)
  return mapBriefResponse(response, runId)
}

/** Dokumen 4.4: GET /briefs/items/:id — Detail satu item Brief. */
export async function getBriefItem(itemId: string): Promise<BriefItem | null> {
  const response = await agentService.getBriefItem(itemId)
  const outer = response && typeof response === 'object' ? (response as Record<string, unknown>) : {}
  const inner = outer.data && typeof outer.data === 'object' ? outer.data : outer
  return mapBriefItem(inner)
}

/** Dokumen 4.4: POST /briefs/:run_id/telegram — Kirim ringkasan Brief manual ke Telegram (M, P). */
export function sendBriefSummary(runId: string) {
  return agentService.sendBriefToTelegram(runId)
}
