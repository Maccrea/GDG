import { parseAgentEvent } from '../lib/sse-client'
import type { AgentEvent, AgentRun } from '../types/agent'
import {
  getMockAgentStreamEvents,
  updateMockRunStatus,
  waitForMockApprovalDecision,
} from './handlers'

function wait(milliseconds: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(false)
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }, milliseconds)
    function onAbort() {
      window.clearTimeout(timer)
      resolve(false)
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export async function streamMockRun(
  run: AgentRun,
  onEvent: (event: AgentEvent) => void,
  signal: AbortSignal,
) {
  updateMockRunStatus(run.id, 'running')
  const events = getMockAgentStreamEvents(run.id)
  let decision: 'approved' | 'modified' | 'rejected' | null = null
  for (const [index, fixtureEvent] of events.entries()) {
    if (!await wait(index === 0 ? 100 : 180, signal)) {
      updateMockRunStatus(run.id, 'cancelled')
      onEvent({ type: 'run.cancelled', runId: run.id })
      return
    }
    if (!fixtureEvent.data || typeof fixtureEvent.data !== 'object') continue
    const data = {
      ...(fixtureEvent.data as Record<string, unknown>),
      run_id: run.id,
      ...(fixtureEvent.event === 'run.resumed' && decision ? { decision } : {}),
    }
    const event = parseAgentEvent(fixtureEvent.event, data)
    if (event) onEvent(event)
    if (fixtureEvent.event === 'approval.required') {
      updateMockRunStatus(run.id, 'awaiting_approval')
      decision = await waitForMockApprovalDecision(run.id, signal)
      if (!decision || signal.aborted) {
        updateMockRunStatus(run.id, 'cancelled')
        onEvent({ type: 'run.cancelled', runId: run.id })
        return
      }
      if (decision === 'rejected') {
        updateMockRunStatus(run.id, 'completed')
        onEvent({
          type: 'run.completed',
          runId: run.id,
          summary: 'Usulan ditolak; tidak ada perubahan stok atau purchase order.',
        })
        return
      }
    }
    if (fixtureEvent.event === 'run.completed') updateMockRunStatus(run.id, 'completed')
  }
}

export function resumeMockRun(run: AgentRun, onEvent: (event: AgentEvent) => void, signal: AbortSignal) {
  return streamMockRun(run, onEvent, signal)
}

export async function simulateMockFailure(runId: string, onEvent: (event: AgentEvent) => void) {
  await new Promise((resolve) => window.setTimeout(resolve, 250))
  updateMockRunStatus(runId, 'failed')
  onEvent({ type: 'run.failed', runId, message: 'Simulasi gagal dari fixture API.' })
}
