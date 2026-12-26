import { approvalsService, type ApprovalOut } from '../../services/jagarak'
import type { Approval } from '../../types/models'

type RecordValue = Record<string, unknown>

function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function numberField(record: RecordValue, key: string): number | undefined {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function mapApprovalStatus(status: unknown): Approval['status'] {
  if (
    status === 'pending' ||
    status === 'approved' ||
    status === 'modified' ||
    status === 'rejected' ||
    status === 'expired'
  ) {
    return status
  }
  throw new Error(`Status approval dari backend tidak dikenal: ${String(status)}`)
}

function mapApproval(value: ApprovalOut): Approval {
  if (!isRecord(value)) throw new Error('Format data persetujuan dari backend tidak valid.')
  const payload = isRecord(value.modified_payload)
    ? value.modified_payload
    : isRecord(value.payload)
      ? value.payload
      : {}
  const items = Array.isArray(payload.items) ? payload.items.filter(isRecord) : []
  const firstItem = items[0] ?? {}
  const actionType = String(value.action_type ?? '')
  const type: Approval['type'] = actionType.includes('transfer')
    ? 'stock_transfer'
    : actionType.includes('adjustment')
      ? 'stock_adjustment'
      : 'purchase_order'
  const quantity =
    numberField(firstItem, 'qty') ?? numberField(firstItem, 'qty_ordered') ?? numberField(payload, 'qty')
  const unitPrice = numberField(firstItem, 'unit_price')
  const amount =
    type === 'stock_transfer'
      ? numberField(payload, 'total_amount') ?? 0
      : numberField(payload, 'total') ??
      numberField(payload, 'total_amount') ??
      (quantity !== undefined && unitPrice !== undefined ? quantity * unitPrice : 0)

  const evidence = Array.isArray(value.evidence)
    ? value.evidence
      .map((entry) => {
        if (typeof entry === 'string') return entry
        if (!isRecord(entry)) return ''
        const tool = typeof entry.tool === 'string' ? entry.tool : ''
        const summary = typeof entry.summary === 'string' ? entry.summary : ''
        return [tool, summary].filter(Boolean).join(': ')
      })
      .filter(Boolean)
    : undefined

  return {
    id: String(value.id ?? ''),
    title: String(value.title ?? 'Usulan baru'),
    detail: String(value.reasoning ?? value.detail ?? ''),
    amount,
    type,
    status: mapApprovalStatus(value.status),
    quantity,
    unitPrice,
    itemName: typeof firstItem.product_name === 'string' ? firstItem.product_name : undefined,
    riskLevel:
      value.risk === 'low' || value.risk === 'medium' || value.risk === 'high'
        ? value.risk
        : undefined,
    payload,
    runId: typeof value.run_id === 'string' ? value.run_id : undefined,
    evidence,
    requiredRole: typeof value.required_role === 'string' ? value.required_role : undefined,
  }
}

export async function getApprovals(runId?: string) {
  const response = await approvalsService.listApprovals({ status: 'pending', limit: 100, run_id: runId })
  return response.data.map(mapApproval)
}

export function approve(id: string, note?: string) {
  return approvalsService.approveApproval(id, note)
}

export async function modifyApproval(id: string, note: string, updatedPayload?: Record<string, unknown>) {
  let payload = updatedPayload
  if (!payload) {
    const approval = (await approvalsService.getApproval(id)) as RecordValue
    payload = isRecord(approval.modified_payload)
      ? approval.modified_payload
      : isRecord(approval.payload)
        ? approval.payload
        : {}
  }
  return approvalsService.modifyApproval(id, payload, note)
}

export function rejectApproval(id: string, reason: string) {
  return approvalsService.rejectApproval(id, reason)
}

export function getApprovalDetail(id: string) {
  return approvalsService.getApproval(id)
}
