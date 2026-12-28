export type RunStep = {
  tool: string
  detail: string
  duration: string
  done: boolean
}

export type AgentRunStatus =
  | 'queued'
  | 'planning'
  | 'running'
  | 'synthesizing'
  | 'waiting_approval'
  | 'awaiting_approval'
  | 'executing'
  | 'completed'
  | 'failed'
  | 'cancelled'

export type RunCompletionReason = 'all_done' | 'expired' | 'closed_by_manager'

export type DivisionKey = 'inventory' | 'warehouse' | 'procurement' | 'store'

export type DivisionStatus = 'pending' | 'running' | 'done' | 'failed'

export type DivisionReport = {
  division: DivisionKey
  label: string
  agent: string
  status: DivisionStatus
  summary: string
  startedAt?: string
  finishedAt?: string
  findings?: string[]
  reportCount?: number
}

export type ConflictItem = {
  id: string
  divisions: DivisionKey[]
  title: string
  detail: string
  productId?: string
  branchId?: string
  resolution?: string
  severity?: 'low' | 'medium' | 'high'
}

export type BriefEvidence = {
  tool?: string
  summary: string
}

export type BriefItem = {
  id: string
  productId?: string
  productName?: string
  branchId?: string
  branchName?: string
  category?: string
  conflict: boolean
  conflictNote?: string
  plan?: Record<string, unknown>
  evidence?: BriefEvidence[]
}

export type RunBrief = {
  id?: string
  runId?: string
  title: string
  summary: string
  conflicts: ConflictItem[]
  items?: BriefItem[]
  recommendations?: string[]
  createdAt?: string
}

export type FieldTaskStatus = 'open' | 'done' | 'expired' | 'cancelled' | 'pending' | 'in_progress'

export type FieldTask = {
  id: string
  runId?: string
  actionId?: string
  division: 'warehouse' | 'store'
  role: 'warehouse_staff' | 'store_staff'
  kind:
    | 'ship_transfer'
    | 'receive_transfer'
    | 'fill_shelf'
    | 'receive_po'
    | 'transfer_dispatch'
    | 'transfer_receive'
    | 'shelf_fill'
    | 'po_receive'
    | 'stock_count'
  label: string
  detail: string
  status: FieldTaskStatus
  branchId?: string
  referenceId?: string
  referenceType?: string
  dueAt?: string
  createdAt?: string
  completedAt?: string
  completedBy?: string
}

export type TelegramDelivery = {
  id?: string
  status: 'sent' | 'pending' | 'failed' | 'skipped'
  kind?: string
  chat?: string
  messageId?: string
  sentAt?: string
  preview?: string
  error?: string
}

export type AgentRun = {
  id: string
  goal: string
  trigger: 'manual' | 'simulation' | 'scheduled'
  status: AgentRunStatus
  startedAt: string
  finishedAt?: string
  steps: RunStep[]
  snapshotId?: string
  briefId?: string
  divisions?: DivisionReport[]
  brief?: RunBrief
  fieldTasks?: FieldTask[]
  auditClosedAt?: string
  completionReason?: RunCompletionReason
  telegram?: TelegramDelivery
  summary?: string
  startedBy?: string
}

export type AgentEvent =
  | { type: 'run.started'; runId: string; goal: string; snapshotId?: string; status?: AgentRunStatus }
  | { type: 'snapshot.created'; runId: string; snapshotId: string; takenAt?: string; positions?: number }
  | { type: 'snapshot.frozen'; runId: string; snapshotId: string; frozenAt?: string; positions?: number }
  | { type: 'plan.created'; runId: string; steps: RunStep[]; divisions?: DivisionReport[] }
  | { type: 'division.started'; runId: string; division: DivisionKey; label?: string; agent?: string; snapshotId?: string }
  | {
    type: 'division.report' | 'division.reported'
    runId: string
    division: DivisionKey
    status?: DivisionStatus
    summary?: string
    findings?: string[]
    reportCount?: number
    finishedAt?: string
  }
  | { type: 'synthesis.conflict' | 'conflict.detected'; runId: string; conflict: ConflictItem }
  | { type: 'brief.ready'; runId: string; briefId: string; brief: RunBrief; conflicts?: ConflictItem[] }
  | { type: 'brief.created'; runId: string; brief: RunBrief; conflicts?: ConflictItem[] }
  | { type: 'step.started'; runId: string; stepId: string; title: string }
  | { type: 'tool.called'; runId: string; tool: string; detail: string }
  | { type: 'tool.result'; runId: string; tool: string; detail: string; duration: string }
  | { type: 'waiting_approval'; runId: string; approvalId?: string; title?: string; count?: number }
  | { type: 'approval.required'; runId: string; approvalId: string; detail: string }
  | { type: 'approval.created'; runId: string; approvalId: string; detail: string }
  | { type: 'run.executing'; runId: string; taskCount?: number; tasks?: FieldTask[] }
  | { type: 'run.closed'; runId: string; completionReason?: RunCompletionReason; summary?: string }
  | { type: 'run.resumed'; runId: string; approvalId: string; decision: string }
  | { type: 'field_tasks.created'; runId: string; tasks: FieldTask[] }
  | { type: 'field_task.updated'; runId: string; task: FieldTask }
  | { type: 'task.completed'; runId: string; taskId: string; taskKind?: string; task?: FieldTask }
  | { type: 'audit.closed'; runId: string; closedAt: string; completionReason?: RunCompletionReason }
  | { type: 'telegram.sent'; runId: string; status?: TelegramDelivery['status']; delivery: TelegramDelivery }
  | { type: 'notification'; title: string; message: string }
  | { type: 'run.completed'; runId: string; summary?: string; completionReason?: RunCompletionReason }
  | { type: 'run.failed'; runId: string; message: string }
  | { type: 'run.cancelled'; runId: string }