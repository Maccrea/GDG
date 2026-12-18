export type RunStep = {
  tool: string
  detail: string
  duration: string
  done: boolean
}

export type AgentRunStatus = 'queued' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled'

export type AgentRun = {
  id: string
  goal: string
  trigger: 'manual' | 'scheduled' | 'simulation'
  status: AgentRunStatus
  startedAt: string
  finishedAt?: string
  steps: RunStep[]
}

export type AgentEvent =
  | { type: 'run.started'; runId: string; goal: string }
  | { type: 'plan.created'; runId: string; steps: RunStep[] }
  | { type: 'step.started'; runId: string; stepId: string; title: string }
  | { type: 'tool.called'; runId: string; tool: string; detail: string }
  | { type: 'tool.result'; runId: string; tool: string; detail: string; duration: string }
  | { type: 'approval.required'; runId: string; approvalId: string; detail: string }
  | { type: 'run.resumed'; runId: string; approvalId: string; decision: string }
  | { type: 'notification'; title: string; message: string }
  | { type: 'run.completed'; runId: string; summary?: string }
  | { type: 'run.failed'; runId: string; message: string }
  | { type: 'run.cancelled'; runId: string }