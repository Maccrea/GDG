import { parseAgentEvent } from '../lib/sse-client'
import type { AgentEvent, AgentRun } from '../types/agent'
import { getMockAgentStreamEvents, updateMockRunStatus } from './handlers'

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
  const events = getMockAgentStreamEvents()
  for (const [index, fixtureEvent] of events.entries()) {
    if (!await wait(index === 0 ? 100 : 180, signal)) {
      updateMockRunStatus(run.id, 'cancelled')
      onEvent({ type: 'run.cancelled', runId: run.id })
      return
    }
    if (!fixtureEvent.data || typeof fixtureEvent.data !== 'object') continue
    const data = { ...(fixtureEvent.data as Record<string, unknown>), run_id: run.id }
    const event = parseAgentEvent(fixtureEvent.event, data)
    if (event) onEvent(event)
    if (fixtureEvent.event === 'approval.required') updateMockRunStatus(run.id, 'awaiting_approval')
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
